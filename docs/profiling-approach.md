# Profiling approach, layer by layer

**Tracing finds the slow stage. Profiling explains it.**
Each layer below answers one question. Start at the top and go down only as far as you need.

```mermaid
flowchart TB
    L1["Layer 1 · Client<br/>vllm bench serve<br/><i>Is it slow? TTFT or TPOT?</i>"]
    L2["Layer 2 · Engine metrics<br/>Prometheus /metrics<br/><i>Which stage, on average?</i>"]
    L3["Layer 3 · Request traces<br/>OpenTelemetry → Jaeger<br/><i>Which stage, for this request?</i>"]
    L4["Layer 4 · GPU counters<br/>DCGM<br/><i>Is the GPU doing useful work?</i>"]
    L5["Layer 5 · CPU profile<br/>py-spy<br/><i>What is Python doing?</i>"]
    L6["Layer 6 · GPU kernels<br/>PyTorch profiler → Perfetto<br/><i>Which kernels, and where are the gaps?</i>"]
    L7["Layer 7 · GPU timeline<br/>Nsight Systems + NVTX<br/><i>What did each engine step contain?</i>"]
    L1 --> L2 --> L3 --> L4 --> L5 --> L6 --> L7
```

| Layer | Question | Tool | Cost when on | Always on? |
|---|---|---|---|---|
| 0. Gateway and EPP | Which pod, and why? | OTel spans with `llm_d.epp.*`, Go pprof | low | yes (Track A) |
| 1. Client | Is it slow, and is it TTFT or TPOT? | `vllm bench serve`, client SDK timings | none | yes |
| 2. Engine metrics | Which stage is slow on average? | Prometheus `/metrics` | none | yes |
| 3. Request traces | Which stage is slow for this request? | OTel → Jaeger or Tempo | −0.2% throughput | yes, with tail sampling |
| 4. GPU counters | Is "100% util" real work? | DCGM (`dcgmi`, dcgm-exporter) | none | yes |
| 5. CPU profile | Where does Python time go? | py-spy, Pyroscope | −0.3% at 50 Hz | yes, continuous |
| 6. GPU kernels | Which kernels run, and where is the GPU idle? | PyTorch profiler | TPOT p99 2x during capture | no, short windows |
| 7. GPU timeline | What did each step contain? | Nsight Systems, NVTX | high | no, short windows |

Numbers are from [results/l40s-qwen2.5-7b-2026-12-09](../results/l40s-qwen2.5-7b-2026-12-09/).

---

## Layer 0: gateway and EPP (Track A, simulator)

**Question:** which model server got the request, and why that one?

**Stack:** Envoy-based gateway (Istio or Envoy Gateway), llm-d router with the Endpoint Picker (EPP) from the
Gateway API Inference Extension, `llm-d-inference-sim` pods in place of GPUs.

**How:** the EPP emits OTel spans for scheduling, with attributes such as
`llm_d.epp.picker.candidate_endpoints`, `llm_d.epp.filter.sticky_endpoints`, `llm_d.epp.filter.affinity_threshold`
and `llm_d.epp.admission.queue_duration_ms`. Go pprof (or Pyroscope) profiles the EPP itself.

**Nuance:** the routing decision is where a prefix-cache hit is won or lost. Case 1 measures the cost of a miss on one
GPU; the simulator track shows which routing choice causes it.

---

## Layer 1: client

**Question:** is the request slow, and is it the first token (TTFT) or the stream (TPOT)?

**How:** `vllm bench serve` with `--percentile-metrics ttft,tpot,itl,e2el --metric-percentiles 50,90,99`.
In production, record the same four numbers in the client SDK or the gateway.

**What we saw:** from concurrency 1 to 64, median TPOT went from 20 to 33 ms, while p99 TTFT went from 33 ms to 4.5 s.

