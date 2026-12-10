# Playbook: which tool for which question

```mermaid
flowchart TD
    A[A user says it is slow] --> B{TTFT or TPOT?<br/>client timings, Grafana}
    B -- "TTFT" --> C{Queue time high?<br/>trace: time_in_queue<br/>metric: num_requests_waiting}
    C -- yes --> C1[Capacity or routing.<br/>Check EPP spans: which pod, cache affinity, load]
    C -- no --> D{Prefill slow?<br/>trace: time_in_model_prefill}
    D -- yes --> D1[Cache miss or long prompt.<br/>Check prefix hit rate. Case 1]
    B -- "TPOT" --> E{p99 high, p50 normal?}
    E -- yes --> E1[Preemption.<br/>num_preemptions_total, kv_cache_usage_perc. Case 3]
    E -- no --> F{GPU idle between kernels?<br/>torch profiler, Perfetto}
    F -- yes --> F1[CPU-bound scheduling.<br/>async scheduling, CUDA graphs, py-spy. Case 2]
    F -- no --> G[GPU-bound.<br/>Kernel mix, batch size, quantization, a bigger GPU]
```

| You want to know | Use | Cost |
|---|---|---|
| Is it slow, and for whom? | client timings, gateway access logs, Grafana TTFT and TPOT p99 | free |
| Which stage, on average? | vLLM Prometheus metrics | free |
| Which stage, for this request? | OTel trace, `gen_ai.latency.*` attributes | ~0.2% |
| Which pod, and why? | EPP spans, `llm_d.epp.*` attributes | low |
| Is the GPU doing real work? | DCGM SM active and tensor active, not GPU util | free |
| What is the CPU doing? | py-spy or Pyroscope | ~0.3% |
| Where are the GPU gaps? | PyTorch profiler, short window, Perfetto | high while open |
| What was in each engine step? | Nsight Systems with vLLM NVTX ranges | high while open |

Rule of thumb: keep the free and cheap layers on all the time. Open the expensive ones for seconds, on purpose,
when a trace has told you where to look.
