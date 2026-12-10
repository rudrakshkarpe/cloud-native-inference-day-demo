"""Summarise ~/results from run_all.sh into one summary.json.

Usage: python3 analyze.py RESULTS_DIR PROFILES_DIR OUT_JSON
Only uses the standard library so it runs with the system python.
"""
import csv
import glob
import gzip
import json
import os
import re
import sys
from collections import Counter, defaultdict

R, P, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
summary = {}


def pct(vals, q):
    if not vals:
        return None
    s = sorted(vals)
    k = min(len(s) - 1, max(0, round(q / 100 * (len(s) - 1))))
    return s[k]


# ---------- vllm bench results ----------
bench = {}
for f in sorted(glob.glob(f"{R}/*.json")):
    name = os.path.basename(f)[:-5]
    if name.startswith(("traces_", "summary")):
        continue
    try:
        d = json.load(open(f))
    except Exception:
        continue
    keep = {k: v for k, v in d.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}
    bench[name] = keep
summary["bench"] = bench

# ---------- DCGM ----------
dcgm = {}
for f in glob.glob(f"{R}/*.dcgm.txt"):
    name = os.path.basename(f)[: -len(".dcgm.txt")]
    rows = []
    for line in open(f):
        if line.startswith("GPU "):
            parts = line.split()
            try:
                vals = [float(x) for x in parts[2:8]]
            except ValueError:
                continue
            rows.append(vals)
    active = [r for r in rows if r[0] > 0]
    if not active:
        continue
    cols = ["gpu_util_pct", "sm_active", "sm_occupancy", "tensor_active", "dram_active", "power_w"]
    dcgm[name] = {c: round(sum(r[i] for r in active) / len(active), 4) for i, c in enumerate(cols)}
    dcgm[name]["samples"] = len(active)
summary["dcgm"] = dcgm

# ---------- Prometheus deltas ----------
WANT = [
    "vllm:num_preemptions_total",
    "vllm:prefix_cache_hits_total",
    "vllm:prefix_cache_queries_total",
    "vllm:request_queue_time_seconds_sum",
    "vllm:request_queue_time_seconds_count",
    "vllm:request_prefill_time_seconds_sum",
    "vllm:request_decode_time_seconds_sum",
    "vllm:request_inference_time_seconds_sum",
    "vllm:time_to_first_token_seconds_sum",
    "vllm:e2e_request_latency_seconds_sum",
    "vllm:request_success_total",
]


def read_prom(path):
    out = defaultdict(float)
    if not os.path.exists(path):
        return out
    for line in open(path):
        if line.startswith("#"):
            continue
        m = re.match(r"^([a-zA-Z_:]+)(\{[^}]*\})?\s+([0-9.eE+-]+)$", line.strip())
        if m:
            out[m.group(1)] += float(m.group(3))
    return out


prom = {}
for f in glob.glob(f"{R}/*.before.metrics.txt"):
    name = os.path.basename(f)[: -len(".before.metrics.txt")]
    b, a = read_prom(f), read_prom(f"{R}/{name}.after.metrics.txt")
    prom[name] = {k: round(a[k] - b[k], 4) for k in WANT if k in a}
summary["prom_delta"] = prom
summary["prom_metric_count"] = sum(
    1 for line in open(glob.glob(f"{R}/base_c32.after.metrics.txt")[0]) if line.startswith("vllm:")
) if glob.glob(f"{R}/base_c32.after.metrics.txt") else None

