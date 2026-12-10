"""Render the README charts from a results directory, in light and dark variants.

Usage:
  uv run --with matplotlib python scripts/make_charts.py results/l40s-qwen2.5-7b-2026-12-09 charts

Palette: categorical slots 1-3 of the dataviz reference palette (blue, orange, aqua),
validated for colour-vision deficiency in both modes. Every bar carries a value label
because two light-mode hues sit below 3:1 contrast on white.
"""
import csv
import json
import os
import re
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

RES, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
S = json.load(open(f"{RES}/summary.json"))
B, DC, PROM, TORCH = S["bench"], S["dcgm"], S["prom_delta"], S["torch"]

THEMES = {
    "light": dict(bg="#ffffff", fg="#191919", fg2="#666666", grid="#e6e6e6",
                  s1="#257de0", s2="#f47230", s3="#00b894"),
    "dark": dict(bg="#0d1117", fg="#efefef", fg2="#9c9c9c", grid="#2a2f36",
                 s1="#338ced", s2="#e76624", s3="#00a888"),
}


def style(t):
    plt.rcParams.update({
        "figure.facecolor": t["bg"], "axes.facecolor": t["bg"], "savefig.facecolor": t["bg"],
        "text.color": t["fg"], "axes.labelcolor": t["fg2"], "xtick.color": t["fg2"], "ytick.color": t["fg2"],
        "axes.edgecolor": t["grid"], "axes.grid": True, "grid.color": t["grid"], "grid.linewidth": 0.8,
        "axes.axisbelow": True, "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False,
        "font.family": "DejaVu Sans", "font.size": 10.5, "axes.titlesize": 12, "axes.titleweight": "bold",
        "axes.titlelocation": "left", "legend.frameon": False, "svg.fonttype": "path",
    })


def finish(fig, name, mode, title, note=None):
    fig.suptitle(title, x=0.01, ha="left", fontsize=14, fontweight="bold")
    if note:
        fig.text(0.01, 0.005, note, ha="left", va="bottom", fontsize=8.5, color=plt.rcParams["axes.labelcolor"])
    fig.tight_layout(rect=(0, 0.04 if note else 0, 1, 0.95))
    fig.savefig(f"{OUT}/{name}-{mode}.svg")
    if os.environ.get("PREVIEW_DIR"):
        fig.savefig(f"{os.environ['PREVIEW_DIR']}/{name}-{mode}.png", dpi=110)
    plt.close(fig)


def bar_labels(ax, bars, fmt, t, inside=False):
    for b in bars:
        h = b.get_height()
        ax.annotate(fmt(h), (b.get_x() + b.get_width() / 2, h), xytext=(0, 3), textcoords="offset points",
                    ha="center", va="bottom", fontsize=8.5, color=t["fg"])


def grouped(ax, groups, series, t, fmt, width=0.26):
    n = len(series)
    for i, (label, vals, color) in enumerate(series):
        xs = [g + (i - (n - 1) / 2) * (width + 0.02) for g in range(len(groups))]
        bars = ax.bar(xs, vals, width, color=color, label=label)
        bar_labels(ax, bars, fmt, t)
    ax.set_xticks(range(len(groups)))
    ax.set_xticklabels(groups)


CONC = [1, 8, 32, 64]
NOTE_CACHE = "Baseline sweep: random prompts repeat across runs, so prefix-cache hits inflate some TTFT values (see docs/pitfalls.md)."


def chart_gpu_util(t, mode):
    fig, ax = plt.subplots(figsize=(9, 4.2))
    d = [DC[f"base_c{c}"] for c in CONC]
    grouped(ax, [f"concurrency {c}" for c in CONC], [
        ("GPU util (what dashboards show)", [x["gpu_util_pct"] for x in d], t["s1"]),
        ("SM active", [100 * x["sm_active"] for x in d], t["s2"]),
        ("Tensor core active", [100 * x["tensor_active"] for x in d], t["s3"]),
    ], t, lambda v: f"{v:.0f}%" if v >= 1 else f"{v:.1f}%")
    ax.set_ylim(0, 115)
    ax.set_ylabel("% of time (DCGM, 500 ms samples)")
    ax.legend(loc="upper center", ncol=3, bbox_to_anchor=(0.5, 1.02))
    finish(fig, "gpu-util-vs-work", mode, "“GPU util” reads 100% while tensor cores sit mostly idle",
           "Qwen2.5-7B on 1x L40S, vLLM 0.32. DCGM fields 203 (GPU util), 1002 (SM active), 1004 (tensor active).")


