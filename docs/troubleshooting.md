# Troubleshooting

Errors we hit while building the demo, and the fix for each.

## GPU host (no root)

| Symptom | Cause | Fix |
|---|---|---|
| `The NVIDIA driver on your system is too old (found version 12080)` | Latest vLLM wheels ship PyTorch for CUDA 13 | Use vLLM 0.32.0 `+cu129` (last CUDA 12 build), or upgrade the driver to 580+ |
| `ImportError: libcudart.so.13` | vLLM 0.33+ kernels are built for CUDA 13 | Same as above |
| `fatal error: Python.h: No such file or directory` at startup | System Python has no dev headers; Triton compiles a helper | Build the venv on uv-managed Python: `uv venv --python-preference only-managed` |
| `FileNotFoundError: 'ninja'` | FlashInfer compiles kernels at startup | `uv pip install ninja` and put the venv `bin` on `PATH` |
| `python3 -m venv` fails, no `ensurepip` | Ubuntu image without `python3-venv`, no sudo | Use `uv venv` |
| Docker: `permission denied ... docker.sock` | User not in the `docker` group | Ask an admin for `usermod -aG docker`, or use the uv setup in [setup-gpu-host.sh](../scripts/setup-gpu-host.sh) |

## Tracing

| Symptom | Cause | Fix |
|---|---|---|
| Spans appear as `unknown_service:python` | No service name | `export OTEL_SERVICE_NAME=vllm` |
| `Failed to export traces to localhost:4317 ... Connection refused` | No collector running yet | Start Jaeger or the collector first; vLLM retries but logs noise |
| Jaeger `/api/services` returns 404 | Jaeger v2 moved the API | Use `/api/v3/services` and `/api/v3/traces` |

## Simulator

| Symptom | Cause | Fix |
|---|---|---|
| `IP should be defined in the environment (POD_IP) for KV cache to work` | `--enable-kvcache` needs `POD_IP` for the KV event topic | `-e POD_IP=127.0.0.1` locally; the pod IP via the downward API in Kubernetes |

## Remote shells

| Symptom | Cause | Fix |
|---|---|---|
| `ssh host 'pkill -f "vllm serve"; ...'` kills its own session | The pattern matches the remote shell's command line | Use a bracket pattern (`pkill -f "[v]llm serve"`) and run it as its own ssh command |
| py-spy: `Permission denied` attaching to a PID | `kernel.yama.ptrace_scope=1` | Launch the target under py-spy: `py-spy record -- vllm serve ...` |
