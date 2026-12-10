# Anatomy of an inference request

Every number in this repo maps to one stage of this path. Learn the path first; the tools come after.

One request, end to end. Timings are a typical request from our OTel traces
(Qwen2.5-7B on L40S, concurrency 32, 1,024 prompt tokens, 256 output tokens).

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as Gateway (Envoy)
    participant E as EPP (llm-d router)
    participant A as vLLM API server
    participant S as EngineCore scheduler
    participant K as KV cache manager
    participant W as GPU worker

    C->>G: POST /v1/completions (stream)
    G->>E: ext-proc: which pod?
    Note over E: admission queue<br/>filters, scorers (prefix affinity,<br/>KV usage, queue depth), picker
    E-->>G: target pod
    G->>A: forward request
    A->>A: tokenize 1,024 tokens
    A->>S: add request (ZMQ)
    Note over S: waiting queue<br/>typical 0 ms, slowest 1.8 s
    S->>K: allocate blocks, look up prefix cache
    K-->>S: cached blocks + free blocks
    rect rgba(37, 125, 224, 0.12)
        Note over S,W: PREFILL 346 ms (chunked, shares steps with other requests' decodes)
        S->>W: step: prefill chunk + running decodes
        W-->>S: KV cache written, first token sampled
    end
    S-->>A: token 1
    A-->>C: first token (TTFT 514 ms)
    rect rgba(0, 184, 148, 0.12)
        Note over S,W: DECODE 8.6 s = 255 steps x ~34 ms (TPOT), batched with ~31 other requests
        loop every step
            S->>K: need a new block?
            alt KV cache full
                K-->>S: no free block
                S->>S: preempt a request, free its blocks (recomputed later)
            end
            S->>W: step: one token for every running request
            W-->>S: sampled tokens
            S-->>A: new token
            A-->>C: SSE chunk
        end
    end
    A-->>C: [DONE] (E2E 9.1 s)
    S->>K: free blocks (kept in prefix cache until evicted)
    K--)E: KV events (ZMQ) update the block index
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
