# Case 1: cold cache

**A cache miss made the first token 4.3x slower.**

![Case 1](../../charts/case1-prefix-cache-light.svg#gh-light-mode-only)
![Case 1](../../charts/case1-prefix-cache-dark.svg#gh-dark-mode-only)

## Symptom

Users with long shared system prompts (agents, RAG templates, chat with a fixed persona) see slow first tokens,
but only some of the time. GPU util is 100% either way.

## Setup

- Workload: `prefix_repetition` dataset, 4 distinct 2048-token prefixes, each request adds a 128-token suffix
  and generates 128 tokens. 200 requests at concurrency 16.
- Runs: `prefix_on` (default, prefix caching enabled) vs `prefix_off` (`--no-enable-prefix-caching`).

## Trace

The `llm_request` span splits TTFT into queue and prefill. With the cache off, prefill carries the full 2,176 tokens
on every request. Prometheus confirms it:

| | Cache on | Cache off |
|---|---|---|
| Prefix cache hit rate | 92% (401,360 of 435,210 tokens) | 0% |
| Total prefill time, 200 requests | 23.6 s | 99.6 s |
| Total queue time, 200 requests | 3.9 s | 14.9 s |

Prefill time went up 4.2x, and queue time went up with it: slower prefills hold batch slots longer, so everyone behind waits.

## Result

| | Cache on | Cache off | Change |
|---|---|---|---|
| TTFT p50 | 158 ms | 688 ms | 4.3x |
| TTFT p99 | 845 ms | 2,489 ms | 2.9x |
| TPOT p50 | 22.4 ms | 38.9 ms | 1.7x |
| Output throughput | 647 tok/s | 357 tok/s | −45% |

TPOT got worse too. Uncached prefills are big chunks of work that share engine steps with running decodes
(chunked prefill), so every decode in those steps waits longer.

## Why this matters in a cluster

On one GPU, the only way to miss is to turn the cache off. In a cluster, you miss whenever the router sends a request
to a pod that has not seen its prefix. That is the job of the llm-d EPP's prefix-cache-aware scorer. The simulator track
(Track A) shows the routing side: same workload, random routing vs prefix-aware routing, with the EPP's
`llm_d.epp.filter.sticky_endpoints` span attribute showing which pods had the prefix.

## Reproduce

```bash
vllm bench serve ... --dataset-name prefix_repetition \
  --prefix-repetition-prefix-len 2048 --prefix-repetition-suffix-len 128 \
  --prefix-repetition-num-prefixes 4 --prefix-repetition-output-len 128 \
  --num-prompts 200 --max-concurrency 16 --ignore-eos
```
Raw data: `bench/prefix_on.json`, `bench/prefix_off.json`, `metrics/prefix_*.metrics.txt`.
