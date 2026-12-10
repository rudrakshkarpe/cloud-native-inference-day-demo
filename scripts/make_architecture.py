"""Render the architecture diagram as hand-laid-out SVG, in light and dark variants.

Usage: python3 scripts/make_architecture.py charts

Visual language follows the llm-d docs (solid purple outline for the router, dashed purple
InferencePool, light component cards) and the OpenTelemetry Collector pipeline
(receivers -> processors -> exporters). Badges mark which signals each component emits.
"""
import os
import sys

OUT = sys.argv[1] if len(sys.argv) > 1 else "charts"
W, H = 1440, 1064
FONT = "Inter, 'Segoe UI', -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif"

THEMES = {
    "light": dict(bg="#ffffff", fg="#1f2328", muted="#59636e", line="#d1d9e0", panel="#f6f8fa", card="#ffffff",
                  purple="#8a4f8a", pstroke="#9f659f", pfill="#f6eff6",
                  green="#1a7f5a", gfill="#eaf6f0", blue="#4f62ad", bfill="#e9ecfb",
                  amber="#b45309", afill="#fdf3e3", badge_fg="#ffffff"),
    "dark": dict(bg="#0d1117", fg="#e6edf3", muted="#9198a1", line="#3d444d", panel="#151b23", card="#0d1117",
                 purple="#d6addb", pstroke="#b67fb6", pfill="#241a26",
                 green="#4cc38a", gfill="#0f241b", blue="#9aaaf0", bfill="#171e37",
                 amber="#e8a54b", afill="#2a1f0f", badge_fg="#0d1117"),
}


class SVG:
    def __init__(self, t):
        self.t = t
        self.parts = []

    def add(self, s):
        self.parts.append(s)

    def rect(self, x, y, w, h, fill, stroke, sw=1.5, rx=10, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def text(self, x, y, s, size=16, weight=400, fill=None, anchor="start"):
        fill = fill or self.t["fg"]
        s = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        self.add(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}">{s}</text>')

    def line(self, pts, color, sw=2, dash=None, end=True, start=False, marker=None):
        m = marker or color
        d = " ".join(f"{'M' if i == 0 else 'L'}{x},{y}" for i, (x, y) in enumerate(pts))
        dash_attr = f' stroke-dasharray="{dash}"' if dash else ""
        me = f' marker-end="url(#m-{m})"' if end else ""
        ms = f' marker-start="url(#m-{m})"' if start else ""
        self.add(f'<path d="{d}" fill="none" stroke="{self.t[color]}" stroke-width="{sw}"{dash_attr}{me}{ms} stroke-linejoin="round"/>')

    def step(self, x, y, n):
        self.add(f'<circle cx="{x}" cy="{y}" r="13" fill="{self.t["fg"]}"/>')
        self.text(x, y + 5, str(n), 15, 700, self.t["bg"], "middle")

    def badges(self, x2, y2, kinds):
        """Signal badges at the bottom-right corner of a box ending at (x2, y2)."""
        colors = {"T": "blue", "M": "amber", "G": "green", "P": "purple"}
        x = x2 - 18
        for k in reversed(kinds):
            self.add(f'<circle cx="{x}" cy="{y2 - 18}" r="11" fill="{self.t[colors[k]]}"/>')
            self.text(x, y2 - 13, k, 13, 700, self.t["badge_fg"], "middle")
            x -= 26

    def card(self, x, y, w, h, title, lines=(), stroke=None, fill=None, tsize=17, sw=1.5, badges=()):
        t = self.t
        self.rect(x, y, w, h, fill or t["card"], stroke or t["line"], sw)
        self.text(x + 14, y + 27, title, tsize, 700)
        for i, ln in enumerate(lines):
            self.text(x + 14, y + 50 + i * 22, ln, 16, 400, t["muted"])
        if badges:
            self.badges(x + w, y + h, badges)

    def render(self):
        t = self.t
        defs = "".join(
            f'<marker id="m-{c}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
            f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{t[c]}"/></marker>'
            for c in ["fg", "purple", "amber", "blue", "green", "muted"])
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" '
                f'font-family="{FONT}" role="img" aria-label="Architecture: request path through the llm-d router '
                f'and vLLM pods, with the observability pipeline">'
                f'<defs>{defs}</defs><rect width="{W}" height="{H}" fill="{t["bg"]}"/>' + "".join(self.parts) + "</svg>\n")


