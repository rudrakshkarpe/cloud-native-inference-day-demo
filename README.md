# Where Did My Token Go?

**Profiling one LLM inference request from gateway to GPU kernel.**
Demo repository for the talk at Cloud Native Inference Day, New Delhi.

When one request is slow and every dashboard is green, which tool tells you why?
This repo follows a request through every layer of the serving stack, measures each layer on a real GPU,
and shows the tool that answers the question at each step.

> **Tracing finds the slow stage. Profiling explains it.**

## Architecture

### 1. The request path

Read top to bottom. Thick arrows carry the request; dotted arrows are the feedback the router uses to pick a pod.

```mermaid
flowchart TB
    U(["Client · POST /v1/completions · stream=true"])

    subgraph GW["① Gateway · Envoy (Istio or Envoy Gateway)"]
        direction LR
        LIS["Listener<br/>TLS · auth · rate limits"] --> HR["HTTPRoute<br/>→ InferencePool"]
    end

    subgraph EPP["② llm-d router · Endpoint Picker (Envoy ext-proc)"]
        direction LR
        ADM["Admission<br/>flow-control queue"] --> FIL["Filters<br/>model · LoRA · health"] --> SCO["Scorers<br/>prefix-cache affinity<br/>KV usage · queue depth"] --> PICK["Picker<br/>→ target pod"]
        IDX[("KV block index<br/>which pod holds<br/>which prefix")]
        IDX -.-> SCO
    end

    subgraph POD["vLLM pod · 1 of N in the InferencePool"]
        direction TB
        API["③ API server process<br/>tokenize prompt · detokenize · SSE stream"]

        subgraph CORE["④ EngineCore process"]
            direction LR
            WQ["Waiting queue"] --> SCH["Scheduler<br/>builds one batch per step<br/>chunked prefill · preemption"]
            SCH <--> KVM["KV cache manager<br/>16-token blocks · prefix cache<br/>evicts least recently freed"]
        end

        subgraph GPU["⑤ GPU worker · NVIDIA L40S · Qwen2.5-7B bf16"]
            direction LR
            PF["Prefill<br/>all prompt tokens at once<br/>writes the KV cache"] --> DC["Decode<br/>one token per running request<br/>per step · CUDA graph replay"]
            DC --> SMP["Sampler<br/>next token"]
        end

        API -- "add request (ZMQ)" --> WQ
        SCH -- "batch for this step" --> PF
        SMP -- "new tokens" --> API
    end

    OUT(["Client receives tokens<br/>TTFT = queue + prefill · TPOT = one decode step"])

    U ==> LIS
    HR == "ext-proc: which pod?" ==> ADM
    PICK == "route to chosen pod" ==> API
    API ==> OUT

    KVM -. "KV events: blocks stored / evicted (ZMQ)" .-> IDX
    API -. "/metrics: waiting requests, KV usage" .-> SCO

    classDef hot stroke:#f47230,stroke-width:2px
    classDef gpu stroke:#00b894,stroke-width:2px
    class SCO,PICK,SCH,KVM hot
    class PF,DC,SMP gpu
```

Orange: where scheduling decisions are made. Green: GPU work.

| # | Component | Where latency hides | Signal |
|---|---|---|---|
| ① | Gateway | TLS, auth, retries | Envoy access logs and spans |
| ② | EPP | Admission queue; a routing choice that misses the prefix cache (case 1) | `llm_d.epp.*` span attributes, Go pprof |
| ③ | API server | Tokenizing long prompts, detokenizing and streaming | py-spy |
| ④ | EngineCore | Queue time, preemption when KV blocks run out (case 3), CPU work between steps (case 2) | `gen_ai.latency.*` span attributes, `vllm:*` metrics, NVTX step names |
| ⑤ | GPU worker | Prefill chunks sharing steps with decodes; idle gaps between kernels | DCGM, PyTorch profiler, Nsight Systems |

### 2. Where each signal comes from

Always-on signals feed the dashboards. Profilers attach for a few seconds when a trace says where to look.

