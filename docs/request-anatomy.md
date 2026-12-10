# Anatomy of an inference request

Every number in this repo maps to one stage of this path. Learn the path first; the tools come after.

```mermaid
flowchart LR
    C[Client] --> G[Gateway<br/>Envoy / Istio]
    G --> E[EPP<br/>endpoint picker]
    E --> Q[Engine queue<br/>waiting requests]
    Q --> P[Prefill<br/>process the prompt]
    P --> D[Decode<br/>one token per step]
    D --> S[Stream<br/>tokens back]
    S --> C
```

| Stage | What happens | Owner | Typical tool |
|---|---|---|---|
| Gateway | TLS, auth, routing rules, rate limits | Envoy-based gateway (Istio, Envoy Gateway) | OTel spans from the proxy |
| EPP | Picks the model server pod: prefix-cache affinity, load, LoRA | llm-d router / Gateway API Inference Extension | OTel spans with `llm_d.epp.*` attributes, Go pprof |
| Queue | Request waits for a free batch slot or KV cache blocks | vLLM scheduler | `vllm:request_queue_time_seconds`, `gen_ai.latency.time_in_queue` |
| Prefill | All prompt tokens go through the model once; builds the KV cache | vLLM engine on GPU | `vllm:request_prefill_time_seconds`, torch profiler |
| Decode | One forward pass per output token, batched across requests | vLLM engine on GPU | `vllm:inter_token_latency_seconds`, torch profiler, Nsight |
| Stream | Detokenize and send each token over HTTP (SSE) | vLLM API server | py-spy (CPU) |

## The two latency numbers that matter

**TTFT (time to first token)** = gateway + EPP + queue + prefill.
The user is staring at an empty screen for this long.
Things that hurt it: long prompts, prefix-cache misses, a busy queue, a bad routing choice.

**TPOT (time per output token)** = time for one decode step, once the request is running.
This is the reading speed of the stream.
Things that hurt it: large batches, preemption, GPU idle gaps between steps, CPU overhead in the scheduler.

**E2E latency** = TTFT + TPOT × (output tokens − 1).

## Why one request can be slow while the dashboard is green

1. **Averages hide the tail.** In our L40S runs at concurrency 64, median TTFT was 308 ms while p99 was 4.5 s.
2. **"GPU utilization" means "a kernel was running", not "the GPU was busy doing useful work".**
   DCGM reported ~100% GPU util in every run, while tensor cores were active 0.1% of the time at concurrency 1.
3. **Batching mixes requests.** One slow prefill in a step delays every decode in the same step.
   You cannot fix that by looking at one request's metrics alone.

See [profiling-approach.md](profiling-approach.md) for how each layer was measured.
