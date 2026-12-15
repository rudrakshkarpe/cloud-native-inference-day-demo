"""Turn recorded `dcgmi dmon` samples into OpenMetrics so Prometheus can replay them.

The L40S host is gone, but `scripts/run_all.sh` recorded DCGM every 500 ms during each run.
This script lays the chosen runs end to end on one timeline (real values, 500 ms apart,
a short gap between runs) and writes OpenMetrics for `promtool tsdb create-blocks-from openmetrics`.
The wall-clock time is synthetic; the sample values and their spacing are real.

usage: python3 dcgm_to_openmetrics.py <dcgm-dir> <start-unix-seconds> run1 run2 ... > out.om
"""
import sys
from pathlib import Path

FIELDS = [  # column order of `dcgmi dmon -e 203,1002,1003,1004,1005,155`
    ("DCGM_FI_DEV_GPU_UTIL", 1.0),           # percent, as dcgm-exporter reports it
    ("DCGM_FI_PROF_SM_ACTIVE", 1.0),
    ("DCGM_FI_PROF_SM_OCCUPANCY", 1.0),
    ("DCGM_FI_PROF_PIPE_TENSOR_ACTIVE", 1.0),
    ("DCGM_FI_PROF_DRAM_ACTIVE", 1.0),
    ("DCGM_FI_DEV_POWER_USAGE", 1.0),
]
STEP = 0.5
GAP = 10.0


def samples(path):
    for line in Path(path).read_text().splitlines():
        parts = line.split()
        if len(parts) == 2 + len(FIELDS) and parts[0] == "GPU":
            try:
                yield [float(v) for v in parts[2:]]
            except ValueError:
                continue


def main():
    d, t, runs = Path(sys.argv[1]), float(sys.argv[2]), sys.argv[3:]
    series = {name: [] for name, _ in FIELDS}
    for run in runs:
        rows = list(samples(d / f"{run}.dcgm.txt"))
        for row in rows:
            for (name, scale), v in zip(FIELDS, row):
                series[name].append((t, v * scale, run))
            t += STEP
        t += GAP
        print(f"{run}: {len(rows)} samples", file=sys.stderr)
    out = []
    for name, pts in series.items():
        out.append(f"# TYPE {name} gauge")
        for ts, v, run in pts:
            out.append(f'{name}{{gpu="0",Hostname="l40s",modelName="NVIDIA L40S"}} {v} {ts:.3f}')
    out.append("# EOF")
    print("\n".join(out))


if __name__ == "__main__":
    main()