def draw(t):
    s = SVG(t)

    # ---------------- Cluster band ----------------
    s.rect(196, 16, 1220, 628, t["panel"], t["line"], 1.5, 16, "7 6")
    s.text(1398, 46, "Kubernetes cluster", 17, 600, t["muted"], "end")

    # Client
    s.rect(24, 132, 146, 76, t["card"], t["fg"], 2, 38)
    s.text(97, 166, "Client", 20, 700, anchor="middle")
    s.text(97, 190, "OpenAI API", 16, 400, t["muted"], "middle")

    # llm-d Router
    s.rect(220, 64, 420, 556, t["pfill"], t["pstroke"], 2, 14)
    s.text(240, 96, "llm-d Router", 22, 700, t["purple"])
    s.text(240, 119, "Gateway API Inference Extension", 16, 400, t["muted"])
    s.card(244, 136, 372, 72, "Proxy · Envoy", ["Istio / Envoy Gateway · HTTPRoute"], badges="T")

    s.rect(244, 262, 372, 212, t["card"], t["pstroke"], 2, 10)
    s.text(258, 289, "Endpoint Picker (EPP)", 18, 700)
    s.badges(616, 300, "TP")
    chips = [(262, 306, "Admission", "flow control", None), (442, 306, "Filters", "model · LoRA", None),
             (442, 394, "Scorers", "prefix · KV · load", "pstroke"), (262, 394, "Picker", "→ target pod", None)]
    for x, y, title, sub, st in chips:
        s.rect(x, y, 156, 64, t["panel"], t[st] if st else t["line"], 2 if st else 1.2, 8)
        s.text(x + 12, y + 26, title, 17, 700)
        s.text(x + 12, y + 48, sub, 16, 400, t["muted"])
    s.line([(418, 338), (440, 338)], "fg", 1.8)
    s.line([(520, 370), (520, 392)], "fg", 1.8)
    s.line([(442, 426), (420, 426)], "fg", 1.8)

    # KV-cache indexer (cylinder)
    x0, x1, yt, yb = 244, 616, 504, 590
    s.add(f'<path d="M{x0},{yt} A186,12 0 0 0 {x1},{yt} L{x1},{yb} A186,12 0 0 1 {x0},{yb} Z" '
          f'fill="{t["card"]}" stroke="{t["pstroke"]}" stroke-width="1.5"/>')
    s.add(f'<ellipse cx="{(x0 + x1) / 2}" cy="{yt}" rx="186" ry="12" fill="{t["pfill"]}" stroke="{t["pstroke"]}" stroke-width="1.5"/>')
    s.text(430, 548, "KV-cache indexer", 18, 700, anchor="middle")
    s.text(430, 571, "which pod holds which prefix", 16, 400, t["muted"], "middle")
    s.line([(520, 492), (520, 460)], "purple", 1.8, "5 4")

    # InferencePool with stacked pods
    s.rect(668, 64, 724, 556, "none", t["pstroke"], 2, 16, "9 6")
    s.text(688, 96, "InferencePool", 22, 700, t["purple"])
    s.text(688, 119, "N vLLM pods", 16, 400, t["muted"])
    s.rect(724, 152, 644, 436, t["card"], t["line"], 1.2, 12)
    s.rect(706, 144, 644, 436, t["card"], t["line"], 1.2, 12)
    s.rect(688, 136, 644, 436, t["card"], t["green"], 2, 12)
    s.text(706, 165, "vLLM pod", 20, 700, t["green"])
    s.text(876, 165, "Qwen2.5-7B-Instruct · 1× L40S · vLLM 0.32", 16, 400, t["muted"])

    s.card(706, 184, 144, 370, "API server", ["tokenize", "detokenize", "SSE stream", "", "exposes", "/metrics", "OTel spans"], tsize=18, badges="TMP")

    s.rect(880, 184, 212, 370, t["panel"], t["line"], 1.2, 10)
    s.text(894, 211, "EngineCore", 18, 700)
    s.card(894, 228, 184, 142, "Scheduler", ["waiting → running", "chunked prefill", "preemption"],
           stroke=t["pstroke"], sw=2, badges="P")
    s.card(894, 394, 184, 146, "KV cache mgr", ["16-token blocks", "448k tokens", "prefix cache", "evicts LRU-freed"], badges="M")
    s.line([(986, 374), (986, 390)], "fg", 1.6, start=True)

    s.rect(1124, 184, 196, 370, t["gfill"], t["green"], 1.5, 10)
    s.text(1138, 211, "GPU worker", 18, 700, t["green"])
    s.card(1138, 228, 168, 128, "Prefill", ["prompt → KV cache", "346 ms / 1,024 tok"], stroke=t["green"])
    s.card(1138, 378, 168, 128, "Decode", ["1 token per step", "34 ms TPOT @ 32"], stroke=t["green"])
    s.line([(1222, 358), (1222, 376)], "fg", 1.8)
    s.badges(1320, 554, "GP")
    s.text(1138, 538, "86% GEMM", 16, 600, t["muted"])

    # in-pod links
    s.line([(853, 300), (877, 300)], "fg", 1.6, start=True)
    s.line([(1095, 300), (1121, 300)], "fg", 1.6, start=True)

    # Request path
    s.line([(170, 170), (242, 170)], "fg", 2.6)
    s.step(206, 148, 1)
    s.line([(330, 210), (330, 260)], "fg", 2.6, start=True)
    s.step(304, 235, 2)
    s.text(346, 241, "ext-proc: which pod?", 16, 600)
    s.line([(616, 196), (704, 196)], "fg", 2.6)
    s.step(654, 176, 3)
    s.line([(842, 184), (842, 40), (97, 40), (97, 130)], "fg", 2.6)
    s.step(470, 40, 4)
    s.text(492, 34, "stream tokens back · SSE", 16, 600)

    # Feedback to the router
    s.line([(986, 540), (986, 604), (430, 604), (430, 594)], "purple", 1.8, "6 5")
    s.text(998, 612, "KV events · ZMQ", 16, 600, t["purple"])
    s.line([(704, 440), (600, 440)], "amber", 1.8, "6 5")

    # ---------------- Observability band ----------------
    s.rect(24, 666, 1392, 382, t["panel"], t["line"], 1.5, 16)
    s.text(48, 700, "Observability", 22, 700)

    # drops from the cluster
    s.line([(340, 646), (340, 722)], "blue", 2)
    s.text(352, 662, "T  spans · OTLP gRPC", 16, 600, t["blue"])
    s.line([(1070, 646), (1070, 738)], "amber", 2)
    s.text(1082, 662, "M  scrape /metrics", 16, 600, t["amber"])
    s.line([(1306, 646), (1306, 752)], "green", 2)
    s.text(1318, 662, "G  counters", 16, 600, t["green"])

    # OTel Collector pipeline
    s.rect(48, 724, 592, 140, t["bfill"], t["blue"], 2, 12)
    s.text(64, 752, "OpenTelemetry Collector", 19, 700, t["blue"])
    s.card(64, 768, 140, 80, "Receivers", ["otlp :4317"], fill=t["card"])
    s.card(228, 768, 220, 80, "Processors", ["tail_sampling:", "slow · errors · 1%"], fill=t["card"])
    s.card(472, 768, 152, 80, "Exporters", ["otlp → Jaeger"], fill=t["card"])
    s.line([(204, 808), (226, 808)], "blue", 1.8)
    s.line([(448, 808), (470, 808)], "blue", 1.8)
    s.card(680, 762, 168, 72, "Jaeger", ["one trace / request"], stroke=t["blue"])
    s.line([(640, 798), (678, 798)], "blue", 2)

    s.card(950, 740, 230, 110, "Prometheus", ["vllm:* · 379 series", "DCGM_FI_* counters"], stroke=t["amber"])
    s.card(1218, 754, 176, 82, "dcgm-exporter", ["SM · tensor · DRAM"], stroke=t["green"])
    s.line([(1218, 795), (1182, 795)], "green", 2)

    s.card(680, 904, 500, 76, "Grafana", ["dashboards: request anatomy · GPU truth"], stroke=t["fg"], tsize=19)
    s.line([(764, 834), (764, 902)], "blue", 2)
    s.line([(1064, 850), (1064, 902)], "amber", 2)

    # On-demand profilers
    s.rect(48, 884, 592, 136, t["card"], t["purple"], 1.5, 12, "6 5")
    s.text(64, 912, "On demand · seconds", 18, 700, t["purple"])
    s.card(64, 926, 168, 80, "py-spy", ["Python stacks"], fill=t["panel"])
    s.card(244, 926, 200, 80, "PyTorch profiler", ["kernels → Perfetto"], fill=t["panel"])
    s.card(456, 926, 168, 80, "Nsight Systems", ["NVTX steps"], fill=t["panel"])

    # Legend
    lx, ly = 700, 1014
    items = [("T", "blue", "traces"), ("M", "amber", "metrics"), ("G", "green", "GPU counters"), ("P", "purple", "profiler attaches")]
    for k, c, label in items:
        s.add(f'<circle cx="{lx}" cy="{ly - 5}" r="11" fill="{t[c]}"/>')
        s.text(lx, ly, k, 13, 700, t["badge_fg"], "middle")
        s.text(lx + 18, ly, label, 16, 400, t["muted"])
        lx += 40 + len(label) * 8.6
    s.line([(lx, ly - 5), (lx + 36, ly - 5)], "purple", 1.8, "6 5")
    s.text(lx + 44, ly, "feedback", 16, 400, t["muted"])
    s.text(1394, 1036, "① request  ② pick a pod  ③ route  ④ stream back", 16, 600, t["muted"], "end")
    return s.render()


os.makedirs(OUT, exist_ok=True)
for mode, t in THEMES.items():
    with open(f"{OUT}/architecture-{mode}.svg", "w") as f:
        f.write(draw(t))
print("wrote", OUT + "/architecture-{light,dark}.svg")
