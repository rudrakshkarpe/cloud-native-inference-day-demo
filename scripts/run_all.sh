#!/usr/bin/env bash
# Layer-by-layer profiling experiments for "Dissecting an Inference Request"
# Runs on the l40s box as guest. Results land in ~/results.
# This is the exact script that produced results/l40s-qwen2.5-7b-2026-12-09.
# Each experiment restarts vLLM with one config change. Every benchmark records
# vllm bench JSON, DCGM samples (500 ms) and a Prometheus scrape before and after.
# Total runtime on 1x L40S: about 36 minutes.
set -u
export PATH=$HOME/vllm-env/bin:$HOME/.local/bin:$HOME/bin:$PATH
M=Qwen/Qwen2.5-7B-Instruct
R=$HOME/results
mkdir -p "$R" "$HOME/profiles"
LOG=$R/run.log
BASE_ARGS="--port 8000 --max-model-len 8192 --gpu-memory-utilization 0.90"
SRV_PAT='[p]ython[0-9.]* .*vllm serve'
RAND_1K="--dataset-name random --random-input-len 1024 --random-output-len 256"
RAND_PRE="--dataset-name random --random-input-len 512 --random-output-len 512"
PREFIX="--dataset-name prefix_repetition --prefix-repetition-prefix-len 2048 --prefix-repetition-suffix-len 128 --prefix-repetition-num-prefixes 4 --prefix-repetition-output-len 128"

log() { echo "[$(date +%T)] $*" | tee -a "$LOG"; }

wait_healthy() {
  for _ in $(seq 1 150); do
    curl -sf localhost:8000/health >/dev/null && return 0
    sleep 4
  done
  return 1
}

# start_server NAME WRAPPER -- extra vllm args
start_server() {
  local name=$1 wrap=$2; shift 3
  log "START $name wrap='$wrap' args: $*"
  # shellcheck disable=SC2086
  nohup $wrap vllm serve "$M" $BASE_ARGS "$@" > "$R/$name.server.log" 2>&1 &
  if ! wait_healthy; then
    log "FAILED to start $name"; tail -30 "$R/$name.server.log" >> "$LOG"; return 1
  fi
  local t; t=$(grep -m1 -oE "init engine.*took [0-9.]+ seconds" "$R/$name.server.log")
  log "healthy $name ($t)"
}

stop_server() {
  pkill -INT -f "$SRV_PAT"
  for _ in $(seq 1 60); do pgrep -f "$SRV_PAT" >/dev/null || break; sleep 2; done
  pkill -9 -f "$SRV_PAT"; pkill -9 -f "[E]ngineCore"
  # wait for wrappers (py-spy / nsys) to finish writing
  for _ in $(seq 1 150); do pgrep -f "[p]y-spy record|[n]sys profile" >/dev/null || break; sleep 2; done
  sleep 5
}

scrape() { curl -s localhost:8000/metrics > "$R/$1.metrics.txt"; }

# bench NAME CONCURRENCY NUM_PROMPTS dataset-args...
bench() {
  local name=$1 c=$2 n=$3; shift 3
  scrape "$name.before"
  dcgmi dmon -e 203,1002,1003,1004,1005,155 -d 500 > "$R/$name.dcgm.txt" 2>&1 &
  local d=$!
  # shellcheck disable=SC2068
  vllm bench serve --backend openai --base-url http://localhost:8000 --endpoint /v1/completions \
    --model "$M" $@ --num-prompts "$n" --max-concurrency "$c" --ignore-eos \
    --percentile-metrics ttft,tpot,itl,e2el --metric-percentiles 50,90,99 \
    --save-result --result-dir "$R" --result-filename "$name.json" > "$R/$name.bench.log" 2>&1
  kill $d 2>/dev/null
  scrape "$name.after"
  log "bench $name: $(grep -E 'Median TTFT|P99 TTFT|Median TPOT|P99 TPOT|Output token throughput' "$R/$name.bench.log" | tr -s ' ' | tr '\n' ';')"
}

# capture_torch NAME: bench in background, profile a window mid-run
capture_window() {
  local name=$1 delay=$2 window=$3; shift 3
  bench "$name" "$@" &
  local b=$!
  sleep "$delay"
  log "profile window open ($name)"
  curl -s -X POST localhost:8000/start_profile >/dev/null
  sleep "$window"
  curl -s -X POST localhost:8000/stop_profile >/dev/null
  log "profile window closed ($name)"
  wait $b
}

