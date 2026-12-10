# Simulator profile (Track A)

[qwen2.5-7b-l40s.yaml](qwen2.5-7b-l40s.yaml) makes [llm-d-inference-sim](https://github.com/llm-d/llm-d-inference-sim)
behave like the real Qwen2.5-7B on L40S from Track B, so routing and dashboard demos on a laptop show realistic numbers.

| Parameter | Value | Source |
|---|---|---|
| `inter-token-latency` | 20 ms | TPOT p50 at concurrency 1 (`base_c1`): 20.2 ms |
| `time-factor-under-load` | 1.7 at 32 running | TPOT p50 at concurrency 32 (`base_c32`) / concurrency 1: 34.0 / 20.2 |
| `prefill-time-per-token` | 0.2 ms | estimate; `prefix_off` gives an upper bound of 0.23 ms/token under load |
| `kv-cache-size` | 28,003 blocks | vLLM startup log: 448,048 tokens of KV cache / 16 |

Check after starting it (2026-12-10, sim v1.1.0, one streamed request, 64 output tokens):

| Prompt | TTFT | TPOT |
|---|---|---|
| ~100 words | 65 ms | 22.5 ms |
| ~1,000 words | 199 ms | 22.2 ms |

```bash
docker run -d -e POD_IP=127.0.0.1 -p 8000:8000 -v $PWD/sim:/cfg \
  ghcr.io/llm-d/llm-d-inference-sim:v1.1.0 --config /cfg/qwen2.5-7b-l40s.yaml
```

`POD_IP` is required when the KV cache is enabled; the simulator uses it in the KV event topic.

Limits: without `--render-url` the simulator uses a simulated tokenizer, so token counts and cache block hashes
do not match the real model exactly. The simulator does not emit OTel spans and does not simulate preemption
(`vllm:num_preemptions_total` only moves with `--fake-metrics`).