def chart_latency(t, mode):
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(10, 4.2))
    xs = range(len(CONC))
    for ax, metric, title, logy in [(a1, "ttft", "Time to first token (ms, log scale)", True),
                                     (a2, "tpot", "Time per output token (ms)", False)]:
        p50 = [B[f"base_c{c}"][f"median_{metric}_ms"] for c in CONC]
        p99 = [B[f"base_c{c}"][f"p99_{metric}_ms"] for c in CONC]
        ax.plot(xs, p50, "-o", color=t["s1"], lw=2, ms=7, label="p50")
        ax.plot(xs, p99, "-o", color=t["s2"], lw=2, ms=7, label="p99")
        for x, v in zip(xs, p99):
            ax.annotate(f"{v:,.0f}", (x, v), xytext=(0, 7), textcoords="offset points", ha="center", fontsize=8.5)
        for x, v in zip(xs, p50):
            ax.annotate(f"{v:,.0f}", (x, v), xytext=(0, -15), textcoords="offset points", ha="center", fontsize=8.5)
        if logy:
            ax.set_yscale("log")
            ax.set_ylim(10, 15000)
        else:
            ax.set_ylim(0, 60)
        ax.set_xticks(list(xs))
        ax.set_xticklabels([str(c) for c in CONC])
        ax.set_xlabel("concurrent requests")
        ax.set_title(title)
        ax.legend(loc="upper left")
    finish(fig, "latency-vs-concurrency", mode, "The tail grows much faster than the median", NOTE_CACHE)


def load_spans():
    d = json.load(open(f"{RES}/traces/traces_otel.json"))
    out = []
    for rs in d["result"]["resourceSpans"]:
        for ss in rs["scopeSpans"]:
            for s in ss["spans"]:
                if s["name"] != "llm_request":
                    continue
                a = {x["key"]: list(x["value"].values())[0] for x in s["attributes"]}
                out.append({k: float(v) for k, v in a.items() if k.startswith("gen_ai.latency")})
    return out


def chart_waterfall(t, mode):
    spans = load_spans()
    by_e2e = sorted(spans, key=lambda s: s["gen_ai.latency.e2e"])
    typical = by_e2e[len(by_e2e) // 2]
    slow = max(spans, key=lambda s: s["gen_ai.latency.time_to_first_token"])
    fig, ax = plt.subplots(figsize=(10, 3.2))
    rows = [("slowest first token", slow), ("typical request (median E2E)", typical)]
    for y, (label, s) in enumerate(rows):
        q = s["gen_ai.latency.time_in_queue"]
        p = s["gen_ai.latency.time_in_model_prefill"]
        d = s["gen_ai.latency.time_in_model_decode"]
        segs = [(0, q, t["s2"], "queue"), (q, p, t["s1"], "prefill"), (q + p, d, t["s3"], "decode")]
        for x0, w, c, name in segs:
            ax.barh(y, w, left=x0, height=0.5, color=c, edgecolor=t["bg"], linewidth=2,
                    label=name if y == 0 else None)
        ax.annotate(f"queue {q*1000:,.0f} ms  |  prefill {p*1000:,.0f} ms  |  decode {d:.2f} s  |  TTFT {s['gen_ai.latency.time_to_first_token']*1000:,.0f} ms",
                    (0, y + 0.32), fontsize=8.5, va="bottom", color=t["fg"])
    ax.set_yticks([0, 1])
    ax.set_yticklabels([r[0] for r in rows])
    ax.set_ylim(-0.5, 1.75)
    ax.set_xlabel("seconds since the request reached the engine")
    ax.grid(axis="y", visible=False)
    ax.legend(loc="lower right", ncol=3, bbox_to_anchor=(1, 1.0))
    finish(fig, "request-waterfall", mode, "One trace, three stages: where the time went",
           f"From {len(spans)} vLLM llm_request spans (OTel, concurrency 32, 1024 in / 256 out). Stage times are span attributes.")


def chart_kernel_mix(t, mode):
    cats = TORCH["async"]["by_category_pct"]
    items = sorted(cats.items(), key=lambda kv: kv[1])
    fig, ax = plt.subplots(figsize=(8, 3.6))
    bars = ax.barh([k for k, _ in items], [v for _, v in items], color=t["s1"], height=0.6)
    for b, (_, v) in zip(bars, items):
        ax.annotate(f"{v:.1f}%", (b.get_width(), b.get_y() + b.get_height() / 2), xytext=(4, 0),
                    textcoords="offset points", va="center", fontsize=8.5)
    ax.set_xlim(0, 100)
    ax.set_xlabel("% of GPU kernel time")
    ax.grid(axis="y", visible=False)
    finish(fig, "kernel-mix", mode, "Where GPU time goes: GEMMs dominate, attention is second",
           "PyTorch profiler, 6 s window at concurrency 32, async scheduling. Kernels grouped by name pattern.")


def chart_prefix(t, mode):
    on, off = B["prefix_on"], B["prefix_off"]
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(10, 4), gridspec_kw={"width_ratios": [2, 1]})
    grouped(a1, ["TTFT p50", "TTFT p99"], [
        ("prefix cache on", [on["median_ttft_ms"], on["p99_ttft_ms"]], t["s1"]),
        ("prefix cache off", [off["median_ttft_ms"], off["p99_ttft_ms"]], t["s2"]),
    ], t, lambda v: f"{v:,.0f} ms", width=0.34)
    a1.set_ylabel("milliseconds")
    a1.set_ylim(0, 2900)
    a1.legend(loc="upper left")
    a1.set_title("Time to first token")
    bars = a2.bar(["cache on", "cache off"], [on["output_throughput"], off["output_throughput"]],
                  color=[t["s1"], t["s2"]], width=0.55)
    bar_labels(a2, bars, lambda v: f"{v:,.0f}", t)
    a2.set_ylim(0, 800)
    a2.set_title("Output tokens / s")
    hits = PROM["prefix_on"]["vllm:prefix_cache_hits_total"] / PROM["prefix_on"]["vllm:prefix_cache_queries_total"]
    finish(fig, "case1-prefix-cache", mode, "Case 1: a cache miss makes the first token 4x slower",
           f"4 shared 2048-token prefixes + 128-token suffix, 128 output, concurrency 16. Cache hit rate with cache on: {hits:.0%}.")


