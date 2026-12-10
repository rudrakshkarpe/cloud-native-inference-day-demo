#!/usr/bin/env bash
# Set up a GPU host for the Track B experiments without root access.
# Everything installs into $HOME. Tested on Ubuntu 24.04, driver 570 (CUDA 12.8), 1x L40S.
#
# Usage: bash scripts/setup-gpu-host.sh [model]
set -euo pipefail

MODEL=${1:-Qwen/Qwen2.5-7B-Instruct}
VLLM_WHEEL="https://github.com/vllm-project/vllm/releases/download/v0.32.0/vllm-0.32.0+cu129-cp38-abi3-manylinux_2_28_x86_64.whl"
JAEGER_URL="https://github.com/jaegertracing/jaeger/releases/download/v2.23.0/jaeger-2.23.0-linux-amd64.tar.gz"

echo "== driver"
nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader

# 1. uv: Python and package manager in ~/.local/bin
if ! command -v uv >/dev/null; then
  curl -LsSf https://astral.sh/uv/install.sh | sh
fi
export PATH=$HOME/.local/bin:$PATH

# 2. venv on uv-managed Python. System Python on stock Ubuntu images often has no
#    Python.h, and Triton needs it to compile a helper when vLLM starts.
uv venv "$HOME/vllm-env" --python 3.12 --python-preference only-managed

# 3. vLLM 0.32.0 is the last release with a CUDA 12 wheel. vLLM 0.33+ needs CUDA 13 (driver 580+).
#    ninja: FlashInfer compiles kernels at startup.
uv pip install --python "$HOME/vllm-env/bin/python" --torch-backend=cu129 \
  "$VLLM_WHEEL" ninja py-spy \
  opentelemetry-sdk opentelemetry-api opentelemetry-exporter-otlp opentelemetry-semantic-conventions-ai

# 4. Jaeger v2 single binary: OTLP gRPC on :4317, UI on :16686
mkdir -p "$HOME/bin"
curl -sL "$JAEGER_URL" | tar xz -C "$HOME/bin" --strip-components=1

# 5. Model weights
"$HOME/vllm-env/bin/python" -c "from huggingface_hub import snapshot_download as s; s('$MODEL')"

# 6. Check
"$HOME/vllm-env/bin/python" -c "import vllm, torch; print('vllm', vllm.__version__, 'cuda', torch.version.cuda, torch.cuda.get_device_name(0))"
command -v nsys >/dev/null && nsys --version || echo "nsys not found (optional)"
command -v dcgmi >/dev/null && dcgmi discovery -l | head -2 || echo "dcgmi not found (DCGM layer will be skipped)"