![Latency vs concurrency](../charts/latency-vs-concurrency-light.svg#gh-light-mode-only)
![Latency vs concurrency](../charts/latency-vs-concurrency-dark.svg#gh-dark-mode-only)

**Nuances:**
- TTFT includes queue time. A TTFT problem is often a capacity problem, not a prefill problem.
- `--ignore-eos` keeps output length fixed. Without it, requests that stop early make TPOT look better.

---

## Layer 2: engine metrics (Prometheus)

**Question:** which stage is slow, on average, across all requests?

**How:** scrape `:8000/metrics`. vLLM 0.32 exposes 379 `vllm:` series. The useful ones for this talk:

| Metric | Stage |
|---|---|
| `vllm:request_queue_time_seconds` | queue |
| `vllm:request_prefill_time_seconds` | prefill |
| `vllm:request_decode_time_seconds`, `vllm:inter_token_latency_seconds` | decode |
| `vllm:time_to_first_token_seconds`, `vllm:e2e_request_latency_seconds` | end to end |
| `vllm:prefix_cache_hits_total` / `vllm:prefix_cache_queries_total` | cache hit rate |
| `vllm:num_preemptions_total` | KV pressure |
| `vllm:num_requests_running`, `vllm:num_requests_waiting`, `vllm:kv_cache_usage_perc` | load |

**Nuances:**
- Metrics aggregate. They tell you the p99 moved, not which request moved it.
- Counters are cumulative since server start. Always difference a before and after scrape for a benchmark.
- The prefix-cache counters exposed the benchmark contamination described in [pitfalls.md](pitfalls.md).

---

## Layer 3: request tracing (OpenTelemetry)

**Question:** for this specific slow request, which stage took the time?

**How:**
```bash
~/bin/jaeger &                                  # OTLP gRPC :4317, UI :16686
OTEL_SERVICE_NAME=vllm vllm serve Qwen/Qwen2.5-7B-Instruct \
  --otlp-traces-endpoint http://localhost:4317 \
  --collect-detailed-traces all                 # optional, adds model and worker timing
```

**What vLLM 0.32 emits:** one `llm_request` span per request, with stage timings as attributes:
`gen_ai.latency.time_in_queue`, `time_in_model_prefill`, `time_in_model_decode`, `time_to_first_token`,
`e2e`, plus `gen_ai.usage.prompt_tokens` and `completion_tokens`. It also emits startup spans
(`Load weights`, `Warmup (GPU)`, `Allocate KV cache` and others), which is a free startup profile.

![Request waterfall](../charts/request-waterfall-light.svg#gh-light-mode-only)
![Request waterfall](../charts/request-waterfall-dark.svg#gh-dark-mode-only)

**What we saw:** the slowest TTFT (2.4 s) was 1.8 s of queue time. Prefill was a normal 430 ms.
Without the trace, that request looks like a prefill problem.

**Cost:** −0.2% throughput, no TPOT change (922 vs 925 tok/s). Detailed traces cost about the same.

**Nuances:**
- Stages are attributes, not child spans, so a trace UI shows one flat bar. You need to read the attributes.
- No prefix-cache attribute per request. You cannot tell from the span whether this request hit the cache.
- In production, use tail-based sampling in the OTel Collector: keep every slow or failed trace and 1% of the rest.
  See [observability/otel-collector.yaml](../observability/otel-collector.yaml).
- Spans show as `unknown_service:python` unless you set `OTEL_SERVICE_NAME`.

---

## Layer 4: GPU counters (DCGM)

**Question:** when the dashboard says the GPU is 100% utilized, is it doing useful work?

**How:** `dcgmi dmon -e 203,1002,1003,1004,1005,155 -d 500`, or dcgm-exporter into Prometheus.

![GPU util vs work](../charts/gpu-util-vs-work-light.svg#gh-light-mode-only)
![GPU util vs work](../charts/gpu-util-vs-work-dark.svg#gh-dark-mode-only)

**What we saw:** GPU util was 99 to 100% in every run. Tensor cores were active 0.1% of the time at concurrency 1
and 34% at concurrency 64. DRAM was 92% busy at concurrency 1: single-stream decode reads the full weights for every token.

**Nuances:**
- GPU util (field 203) only means a kernel was resident. A single tiny kernel counts as 100%.
- SM active and tensor active are profiling counters. On some clusters they need admin rights
  (`RmProfilingAdminOnly`). They were open on our host.

---

## Layer 5: CPU profile (py-spy)

**Question:** is Python (scheduling, tokenizing, detokenizing, serializing) slowing the engine down?

**How:**
```bash
py-spy record --subprocesses --nonblocking --rate 50 --format raw -o cpu.txt -- vllm serve ...
```
`--subprocesses` follows the API server into the EngineCore process. `--nonblocking` avoids pausing the target.

**Cost:** −0.3% throughput at 50 Hz.

**Nuances:**
- With `ptrace_scope=1`, py-spy cannot attach to a running process; it has to launch it. Our capture then spent most
  of its samples on startup. Record a fixed window during load instead (`py-spy record --pid ... --duration 30`
  where attaching is allowed), or run Pyroscope continuously and filter by time.
- py-spy sees Python only. Time inside CUDA calls shows as the Python line that made the call.

---

## Layer 6: GPU kernels (PyTorch profiler)

**Question:** which kernels take the GPU time, and where is the GPU idle?

**How:**
```bash
vllm serve ... --profiler-config '{"profiler":"torch","torch_profiler_dir":"/tmp/prof","torch_profiler_with_stack":false}'
curl -X POST localhost:8000/start_profile; sleep 6; curl -X POST localhost:8000/stop_profile
```
Open `rank0.*.pt.trace.json.gz` in [ui.perfetto.dev](https://ui.perfetto.dev).

![Kernel mix](../charts/kernel-mix-light.svg#gh-light-mode-only)
![Kernel mix](../charts/kernel-mix-dark.svg#gh-dark-mode-only)

**What we saw:** GEMMs are 86% of kernel time, attention 12%, everything else under 2%. With sync scheduling the GPU sat
idle 7.5% of the time in 543 gaps over 100 µs; async scheduling closed them (case 2).

**Cost:** high while open. TPOT p99 roughly doubled during a 6 second capture, and was 6x worse with CUDA graphs off.

**Nuances:**
- The profiler writes two files: the API server (`*.async_llm.*`, small) and the engine (`rank0.*`, the one you want).
- `with_stack: true` makes files much larger and slows capture. Leave it off for timelines.
- To compute GPU busy and gaps, merge overlapping kernel intervals first; kernels on different streams overlap.

---

## Layer 7: GPU timeline (Nsight Systems)

**Question:** what did each engine step contain, and how long did it take?

**How:**
```bash
nsys profile -t cuda,nvtx --capture-range=cudaProfilerApi --capture-range-end=stop -o run \
  vllm serve ... --profiler-config '{"profiler":"cuda"}' --enable-layerwise-nvtx-tracing
curl -X POST localhost:8000/start_profile; sleep 5; curl -X POST localhost:8000/stop_profile
```
With `"profiler":"cuda"`, the `/start_profile` endpoint calls `cudaProfilerStart`, so Nsight only records that window.
Then [scripts/extract-nsys.sh](../scripts/extract-nsys.sh) turns the report into CSVs.

![NVTX step composition](../charts/nvtx-step-composition-light.svg#gh-light-mode-only)
![NVTX step composition](../charts/nvtx-step-composition-dark.svg#gh-dark-mode-only)

**What we saw:** vLLM names each step range after its batch, for example `execute_context_3(2045)_generation_3(3)`:
3 prefill requests with 2,045 tokens plus 3 decodes. Decode-only steps with 32 requests took 1.1 ms on the CPU thread;
mixed steps with ~2,000 prefill tokens took 12 to 14 ms. `cudaEventSynchronize` was 98.5% of CUDA API time.

**Nuances:**
- NVTX ranges here measure CPU time. With CUDA graphs, a decode step's range ends long before its kernels finish.
  Use the GPU rows of the timeline for GPU time.
- Nsight is free but not open source. Everything in this talk works without it; layer 6 covers the same ground.
- `.nsys-rep` files embed the host environment, including hostname and SSH client address. Do not publish them raw.

---

## Joining the layers

The missing link is a shared ID. Today:
- Traces carry `gen_ai.request.id` (for example `cmpl-bench-b962b5bf-80-0`).
- Torch and Nsight captures carry timestamps and NVTX step names, but no request IDs.

So the join is by time window: find the slow span, note its start and end, then open the profile that covered that window.
A trigger that captures a short profile window when a slow span arrives, and tags the capture with the trace ID,
is one of the contribution ideas in [talk-outline.md](talk-outline.md#where-to-contribute).