LABELS = {"async": "async scheduling", "noasync": "sync scheduling", "eager": "sync + no CUDA graphs"}


def chart_timeline(t, mode):
    fig, ax = plt.subplots(figsize=(10, 3.4))
    variants = ["eager", "noasync", "async"]
    for y, v in enumerate(variants):
        segs = [(ts / 1000, max(d / 1000, 0.004)) for ts, d, _ in TORCH[v]["timeline_40ms"] if ts / 1000 <= 40]
        ax.broken_barh(segs, (y - 0.3, 0.6), facecolors=t["s1"])
        ax.annotate(f"{TORCH[v]['gpu_busy_pct']:.1f}% busy", (40.4, y), va="center", fontsize=9)
    ax.set_yticks(range(len(variants)))
    ax.set_yticklabels([LABELS[v] for v in variants])
    ax.set_xlim(0, 46)
    ax.set_xlabel("milliseconds (40 ms slice from the middle of each 6 s capture; gaps = GPU idle)")
    ax.grid(axis="y", visible=False)
    finish(fig, "case2-kernel-timeline", mode, "Case 2: idle gaps appear when the CPU and GPU take turns",
           "Each blue mark is a CUDA kernel from the PyTorch profiler trace, concurrency 32.")


def chart_busy(t, mode):
    vs = ["async", "noasync", "eager"]
    fig, (a1, a2, a3) = plt.subplots(1, 3, figsize=(11, 3.8))
    names = ["async", "sync", "sync +\nno graphs"]
    b = a1.bar(names, [TORCH[v]["gpu_busy_pct"] for v in vs], color=t["s1"], width=0.55)
    bar_labels(a1, b, lambda x: f"{x:.1f}%", t)
    a1.set_ylim(0, 112)
    a1.set_title("GPU busy (% of window)")
    b = a2.bar(names, [TORCH[v]["gaps_ge_100us"] for v in vs], color=t["s1"], width=0.55)
    bar_labels(a2, b, lambda x: f"{x:,.0f}", t)
    a2.set_ylim(0, 850)
    a2.set_title("Idle gaps ≥ 100 µs (6 s window)")
    b = a3.bar(names, [B[f"sched_{v}_c32"]["median_tpot_ms"] for v in vs], color=t["s1"], width=0.55)
    bar_labels(a3, b, lambda x: f"{x:.1f} ms", t)
    a3.set_ylim(0, 44)
    a3.set_title("Median TPOT, concurrency 32")
    finish(fig, "case2-gpu-busy", mode, "Case 2: overlapping CPU scheduling with GPU work closes the gaps",
           "Busy % and gaps from PyTorch profiler kernel timestamps. TPOT from separate unprofiled runs.")


