"""Generate the Grafana dashboard JSON files. Usage: python3 build_dashboards.py dashboards/"""
import json
import sys

OUT = sys.argv[1]
DS = {"type": "prometheus", "uid": "prometheus"}
M = 'model_name=~"$model"'


def ts(id_, title, targets, x, y, w=12, h=8, unit="s", desc="", stack=False, maxv=None):
    p = {
        "id": id_, "type": "timeseries", "title": title, "description": desc, "datasource": DS,
        "gridPos": {"x": x, "y": y, "w": w, "h": h},
        "fieldConfig": {"defaults": {"unit": unit, "custom": {"lineWidth": 2, "fillOpacity": 10 if not stack else 60,
                                                              "stacking": {"mode": "normal" if stack else "none"}}},
                        "overrides": []},
        "options": {"legend": {"displayMode": "list", "placement": "bottom"}, "tooltip": {"mode": "multi"}},
        "targets": [{"refId": chr(65 + i), "expr": e, "legendFormat": l, "datasource": DS} for i, (e, l) in enumerate(targets)],
    }
    if maxv is not None:
        p["fieldConfig"]["defaults"]["max"] = maxv
        p["fieldConfig"]["defaults"]["min"] = 0
    return p


def stat(id_, title, expr, x, y, unit, desc="", w=6):
    return {
        "id": id_, "type": "stat", "title": title, "description": desc, "datasource": DS,
        "gridPos": {"x": x, "y": y, "w": w, "h": 4},
        "fieldConfig": {"defaults": {"unit": unit, "decimals": 1}, "overrides": []},
        "options": {"reduceOptions": {"calcs": ["lastNotNull"]}, "colorMode": "none", "graphMode": "area"},
        "targets": [{"refId": "A", "expr": expr, "datasource": DS}],
    }


def row(id_, title, y):
    return {"id": id_, "type": "row", "title": title, "collapsed": False, "gridPos": {"x": 0, "y": y, "w": 24, "h": 1}, "panels": []}


def q(metric, quant):
    return f'histogram_quantile({quant}, sum by (le) (rate(vllm:{metric}_bucket{{{M}}}[$__rate_interval])))'


def per_req(metric):
    return f'sum(rate(vllm:{metric}_sum{{{M}}}[$__rate_interval])) / sum(rate(vllm:{metric}_count{{{M}}}[$__rate_interval]))'


def dashboard(uid, title, desc, panels, variables):
    return {
        "uid": uid, "title": title, "description": desc, "tags": ["llm", "vllm", "inference-day"],
        "timezone": "browser", "schemaVersion": 39, "version": 1, "refresh": "10s",
        "time": {"from": "now-30m", "to": "now"}, "panels": panels,
        "templating": {"list": variables}, "annotations": {"list": []}, "editable": True,
    }


model_var = {
    "name": "model", "label": "Model", "type": "query", "datasource": DS,
    "query": {"query": "label_values(vllm:num_requests_running, model_name)", "refId": "A"},
    "definition": "label_values(vllm:num_requests_running, model_name)",
    "includeAll": True, "multi": True, "allValue": ".*", "refresh": 2,
    "current": {"text": "All", "value": "$__all"},
}

# ---------------- Request anatomy ----------------
p = []
p.append(row(1, "Is it slow? (what the user feels)", 0))
p.append(stat(2, "TTFT p99", q("time_to_first_token_seconds", 0.99), 0, 1, "s", "Time to first token, 99th percentile"))
p.append(stat(3, "TPOT p99", q("inter_token_latency_seconds", 0.99), 6, 1, "s", "Time between output tokens, 99th percentile"))
p.append(stat(4, "Output tokens / s", f'sum(rate(vllm:generation_tokens_total{{{M}}}[$__rate_interval]))', 12, 1, "short"))
p.append(stat(5, "Prefix cache hit rate",
              f'sum(rate(vllm:prefix_cache_hits_total{{{M}}}[$__rate_interval])) / sum(rate(vllm:prefix_cache_queries_total{{{M}}}[$__rate_interval]))',
              18, 1, "percentunit", "Share of prompt tokens served from the prefix cache. A drop means more prefill work (case 1)."))
p.append(ts(6, "Time to first token", [(q("time_to_first_token_seconds", 0.5), "p50"), (q("time_to_first_token_seconds", 0.99), "p99")], 0, 5,
            desc="TTFT = gateway + EPP + queue + prefill. Watch the gap between p50 and p99."))
p.append(ts(7, "Time per output token", [(q("inter_token_latency_seconds", 0.5), "p50"), (q("inter_token_latency_seconds", 0.99), "p99")], 12, 5,
            desc="A rising p99 with a flat p50 is the preemption signature (case 3)."))
