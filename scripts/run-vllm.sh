#!/usr/bin/env bash
# Launch vLLM with OpenTelemetry tracing and the torch profiler enabled.
#
# Usage: scripts/run-vllm.sh [model] [extra vllm serve args...]
#   OTLP_ENDPOINT  where spans go (default http://localhost:4317, the Jaeger binary)
#   PROFILE_DIR    where /start_profile and /stop_profile write torch traces
#
# Capture a profile window while it serves traffic:
#   curl -X POST localhost:8000/start_profile; sleep 5; curl -X POST localhost:8000/stop_profile
set -euo pipefail

export PATH=$HOME/vllm-env/bin:$HOME/.local/bin:$PATH
export OTEL_SERVICE_NAME=${OTEL_SERVICE_NAME:-vllm}

MODEL=${1:-Qwen/Qwen2.5-7B-Instruct}
shift || true
OTLP_ENDPOINT=${OTLP_ENDPOINT:-http://localhost:4317}
PROFILE_DIR=${PROFILE_DIR:-$HOME/profiles}
mkdir -p "$PROFILE_DIR"

exec vllm serve "$MODEL" \
  --port 8000 \
  --otlp-traces-endpoint "$OTLP_ENDPOINT" \
  --profiler-config "{\"profiler\":\"torch\",\"torch_profiler_dir\":\"$PROFILE_DIR\",\"torch_profiler_with_stack\":false}" \
  "$@"