# ---------- OTel traces (Jaeger v3 OTLP JSON) ----------
tr = {"spans": 0, "attrs": {}, "example": None, "span_names": []}
try:
    d = json.load(open(f"{R}/traces_otel.json"))
    spans = []
    for rs in d.get("result", {}).get("resourceSpans", []):
        for ss in rs.get("scopeSpans", []):
            spans.extend(ss.get("spans", []))
    tr["spans"] = len(spans)
    tr["span_names"] = sorted(Counter(s["name"] for s in spans).items())
    acc = defaultdict(list)
    for s in spans:
        for a in s.get("attributes", []):
            v = a["value"]
            num = v.get("doubleValue", v.get("intValue"))
            if num is not None:
                acc[a["key"]].append(float(num))
    for k, vs in acc.items():
        tr["attrs"][k] = {"n": len(vs), "p50": pct(vs, 50), "p90": pct(vs, 90), "p99": pct(vs, 99), "mean": sum(vs) / len(vs)}
    if spans:
        s = spans[len(spans) // 2]
        tr["example"] = {
            "name": s["name"],
            "duration_ms": (int(s["endTimeUnixNano"]) - int(s["startTimeUnixNano"])) / 1e6,
            "attributes": {a["key"]: list(a["value"].values())[0] for a in s.get("attributes", [])},
        }
except Exception as e:  # noqa: BLE001
    tr["error"] = str(e)
summary["traces"] = tr

# ---------- torch profiler traces ----------
CATS = [
    ("attention", re.compile(r"flash|attn|attention|paged|fmha|unified_attention", re.I)),
    ("gemm", re.compile(r"gemm|cutlass|xmma|nvjet|matmul|sm\d+_|cublas|splitk", re.I)),
    ("norm", re.compile(r"rms|norm", re.I)),
    ("activation", re.compile(r"silu|act_and_mul|gelu", re.I)),
    ("rope", re.compile(r"rotary|rope", re.I)),
    ("sampling", re.compile(r"sampl|topk|top_k|softmax|argmax|sort|gumbel|exponential", re.I)),
    ("memcpy/memset", re.compile(r"memcpy|memset|copy", re.I)),
    ("triton/fused", re.compile(r"triton|fused", re.I)),
]


def kcat(name):
    for c, rx in CATS:
        if rx.search(name):
            return c
    return "other"


def short(name):
    name = re.sub(r"<.*", "", name)
    name = re.sub(r"\(.*", "", name)
    return name[:70]


torch_sum = {}
for variant in ["async", "noasync", "eager"]:
    files = sorted(glob.glob(f"{P}/{variant}/rank0*.pt.trace.json.gz"), key=os.path.getsize)
    if not files:
        continue
    d = json.load(gzip.open(files[-1]))
    ev = d.get("traceEvents", d) if isinstance(d, dict) else d
    kern = [e for e in ev if e.get("ph") == "X" and e.get("cat") in ("kernel", "gpu_memcpy", "gpu_memset")]
    launches = [e for e in ev if e.get("ph") == "X" and e.get("cat") == "cuda_runtime"]
    if not kern:
        continue
    kern.sort(key=lambda e: e["ts"])
    t0, t1 = kern[0]["ts"], max(e["ts"] + e["dur"] for e in kern)
    busy, gaps, cur_s, cur_e = 0.0, [], kern[0]["ts"], kern[0]["ts"] + kern[0]["dur"]
    for e in kern[1:]:
        s, en = e["ts"], e["ts"] + e["dur"]
        if s > cur_e:
            busy += cur_e - cur_s
            gaps.append(s - cur_e)
            cur_s, cur_e = s, en
        else:
            cur_e = max(cur_e, en)
    busy += cur_e - cur_s
    span = t1 - t0
    by_cat, by_name = Counter(), Counter()
    for e in kern:
        by_cat[kcat(e["name"])] += e["dur"]
        by_name[short(e["name"])] += e["dur"]
    ktot = sum(by_cat.values())
    big_gaps = [g for g in gaps if g >= 100]
    # per-step: user annotations for execute_model if present
    steps = [e for e in ev if e.get("ph") == "X" and e.get("cat") in ("user_annotation", "gpu_user_annotation") and re.search(r"execute_model|step|model_forward", e.get("name", ""), re.I)]
    # timeline sample: 40 ms window from the middle, for drawing
    mid = t0 + span / 2
    win = [(round(e["ts"] - mid, 1), round(e["dur"], 1), kcat(e["name"])) for e in kern if mid <= e["ts"] <= mid + 40000]
    torch_sum[variant] = {
        "file": os.path.basename(files[-1]),
        "window_ms": round(span / 1000, 2),
        "kernels": len(kern),
        "cuda_runtime_calls": len(launches),
        "gpu_busy_pct": round(100 * busy / span, 2),
        "idle_ms": round((span - busy) / 1000, 2),
        "gaps_total": len(gaps),
        "gaps_ge_100us": len(big_gaps),
        "gap_ms_in_ge_100us": round(sum(big_gaps) / 1000, 2),
        "gap_p50_us": pct(gaps, 50),
        "gap_p99_us": pct(gaps, 99),
        "gap_max_us": max(gaps) if gaps else 0,
        "by_category_pct": {k: round(100 * v / ktot, 2) for k, v in by_cat.most_common()},
        "top_kernels": [(n, round(100 * v / ktot, 2), round(v / 1000, 2)) for n, v in by_name.most_common(10)],
        "step_annotations": Counter(e["name"] for e in steps).most_common(5),
        "timeline_40ms": win[:4000],
    }
summary["torch"] = torch_sum

# ---------- py-spy ----------
ps = {}
f = f"{R}/pyspy_c32.txt"
if os.path.exists(f):
    leaf, incl, procs = Counter(), Counter(), Counter()
    total = 0
    KEYS = {
        "scheduler.schedule": r"schedule \(.*scheduler",
        "execute_model": r"execute_model",
        "detokenize / output processing": r"detokeniz|process_outputs|output_processor",
        "tokenize / input processing": r"tokeniz(e|er)\b.*\(|process_inputs|_tokenize_prompt",
        "serialization (msgspec/zmq)": r"msgspec|zmq|encode \(|decode \(",
        "sampling": r"sampler|sample \(",
        "http / asyncio": r"uvicorn|starlette|fastapi|asyncio",
        "torch compile / cudagraph replay": r"cudagraph|replay|compiled",
    }
    for line in open(f):
        line = line.rstrip()
        if not line:
            continue
        stack, _, cnt = line.rpartition(" ")
        try:
            cnt = int(cnt)
        except ValueError:
            continue
        frames = stack.split(";")
        total += cnt
        proc = frames[0]
        proc = re.sub(r"\d+", "N", proc)[:80]
        procs[proc] += cnt
        leaf[re.sub(r"\(.*?:\d+\)", "", frames[-1]).strip()[:80] + "  [" + (re.search(r"\(([^:)]*)", frames[-1]).group(1).split("/")[-1] if re.search(r"\(([^:)]*)", frames[-1]) else "") + "]"] += cnt
        for k, rx in KEYS.items():
            if re.search(rx, stack):
                incl[k] += cnt
    ps = {
        "samples": total,
        "processes": procs.most_common(8),
        "top_leaf": leaf.most_common(15),
        "inclusive_pct": {k: round(100 * v / total, 2) for k, v in incl.most_common()},
    }
summary["pyspy"] = ps

# ---------- nsys ----------
ns = {}
for rep in ["cuda_gpu_kern_sum", "nvtx_sum", "cuda_api_sum"]:
    fs = glob.glob(f"{R}/nsys_c32_{rep}.csv")
    if fs:
        rows = list(csv.DictReader(open(fs[0])))
        ns[rep] = rows[:12]
summary["nsys"] = ns

json.dump(summary, open(OUT, "w"), indent=1, default=str)
print("wrote", OUT, {k: (len(v) if hasattr(v, "__len__") else v) for k, v in summary.items()})