p.append(row(8, "Which stage? (average per request)", 13))
p.append(ts(9, "Where a request spends its time", [
    (per_req("request_queue_time_seconds"), "queue"),
    (per_req("request_prefill_time_seconds"), "prefill"),
    (per_req("request_decode_time_seconds"), "decode"),
], 0, 14, w=12, stack=True, desc="Mean seconds per finished request in each engine stage. Metrics give averages; use traces for one request."))
p.append(ts(10, "Running vs waiting requests", [
    (f'sum(vllm:num_requests_running{{{M}}})', "running"),
    (f'sum(vllm:num_requests_waiting{{{M}}})', "waiting"),
], 12, 14, unit="short", desc="Waiting > 0 means TTFT includes queue time."))
p.append(row(11, "Why? (capacity signals)", 22))
p.append(ts(12, "KV cache usage", [(f'max(vllm:kv_cache_usage_perc{{{M}}})', "KV cache used")], 0, 23, w=8, unit="percentunit", maxv=1,
            desc="Near 100% means new tokens need blocks that do not exist; preemption follows."))
p.append(ts(13, "Preemptions / s", [(f'sum(rate(vllm:num_preemptions_total{{{M}}}[$__rate_interval]))', "preemptions")], 8, 23, w=8, unit="short",
            desc="Each preemption throws away a request's KV cache and recomputes it later."))
p.append(ts(14, "Prompt vs generated tokens / s", [
    (f'sum(rate(vllm:prompt_tokens_total{{{M}}}[$__rate_interval]))', "prompt"),
    (f'sum(rate(vllm:generation_tokens_total{{{M}}}[$__rate_interval]))', "generated"),
], 16, 23, w=8, unit="short"))
anatomy = dashboard("token-request-anatomy", "Dissecting an Inference Request: request anatomy",
                    "vLLM request lifecycle: TTFT, TPOT, stage breakdown and capacity signals. Works with vLLM and llm-d-inference-sim.",
                    p, [model_var])

# ---------------- GPU truth ----------------
g = []
H = 'Hostname=~"$host"'
g.append(row(1, "Is the GPU doing useful work?", 0))
g.append(ts(2, "“GPU util” vs real work", [
    (f'avg(DCGM_FI_DEV_GPU_UTIL{{{H}}}) / 100', "GPU util (field 203)"),
    (f'avg(DCGM_FI_PROF_SM_ACTIVE{{{H}}})', "SM active (1002)"),
    (f'avg(DCGM_FI_PROF_PIPE_TENSOR_ACTIVE{{{H}}})', "Tensor active (1004)"),
], 0, 1, w=24, h=9, unit="percentunit", maxv=1,
    desc="GPU util only means a kernel was resident. Tensor active shows how much matrix math ran. In our L40S runs: util 100%, tensor 0.1% to 34%."))
g.append(ts(3, "Memory bandwidth vs tensor math", [
    (f'avg(DCGM_FI_PROF_DRAM_ACTIVE{{{H}}})', "DRAM active (1005)"),
    (f'avg(DCGM_FI_PROF_PIPE_TENSOR_ACTIVE{{{H}}})', "Tensor active (1004)"),
], 0, 10, unit="percentunit", maxv=1, desc="Small batches are memory bound (high DRAM, low tensor). Batching shifts the balance."))
g.append(ts(4, "SM occupancy", [(f'avg(DCGM_FI_PROF_SM_OCCUPANCY{{{H}}})', "occupancy (1003)")], 12, 10, unit="percentunit", maxv=1))
g.append(ts(5, "Power", [(f'sum(DCGM_FI_DEV_POWER_USAGE{{{H}}})', "watts")], 0, 18, unit="watt"))
g.append(ts(6, "Framebuffer memory used", [(f'sum(DCGM_FI_DEV_FB_USED{{{H}}})', "used")], 12, 18, unit="decmbytes",
            desc="vLLM reserves most memory for the KV cache at startup, so this stays flat. Use vllm:kv_cache_usage_perc for KV pressure."))
host_var = {
    "name": "host", "label": "Host", "type": "query", "datasource": DS,
    "query": {"query": "label_values(DCGM_FI_DEV_GPU_UTIL, Hostname)", "refId": "A"},
    "definition": "label_values(DCGM_FI_DEV_GPU_UTIL, Hostname)",
    "includeAll": True, "multi": True, "allValue": ".*", "refresh": 2,
    "current": {"text": "All", "value": "$__all"},
}
gpu = dashboard("token-gpu-truth", "Dissecting an Inference Request: GPU truth",
                "DCGM profiling counters next to the classic GPU util number. Needs dcgm-exporter with dcp-metrics-included.csv.",
                g, [host_var])

for name, d in [("request-anatomy", anatomy), ("gpu-truth", gpu)]:
    with open(f"{OUT}/{name}.json", "w") as f:
        json.dump(d, f, indent=2)
        f.write("\n")
print("ok")
