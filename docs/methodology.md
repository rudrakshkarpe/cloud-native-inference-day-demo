# Benchmark methodology

How the Track B numbers were produced, and the rules that keep them comparable.

## Principles

1. **One change per experiment.** Every experiment restarts vLLM with exactly one config difference
   from its reference (prefix caching, async scheduling, CUDA graphs, KV cache size, tracing).
2. **Fresh server, same warmup.** Each server gets a short warmup benchmark (8 concurrent, 16 to 32 requests)
   that is excluded from the results. Comparisons inside a case study share the same warmup, so they share
   the same prefix-cache state.
3. **Fixed output length.** `--ignore-eos` forces every request to generate exactly the requested tokens,
   so TPOT and E2E compare like with like.
4. **Percentiles, not averages.** Every run reports p50, p90 and p99 of TTFT, TPOT, ITL and E2E.
5. **Three views of every run.** The client view (`vllm bench serve` JSON), the engine view
   (Prometheus scrape before and after, then the difference) and the hardware view (DCGM every 500 ms).
6. **Profilers run separately from headline numbers.** The torch profiler slows the engine, so case 2 reports
   TPOT from an unprofiled run and kernel data from a separate profiled run on the same server.

## Workloads

| Name | Dataset | Input | Output | Used by |
|---|---|---|---|---|
| Default | `random` | 1024 | 256 | concurrency sweep, tracing, scheduling, profilers |
| Shared prefix | `prefix_repetition`, 4 prefixes | 2048 prefix + 128 suffix | 128 | case 1 |
| KV pressure | `random` | 512 | 512 | case 3 |

## Client command

```bash
vllm bench serve --backend openai --base-url http://localhost:8000 --endpoint /v1/completions \
  --model Qwen/Qwen2.5-7B-Instruct \
  --dataset-name random --random-input-len 1024 --random-output-len 256 \
  --num-prompts 192 --max-concurrency 32 --ignore-eos \
  --percentile-metrics ttft,tpot,itl,e2el --metric-percentiles 50,90,99 \
  --save-result --result-dir results --result-filename base_c32.json
```

Closed-loop load: `--max-concurrency` keeps N requests in flight with no request-rate limit.
That measures the engine at a given batch size. It does not model bursty open-loop traffic;
use `--request-rate` with a Poisson arrival process for that.

## Engine metrics

`GET /metrics` before and after each run. Counters and histogram `_sum` and `_count` are differenced, so
each run's numbers cover only its own requests even though the server is reused for warmup.

Metrics used: `vllm:prefix_cache_hits_total`, `vllm:prefix_cache_queries_total`, `vllm:num_preemptions_total`,
`vllm:request_queue_time_seconds`, `vllm:request_prefill_time_seconds`, `vllm:request_decode_time_seconds`,
`vllm:time_to_first_token_seconds`, `vllm:e2e_request_latency_seconds`.

## Hardware counters

```bash
dcgmi dmon -e 203,1002,1003,1004,1005,155 -d 500
```

| Field | Name | Meaning |
|---|---|---|
| 203 | GPUTL | Share of time at least one kernel was running. This is the classic "GPU util". |
| 1002 | SMACT | Share of time an SM had at least one warp resident, averaged over SMs |
| 1003 | SMOCC | Resident warps divided by the maximum, averaged over SMs |
| 1004 | TENSO | Share of cycles the tensor core pipe was active |
| 1005 | DRAMA | Share of cycles the memory interface was busy |
| 155 | POWER | Board power in watts |

Averages are over samples where GPUTL > 0, which excludes idle time between runs.

## What these numbers are not

- **Not a vLLM vs. other engine comparison.** One engine version, one model, one GPU.
- **Not production tuning.** Configs were chosen to make each effect visible, for example a KV cache
  shrunk to 1024 blocks to force preemption.
- **Not repeated runs.** Each configuration ran once. Differences under about 2% (for example tracing overhead)
  are within run-to-run noise; the case study effects are 4x to 10x larger than that.
