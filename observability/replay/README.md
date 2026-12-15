# Replay: Grafana without the GPU

The L40S host is gone. These scripts rebuild the Grafana dashboards and GIFs from the published data. The slides draw their own panels from `slides/data.js` instead.

## GPU dashboard from real DCGM samples

`scripts/run_all.sh` recorded `dcgmi dmon` every 500 ms during each run. `dcgm_to_openmetrics.py` lays the runs out
end to end on one timeline. Prometheus then loads them as historical blocks.

```bash
cd observability && docker compose up -d
S=$(( $(date +%s) - 3*3600 ))            # inside the 7 day retention
python3 replay/dcgm_to_openmetrics.py ../results/l40s-qwen2.5-7b-2026-12-09/dcgm $S \
  base_c1 base_c8 base_c32 base_c64 > /tmp/dcgm.om
docker cp /tmp/dcgm.om token-profiling-prometheus-1:/tmp/dcgm.om
docker exec token-profiling-prometheus-1 promtool tsdb create-blocks-from openmetrics /tmp/dcgm.om /prometheus/data
docker restart token-profiling-prometheus-1
```

The values and their 500 ms spacing are real. The wall-clock times are not.
Blocks go to `/prometheus/data` because the compose file overrides the command, so Prometheus uses its default `data/` path.

## Request-anatomy dashboard from the simulator

```bash
docker run -d -e POD_IP=127.0.0.1 -p 8000:8000 -v $PWD/../sim:/cfg \
  ghcr.io/llm-d/llm-d-inference-sim:v1.1.0 --config /cfg/qwen2.5-7b-l40s.yaml
python3 replay/sim_load.py http://localhost:8000 60   # c=1, 8, 32, 64, then 16 clients on a shared prefix
```

This data is simulated. Label it that way wherever you show it.

## Capture a GIF

`capture_grafana.js` loads a dashboard once in headless Chromium. It then slides a mask over every time-series plot,
so each frame shows the series drawn a little further.

```bash
npm i playwright && npx playwright install chromium
CLIP=0,60,1600,690 node replay/capture_grafana.js \
  "http://localhost:3000/d/token-gpu-truth/x?orgId=1&from=<ms>&to=<ms>&kiosk&theme=dark" frames 60 1600 760
ffmpeg -framerate 12 -i frames/f%03d.png \
  -vf "scale=1280:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" \
  -loop 0 gpu-truth.gif
```
