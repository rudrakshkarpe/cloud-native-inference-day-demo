# Case 3: tail latency from preemption under KV pressure

**71 preemptions left median decode speed looking fine and nearly doubled p99 TPOT.**

![Case 3](../../charts/case3-preemption-light.svg#gh-light-mode-only)
![Case 3](../../charts/case3-preemption-dark.svg#gh-dark-mode-only)

## Symptom

Some streams stutter: tokens arrive at a normal rate, then pause, then continue. Median TPOT is fine.
p99 TPOT and p99 end-to-end latency are bad.

## Why it happens

Every running request holds KV cache blocks, and needs more as it generates. When the cache is full, the scheduler
preempts a running request: it frees that request's blocks and puts it back in the queue. When it resumes, its KV cache
is recomputed from scratch. The request pays for prefill twice and its stream pauses in the middle.

## Setup

- Workload: 96 requests, 512 input and 512 output tokens, concurrency 64.
- KV cache forced small with `--num-gpu-blocks-override 1024` (1024 blocks × 16 tokens = 16,384 tokens, room for about 16 full requests).

| Run | KV cache | `--max-num-seqs` |
|---|---|---|
| `kv_full_s256` | default (~0.90 of GPU memory) | 256 (default) |
| `kv_small_s64` | 1024 blocks | 64 |
| `kv_small_s16` | 1024 blocks | 16 |

## Trace and metrics

`vllm:num_preemptions_total` went up by 71 in `kv_small_s64`, and stayed at 0 in the full-KV run.
These runs were not traced. In a trace, you would expect a preempted request's decode time to sit well above
its token count × median TPOT, because the pause and the recompute fall inside the decode stage.
vLLM 0.32 spans have no preemption attribute, so today you have to infer it; adding one would make this a one-click diagnosis.

## Result

| | Full KV | Small KV, 64 running | Small KV, 16 running |
|---|---|---|---|
| Preemptions | 0 | **71** | **1** |
| TPOT p50 | 32.6 ms | 27.0 ms | 22.6 ms |
| TPOT p99 | 33.2 ms | **51.8 ms** | 23.0 ms |
| TTFT p50 | 0.8 s | 23.2 s | 29.9 s |
| E2E p99 | 18.8 s | 50.3 s | 47.5 s |
| Output throughput | 1,536 tok/s | 727 tok/s | 693 tok/s |

## Reading it

- **Preemption shows up in the tail, not the median.** p99/p50 TPOT went from 1.02 to 1.92.
  A dashboard that plots median TPOT would show the small-KV server as *faster* than the healthy one.
- **Capping running requests removes the stutter, but it is not free.** At 16 running requests, TPOT is smooth again
  (p99/p50 = 1.02) and preemptions drop to 1, but requests wait longer to start: TTFT p50 rose from 23 s to 30 s.
  The pain moved from the stream to the queue.
- **The real fix is capacity:** more KV cache (memory, quantized KV, a smaller model), or an admission and routing layer
  that sends requests to pods with free KV blocks. The llm-d EPP can score pods on `vllm:kv_cache_usage_perc` for exactly this.

## Reproduce

```bash
vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 8192 --num-gpu-blocks-override 1024 --max-num-seqs 64
vllm bench serve ... --dataset-name random --random-input-len 512 --random-output-len 512 \
  --num-prompts 96 --max-concurrency 64 --ignore-eos
```
Raw data: `bench/kv_*.json`, `metrics/kv_*.metrics.txt`, `dcgm/kv_*.dcgm.txt`.
