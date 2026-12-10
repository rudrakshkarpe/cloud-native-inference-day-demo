# Case 2: GPU idle gaps from scheduler stalls

**The GPU was idle 7.5% of the time, in hundreds of short gaps, while DCGM still reported 95%+ utilization.**

![Case 2 timeline](../../charts/case2-kernel-timeline-light.svg#gh-light-mode-only)
![Case 2 timeline](../../charts/case2-kernel-timeline-dark.svg#gh-dark-mode-only)

## Symptom

Decode is slower than the hardware should allow (TPOT a few ms higher than expected), throughput a few percent lower,
and nothing in the metrics points at a cause. GPU util is 95 to 100%.

## Why gaps happen

Every engine step has a CPU part (schedule the batch, prepare inputs, launch kernels, read back sampled tokens)
and a GPU part (the forward pass). If the CPU part for step N+1 only starts after the GPU finishes step N,
the GPU waits. Async scheduling overlaps the two. CUDA graphs cut the CPU part by launching a whole decode step in one call.

## Setup

Concurrency 32, default workload (1024 in, 256 out). Three servers, one change each:

| Variant | Flags |
|---|---|
| async | `--async-scheduling` (matches the default behaviour of vLLM 0.32 in our runs) |
| sync | `--no-async-scheduling` |
| sync, no CUDA graphs | `--no-async-scheduling --enforce-eager` |

Each server ran an unprofiled benchmark for TPOT and throughput, then a second benchmark with a 6 second
PyTorch profiler window in the middle.

## Profile

![Case 2 busy](../../charts/case2-gpu-busy-light.svg#gh-light-mode-only)
![Case 2 busy](../../charts/case2-gpu-busy-dark.svg#gh-dark-mode-only)

| | async | sync | sync, no graphs |
|---|---|---|---|
| GPU busy (merged kernel intervals) | 99.8% | 92.5% | 91.6% |
| Idle time in 6 s | 15 ms | 453 ms | 505 ms |
| Gaps ≥ 100 µs | 2 | 543 | 728 |
| Longest gap | 0.5 ms | 2.8 ms | 12.8 ms |
| CUDA runtime calls | 14,862 | 12,710 | 118,407 |
| DCGM GPU util (unprofiled run) | 100% | 95.6% | 94.8% |

The kernel mix is identical across the three (86% GEMM, 12% attention), so the GPU work did not change.
Only the time between kernels did. Without CUDA graphs, the CPU makes 8x more launch calls.

## Result

| | async | sync | sync, no graphs |
|---|---|---|---|
| TPOT p50 | 33.7 ms | 35.7 ms | 36.8 ms |
| TPOT p99 | 35.4 ms | 36.9 ms | 37.9 ms |
| Output throughput | 925 tok/s | 891 tok/s | 862 tok/s |

Async scheduling is worth 6% TPOT and 4% throughput here. With CUDA graphs off on top, the cost reaches 9% TPOT and 7% throughput.

## Something we did not expect

Median TTFT was *lower* with sync scheduling (338 ms) than with async (507 ms), with p99 about the same.
We have not explained this yet. A plausible cause is that async scheduling commits the next step's batch before
new requests are admitted, which delays a new request's first prefill by one step. This needs a trace with step-level spans to confirm.
It is a good example of a fix that improves one number and moves another.

## Reproduce

Profiles: `profiles/torch/{async,noasync,eager}-engine.pt.trace.json.gz` (open in [ui.perfetto.dev](https://ui.perfetto.dev)).
Busy and gap numbers come from [scripts/analyze.py](../../scripts/analyze.py), which merges overlapping kernel intervals
before measuring gaps.
