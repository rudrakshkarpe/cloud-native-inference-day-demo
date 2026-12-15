# Talk outline

**Dissecting an Inference Request: From Cloud-Native Infrastructure to GPU Execution**
Cloud Native Inference Day, New Delhi. About 40 minutes.

| # | Section | Time | Repo material |
|---|---|---|---|
| 1 | The mystery: one request is slow, dashboards are green | 3 min | [DCGM chart](../charts/), [request anatomy](request-anatomy.md) |
| 2 | Anatomy of an inference request: TTFT vs TPOT | 5 min | [request-anatomy.md](request-anatomy.md) |
| 3 | Level 1, tracing: find the slow stage | 8 min | [Layer 3](profiling-approach.md#layer-3-request-tracing-opentelemetry), [observability stack](../observability/) |
| 4 | Level 2, profiling: explain the slow stage | 10 min | Layers 5 to 7 in [profiling-approach.md](profiling-approach.md) |
| 5 | Three case studies with before and after | 8 min | [case-studies/](case-studies/) |
| 6 | Playbook and pitfalls | 3 min | [playbook.md](playbook.md), [pitfalls.md](pitfalls.md) |
| 7 | Takeaways and call to action | 3 min | [Where to contribute](#where-to-contribute) |

## Three audiences

- **Beginners:** sections 1, 2 and the playbook summary. Leave with the request lifecycle and "tracing finds, profiling explains".
- **Practitioners:** sections 3, 4, 5. Concrete spans, attributes, capture triggers, and fixes with numbers.
- **Community:** section 7. The gaps we found are invitations to contribute.

## Two tracks

| Track | Hardware | Covers |
|---|---|---|
| A: simulator | Laptop, kind cluster, [llm-d-inference-sim](https://github.com/llm-d/llm-d-inference-sim) | Gateway, EPP routing, prefix-aware scheduling, dashboards. Anyone can run it. |
| B: real GPU | 1x NVIDIA L40S | Engine internals: kernels, scheduler gaps, preemption. Results in [results/](../results/). |

## Where to contribute

Gaps we hit while building this demo:

1. **Standard span attributes for inference.** vLLM 0.32 emits one `llm_request` span with stage timings as attributes.
   There are no child spans per stage and no prefix-cache-hit attribute. OpenTelemetry GenAI semantic conventions are the place to standardize these.
2. **Trace ID in profiler windows.** There is no built-in way to tie a slow trace to the torch profiler or Nsight window that covered it.
3. **OTel spans in llm-d-inference-sim.** The simulator mirrors vLLM metrics but emits no spans, so traces stop at the model server in Track A.
4. **A shared dashboard set** for llm-d and vLLM, covering the request path from gateway to GPU.

## 15-minute lightning version

Sections 2 and 3, plus case study 1.
