"""Drive llm-d-inference-sim through the same shape as the L40S concurrency sweep.

Stages run back to back so the Grafana request-anatomy dashboard shows each step:
concurrency 1, 8, 32, 64 with unique prompts, then 16 clients sharing one long prefix
(prefix cache hits rise, TTFT falls). Standard library only.

usage: python3 sim_load.py [base_url] [seconds_per_stage]
"""
import json
import random
import sys
import threading
import time
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
STAGE_S = float(sys.argv[2]) if len(sys.argv) > 2 else 60
MODEL = "Qwen/Qwen2.5-7B-Instruct"
WORDS = "token gateway router prefill decode cache kernel tensor queue stream batch".split()
SHARED = " ".join(random.Random(7).choice(WORDS) for _ in range(900))


def prompt(shared):
    tail = " ".join(random.choice(WORDS) for _ in range(120))
    if shared:
        return SHARED + " " + tail
    return " ".join(random.choice(WORDS) for _ in range(1020)) + " " + tail


def one(shared):
    body = json.dumps({"model": MODEL, "prompt": prompt(shared), "max_tokens": 128, "ignore_eos": True}).encode()
    req = urllib.request.Request(f"{BASE}/v1/completions", body, {"content-type": "application/json"})
    try:
        urllib.request.urlopen(req, timeout=300).read()
    except Exception as e:  # keep going; the dashboard shows errors as missing throughput
        print("error:", e, file=sys.stderr)


def stage(name, clients, shared):
    stop = time.time() + STAGE_S
    def worker():
        while time.time() < stop:
            one(shared)
    ts = [threading.Thread(target=worker, daemon=True) for _ in range(clients)]
    print(f"{time.strftime('%H:%M:%S')} stage {name}: {clients} clients", flush=True)
    for t in ts:
        t.start()
    for t in ts:
        t.join()


if __name__ == "__main__":
    for name, c, shared in [("c1", 1, False), ("c8", 8, False), ("c32", 32, False), ("c64", 64, False), ("prefix", 16, True)]:
        stage(name, c, shared)
    print(f"{time.strftime('%H:%M:%S')} done", flush=True)
