# Environment

The GPU host used for the Track B results (captured 2026-12-09). No sudo or Docker was available, which shaped the setup.

## Hardware and OS

| Item | Value |
|---|---|
| Provider | Nebius compute instance (stock Nebius GPU image) |
| GPU | 1x NVIDIA L40S, 46 GB (46068 MiB), PCIe Gen4, max SM clock 2520 MHz |
| Driver / CUDA | 570.211.01 / CUDA 12.8 (driver API version 12080) |
| CPU | AMD EPYC Genoa, 16 vCPU |
| RAM | 94 GB |
| Disk | 193 GB root volume |
| OS | Ubuntu 24.04.5 LTS, kernel 6.11.0-1016-nvidia |

## Access

| Item | Value |
|---|---|
| User | `guest` (uid 1001), no sudo |
| Docker | installed and running, but `guest` is not in the `docker` group |
| Inbound ports | only 22; use SSH tunnels for 8000 (vLLM) and 16686 (Jaeger) |
| Outbound | Hugging Face, PyPI and GitHub reachable |
| `perf_event_paranoid` | 0 |
| `ptrace_scope` | 1 (py-spy must launch the process, not attach) |
| GPU profiling counters | `RmProfilingAdminOnly: 0`, so non-admin users can profile |

## Preinstalled by the image

- CUDA toolkit 12.8 in `/usr/local/cuda` (includes CUPTI and NVTX libraries)
- Nsight Systems 2024.6.2 (`/usr/local/bin/nsys`)
- DCGM service running (`dcgmi`), host engine on 127.0.0.1:5555
- NVIDIA container toolkit (`nvidia-ctk`), Mellanox HPC-X in `/opt`
- Nebius observability agent (system service)

## Installed by us (all under /home/guest)

| Component | Version | Location |
|---|---|---|
| uv | 0.13.13 | `~/.local/bin/uv` |
| Python | 3.12.16 (uv-managed) | `~/.local/share/uv/python/` |
| vLLM | 0.32.0+cu129 | `~/vllm-env` |
| PyTorch | 2.13.0+cu129 | `~/vllm-env` |
| py-spy | 0.4.4 | `~/vllm-env/bin/py-spy` |
| ninja, OpenTelemetry SDK and OTLP exporter | latest at install time | `~/vllm-env` |
| Jaeger | 2.23.0 | `~/bin/jaeger` |
| Models | Qwen/Qwen2.5-0.5B-Instruct, Qwen/Qwen2.5-7B-Instruct | `~/.cache/huggingface/hub` |

Total footprint: about 12 GB for the venv plus about 16 GB of model weights.

## Version notes for the talk

- vLLM is pinned to 0.32.0 because of the 570 driver. Upgrading the driver to 580 or later allows the latest vLLM.
- Say the vLLM version on stage. Tracing attributes and profiler options change between releases.
