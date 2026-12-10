#!/usr/bin/env bash
# Turn an Nsight Systems capture into shareable CSVs.
#
# Raw .nsys-rep and .sqlite files embed the capture host's environment
# (hostname, SSH client address, PATH), so this repo publishes only these CSVs.
#
# Usage: scripts/extract-nsys.sh path/to/capture.nsys-rep OUT_DIR
set -euo pipefail

REP=$1
OUT=$2
mkdir -p "$OUT"
BASE="$OUT/$(basename "${REP%.nsys-rep}")"

# Kernel, NVTX and CUDA API summaries
nsys stats -r cuda_gpu_kern_sum,nvtx_sum,cuda_api_sum --format csv -o "$BASE" "$REP"

# One row per engine step. vLLM names each step after its batch makeup:
#   execute_context_<prefill reqs>(<prefill tokens>)_generation_<decode reqs>(<decode tokens>)
# Note: these NVTX ranges measure CPU time on the host thread, not GPU time.
SQLITE="${REP%.nsys-rep}.sqlite"
[ -f "$SQLITE" ] || nsys export --type sqlite -o "$SQLITE" "$REP"
{
  echo "name,start_ns,end_ns,dur_ns"
  sqlite3 -csv "$SQLITE" "
    SELECT coalesce(n.text, s.value), n.start, n.end, n.end - n.start
    FROM NVTX_EVENTS n LEFT JOIN StringIds s ON n.textId = s.id
    WHERE coalesce(n.text, s.value) LIKE 'execute_context%'
    ORDER BY n.start"
} > "$OUT/nvtx_steps.csv"
echo "wrote $OUT"
