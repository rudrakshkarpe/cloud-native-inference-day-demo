# Pitfalls we hit

## Your benchmark can hit the prefix cache

`vllm bench serve --dataset-name random` uses a fixed seed, so two runs with the same input length send the same
prompts. A server that already served run A answers run B partly from the prefix cache.

In our concurrency sweep this gave hit rates of 98% (concurrency 1), 65%, 25% and 50%. Median TTFT at concurrency 64
(308 ms) came out *lower* than at concurrency 32 (523 ms), because more of the concurrency 64 prompts were cached.

**Fix:** restart the server between runs you compare, or pass a different `--seed` per run, and always record
`vllm:prefix_cache_hits_total` and `vllm:prefix_cache_queries_total` before and after. All case study comparisons in
this repo use fresh servers with identical warmups (16% hit rate each).

## "GPU utilization" is not utilization

DCGM field 203 is the share of time at least one kernel was running. It read 99 to 100% in every run, including
concurrency 1 where tensor cores were active 0.1% of the time. Use SM active (1002) and tensor active (1004).

## The torch profiler changes what it measures

With the profiler window open, TPOT p99 went from 35 ms to 69 ms (async), and to 232 ms without CUDA graphs.
Take headline numbers from unprofiled runs; use the profile only for its shape (kernel mix, gaps).

## NVTX ranges are CPU time

vLLM's `execute_context_..._generation_...` NVTX ranges wrap the host-side step. With CUDA graphs, a 32-request
decode step's range lasted 1.1 ms while its kernels ran much longer. Read GPU time from the CUDA rows of the timeline.

## Batching makes per-request attribution fuzzy

One engine step serves many requests. A step with 2,000 prefill tokens slows every decode in it.
A per-request trace shows the slowdown but not its cause; the NVTX step names (or step-level spans, which vLLM does
not emit yet) show which neighbour caused it.

## Capture windows: too short or too long

A 6 s torch profiler window at concurrency 32 produced 4 to 17 MB compressed traces and about 90,000 kernels.
Much longer and Perfetto struggles; much shorter and you may miss a rare stall. Capture several short windows
triggered by slow traces instead of one long one.

## py-spy captured startup, not steady state

py-spy had to launch vLLM (the host had `ptrace_scope=1`, which blocks attaching). The capture spent most samples on
weight loading, `torch.compile` and CUDA graph capture. Rerun with a fixed recording window during load, or use a
continuous profiler (Pyroscope) and filter by time.

## Raw Nsight reports leak the host environment

`.nsys-rep` and its SQLite export store the capture host's environment variables, including the hostname and
`SSH_CONNECTION` (your client IP). Publish the CSV summaries from [scripts/extract-nsys.sh](../scripts/extract-nsys.sh) instead.
Torch traces also record the hostname; this repo replaces it with `gpu-host`.

## Async scheduling moved TTFT the other way

Async scheduling improved TPOT by 6% but median TTFT went from 338 ms (sync) to 507 ms (async). Every fix should be
checked against all four numbers (TTFT and TPOT, p50 and p99), not only the one it targets.