def chart_preemption(t, mode):
    runs = [("kv_full_s256", "full KV cache"), ("kv_small_s64", "small KV,\n64 running"), ("kv_small_s16", "small KV,\n16 running")]
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(10.5, 4.2))
    groups = []
    for k, lab in runs:
        n = int(PROM[k]["vllm:num_preemptions_total"])
        groups.append(f"{lab}\n{n} preemption{'' if n == 1 else 's'}")
    grouped(a1, groups, [
        ("TPOT p50", [B[k]["median_tpot_ms"] for k, _ in runs], t["s1"]),
        ("TPOT p99", [B[k]["p99_tpot_ms"] for k, _ in runs], t["s2"]),
    ], t, lambda v: f"{v:.1f}", width=0.34)
    a1.set_ylim(0, 62)
    a1.set_ylabel("ms per output token")
    a1.legend(loc="upper left")
    a1.set_title("Decode speed")
    grouped(a2, groups, [
        ("TTFT p50", [B[k]["median_ttft_ms"] / 1000 for k, _ in runs], t["s1"]),
        ("E2E p99", [B[k]["p99_e2el_ms"] / 1000 for k, _ in runs], t["s2"]),
    ], t, lambda v: f"{v:.1f} s", width=0.34)
    a2.set_ylim(0, 60)
    a2.set_ylabel("seconds")
    a2.legend(loc="upper left")
    a2.set_title("Waiting and total time")
    finish(fig, "case3-preemption", mode, "Case 3: preemption hides in the p99 of decode speed",
           "KV cache forced to 1024 blocks (16k tokens). 96 requests, 512 in / 512 out, concurrency 64.")


def chart_nvtx(t, mode):
    rows = list(csv.DictReader(open(f"{RES}/profiles/nsys/nvtx_steps.csv")))
    xs, ys, decode_only = [], [], []
    for r in rows:
        m = re.match(r"execute_context_(\d+)\((\d+)\)_generation_(\d+)\((\d+)\)", r["name"])
        if not m:
            continue
        xs.append(int(m.group(2)))
        ys.append(int(r["dur_ns"]) / 1e6)
    fig, ax = plt.subplots(figsize=(9, 4))
    ax.scatter(xs, ys, s=40, color=t["s1"], edgecolors=t["bg"], linewidths=1.5, zorder=3)
    ax.set_xlabel("prompt (prefill) tokens scheduled in the step")
    ax.set_ylabel("step time on the CPU thread (ms)")
    n_dec = sum(1 for x in xs if x == 0)
    dec = sorted(y for x, y in zip(xs, ys) if x == 0)
    ax.annotate(f"{n_dec} decode-only steps stacked here\nmedian {dec[len(dec) // 2]:.1f} ms (CUDA graph replay)",
                (0, dec[len(dec) // 2]), xytext=(120, 4.2), textcoords="data", fontsize=8.5,
                arrowprops=dict(arrowstyle="-", color=t["fg2"]))
    ax.annotate("mixed steps: ~1,000 to 2,000\nprefill tokens plus the decodes", (1990, 12.4), xytext=(1150, 8.2),
                textcoords="data", fontsize=8.5, arrowprops=dict(arrowstyle="-", color=t["fg2"]))
    ax.set_ylim(0, 15)
    finish(fig, "nvtx-step-composition", mode, "Batch composition decides step time",
           "Nsight Systems, vLLM NVTX ranges named execute_context_<n>(<tokens>)_generation_<n>(<tokens>). 5 s window, concurrency 32.")


CHARTS = [chart_gpu_util, chart_latency, chart_waterfall, chart_kernel_mix, chart_prefix,
          chart_timeline, chart_busy, chart_preemption, chart_nvtx]

for mode, t in THEMES.items():
    style(t)
    for fn in CHARTS:
        fn(t, mode)
print("wrote", len(CHARTS) * 2, "charts to", OUT)
