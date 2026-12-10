# Results: Qwen2.5-7B-Instruct on 1x NVIDIA L40S

Captured 2026-12-09 with [scripts/run_all.sh](../../scripts/run_all.sh). Total run time 36 minutes.
Every number below comes from the files in this folder; [summary.json](summary.json) is the machine-readable version
(regenerate with [scripts/analyze.py](../../scripts/analyze.py)).

| Item | Value |
|---|---|
| GPU | 1x NVIDIA L40S 46 GB, driver 570.211.01 (CUDA 12.8) |
| Engine | vLLM 0.32.0+cu129, PyTorch 2.13.0+cu129, V1 engine, bf16 |
| Model | Qwen/Qwen2.5-7B-Instruct, `--max-model-len 8192`, `--gpu-memory-utilization 0.90` |
| Client | `vllm bench serve`, `/v1/completions`, `--ignore-eos` |
| Default workload | random prompts, 1024 input tokens, 256 output tokens |

Full environment: [docs/environment.md](../../docs/environment.md). Method: [docs/methodology.md](../../docs/methodology.md).

## All runs

TTFT and TPOT in milliseconds. "Cache hit" is prefix-cache hits divided by queries during that run, from Prometheus.

| Run | What it tests | Conc. | Requests | Output tok/s | TTFT p50 | TTFT p99 | TPOT p50 | TPOT p99 | E2E p99 | Cache hit | Preemptions |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `base_c1` | concurrency sweep | 1 | 20 | 49 | 31 | 33 | 20.2 | 20.3 | 5.2 s | 98% | 0 |
| `base_c8` | concurrency sweep | 8 | 48 | 359 | 75 | 651 | 21.3 | 23.4 | 6.3 s | 65% | 0 |
| `base_c32` | concurrency sweep | 32 | 192 | 936 | 523 | 1,522 | 34.0 | 35.9 | 10.2 s | 25% | 0 |
| `base_c64` | concurrency sweep | 64 | 384 | 1,549 | 308 | 4,472 | 33.4 | 49.6 | 16.7 s | 50% | 0 |
| `prefix_on` | case 1 | 16 | 200 | 647 | 158 | 845 | 22.4 | 23.3 | 3.7 s | 92% | 0 |
| `prefix_off` | case 1 | 16 | 200 | 357 | 688 | 2,489 | 38.9 | 41.8 | 7.3 s | 0% | 0 |
| `sched_async_c32` | case 2, tracing off reference | 32 | 192 | 925 | 507 | 2,420 | 33.7 | 35.4 | 11.0 s | 16% | 0 |
| `sched_noasync_c32` | case 2 | 32 | 192 | 891 | 338 | 2,262 | 35.7 | 36.9 | 11.4 s | 16% | 0 |
| `sched_eager_c32` | case 2 | 32 | 192 | 862 | 343 | 2,445 | 36.8 | 37.9 | 11.8 s | 16% | 0 |
| `otel_c32` | tracing on | 32 | 192 | 922 | 509 | 2,289 | 33.8 | 35.5 | 10.9 s | 16% | 0 |
| `oteldetail_c32` | tracing + detailed traces | 32 | 192 | 922 | 513 | 2,437 | 33.9 | 35.5 | 11.1 s | 16% | 0 |
| `pyspy_c32` | py-spy attached | 32 | 192 | 922 | 511 | 2,274 | 33.8 | 35.5 | 10.9 s | 16% | 0 |
| `kv_full_s256` | case 3 baseline | 64 | 96 | 1,536 | 805 | 2,695 | 32.6 | 33.2 | 18.8 s | 2% | 0 |
| `kv_small_s64` | case 3 | 64 | 96 | 727 | 23,225 | 31,932 | 27.0 | 51.8 | 50.3 s | 0% | 71 |
| `kv_small_s16` | case 3 fix | 64 | 96 | 693 | 29,882 | 35,956 | 22.6 | 23.0 | 47.5 s | 0% | 1 |

Case 3 uses 512 input and 512 output tokens. Case 1 uses 4 shared 2048-token prefixes with 128-token suffixes and 128 output tokens.

> **Read the baseline sweep with care.** The random dataset uses a fixed seed, so later runs repeat prompts that
> earlier runs already cached. That is why `base_c1` shows a 98% hit rate and why median TTFT at concurrency 64
> is lower than at 32. All comparisons inside a case study use fresh servers with the same warmup, so their hit rates
> match (16% for every concurrency 32 comparison). See [docs/pitfalls.md](../../docs/pitfalls.md).

## Observability overhead

Same server config and cache state (16% hit rate), concurrency 32, 192 requests.

| Setup | Output tok/s | vs. off | TPOT p50 | TTFT p50 |
|---|---|---|---|---|
| Tracing off (`sched_async_c32`) | 925 | | 33.7 ms | 507 ms |
| OTel tracing on (`otel_c32`) | 922 | −0.2% | 33.8 ms | 509 ms |
| OTel + `--collect-detailed-traces all` | 922 | −0.3% | 33.9 ms | 513 ms |
| py-spy at 50 Hz, `--nonblocking` | 922 | −0.3% | 33.8 ms | 511 ms |
| PyTorch profiler window open (`torchcap_*`) | see note | | TPOT p99 up to 68 ms | |

Tracing and sampling CPU profilers are cheap enough to leave on. The torch profiler is not:
during a 6 second capture window, TPOT p99 jumped from 35 ms to 69 ms (async), and to 232 ms with CUDA graphs off.
Capture short windows on demand.

## GPU counters (DCGM)