torch_cfg() {
  echo "{\"profiler\":\"torch\",\"torch_profiler_dir\":\"$HOME/profiles/$1\",\"torch_profiler_with_stack\":false,\"active_iterations\":200}"
}

log "===== run start ====="
nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader >> "$LOG"
vllm --version >> "$LOG" 2>&1

# ---- E1: baseline concurrency sweep + DCGM + prefix workload + preemption baseline
start_server base "" -- || exit 1
bench warmup 8 32 $RAND_1K
for c in 1 8 32 64; do
  n=$(( c == 1 ? 20 : c * 6 ))
  bench "base_c$c" "$c" "$n" $RAND_1K
done
bench prefix_on 16 200 $PREFIX
bench kv_full_s256 64 96 $RAND_PRE
stop_server

# ---- E7: prefix cache off (case 1 physics)
start_server noprefix "" -- --no-enable-prefix-caching || exit 1
bench warmup_np 8 16 $RAND_1K
bench prefix_off 16 200 $PREFIX
stop_server

# ---- E2: tracing overhead
pkill -f "[j]aeger$"; sleep 2
nohup "$HOME/bin/jaeger" > "$R/jaeger.log" 2>&1 &
sleep 5
OTEL_SERVICE_NAME=vllm start_server otel "env OTEL_SERVICE_NAME=vllm" -- --otlp-traces-endpoint http://localhost:4317 || exit 1
bench warmup_otel 8 32 $RAND_1K
bench otel_c32 32 192 $RAND_1K
sleep 10
curl -s "localhost:16686/api/v3/traces?query.service_name=vllm&query.start_time_min=$(date -u -d '-30 min' +%FT%TZ)&query.start_time_max=$(date -u +%FT%TZ)&query.search_depth=1000" > "$R/traces_otel.json"
stop_server
start_server oteldetail "env OTEL_SERVICE_NAME=vllm" -- --otlp-traces-endpoint http://localhost:4317 --collect-detailed-traces all || exit 1
bench warmup_od 8 32 $RAND_1K
bench oteldetail_c32 32 192 $RAND_1K
stop_server

# ---- E3: torch profiler, async scheduling on / off / eager (case 2)
for variant in async noasync eager; do
  case $variant in
    async)   extra="--async-scheduling" ;;
    noasync) extra="--no-async-scheduling" ;;
    eager)   extra="--no-async-scheduling --enforce-eager" ;;
  esac
  # shellcheck disable=SC2086
  start_server "torch_$variant" "" -- $extra --profiler-config "$(torch_cfg "$variant")" || continue
  bench "warmup_$variant" 8 32 $RAND_1K
  bench "sched_${variant}_c32" 32 192 $RAND_1K
  capture_window "torchcap_$variant" 15 6 32 128 $RAND_1K
  sleep 20
  stop_server
done

# ---- E4: py-spy CPU profile of API server + EngineCore
start_server pyspy "py-spy record --subprocesses --nonblocking --rate 50 --format raw -o $R/pyspy_c32.txt --" -- || true
bench warmup_ps 8 32 $RAND_1K
bench pyspy_c32 32 192 $RAND_1K
stop_server

# ---- E5: Nsight Systems, window controlled by cudaProfilerStart/Stop
start_server nsys "nsys profile -t cuda,nvtx --capture-range=cudaProfilerApi --capture-range-end=stop -o $R/nsys_c32 --force-overwrite true" -- \
  --enable-layerwise-nvtx-tracing --profiler-config '{"profiler":"cuda"}' || true
bench warmup_ns 8 32 $RAND_1K
capture_window nsyscap 15 5 32 128 $RAND_1K
sleep 30
stop_server
if [ -f "$R/nsys_c32.nsys-rep" ]; then
  nsys stats -r cuda_gpu_kern_sum,nvtx_sum,cuda_api_sum --format csv -o "$R/nsys_c32" "$R/nsys_c32.nsys-rep" >> "$LOG" 2>&1
fi

# ---- E6: preemption under KV pressure (case 3)
start_server kvsmall64 "" -- --num-gpu-blocks-override 1024 --max-num-seqs 64 || exit 1
bench kv_small_s64 64 96 $RAND_PRE
stop_server
start_server kvsmall16 "" -- --num-gpu-blocks-override 1024 --max-num-seqs 16 || exit 1
bench kv_small_s16 64 96 $RAND_PRE
stop_server

log "===== run done ====="
touch "$R/DONE"