```mermaid
flowchart LR
    subgraph PROF["On demand · seconds"]
        direction TB
        PYS["py-spy<br/>Python stacks · ~0.3% cost"]
        TOR["PyTorch profiler<br/>kernels + gaps → Perfetto<br/>TPOT p99 2x while open"]
        NSY["Nsight Systems<br/>CUDA API · NVTX step names"]
    end

    subgraph STACK["Serving stack"]
        direction TB
        S1["① Gateway"]
        S2["② EPP"]
        S3["③ API server"]
        S4["④ EngineCore"]
        S5["⑤ GPU worker"]
        S1 --> S2 --> S3 --> S4 --> S5
    end

    subgraph ON["Always on"]
        direction TB
        OTC["OTel Collector<br/>tail sampling: slow, errors, 1%"]
        JAE["Jaeger<br/>one trace per request"]
        PROM["Prometheus<br/>vllm:* · DCGM_FI_*"]
        DCGM["dcgm-exporter<br/>SM · tensor · DRAM active"]
        GRAF["Grafana<br/>request anatomy · GPU truth"]
        OTC --> JAE --> GRAF
        DCGM --> PROM --> GRAF
    end

    PYS -.-> S3
    PYS -.-> S4
    TOR -.-> S5
    NSY -.-> S4
    NSY -.-> S5

    S1 -. "spans" .-> OTC
    S2 -. "spans llm_d.epp.*" .-> OTC
    S3 -. "span llm_request<br/>gen_ai.latency.*" .-> OTC
    S3 -. "/metrics vllm:*" .-> PROM
    S5 -. "GPU counters" .-> DCGM

    classDef tel stroke:#257de0,stroke-width:2px
    class OTC,JAE,PROM,DCGM,GRAF,PYS,TOR,NSY tel
```

The request lifecycle with real timings from our traces is in [docs/request-anatomy.md](docs/request-anatomy.md).

## Headline results

Qwen2.5-7B-Instruct on 1x NVIDIA L40S, vLLM 0.32. Every number links back to raw data in
[results/l40s-qwen2.5-7b-2026-12-09](results/l40s-qwen2.5-7b-2026-12-09/).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/gpu-util-vs-work-dark.svg">
  <img alt="GPU util reads 100% while tensor cores are active 0.1% to 34% of the time" src="charts/gpu-util-vs-work-light.svg">
</picture>

| Finding | Before | After |
|---|---|---|
| **"GPU util" is not work.** DCGM GPU util vs tensor cores active, concurrency 1 | 100% util | 0.1% tensor active |
| **Case 1, cold cache:** TTFT p50 with prefix caching on vs off | 688 ms (miss) | 158 ms (hit), 4.3x faster |
| **Case 2, GPU idle gaps:** GPU busy, sync vs async scheduling | 92.5%, 543 gaps ≥ 100 µs | 99.8%, 2 gaps; TPOT −6% |
| **Case 3, preemption:** TPOT p99 with a small KV cache, 64 vs 16 running | 51.8 ms, 71 preemptions | 23.0 ms, 1 preemption |
| **Tracing cost:** throughput with OTel tracing on | 925 tok/s off | 922 tok/s on (−0.2%) |

<table>
<tr>
<td width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/case1-prefix-cache-dark.svg">
  <img alt="Case 1: prefix cache on vs off" src="charts/case1-prefix-cache-light.svg">
</picture>
</td>
<td width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/case3-preemption-dark.svg">
  <img alt="Case 3: preemption" src="charts/case3-preemption-light.svg">
</picture>
</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="charts/case2-kernel-timeline-dark.svg">
  <img alt="Case 2: kernel timeline with idle gaps under sync scheduling" src="charts/case2-kernel-timeline-light.svg">
</picture>

## The seven layers

| Layer | Question | Tool | What we found |
|---|---|---|---|
| 1. Client | TTFT or TPOT? | `vllm bench serve` | p99 TTFT grew 135x from concurrency 1 to 64; median TPOT grew 1.6x |
| 2. Engine metrics | Which stage, on average? | Prometheus | Exposed our own benchmark's cache contamination |
| 3. Traces | Which stage, for this request? | OpenTelemetry → Jaeger | Slowest TTFT was 1.8 s of queue, not prefill |
| 4. GPU counters | Is the GPU doing real work? | DCGM | 100% util at 0.1% tensor activity |
| 5. CPU | What is Python doing? | py-spy | Cheap (−0.3%); our capture caught startup, not steady state |
| 6. GPU kernels | Which kernels, where are the gaps? | PyTorch profiler → Perfetto | 86% GEMM, 12% attention; gaps vanish with async scheduling |
| 7. GPU timeline | What was in each step? | Nsight Systems + NVTX | Step time follows prefill tokens in the batch |