![GPU util vs work](../../charts/gpu-util-vs-work-light.svg#gh-light-mode-only)
![GPU util vs work](../../charts/gpu-util-vs-work-dark.svg#gh-dark-mode-only)

| Run | GPU util | SM active | SM occupancy | Tensor active | DRAM active | Power |
|---|---|---|---|---|---|---|
| `base_c1` | 99.9% | 92.7% | 22.3% | 0.1% | 91.7% | 310 W |
| `base_c8` | 99.9% | 92.8% | 7.6% | 5.9% | 89.2% | 308 W |
| `base_c32` | 99.4% | 86.6% | 13.2% | 28.8% | 71.5% | 341 W |
| `base_c64` | 100% | 89.3% | 14.6% | 33.8% | 69.6% | 346 W |

At concurrency 1 the GPU is "100% utilized" while tensor cores do almost nothing and DRAM is 92% busy:
single-stream decode is memory-bandwidth bound. Batching moves work from memory reads to tensor math.

## Request trace (OpenTelemetry)

![Request waterfall](../../charts/request-waterfall-light.svg#gh-light-mode-only)
![Request waterfall](../../charts/request-waterfall-dark.svg#gh-dark-mode-only)

224 `llm_request` spans from the `otel_c32` run ([traces/traces_otel.json](traces/traces_otel.json), Jaeger v3 OTLP JSON).

| Span attribute (seconds) | p50 | p90 | p99 |
|---|---|---|---|
| `gen_ai.latency.time_in_queue` | 0.000 | 0.308 | 1.801 |
| `gen_ai.latency.time_in_model_prefill` | 0.334 | 0.504 | 0.518 |
| `gen_ai.latency.time_to_first_token` | 0.496 | 0.801 | 2.272 |
| `gen_ai.latency.time_in_model_decode` | 8.610 | 8.784 | 9.058 |
| `gen_ai.latency.e2e` | 9.127 | 9.385 | 10.886 |

The slow first tokens are queue time, not prefill: the slowest request waited 1.8 s in the queue and spent 430 ms in prefill.
The trace also contains vLLM's startup spans (download weights, load model, warmup), which is a free startup profile.

## GPU kernels (PyTorch profiler)

![Kernel mix](../../charts/kernel-mix-light.svg#gh-light-mode-only)
![Kernel mix](../../charts/kernel-mix-dark.svg#gh-dark-mode-only)

6 second windows at concurrency 32. Open the `*-engine.pt.trace.json.gz` files in [ui.perfetto.dev](https://ui.perfetto.dev).

| Variant | Kernels | CUDA runtime calls | GPU busy | Idle | Gaps ≥ 100 µs | Longest gap |
|---|---|---|---|---|---|---|
| async scheduling | 94,287 | 14,862 | 99.8% | 15 ms | 2 | 0.5 ms |
| sync scheduling | 87,602 | 12,710 | 92.5% | 453 ms | 543 | 2.8 ms |
| sync, no CUDA graphs | 84,431 | 118,407 | 91.6% | 505 ms | 728 | 12.8 ms |

Top kernels (async): `ampere_bf16_s1688gemm…128x128` 48.2%, `cutlass::Kernel2` (GEMM) 30.0%,
`flash::flash_fwd_splitkv_kernel` 11.3%, `ampere_bf16_s16816gemm…64x3` 6.4%.

## Engine steps (Nsight Systems)

![NVTX step composition](../../charts/nvtx-step-composition-light.svg#gh-light-mode-only)
![NVTX step composition](../../charts/nvtx-step-composition-dark.svg#gh-dark-mode-only)

vLLM names each engine step after its batch: `execute_context_<prefill reqs>(<prefill tokens>)_generation_<decode reqs>(<decode tokens>)`.
In a 5 second window: 89 decode-only steps with 32 requests (median 1.1 ms of CPU time each, because CUDA graph replay returns immediately),
and mixed steps of 1,000 to 2,000 prefill tokens taking 12 to 14 ms. `cudaEventSynchronize` is 98.5% of CUDA API time:
the CPU is waiting for the GPU, not the other way round.

Files: [profiles/nsys/](profiles/nsys/) (kernel, NVTX and CUDA API summaries, plus one row per step).
The raw `.nsys-rep` is not published because it embeds the capture host's environment.

## CPU (py-spy)

[profiles/pyspy/pyspy_c32.collapsed.txt](profiles/pyspy/pyspy_c32.collapsed.txt), collapsed stacks at 50 Hz.
Open in [speedscope.app](https://www.speedscope.app).

This capture is weak: 2,243 samples, mostly from server startup (weight loading, `torch.compile`, CUDA graph capture),
because py-spy launched the server and stopped before the steady-state window was well covered. Use it to show the tool,
not as a finding. A rerun that records only during the benchmark is on the [to-do list](../../docs/pitfalls.md#py-spy-captured-startup-not-steady-state).

## Case studies

- [Case 1: cold cache](../../docs/case-studies/01-cold-cache.md): TTFT p50 158 ms vs 688 ms
- [Case 2: GPU idle gaps](../../docs/case-studies/02-gpu-idle-gaps.md): GPU busy 99.8% vs 92.5%
- [Case 3: preemption under KV pressure](../../docs/case-studies/03-preemption.md): TPOT p99 33 ms vs 52 ms

## Folder layout

```
bench/      vllm bench serve JSON and console log per run
dcgm/       dcgmi dmon samples per run (fields 203,1002,1003,1004,1005,155 every 500 ms)
metrics/    Prometheus /metrics before and after each run
logs/       server logs and the run log
traces/     OTel spans exported from Jaeger
profiles/   torch/ (Perfetto), nsys/ (CSV), pyspy/ (collapsed stacks)
summary.json
```
