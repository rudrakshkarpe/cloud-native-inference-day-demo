# AGENTS.md

Demo repository for the talk "Dissecting an Inference Request: From Cloud-Native Infrastructure to GPU Execution" (Cloud Native Inference Day, New Delhi):
profiling one LLM inference request from the gateway to the GPU kernel on vLLM + llm-d.
`CLAUDE.md` is a symlink to this file. Edit this file only.

## Layout

| Path | What it holds |
|---|---|
| `scripts/run_all.sh` | The full benchmark matrix on a GPU host (21 runs, about 36 min) |
| `scripts/run-vllm.sh`, `scripts/setup-gpu-host.sh` | Start vLLM and prepare a fresh GPU host |
| `scripts/analyze.py` | Builds `summary.json` from a results folder |
| `scripts/make_charts.py`, `scripts/make_architecture.py` | Regenerate `charts/*-light.svg` and `*-dark.svg` |
| `scripts/export_deck_data.py` | Writes the slide deck's `data.js` from a results folder |
| `scripts/extract-nsys.sh` | Turns an Nsight report into small CSVs |
| `results/l40s-qwen2.5-7b-2026-12-09/` | Raw data behind every published number |
| `observability/` | Docker Compose stack: Prometheus, Grafana, Jaeger, OTel Collector |
| `observability/replay/` | Rebuilds the Grafana dashboards and GIFs without a GPU (DCGM replay, simulator load, capture) |
| `sim/` | llm-d-inference-sim profile calibrated to the L40S results |
| `docs/` | Methodology, request anatomy, case studies, pitfalls, playbook |
| `slides/` | The talk deck: static HTML, CSS and JS. `data.js` and `SPEAKER_NOTES.md` are generated; see `slides/README.md` |

## Commands

```bash
python3 scripts/analyze.py results/<run-dir>              # summary.json
python3 scripts/make_charts.py results/<run-dir>          # charts/
python3 scripts/export_deck_data.py results/<run-dir> > slides/data.js
python3 -m http.server 8080 -d slides                      # deck on http://localhost:8080/
cd observability && docker compose up -d                  # Grafana :3000, Jaeger :16686, Prometheus :9090
```

Python scripts use the standard library or `uv run --with <pkg>`. There is no lockfile and no package install step.

## Rules

- Every number in the README, docs, charts and slides must trace to a file under `results/`. Change the data, then regenerate. Do not edit numbers by hand.
- Never commit raw `.nsys-rep` or `.sqlite` profiler files. Commit only the extracted CSVs.
- Do not commit host details of the GPU machine: IP addresses, hostnames, SSH keys or guest credentials.
- Label simulated data as simulated wherever it is shown (`observability/replay/`, `sim/`).
- Charts come in light and dark SVG pairs. Regenerate both.
- After changing `slides/`, run `node make-notes.js > SPEAKER_NOTES.md` and `node build-single.js` in that folder. A copy of the deck also lives on rudrakshkarpe.com; keep both in step.
- Commits use conventional commit messages, for example `docs(readme): ...`, and carry no AI attribution trailers.