Full write-up: [docs/profiling-approach.md](docs/profiling-approach.md).

## Repository map

| Path | Contents |
|---|---|
| [docs/request-anatomy.md](docs/request-anatomy.md) | The request lifecycle, TTFT vs TPOT. Start here. |
| [docs/profiling-approach.md](docs/profiling-approach.md) | Each layer: question, tool, exact commands, what we saw, nuances |
| [docs/case-studies/](docs/case-studies/) | Cold cache, GPU idle gaps, preemption: symptom, trace, profile, fix, result |
| [docs/playbook.md](docs/playbook.md) | Decision tree: which tool for which question |
| [docs/pitfalls.md](docs/pitfalls.md) | Mistakes we made so you don't have to |
| [docs/methodology.md](docs/methodology.md) | Benchmark rules, workloads, DCGM fields |
| [docs/environment.md](docs/environment.md), [docs/troubleshooting.md](docs/troubleshooting.md) | The GPU host and every error we hit |
| [results/](results/) | Raw data: bench JSON, DCGM, Prometheus scrapes, OTel traces, torch / Nsight / py-spy profiles |
| [charts/](charts/) | Light and dark SVGs, generated by [scripts/make_charts.py](scripts/make_charts.py) |
| [observability/](observability/) | OTel Collector with tail sampling, Jaeger, Prometheus, Grafana dashboards (Docker Compose) |
| [sim/](sim/) | `llm-d-inference-sim` profile calibrated from the L40S results |
| [scripts/](scripts/) | Host setup, vLLM launcher, experiment runner, analysis |

## Reproduce

**On a GPU host** (no root needed; tested on 1x L40S, driver 570):

```bash
bash scripts/setup-gpu-host.sh                  # uv, vLLM 0.32, Jaeger, model weights
bash scripts/run_all.sh                         # ~36 min, writes ~/results and ~/profiles
python3 scripts/analyze.py ~/results ~/profiles ~/results/summary.json
uv run --with matplotlib python scripts/make_charts.py <results-dir> charts
```

**On a laptop** (no GPU): the observability stack plus the calibrated simulator.

```bash
cd observability && docker compose up -d
docker run -d -e POD_IP=127.0.0.1 -p 8000:8000 -v $PWD/../sim:/cfg \
  ghcr.io/llm-d/llm-d-inference-sim:v1.1.0 --config /cfg/qwen2.5-7b-l40s.yaml
# Grafana: http://localhost:3000   Jaeger: http://localhost:16686
```

## Stack

All open source except Nsight Systems (free, optional; everything works without it).

| Area | Components |
|---|---|
| Serving and routing | [vLLM](https://github.com/vllm-project/vllm), [llm-d](https://github.com/llm-d) router and EPP, [Gateway API Inference Extension](https://github.com/kubernetes-sigs/gateway-api-inference-extension), [llm-d-inference-sim](https://github.com/llm-d/llm-d-inference-sim) |
| Telemetry | [OpenTelemetry](https://opentelemetry.io) SDK and Collector, [Prometheus](https://prometheus.io), [Grafana](https://grafana.com/oss/grafana/), [Jaeger](https://www.jaegertracing.io) |
| Profiling | PyTorch profiler, [Perfetto](https://ui.perfetto.dev), [py-spy](https://github.com/benfred/py-spy), [DCGM](https://github.com/NVIDIA/DCGM), NVTX, Nsight Systems (optional) |

## Where to contribute

Gaps we hit, framed as invitations:

1. **Inference span conventions.** vLLM puts stage timings in attributes of one span, with no prefix-cache or preemption
   attribute. The OpenTelemetry GenAI semantic conventions are the place to standardize these.
2. **Trace ID → profiler window.** Nothing ties a slow trace to the profile that covered it. A trigger that opens a short
   profiler window on a slow span and tags it with the trace ID would close the loop.
3. **Spans in llm-d-inference-sim.** The simulator mirrors vLLM metrics but emits no spans, so Track A traces stop at the model server.
4. **Shared dashboards** for llm-d and vLLM. [observability/grafana](observability/grafana/) is a starting point.

## Status

- [x] Track B: real-GPU results, charts, docs, dashboards
- [ ] Track A: kind cluster with gateway, llm-d EPP and simulator pods
- [ ] Slides and animated deck
- [ ] Reruns: clean single-request prefill timing, steady-state py-spy capture

## License

[Apache 2.0](LICENSE)
