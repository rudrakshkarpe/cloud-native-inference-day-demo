// Dissecting an Inference Request — slide content, scenes and speaker notes.
// Numbers come from data.js (generated from the demo repo's summary.json). Do not type numbers by hand
// unless the source is named next to them.
// Content slides: kicker (eyebrow), title, lede (one mono line), tool (pill), scene (the visual, 1408 × 560).
(() => {
  const D = window.DECK_DATA;
  const ms = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 1 : 2)} s` : `${Math.round(v)} ms`);
  const pct = (v, d = 1) => `${(+v).toFixed(d)}%`;
  const REPO = 'github.com/rudrakshkarpe/cloud-native-inference-day-demo';
  const W = 1408;
  const H = 560;
  const svg = (body, w = W, h = H) => `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
  const arrowDefs = `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="arrow"/></marker>
    <marker id="ahm" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(--border)"/></marker></defs>`;
  const box = (x, y, w, h, title, sub = '', cls = 'box', s = '') => `<g${s ? ` data-s="${s}"` : ''}>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" class="${cls}"/>
    <text x="${x + 14}" y="${y + 26}" font-size="14" font-weight="500" class="t-accent" letter-spacing="1.5">${title}</text>
    ${[].concat(sub).filter(Boolean).map((t, k) => `<text x="${x + 14}" y="${y + 48 + k * 20}" font-size="13" class="t-muted">${t}</text>`).join('')}</g>`;
  const badge = (x, y, n, s) => `<g data-s="${s}" class="fade"><circle cx="${x}" cy="${y}" r="15" style="fill:var(--accent)"/><text x="${x}" y="${y + 5}" font-size="14" text-anchor="middle" class="t-on-fill" font-weight="600">${n}</text></g>`;
  const label = (x, y, t, cls = 't-muted', extra = '') => `<text x="${x}" y="${y}" font-size="13" font-weight="500" class="${cls}" letter-spacing="1.6" ${extra}>${t}</text>`;

  // vertical bar chart: items [{label, value, text}] — bars start at zero, shared axis
  function vbars({ x, y, w, h, items, max, s, title, unit = '', hot = -1 }) {
    const gap = w / items.length;
    const bw = Math.min(84, gap * 0.55);
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const yy = y + h - f * h;
      return `<line x1="${x}" x2="${x + w}" y1="${yy}" y2="${yy}" class="grid"/><text x="${x - 12}" y="${yy + 5}" font-size="13" text-anchor="end" class="t-muted">${Math.round(f * max).toLocaleString()}${unit}</text>`;
    }).join('');
    const bars = items.map((it, k) => {
      const bh = Math.max(2, (it.value / max) * h);
      const bx = x + gap * k + (gap - bw) / 2;
      return `<g><rect x="${bx}" y="${y + h - bh}" width="${bw}" height="${bh}" rx="4" class="grow-y ${k === hot ? 'f-warn' : 'f-accent'}" data-s="${s}" style="transition-delay:${k * 0.12}s"/>
        <text x="${bx + bw / 2}" y="${y + h - bh - 12}" font-size="18" font-weight="500" text-anchor="middle" data-s="${s}" class="fade" style="transition-delay:${0.4 + k * 0.12}s">${it.text}</text>
        <text x="${bx + bw / 2}" y="${y + h + 26}" font-size="15" text-anchor="middle" class="t-muted">${it.label}</text></g>`;
    }).join('');
    return `${label(x, y - 24, title)}${ticks}${bars}`;
  }

  // Title-slide hero: the llm-d request path from the demo repo's architecture diagram, drawn as glass cards.
  // Static on purpose. Same components and labels as charts/architecture-*.svg in the demo repo.
  function heroArch() {
    const g = (id, top, bottom) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:${top}"/><stop offset="1" style="stop-color:${bottom}"/></linearGradient>`;
    const tint = (c, a) => `color-mix(in srgb, var(${c}) ${a}%, var(--surface))`;
    const card = (x, y, w, h, title, lines, tone = 'card', stroke = 'var(--border)', rx = 12) => `
      <g filter="url(#ha-soft)">
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="url(#ha-${tone})" style="stroke:${stroke}" stroke-width="1.2"/>
        <rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${Math.min(26, h / 2)}" rx="${rx - 1.5}" fill="url(#ha-shine)"/>
      </g>
      <text x="${x + 14}" y="${y + 24}" font-size="14.5" class="h">${title}</text>
      ${lines.map((t, k) => `<text x="${x + 14}" y="${y + 44 + k * 17}" font-size="11.5" class="t-muted">${t}</text>`).join('')}`;
    const chip = (x, y, w, t, c) => `<rect x="${x}" y="${y}" width="${w}" height="24" rx="12" style="fill:${tint(c, 12)};stroke:${tint(c, 45)}"/><text x="${x + w / 2}" y="${y + 16}" font-size="11" text-anchor="middle" style="fill:var(${c})">${t}</text>`;
    const step = (x, y, n) => `<circle cx="${x}" cy="${y}" r="10" style="fill:var(--ink)"/><text x="${x}" y="${y + 4}" font-size="11" font-weight="600" text-anchor="middle" style="fill:var(--surface)">${n}</text>`;
    const mk = (id, c) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" style="fill:var(${c})"/></marker>`;
    return `<svg viewBox="-24 -16 708 650" width="100%" height="100%" style="overflow:visible" preserveAspectRatio="xMidYMid meet" role="img" aria-label="llm-d architecture: client, llm-d Router with Envoy and Endpoint Picker, InferencePool of vLLM pods, and the observability stack">
      <defs>
        ${g('ha-panel', 'var(--glass-hi)', 'var(--glass-lo)')}
        ${g('ha-card', 'var(--surface)', tint('--accent', 4))}
        ${g('ha-violet', tint('--violet', 11), tint('--violet', 4))}
        ${g('ha-blue', tint('--accent', 10), tint('--accent', 3))}
        ${g('ha-teal', tint('--cool', 16), tint('--cool', 5))}
        ${g('ha-amber', tint('--warn', 12), tint('--warn', 4))}
        <linearGradient id="ha-shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" style="stop-opacity:var(--shine)"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <filter id="ha-shadow" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="14" stdDeviation="18" style="flood-color:var(--shadow-c)" flood-opacity=".16"/></filter>
        <filter id="ha-soft" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="3" stdDeviation="4" style="flood-color:var(--shadow-c)" flood-opacity=".10"/></filter>
        ${mk('ha-a', '--ink')}${mk('ha-v', '--violet')}${mk('ha-b', '--accent')}${mk('ha-w', '--warn')}${mk('ha-m', '--muted')}
      </defs>
      <rect x="2" y="2" width="656" height="596" rx="28" fill="url(#ha-panel)" filter="url(#ha-shadow)" style="stroke:var(--glass-edge)" stroke-width="1.5"/>

      <!-- client -->
      <g filter="url(#ha-soft)"><rect x="24" y="58" width="112" height="56" rx="28" fill="url(#ha-card)" style="stroke:var(--ink)" stroke-width="1.6"/></g>
      <text x="80" y="82" font-size="15" text-anchor="middle" class="h">Client</text>
      <text x="80" y="100" font-size="11" text-anchor="middle" class="t-muted">OpenAI API</text>

      <!-- llm-d router -->
      <rect x="160" y="26" width="476" height="194" rx="18" fill="url(#ha-violet)" style="stroke:var(--violet)" stroke-width="1.6"/>
      <text x="178" y="52" font-size="16" font-weight="600" class="h" style="fill:var(--violet)">llm-d Router</text>
      <text x="178" y="70" font-size="11" class="t-muted">Gateway API Inference Extension</text>
      ${card(178, 84, 196, 58, 'Proxy · Envoy', ['HTTPRoute · ext-proc'])}
      ${card(420, 84, 198, 58, 'Endpoint Picker', ['filters → scorers → pick'])}
      ${chip(178, 158, 108, 'flow control', '--violet')}
      ${chip(420, 158, 58, 'prefix', '--violet')}${chip(484, 158, 44, 'KV', '--violet')}${chip(534, 158, 52, 'load', '--violet')}
      <path d="M376,113 L416,113" fill="none" style="stroke:var(--violet)" stroke-width="1.6" marker-start="url(#ha-v)" marker-end="url(#ha-v)"/>
      <text x="396" y="105" font-size="10" text-anchor="middle" style="fill:var(--violet)">pod?</text>


      <!-- inference pool -->
      <rect x="24" y="238" width="612" height="226" rx="18" fill="url(#ha-blue)" style="stroke:var(--violet)" stroke-width="1.4" stroke-dasharray="6 5"/>
      <text x="40" y="260" font-size="13" font-weight="600" class="h" style="fill:var(--violet)">InferencePool · N vLLM pods</text>
      <rect x="52" y="270" width="572" height="182" rx="14" style="fill:var(--surface);stroke:var(--border)" opacity=".7"/>
      <rect x="46" y="275" width="572" height="182" rx="14" style="fill:var(--surface);stroke:var(--border)" opacity=".85"/>
      <g filter="url(#ha-soft)"><rect x="38" y="280" width="574" height="174" rx="14" fill="url(#ha-card)" style="stroke:var(--accent)" stroke-width="1.6"/></g>
      <text x="54" y="303" font-size="15" font-weight="600" class="h" style="fill:var(--accent)">vLLM pod</text>
      <text x="132" y="303" font-size="11" class="t-muted">Qwen2.5-7B · 1× L40S · vLLM 0.32</text>
      ${card(54, 316, 166, 124, 'API server', ['tokenize', 'detokenize', 'SSE stream', '/metrics · spans'])}
      ${card(234, 316, 178, 124, 'EngineCore', ['scheduler', 'KV cache · 448k tok', 'prefix cache', 'chunked prefill'], 'blue', 'color-mix(in srgb, var(--accent) 45%, var(--border))')}
      ${card(426, 316, 172, 124, 'GPU worker', ['prefill · decode', 'CUDA graphs', '86% GEMM', 'flash attention'], 'teal', 'var(--cool)')}
      <path d="M220,378 L232,378" fill="none" style="stroke:var(--muted)" stroke-width="1.4" marker-start="url(#ha-m)" marker-end="url(#ha-m)"/>
      <path d="M412,378 L424,378" fill="none" style="stroke:var(--muted)" stroke-width="1.4" marker-start="url(#ha-m)" marker-end="url(#ha-m)"/>

      <!-- request path -->
      <path d="M136,86 L178,104" fill="none" style="stroke:var(--ink)" stroke-width="1.8" marker-end="url(#ha-a)"/>
      <path d="M330,142 L330,278" fill="none" style="stroke:var(--ink)" stroke-width="1.8" marker-end="url(#ha-a)"/>
      ${step(150, 76, 1)}${step(396, 132, 2)}${step(316, 252, 3)}
      <!-- feedback: KV events to the scorers -->
      <path d="M380,316 L380,232 L556,232 L556,186" fill="none" style="stroke:var(--warn)" stroke-width="1.5" stroke-dasharray="5 4" marker-end="url(#ha-w)"/>
      <text x="548" y="208" font-size="10.5" text-anchor="end" style="fill:var(--warn)">KV events · load</text>

      <!-- tokens stream back -->
      <path d="M54,424 L12,424 L12,128 L44,128 L52,118" fill="none" style="stroke:var(--accent)" stroke-width="1.6" stroke-dasharray="5 4" marker-end="url(#ha-b)"/>
      <text x="0" y="0" font-size="10.5" transform="translate(9,330) rotate(-90)" text-anchor="middle" style="fill:var(--accent)">tokens stream back · SSE</text>
      ${step(12, 196, 4)}

      <!-- observability -->
      <text x="24" y="494" font-size="11" font-weight="600" class="t-muted" letter-spacing="1.6">OBSERVABILITY</text>
      ${['spans', '/metrics', 'counters'].map((t, k) => `<path d="M${180 + k * 208},454 L${180 + k * 208},510" fill="none" style="stroke:var(--muted)" stroke-width="1.2" stroke-dasharray="3 4" marker-end="url(#ha-m)"/><text x="${188 + k * 208}" y="${486}" font-size="10" class="t-muted">${t}</text>`).join('')}
      ${card(24, 512, 196, 66, 'OTel → Jaeger', ['traces · tail sampling'], 'blue', 'color-mix(in srgb, var(--accent) 45%, var(--border))')}
      ${card(232, 512, 196, 66, 'Prometheus → Grafana', ['vllm:* · 379 series'], 'amber', 'color-mix(in srgb, var(--warn) 50%, var(--border))')}
      ${card(440, 512, 196, 66, 'DCGM exporter', ['SM · tensor · DRAM'], 'teal', 'var(--cool)')}
    </svg>`;
  }

  const ST = D.stages;

  // Slide 8 panel: two small multiples, because decode (seconds) would hide queue and prefill (milliseconds).
  function anatomyPanel() {
    const C = [1, 8, 32, 64];
    const w = 988, h = 420, pad = 56, mid = 520;
    const ttft = C.map((c) => (ST[c].queue + ST[c].prefill) * 1000);
    const maxA = Math.ceil(Math.max(...ttft) / 100) * 100;
    const maxB = Math.ceil(Math.max(...C.map((c) => ST[c].decode)) / 2) * 2;
    const plot = (x0, x1, max, fmt, bars, title) => {
      const top = 58, bot = h - 54, ph = bot - top, gap = (x1 - x0) / C.length, bw = Math.min(70, gap * 0.52);
      const grid = [0, 0.5, 1].map((f) => `<line x1="${x0}" x2="${x1}" y1="${bot - f * ph}" y2="${bot - f * ph}" class="grid"/><text x="${x0 - 10}" y="${bot - f * ph + 5}" font-size="13" text-anchor="end" class="t-muted">${fmt(f * max)}</text>`).join('');
      const body = C.map((c, k) => {
        const bx = x0 + gap * k + (gap - bw) / 2;
        let y = bot;
        const segs = bars(c).map(([v, cls, op], j) => {
          const bh = Math.max(v > 0 ? 3 : 0, (v / max) * ph); y -= bh;
          return `<rect x="${bx}" y="${y}" width="${bw}" height="${bh}" rx="3" class="${cls} rise" style="opacity:${op};animation-delay:${0.15 + k * 0.18 + j * 0.25}s"/>`;
        }).join('');
        const tot = bars(c).reduce((a, [v]) => a + v, 0);
        return `${segs}<text x="${bx + bw / 2}" y="${y - 12}" font-size="17" font-weight="600" text-anchor="middle" class="late" style="animation-delay:${0.7 + k * 0.18}s">${fmt(tot, true)}</text>
          <text x="${bx + bw / 2}" y="${bot + 26}" font-size="15" text-anchor="middle" class="t-muted">c=${c}</text>`;
      }).join('');
      return `${label(x0, 30, title)}${grid}${body}`;
    };
    const msf = (v, exact) => (exact ? `${Math.round(v)} ms` : `${Math.round(v)}`);
    const sf = (v, exact) => (exact ? `${v.toFixed(1)} s` : `${Math.round(v)} s`);
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%">
      ${plot(pad + 20, mid - 40, maxA, msf, (c) => [[ST[c].queue * 1000, 'f-warn', 1], [ST[c].prefill * 1000, 'f-accent', 1]], 'BEFORE THE FIRST TOKEN · MS')}
      <rect x="${pad + 20}" y="${h - 22}" width="12" height="12" rx="2" class="f-warn"/><text x="${pad + 38}" y="${h - 12}" font-size="13">queue</text>
      <rect x="${pad + 104}" y="${h - 22}" width="12" height="12" rx="2" class="f-accent"/><text x="${pad + 122}" y="${h - 12}" font-size="13">prefill</text>
      <line x1="${mid}" x2="${mid}" y1="20" y2="${h - 20}" class="grid"/>
      ${plot(mid + 70, w - 30, maxB, sf, (c) => [[ST[c].decode, 'f-accent', 0.45]], 'DECODE · SECONDS')}
    </svg>`;
  }

  // Slide 10 panel: the four DCGM runs back to back, drawn left to right like a dashboard replay.
  function dcgmPanel() {
    const C = [1, 8, 32, 64];
    const w = 898, h = 262, x0 = 58, x1 = w - 18, top = 34, bot = h - 18;
    const n = C.reduce((a, c) => a + D.dcgm_series[c].points.length, 0);
    const sx = (x1 - x0) / (n - 1), sy = (v) => bot - (v / 100) * (bot - top);
    let i = 0;
    const pts = [[], [], []], seps = [];
    C.forEach((c, k) => {
      const P = D.dcgm_series[c].points;
      seps.push([x0 + i * sx, c, P.length]);
      P.forEach((r) => { r.forEach((v, j) => pts[j].push(`${(x0 + i * sx).toFixed(1)},${sy(v).toFixed(1)}`)); i++; });
    });
    const grid = [0, 25, 50, 75, 100].map((v) => `<line x1="${x0}" x2="${x1}" y1="${sy(v)}" y2="${sy(v)}" class="grid"/><text x="${x0 - 10}" y="${sy(v) + 4}" font-size="12" text-anchor="end" class="t-muted">${v}%</text>`).join('');
    const sep = seps.map(([x, c, len], k) => `${k ? `<line x1="${x}" x2="${x}" y1="${top - 8}" y2="${bot}" style="stroke:var(--border)" stroke-dasharray="4 4"/>` : ''}<text x="${x + (len * sx) / 2}" y="${top - 14}" font-size="14" font-weight="600" text-anchor="middle" class="t-muted">c=${c}</text>`).join('');
    const line = (j, color, wdt) => `<polyline points="${pts[j].join(' ')}" fill="none" style="stroke:${color}" stroke-width="${wdt}" stroke-linejoin="round"/>`;
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="none">
      <defs><clipPath id="dcgm-wipe"><rect x="0" y="0" width="${w}" height="${h}" class="wipe"/></clipPath></defs>${grid}${sep}
      <g clip-path="url(#dcgm-wipe)">${line(2, 'var(--warn-fill)', 2)}${line(0, 'var(--good)', 2.2)}${line(1, 'var(--accent-fill)', 3)}</g></svg>`;
  }

  window.CHAPTERS = ['The map', 'Seven layers', 'Three cases', 'Take home'];

  const sweep = D.sweep;
  const tr = D.traces;
  const tA = D.torch.async;
  const tS = D.torch.noasync;
  const kv = D.kv;

  window.SLIDES = [
    // ---------------------------------------------------------------- 01
    {
      chapter: 0, layout: 'title', short: 'Title', time: '0:30',
      scene: () => `
        <div style="flex:1;min-width:0">
          <img class="logo" src="assets/cncg-new-delhi.png" alt="Cloud Native Community Groups New Delhi"/>
          <div class="event">Cloud Native Inference Day · New Delhi</div>
          <h1>Dissecting an <em>inference</em> request</h1>
          <p class="sub">From Cloud-Native Infrastructure to GPU Execution</p>
          <p class="byline">Rudraksh Karpe <span>· AI Inference Engineer, Simplismart</span></p>
        </div>
        <div class="hero">${heroArch()}</div>`,
      notes: [
        'Good morning. When a user says "the model is slow", what they mean is: I waited for my token. Today we dissect one request, from the cloud-native layers down to the GPU, and ask where its time went.',
        'Everything in this talk is measured on one NVIDIA L40S, running Qwen 2.5 7B on vLLM 0.32. The raw data, scripts and dashboards are public, and I will share the link at the end.',
      ],
    },
    // ---------------------------------------------------------------- 02
    {
      chapter: 0, layout: 'speaker', short: 'Who I am', time: '0:20',
      scene: () => `
        <img src="assets/speaker-photo.png" alt="Rudraksh Karpe"/>
        <div>
          <h1>Rudraksh Karpe</h1>
          <p class="role">AI Inference Engineer <span>· Simplismart</span></p>
          <ul><li>AI builder</li><li>Builds AI inference systems</li><li>GSoC mentor &amp; contributor</li><li>Traveler at heart</li></ul>
          <a href="https://rudrakshkarpe.com">rudrakshkarpe.com ↗</a>
        </div>`,
      notes: [
        'I am Rudraksh. I work on inference at Simplismart, so most of my week is spent on exactly this question: a request was slow, where did the time go?',
      ],
    },
    // ---------------------------------------------------------------- 03
    {
      chapter: 0, short: 'The incident', time: '1:00', kicker: 'The incident',
      title: 'Every dashboard is green.',
      lede: `Yet one request waited ${ms(tr.time_to_first_token.p99 * 1000)} for its first token. Which tool tells you why?`,
      scene: () => `
        <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:16px;height:178px">
          ${[
            ['Availability', '100%', '0 failed of 192'],
            ['Output tok/s', `${Math.round(D.overhead.otel_c32)}`, 'steady'],
            ['TTFT p50', ms(tr.time_to_first_token.p50 * 1000), 'under SLO'],
            ['TPOT p50', `${sweep[32].p50_tpot_ms.toFixed(1)} ms`, 'under SLO'],
            ['GPU utilization', `${Math.round(D.dcgm[32].gpu_util_pct)}%`, 'fully used?'],
            ['Errors', '0', 'none'],
          ].map(([k, v, s], i) => `<div class="card" style="padding:20px 20px 18px;display:grid;align-content:space-between">
              <span class="label">${k}</span>
              <b class="num">${v}</b>
              <span style="color:var(--good);font:14px var(--mono)">● ${s}</span>
              ${i === 4 ? '<span data-s="3" class="warn" style="position:absolute;bottom:16px;right:16px;font:500 14px var(--mono)">is it?</span>' : ''}</div>`).join('')}
        </div>
        <div data-s="1" class="card alarm" style="margin-top:24px;padding:22px 26px;display:grid;grid-template-columns:auto 1fr auto;gap:26px;align-items:center">
          <span class="label bad">Slow request</span>
          <span style="font:17px var(--mono)">llm_request · 1,024 in · 256 out · same shape as every other request</span>
          <b class="num bad" style="font-size:40px">TTFT ${ms(tr.time_to_first_token.p99 * 1000)}</b>
        </div>
        <p data-s="2" style="margin-top:36px;color:var(--ink);font:500 30px var(--head);letter-spacing:-.01em">Gateway? Router? Queue? Prefill? GPU? <span class="muted">Seven layers, seven tools.</span></p>
        <p data-s="3" style="margin-top:14px;font:500 30px var(--head);letter-spacing:-.01em">Tracing finds the slow stage. <span class="accent">Profiling explains it.</span></p>`,
      notes: [
        'Here is a normal on-call moment. Availability 100%. Throughput steady. Median time to first token half a second. And the GPU at 99 percent. Everything is green.',
        '[→ reveal] But one user complains. Their request took 2.3 seconds before the first token appeared. Same prompt size as everyone else. This is the p99 TTFT from our own traces.',
        '[→ reveal] Where did that time go? The gateway, the router, the queue, prefill, the GPU? Each of these layers needs a different tool. Most teams only have the first two.',
        '[→ reveal] The thesis of this talk: tracing finds the slow stage, profiling explains it. Keep an eye on that GPU utilization tile. It is lying, and we will prove it.',
      ],
    },
    // ---------------------------------------------------------------- 04
    {
      chapter: 0, short: 'One request, two clocks', time: '1:05', kicker: 'Anatomy of a request',
      title: 'One request, two clocks.',
      lede: 'Split every latency question into TTFT and TPOT first. Different causes, different tools.',
      scene: () => svg(`${arrowDefs}
        ${label(0, 20, 'ONE TRACED REQUEST · vLLM llm_request SPAN · CONCURRENCY 32 · 1,024 IN / 256 OUT')}
        <line x1="0" y1="214" x2="${W}" y2="214" class="grid"/>
        <g data-s="1">
          <rect x="0" y="150" width="4" height="64" class="f-warn"/>
          <text x="0" y="138" font-size="14" class="t-warn">queue 0.01 ms</text>
          <rect x="6" y="150" width="300" height="64" rx="4" class="f-accent"/>
          <text x="20" y="188" font-size="17" font-weight="500" class="t-on-fill">prefill 327 ms</text>
          <rect x="310" y="150" width="146" height="64" rx="4" class="f-cool"/>
          <text x="320" y="176" font-size="13" class="t-on-fill">API · detok ·</text><text x="320" y="196" font-size="13" class="t-on-fill">1st SSE 158 ms</text>
          <path d="M0,112 L0,102 L456,102 L456,112" fill="none" style="stroke:var(--accent)" stroke-width="2"/>
          <text x="228" y="88" font-size="26" text-anchor="middle" class="h" style="fill:var(--accent)">TTFT 485 ms</text>
          <text x="228" y="60" font-size="14" text-anchor="middle" class="t-muted">time to first token</text>
        </g>
        <g data-s="2">
          <text x="472" y="192" font-size="24" class="t-muted">//</text>
          ${Array.from({ length: 64 }, (_, k) => `<rect x="${512 + k * 14}" y="156" width="7" height="52" rx="2" class="f-accent" style="opacity:0;animation:tick .01s ${0.3 + k * 0.035}s forwards"/>`).join('')}
          <path d="M512,232 L512,242 L1404,242 L1404,232" fill="none" style="stroke:var(--accent)" stroke-width="2"/>
          <text x="958" y="274" font-size="26" text-anchor="middle" class="h" style="fill:var(--accent)">TPOT 33.9 ms × 255 tokens</text>
          <text x="958" y="300" font-size="14" text-anchor="middle" class="t-muted">decode 8.64 s · one token per engine step · each bar = 4 tokens</text>
        </g>
        <g data-s="3">
          <rect x="0" y="342" width="684" height="200" rx="12" class="box"/>
          <text x="28" y="384" font-size="22" class="h">TTFT · what the user waits for</text>
          <text x="28" y="422" font-size="16">Grows with queueing, prompt length,</text>
          <text x="28" y="446" font-size="16">cache misses and routing.</text>
          <text x="28" y="500" font-size="15" class="t-muted">Look at: queue time, prefill time, prefix-cache hits.</text>
          <rect x="724" y="342" width="684" height="200" rx="12" class="box"/>
          <text x="752" y="384" font-size="22" class="h">TPOT · how fast the stream reads</text>
          <text x="752" y="422" font-size="16">Grows with batch size, KV pressure,</text>
          <text x="752" y="446" font-size="16">preemption and CPU gaps between steps.</text>
          <text x="752" y="500" font-size="15" class="t-muted">Look at: running requests, KV usage, preemptions.</text>
        </g>
        <style>@keyframes tick{to{opacity:.9}}</style>`),
      notes: [
        'Before any tool, one mental model. A request has two clocks.',
        '[→ reveal] Clock one, time to first token. In this real span, queue time was almost zero, prefill took 327 milliseconds, and another 158 went to the API server, detokenizing and sending the first event. 485 milliseconds total.',
        '[→ reveal] Clock two, time per output token. Decode produces one token per engine step. 255 more tokens at 34 milliseconds each, 8.6 seconds.',
        '[→ reveal] These two clocks break for different reasons. TTFT is about waiting: queues, long prompts, cache misses. TPOT is about the batch: how many requests share each step, and whether the KV cache is full. So the first question for any slow request is always: which clock?',
      ],
    },
    // ---------------------------------------------------------------- 05
    {
      chapter: 0, short: 'The map', time: '1:15', kicker: 'The map',
      title: 'Seven layers between a prompt and a kernel.',
      lede: 'llm-d routes the request, vLLM serves it, and every layer emits a different signal.',
      scene: () => `
        <div style="position:absolute;left:0;top:0;bottom:0;width:930px">${svg(`${arrowDefs}
        <rect x="176" y="30" width="856" height="370" rx="10" class="box-dash"/>
        <text x="192" y="54" font-size="12" class="t-muted" letter-spacing="1.5">KUBERNETES · llm-d</text>
        ${box(20, 140, 130, 76, 'CLIENT', 'SDK / curl')}
        ${box(200, 100, 170, 84, 'GATEWAY', 'Envoy proxy')}
        ${box(200, 262, 170, 100, 'ENDPOINT PICKER', ['filters → scorers', 'prefix · load · KV'])}
        <rect x="400" y="70" width="616" height="310" rx="10" class="box-strong"/>
        <text x="416" y="96" font-size="13" font-weight="500" class="t-accent" letter-spacing="1.5">vLLM POD · Qwen2.5-7B · 1× L40S</text>
        ${box(416, 116, 170, 244, 'API SERVER', ['tokenize', 'detokenize', 'SSE stream'])}
        ${box(606, 116, 190, 244, 'ENGINECORE', ['scheduler', 'KV cache manager', '448k tokens', 'chunked prefill'])}
        ${box(816, 116, 184, 244, 'GPU WORKER', ['prefill · decode', 'CUDA graphs', 'GEMM · attention'])}
        <g data-s="1">
          <path d="M150,170 L196,150" class="wire" marker-end="url(#ah)"/>
          <path d="M285,184 L285,258" class="wire" marker-end="url(#ah)"/>
          <text x="296" y="218" font-size="12" class="t-accent">ext-proc</text><text x="296" y="234" font-size="12" class="t-accent">which pod?</text>
          <path d="M370,142 L412,142" class="wire" marker-end="url(#ah)"/>
          <path d="M586,200 L602,200" class="wire" marker-end="url(#ah)"/>
          <path d="M796,200 L812,200" class="wire" marker-end="url(#ah)"/>
          <path d="M300,100 L300,18 L85,18 L85,136" class="wire flow-dash" style="stroke:var(--cool)" marker-end="url(#ah)"/>
          <text x="316" y="23" font-size="12" class="t-cool">tokens stream back · SSE</text>
          <path d="M700,360 L700,392 L330,392 L330,366" class="wire flow-dash" style="opacity:.55" marker-end="url(#ah)"/>
          <text x="708" y="375" font-size="11" class="t-muted">KV events + load → scorers</text>
        </g>
        <g data-s="2">
          ${box(176, 450, 210, 80, 'OTEL COLLECTOR', 'tail sampling')}
          ${box(176, 570, 210, 60, 'JAEGER', '')}
          ${box(416, 450, 190, 80, 'PROMETHEUS', 'vllm:* metrics')}
          ${box(416, 570, 190, 60, 'GRAFANA', '')}
          ${box(816, 450, 184, 80, 'DCGM EXPORTER', 'GPU counters')}
          <rect x="636" y="570" width="364" height="60" rx="8" class="box-dash"/>
          <text x="652" y="596" font-size="13" font-weight="500" class="t-accent" letter-spacing="1.5">ON DEMAND · SECONDS</text>
          <text x="652" y="618" font-size="12" class="t-muted">py-spy · PyTorch profiler · Nsight Systems</text>
          <path d="M500,360 L500,420 L281,420 L281,446" class="wire-muted" marker-end="url(#ahm)"/>
          <text x="300" y="414" font-size="11" class="t-muted">OTLP spans</text>
          <path d="M680,360 L680,436 L560,436 L560,446" class="wire-muted" marker-end="url(#ahm)"/>
          <text x="610" y="430" font-size="11" class="t-muted">/metrics</text>
          <path d="M908,360 L908,446" class="wire-muted" marker-end="url(#ahm)"/>
          <path d="M816,490 L610,490" class="wire-muted" marker-end="url(#ahm)"/>
          <path d="M281,530 L281,566" class="wire-muted" marker-end="url(#ahm)"/>
          <path d="M511,530 L511,566" class="wire-muted" marker-end="url(#ahm)"/>
        </g>
        ${badge(132, 158, 1, 3)}${badge(588, 468, 2, 3)}${badge(368, 468, 3, 3)}${badge(982, 468, 4, 3)}
        ${badge(568, 134, 5, 3)}${badge(982, 134, 6, 3)}${badge(778, 134, 7, 3)}`, 1056, 670)}</div>
        <div style="position:absolute;left:968px;right:0;top:0;display:grid;gap:7px">
          <span class="label" data-s="3">Seven layers · cheapest first</span>
          ${[
            ['Client', 'vllm bench serve'], ['Engine metrics', 'Prometheus · vllm:*'], ['Traces', 'OpenTelemetry → Jaeger'], ['GPU counters', 'DCGM'],
            ['CPU', 'py-spy'], ['Kernels', 'PyTorch profiler'], ['GPU timeline', 'Nsight Systems + NVTX'],
          ].map(([n, t], i) => `<div data-s="3" class="card" style="display:grid;grid-template-columns:28px 1fr;gap:14px;align-items:center;padding:7px 16px;transition-delay:${i * 0.08}s">
            <span style="display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--accent);color:var(--surface);font:600 13px var(--mono)">${i + 1}</span>
            <span><b style="display:block;color:var(--ink);font:600 16px/1.3 var(--head)">${n}</b><span class="muted" style="font:13px var(--mono)">${t}</span></span></div>`).join('')}
        </div>`,
      notes: [
        'Here is the map. On top, the llm-d stack: a gateway with an Envoy proxy, and the Endpoint Picker, which decides which vLLM pod gets each request.',
        '[→ reveal] The request goes client, gateway; Envoy asks the picker which pod; the request lands in the vLLM API server, the engine schedules it, and the GPU worker runs it. Tokens stream back the same way. The pods also feed KV-cache events and load back to the picker, so it can route by prefix.',
        '[→ reveal] Underneath, the telemetry. Spans go to an OpenTelemetry Collector and Jaeger. Prometheus scrapes vLLM and DCGM. And the profilers, which we only attach for seconds at a time.',
        '[→ reveal] That gives seven layers: the client, engine metrics, traces, GPU counters, the CPU, GPU kernels, and the full GPU timeline. Let us walk through them in that order, cheapest first.',
      ],
    },
    // ---------------------------------------------------------------- 06
    {
      chapter: 0, short: 'The bench and the rules', time: '0:50', kicker: 'Method',
      title: 'One GPU, 21 runs, four rules.',
      lede: '1× L40S 46 GB · vLLM 0.32 · Qwen2.5-7B-Instruct bf16 · one script, about 36 minutes',
      scene: () => `
        <div class="code">
          <div><span class="p">$</span> vllm serve Qwen/Qwen2.5-7B-Instruct --max-model-len 8192 --gpu-memory-utilization 0.90 \\</div>
          <div style="padding-left:30px">--otlp-traces-endpoint http://localhost:4317</div>
          <div><span class="p">$</span> vllm bench serve --dataset-name random --random-input-len 1024 --random-output-len 256 \\</div>
          <div style="padding-left:30px">--max-concurrency 32 --num-prompts 192 --ignore-eos</div>
          <div><span class="p">$</span> dcgmi dmon -e 203,1002,1003,1004,1005,155 -d 500 &amp;  <span class="c"># GPU counters every 500 ms</span></div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:24px">
          ${[
            ['01', 'Warm up first', 'A short run before every measured run: CUDA graphs, compile caches and the allocator settle.'],
            ['02', 'Change one thing', 'Each run differs from its baseline by exactly one flag.'],
            ['03', 'Record the GPU too', 'DCGM samples every 500 ms during every run, not only the interesting ones.'],
            ['04', 'Keep the raw data', 'Every number in this deck links to a JSON, CSV or trace file in the repo.'],
          ].map(([n, h, p], k) => `<div data-s="${k + 1}" class="card" style="padding:22px 22px 24px;min-height:206px"><span class="label accent">${n}</span><div style="color:var(--ink);font:600 22px var(--head);margin:12px 0 10px">${h}</div><div class="muted" style="font:15px/1.55 var(--head)">${p}</div></div>`).join('')}
        </div>`,
      notes: [
        'Quickly, the setup. One L40S, Qwen 2.5 7B, vLLM 0.32. One script runs 21 benchmark runs in about 36 minutes. DCGM records the GPU every half second.',
        '[→ reveal ×4] Four rules. Warm up before every measured run. Change one flag at a time. Record GPU counters on every run, not just the interesting one. And keep the raw data. I will show you one place where our runs were not independent, and the metrics caught it.',
      ],
    },
    // ---------------------------------------------------------------- 07
    {
      chapter: 1, short: 'L1 · Client', time: '1:10', kicker: 'Layer 1 · Client',
      title: 'Which clock is slow?',
      lede: 'Sweep concurrency from 1 to 64. One clock explodes, the other barely moves.',
      tool: 'vllm bench serve · cost: none',
      scene: () => svg(`
        ${vbars({ x: 90, y: 44, w: 520, h: 340, s: 1, title: 'TTFT p99 (ms)', max: 5000, hot: 3,
          items: [1, 8, 32, 64].map((c) => ({ label: `c=${c}`, value: sweep[c].p99_ttft_ms, text: Math.round(sweep[c].p99_ttft_ms).toLocaleString() })) })}
        ${vbars({ x: 860, y: 44, w: 520, h: 340, s: 2, title: 'TPOT p50 (ms)', max: 50,
          items: [1, 8, 32, 64].map((c) => ({ label: `c=${c}`, value: sweep[c].p50_tpot_ms, text: sweep[c].p50_tpot_ms.toFixed(1) })) })}
        <g data-s="3">
          <text x="350" y="492" font-size="48" text-anchor="middle" class="h" style="fill:var(--warn)">×${Math.round(sweep[64].p99_ttft_ms / sweep[1].p99_ttft_ms)}</text>
          <text x="1120" y="492" font-size="48" text-anchor="middle" class="h" style="fill:var(--accent)">×${(sweep[64].p50_tpot_ms / sweep[1].p50_tpot_ms).toFixed(1)}</text>
          <text x="350" y="526" font-size="15" text-anchor="middle" class="t-muted">users wait to start: a queueing problem</text>
          <text x="1120" y="526" font-size="15" text-anchor="middle" class="t-muted">users read a bit slower: a batch-size effect</text>
        </g>`),
      notes: [
        'Layer one is the client. vllm bench serve, sweeping concurrency from 1 to 64. It costs nothing and it answers the first question: which clock?',
        '[→ reveal] p99 time to first token: 33 milliseconds alone, 4.5 seconds at 64 concurrent requests. 136 times worse.',
        '[→ reveal] Median time per token: 20 milliseconds to 33. Only 1.6 times worse.',
        '[→ reveal] So under load our users mostly wait to start, not to read. That points at the queue and the scheduler, not at the GPU being slow. Now we know which half of the map to open.',
      ],
    },
    // ---------------------------------------------------------------- 08
    {
      chapter: 1, short: 'L2 · Engine metrics', time: '1:15', kicker: 'Layer 2 · Engine metrics',
      title: 'Which stage, on average?',
      lede: 'vLLM exports 379 Prometheus series: queue, prefill, decode, KV usage, preemptions, cache hits.',
      tool: 'Prometheus + Grafana · always on',
      scene: () => `
        <div class="panel" style="left:0;top:0;width:990px;height:520px">
          <div class="panel-head"><b>Where a request spends its time</b><code>rate(vllm:request_{queue,prefill,decode}_time_seconds_sum[1m]) / rate(…_count[1m])</code><span class="chip">REAL L40S</span></div>
          <div class="panel-body">${anatomyPanel()}</div>
        </div>
        <p class="src" style="bottom:-26px">Average per request from vLLM's own histograms, /metrics scraped before and after each run (n = ${ST[1].n} to ${ST[64].n} requests).</p>
        <div style="position:absolute;left:1018px;right:0;top:0;display:grid;gap:16px">
          <div data-s="1" class="card" style="padding:18px 20px">
            <span class="label warn">Prefix-cache hit rate · real L40S</span>
            <div style="color:var(--ink);font:500 18px/1.4 var(--head);margin:10px 0 12px">"Random" prompts should never hit the cache.</div>
            ${[1, 8, 32, 64].map((c) => `<div style="display:grid;grid-template-columns:52px 1fr 46px;gap:10px;align-items:center;margin:7px 0;font:15px var(--mono)"><span class="muted">c=${c}</span><i style="height:12px;border-radius:3px;background:var(--warn-fill);width:${sweep[c].hit}%;display:block"></i><span>${Math.round(sweep[c].hit)}%</span></div>`).join('')}
          </div>
          <div data-s="2" class="card" style="padding:18px 20px">
            <span class="label accent">Cause</span>
            <div style="font:15px/1.55 var(--head);margin-top:8px">The random dataset uses a fixed seed. Later runs repeated prompts that earlier runs had cached. Our runs were not independent, and the metric caught it.</div>
          </div>
          <div data-s="3" class="card hot" style="padding:18px 20px">
            <span class="label accent">The catch</span>
            <div style="color:var(--ink);font:500 17px/1.45 var(--head);margin-top:8px">Metrics are averages. They tell you which stage, not which request.</div>
          </div>
        </div>`,
      notes: [
        `Layer two, engine metrics. vLLM exposes 379 Prometheus series. This is the request-anatomy panel from our dashboard, with the real L40S numbers: the average time a request spends in each stage, from vLLM's own histograms. From 1 to 64 concurrent requests, queue time goes from zero to ${Math.round(ST[64].queue * 1000)} milliseconds and prefill from ${Math.round(ST[1].prefill * 1000)} to ${Math.round(ST[64].prefill * 1000)}. That is what the user feels before the first token. Decode grows from ${ST[1].decode.toFixed(1)} to ${ST[64].decode.toFixed(1)} seconds, shared across more requests. The same story as the client.`,
        '[→ reveal] And here metrics paid for themselves. Our concurrency sweep used random prompts. Random prompts should never hit the prefix cache. We had 98 percent hits.',
        '[→ reveal] The random dataset uses a fixed seed. Later runs repeated prompts that earlier runs had already cached. The c=1 numbers are flattered. We kept them, and we marked them, because that is what really happened.',
        '[→ reveal] But metrics are averages. They tell you prefill got slower. They cannot tell you which request, or why. For that, we need traces.',
      ],
    },
    // ---------------------------------------------------------------- 09
    {
      chapter: 1, short: 'L3 · Traces', time: '1:20', kicker: 'Layer 3 · Traces',
      title: 'Which stage, for this request?',
      lede: 'vLLM emits one llm_request span per request, with stage timings as gen_ai.latency.* attributes.',
      tool: 'OpenTelemetry → Collector → Jaeger',
      scene: () => {
        const total = Math.max(...['p50', 'p99'].map((p) => tr.time_in_queue[p] + tr.time_in_model_prefill[p] + tr.time_in_model_decode[p]));
        const x0 = 90;
        const sc = (W - x0 - 20) / total;
        const row = (y, lbl, q, p, d, s, cls) => `
          <text x="0" y="${y + 29}" font-size="20" font-weight="600" class="${cls}">${lbl}</text>
          <rect x="${x0}" y="${y}" width="${Math.max(4, q * sc)}" height="44" rx="3" class="f-warn grow-x" data-s="${s}"/>
          <rect x="${x0 + q * sc + 3}" y="${y}" width="${p * sc}" height="44" rx="3" class="f-accent grow-x" data-s="${s}" style="transition-delay:.3s"/>
          <rect x="${x0 + (q + p) * sc + 6}" y="${y}" width="${d * sc}" height="44" rx="3" class="f-accent grow-x" data-s="${s}" style="opacity:.35;transition-delay:.6s"/>
          <text x="${x0}" y="${y + 70}" font-size="15" class="t-muted" data-s="${s}">queue ${q < 0.01 ? '0.00' : q.toFixed(2)} s · prefill ${p.toFixed(2)} s · decode ${d.toFixed(2)} s</text>`;
        return svg(`${arrowDefs}
          <g data-s="1">
            ${box(0, 0, 240, 76, 'vLLM', 'one llm_request span')}
            ${box(330, 0, 420, 76, 'OTEL COLLECTOR', 'tail_sampling: > 2 s · errors · 1% of the rest', 'box-strong')}
            ${box(840, 0, 240, 76, 'JAEGER', 'search by latency')}
            <path d="M240,38 L326,38" class="wire flow-dash" marker-end="url(#ah)"/>
            <path d="M750,38 L836,38" class="wire flow-dash" marker-end="url(#ah)"/>
            <text x="262" y="28" font-size="12" class="t-muted">OTLP</text>
          </g>
          <g data-s="2">${label(0, 140, `STAGES PER REQUEST · SECONDS · ${tr.n || 224} SPANS`)}
            <rect x="760" y="128" width="14" height="14" rx="2" class="f-warn"/><text x="782" y="140" font-size="14">queue</text>
            <rect x="860" y="128" width="14" height="14" rx="2" class="f-accent"/><text x="882" y="140" font-size="14">prefill</text>
            <rect x="970" y="128" width="14" height="14" rx="2" class="f-accent" style="opacity:.35"/><text x="992" y="140" font-size="14">decode</text></g>
          ${row(166, 'p50', tr.time_in_queue.p50, tr.time_in_model_prefill.p50, tr.time_in_model_decode.p50, 2, 't-accent')}
          ${row(270, 'p99', tr.time_in_queue.p99, tr.time_in_model_prefill.p99, tr.time_in_model_decode.p99, 3, 't-bad')}
          <g data-s="3">
            <text x="${x0}" y="404" font-size="30" class="h" style="fill:var(--warn)">p99 queue time ${tr.time_in_queue.p99.toFixed(2)} s</text>
            <text x="${x0}" y="434" font-size="16" class="t-muted">vs p99 prefill ${tr.time_in_model_prefill.p99.toFixed(2)} s. The slow first token was waiting, not computing.</text>
          </g>
          <g data-s="4">
            <rect x="0" y="470" width="${W}" height="80" rx="12" class="box"/>
            <text x="26" y="503" font-size="17">Tracing on: ${Math.round(D.overhead.otel_c32)} tok/s · tracing off: ${Math.round(D.overhead.sched_async_c32)} tok/s.</text>
            <text x="26" y="530" font-size="15" class="t-muted">Tail sampling keeps the slow and failed traces and 1% of the rest. Leave it on in production.</text>
          </g>`);
      },
      notes: [
        'Layer three, traces. vLLM 0.32 emits one span per request, called llm_request. The stage timings are attributes on it: queue, prefill, decode, time to first token.',
        '[→ reveal] We send spans to an OpenTelemetry Collector with tail sampling: keep anything slower than 2 seconds, every error, and 1 percent of the rest. Then Jaeger.',
        '[→ reveal] The median request: no queue, a third of a second of prefill, 8.6 seconds of decode.',
        '[→ reveal] The p99: 1.8 seconds in the queue. Prefill barely moved. So our 2.3-second first token was a request waiting for a slot, not a slow GPU. That is the answer to the incident on slide three. The fix is capacity or admission control, not kernels.',
        '[→ reveal] And tracing costs almost nothing: 922 tokens per second with tracing, 925 without. Leave it on.',
      ],
    },
    // ---------------------------------------------------------------- 10
    {
      chapter: 1, short: 'L4 · GPU counters', time: '1:20', kicker: 'Layer 4 · GPU counters',
      title: '"GPU util" is not work.',
      lede: 'GPU util only means a kernel was running. DCGM profiling fields show how much of the chip did anything.',
      tool: 'DCGM · always on',
      scene: () => `
        <div class="panel" style="left:0;top:0;width:900px;height:388px">
          <div class="panel-head"><b>Is the GPU doing useful work?</b><code>DCGM_FI_DEV_GPU_UTIL · DCGM_FI_PROF_PIPE_TENSOR_ACTIVE · DCGM_FI_PROF_DRAM_ACTIVE</code><span class="chip">REAL L40S</span></div>
          <div class="panel-body">${dcgmPanel()}</div>
          <div class="legend"><span><i style="background:var(--good)"></i>GPU util · 203</span><span><i style="background:var(--accent-fill)"></i>Tensor active · 1004</span><span><i style="background:var(--warn-fill)"></i>DRAM active · 1005</span></div>
        </div>
        <div style="position:absolute;left:0;top:404px;width:900px;height:120px;display:grid;grid-template-columns:repeat(3,1fr);gap:16px">
          <div data-s="1" class="card" style="padding:16px 20px"><span class="label">GPU util · c=1</span><div class="num" style="font-size:50px;margin-top:12px">${Math.round(D.dcgm[1].gpu_util_pct)}%</div></div>
          <div data-s="1" class="card alarm" style="padding:16px 20px;transition-delay:.15s"><span class="label">Tensor active · c=1</span><div class="num bad" style="font-size:50px;margin-top:12px">${pct(D.dcgm[1].tensor_active * 100)}</div></div>
          <div data-s="1" class="card hot" style="padding:16px 20px;transition-delay:.3s"><span class="label">Tensor active · c=64</span><div class="num accent" style="font-size:50px;margin-top:12px">${pct(D.dcgm[64].tensor_active * 100, 0)}</div></div>
        </div>
        <p class="src" style="bottom:-26px">Real L40S DCGM samples, 500 ms apart, runs c=1 → 8 → 32 → 64 back to back. Idle time between runs removed.</p>
        <div style="position:absolute;left:928px;right:0;top:0;display:grid;gap:16px">
          <div class="card" style="padding:18px 20px">
            <span class="label">DCGM fields on the dashboard</span>
            ${[['203', 'GPU util', 'any kernel running'], ['1004', 'Tensor active', 'tensor pipes busy'], ['1005', 'DRAM active', 'memory bandwidth busy']].map(([f, n, d]) => `
              <div style="display:grid;grid-template-columns:60px 1fr;gap:10px;margin-top:14px;font:15px var(--mono)"><span class="accent">${f}</span><span><b style="color:var(--ink);font:600 16px var(--head)">${n}</b><br><span class="muted">${d}</span></span></div>`).join('')}
          </div>
          <div data-s="2" class="card hot" style="padding:18px 20px">
            <span class="label accent">Why</span>
            <div style="font:16px/1.55 var(--head);margin-top:8px">Decode reads every weight once per step. At batch 1 the GPU moves memory (DRAM ${pct(D.dcgm[1].dram_active * 100, 0)} active) instead of doing math. Batching turns the same bytes into more tokens.</div>
          </div>
        </div>`,
      notes: [
        'Layer four. Remember the green GPU utilization tile? This is real DCGM data from the L40S, sampled every 500 milliseconds: concurrency 1, 8, 32 and 64, one after another.',
        '[→ reveal] The green line, GPU util, sits at 100 percent the whole time. The blue line, tensor cores active: at one request, 0.1 percent. At 64, 34 percent.',
        '[→ reveal] GPU util only means some kernel was running. At batch one, decode is memory-bound: it streams all 15 gigabytes of weights for every token. DRAM is 92 percent busy, tensor cores are idle. Batching is what turns those bytes into tokens. If you autoscale on GPU util, you are scaling on the wrong number. Use DCGM profiling fields.',
      ],
    },
    // ---------------------------------------------------------------- 11
    {
      chapter: 1, short: 'L5–6 · CPU and kernels', time: '1:10', kicker: 'Layers 5 and 6 · CPU and kernels',
      title: 'Python, then kernels.',
      lede: 'py-spy samples the Python stacks. The PyTorch profiler records every CUDA kernel for a short window.',
      tool: 'py-spy · PyTorch profiler → Perfetto',
      scene: () => {
        const py = Object.entries(D.pyspy).slice(0, 5);
        const maxV = Math.max(...py.map(([, v]) => v));
        const bs = 250 / maxV;
        const cats = tA.by_category_pct;
        const other = 100 - cats.gemm - cats.attention;
        const kx = 740;
        const kw = W - kx;
        const k = kw / 100;
        return svg(`
          <line x1="690" y1="0" x2="690" y2="440" class="grid"/>
          <g data-s="1">
            ${label(0, 20, 'py-spy · 50 Hz · % OF SAMPLES (INCLUSIVE)')}
            ${py.map(([n, v], i) => `<text x="0" y="${76 + i * 52}" font-size="16">${n}</text>
              <rect x="330" y="${58 + i * 52}" width="${v * bs}" height="26" rx="3" class="f-cool grow-x" data-s="1" style="transition-delay:${i * 0.1}s"/>
              <text x="${340 + v * bs}" y="${77 + i * 52}" font-size="15" class="t-muted">${v.toFixed(1)}%</text>`).join('')}
            <text x="0" y="356" font-size="16" font-weight="500" class="t-warn">Honest miss: py-spy launched the server,</text>
            <text x="0" y="382" font-size="16" class="t-warn">so most samples are startup (weights, torch.compile,</text>
            <text x="0" y="408" font-size="16" class="t-warn">CUDA graph capture). Attach with --pid instead.</text>
          </g>
          <g data-s="2">
            ${label(kx, 20, `PyTorch PROFILER · ${tA.kernels.toLocaleString()} KERNELS IN 6 s`)}
            <text x="${kx}" y="46" font-size="15" class="t-muted">share of GPU time, by kernel type</text>
            <rect x="${kx}" y="110" width="${cats.gemm * k}" height="84" rx="4" class="f-accent grow-x" data-s="2"/>
            <rect x="${kx + cats.gemm * k + 3}" y="110" width="${cats.attention * k - 3}" height="84" rx="4" class="f-cool grow-x" data-s="2" style="transition-delay:.4s"/>
            <rect x="${kx + (cats.gemm + cats.attention) * k + 3}" y="110" width="${Math.max(5, other * k - 3)}" height="84" rx="2" class="f-warn grow-x" data-s="2" style="transition-delay:.6s"/>
            <text x="${kx + 20}" y="162" font-size="26" class="h t-on-fill">GEMM ${cats.gemm.toFixed(0)}%</text>
            <text x="${W}" y="96" font-size="16" text-anchor="end" class="t-cool">attention ${cats.attention.toFixed(0)}%</text>
            <text x="${W}" y="222" font-size="16" text-anchor="end" class="t-warn">rest ${other.toFixed(1)}%</text>
            <text x="${kx}" y="290" font-size="16">Top kernel: ampere_bf16_s1688gemm 128x128</text>
            <text x="${kx}" y="316" font-size="15" class="t-muted">48% of GPU time</text>
            <text x="${kx}" y="356" font-size="16">Flash attention, split-KV</text>
            <text x="${kx}" y="382" font-size="15" class="t-muted">11% of GPU time</text>
          </g>
          <g data-s="3">
            <rect x="0" y="466" width="${W}" height="84" rx="12" class="box" style="stroke:var(--warn)"/>
            <text x="26" y="500" font-size="17"><tspan class="t-warn" font-weight="500">COST</tspan>   py-spy: −0.3% throughput.   PyTorch profiler: TPOT p99 up to 68 ms while the window is open.</text>
            <text x="26" y="528" font-size="15" class="t-muted">Open a profiler for seconds, never leave it on.</text>
          </g>`);
      },
      notes: [
        'Layers five and six, the CPU and the kernels.',
        '[→ reveal] py-spy samples Python stacks at 50 hertz and costs 0.3 percent. Here is an honest miss: we let py-spy launch the server, so most samples are startup: loading weights, torch.compile, CUDA graph capture. Lesson: attach to the running process with --pid during the steady state.',
        '[→ reveal] The PyTorch profiler: 94,000 kernels in a 6-second window. 86 percent of GPU time is matrix multiplies, 12 percent attention, everything else under 2 percent. For a 7B model at this batch size, the GPU is doing what it should. Optimization here means fewer bytes per token: quantization, bigger batches.',
        '[→ reveal] The profiler is not free: while the window is open, p99 time per token went up to 68 milliseconds. Open it for seconds, never leave it on.',
      ],
    },
    // ---------------------------------------------------------------- 12
    {
      chapter: 1, short: 'L7 · GPU timeline', time: '1:10', kicker: 'Layer 7 · GPU timeline',
      title: 'What was in each engine step?',
      lede: 'vLLM names every engine step with NVTX: execute_context_N(tok)_generation_M(tok).',
      tool: 'Nsight Systems + NVTX · on demand',
      scene: () => {
        const steps = D.nvtx;
        const maxDur = Math.max(...steps.map((s) => s[1]));
        const bw = W / steps.length;
        const strip = steps.map((s, k) => {
          const h = (s[1] / maxDur) * 180;
          return `<rect x="${k * bw}" y="${220 - h}" width="${Math.max(2, bw - 3)}" height="${h}" rx="1.5" class="grow-y ${s[2] > 0 ? 'f-warn' : 'f-accent'}" data-s="1" style="transition-delay:${k * 0.008}s"/>`;
        }).join('');
        const med = (xs) => { const v = [...xs].sort((p, q) => p - q); return v[Math.floor(v.length / 2)]; };
        const dec = steps.filter((x) => x[2] === 0);
        const mix = steps.filter((x) => x[2] > 0);
        const stat = (x, s, lbl, n, dur, extra, cls, strong) => `<g data-s="${s}"><rect x="${x}" y="292" width="440" height="160" rx="12" class="${strong ? 'box-strong' : 'box'}"/>
          <text x="${x + 24}" y="324" font-size="13" font-weight="500" class="t-muted" letter-spacing="1.4">${lbl}</text>
          <text x="${x + 24}" y="380" font-size="48" class="h" style="fill:var(--${cls})">${dur}</text>
          <text x="${x + 24}" y="410" font-size="16">${n}</text>
          <text x="${x + 24}" y="434" font-size="14" class="t-muted">${extra}</text></g>`;
        return svg(`
          ${label(0, 20, `EACH BAR = ONE ENGINE STEP · HEIGHT = CPU-SIDE STEP TIME · ${steps.length} STEPS IN 5 s`)}
          <line x1="0" y1="220" x2="${W}" y2="220" class="grid"/>
          ${strip}
          <g data-s="1"><rect x="0" y="242" width="14" height="14" rx="2" class="f-accent"/><text x="22" y="254" font-size="14">decode only · 32 requests</text>
          <rect x="280" y="242" width="14" height="14" rx="2" class="f-warn"/><text x="302" y="254" font-size="14">mixed: prefill chunk + decodes</text></g>
          ${stat(0, 2, 'DECODE-ONLY STEPS', `median step time · ${dec.length} steps`, `${med(dec.map((x) => x[1])).toFixed(1)} ms`, 'one CUDA graph replay per step', 'accent')}
          ${stat(484, 2, 'STEPS WITH PREFILL', `median step time · ${mix.length} steps`, `${med(mix.map((x) => x[1])).toFixed(1)} ms`, `median ${med(mix.map((x) => x[2])).toLocaleString()} prefill tokens`, 'warn')}
          ${stat(968, 3, 'CUDA API TIME', 'in cudaEventSynchronize', '98.5%', 'the CPU waits for the GPU', 'accent', true)}
          <g data-s="3"><text x="0" y="500" font-size="18" class="h">A prefill chunk in the batch makes every running request's next token wait.</text>
          <text x="0" y="530" font-size="15" class="t-muted">That is where TPOT jitter comes from. Chunked prefill caps the size of the chunk.</text></g>`);
      },
      notes: [
        'Layer seven, the full timeline, with Nsight Systems. The nice surprise: vLLM already names every engine step with NVTX, and the name tells you what was in the batch.',
        '[→ reveal] Each bar is one engine step. Blue steps are decode only, 32 requests, about a millisecond on the CPU side because CUDA graphs replay in one call. Orange steps also carry a chunk of prefill.',
        '[→ reveal] Decode-only steps take about a millisecond. Steps that carry a prefill chunk take over ten times longer. When a long prompt arrives, every running request\'s next token waits for it. That is where TPOT jitter comes from, and why chunked prefill exists.',
        '[→ reveal] And 98.5 percent of CUDA API time is cudaEventSynchronize: the CPU is waiting for the GPU. Here the GPU is the bottleneck, which is what you want. Next: three cases where it was not.',
      ],
    },
    // ---------------------------------------------------------------- 13
    {
      chapter: 2, short: 'Case 1 · Cold cache', time: '1:10', kicker: 'Case 1 · Cold cache',
      title: `Same prompts. ${(D.prefix.off.p50_ttft_ms / D.prefix.on.p50_ttft_ms).toFixed(1)}× slower first token.`,
      lede: '16 clients, prompts that share four 2,048-token prefixes. One change: prefix caching off or on.',
      tool: 'metrics (hit rate) + traces (prefill)', toolLabel: 'FOUND WITH',
      scene: () => {
        const P = D.prefix;
        const base = 360;
        const hh = 280;
        const pair = (x, title, off, on, fmt, max) => `
          ${label(x, 24, title)}
          <rect x="${x}" y="${base - (off / max) * hh}" width="110" height="${(off / max) * hh}" rx="4" class="f-bad grow-y" data-s="1"/>
          <rect x="${x + 130}" y="${base - (on / max) * hh}" width="110" height="${(on / max) * hh}" rx="4" class="f-accent grow-y" data-s="2"/>
          <text x="${x + 55}" y="${base - 12 - (off / max) * hh}" font-size="18" font-weight="500" text-anchor="middle" data-s="1" class="fade">${fmt(off)}</text>
          <text x="${x + 185}" y="${base - 12 - (on / max) * hh}" font-size="18" font-weight="500" text-anchor="middle" data-s="2" class="fade">${fmt(on)}</text>
          <text x="${x + 55}" y="${base + 26}" font-size="15" text-anchor="middle" class="t-muted">off</text>
          <text x="${x + 185}" y="${base + 26}" font-size="15" text-anchor="middle" class="t-muted">on</text>`;
        return svg(`
          <line x1="0" y1="${base}" x2="${W}" y2="${base}" class="grid"/>
          ${pair(30, 'TTFT p50', P.off.p50_ttft_ms, P.on.p50_ttft_ms, ms, 2600)}
          ${pair(380, 'TTFT p99', P.off.p99_ttft_ms, P.on.p99_ttft_ms, ms, 2600)}
          ${pair(730, 'OUTPUT TOK/S', P.off.output_throughput, P.on.output_throughput, (v) => Math.round(v), 700)}
          ${pair(1080, 'CACHE HIT', P.off.hit, P.on.hit, (v) => `${Math.round(v)}%`, 100)}
          <g data-s="1"><text x="${W / 2}" y="430" font-size="16" text-anchor="middle" class="t-muted">Symptom: TTFT high, GPU busy, nothing broken. Only vllm:prefix_cache_hits_total sits at 0.</text></g>
          <g data-s="2"><text x="${W / 2}" y="484" font-size="34" text-anchor="middle" class="h" style="fill:var(--accent)">${(P.off.p50_ttft_ms / P.on.p50_ttft_ms).toFixed(1)}× faster first token · ${(P.on.output_throughput / P.off.output_throughput).toFixed(1)}× throughput</text></g>
          <g data-s="3"><text x="${W / 2}" y="540" font-size="16" text-anchor="middle"><tspan class="t-accent" font-weight="500">IN llm-d</tspan>   the EPP prefix-cache scorer sends a request to the pod holding its prefix. A routing miss looks exactly like "off".</text></g>`);
      },
      notes: [
        'Three cases, each found with the tools we just saw. Case one, the cold cache. Sixteen clients, prompts sharing four long prefixes, like a system prompt or a RAG context.',
        '[→ reveal] With prefix caching off: median first token 688 milliseconds, p99 2.5 seconds. Nothing is broken. The GPU is busy. The only signal is the prefix-cache hit counter sitting at zero.',
        '[→ reveal] Turn it on: 158 milliseconds. 4.3 times faster, and 1.8 times the throughput, from the same hardware.',
        '[→ reveal] Why this matters for llm-d: with many pods, the cache only helps if the request lands on the pod that holds the prefix. That is the job of the EPP\'s prefix scorer. A bad routing decision looks exactly like caching off. So when TTFT jumps after a scale-out, check the hit rate per pod first.',
      ],
    },
    // ---------------------------------------------------------------- 14
    {
      chapter: 2, short: 'Case 2 · GPU idle gaps', time: '1:20', kicker: 'Case 2 · GPU idle gaps',
      title: 'The GPU waits for Python.',
      lede: 'Synchronous scheduling prepares step N+1 only after step N ends. Small gaps, hundreds of them.',
      tool: 'PyTorch profiler timeline', toolLabel: 'FOUND WITH',
      scene: () => {
        const k = W / 40000;
        const lane = (y, tl, s, lbl) => `<text x="0" y="${y - 12}" font-size="15" data-s="${s}" class="fade">${lbl}</text>
            <rect x="0" y="${y}" width="${W}" height="76" rx="4" class="f-bad fade" data-s="${s}"/>
            <g data-s="${s}" class="fade">${tl.map(([t, d]) => `<rect x="${t * k}" y="${y}" width="${Math.max(0.7, d * k)}" height="76" class="f-accent"/>`).join('')}</g>`;
        return svg(`
          ${lane(32, tS.timeline, 1, 'sync scheduling   <tspan class="t-bad">■ red = GPU idle</tspan>   <tspan class="t-accent">■ blue = kernel running</tspan>')}
          ${lane(166, tA.timeline, 2, '--async-scheduling')}
          <text x="0" y="266" font-size="13" class="t-muted">0 ms</text><text x="${W}" y="266" font-size="13" text-anchor="end" class="t-muted">40 ms of a 6 s capture</text>
          <g data-s="3">
            ${[
              ['GPU busy', `${tS.gpu_busy_pct.toFixed(1)}%`, `${tA.gpu_busy_pct.toFixed(1)}%`],
              ['gaps ≥ 100 µs', tS.gaps_ge_100us, tA.gaps_ge_100us],
              ['TPOT p50', `${D.sched.noasync.p50_tpot_ms.toFixed(1)} ms`, `${D.sched.async.p50_tpot_ms.toFixed(1)} ms`],
              ['output tok/s', Math.round(D.sched.noasync.output_throughput), Math.round(D.sched.async.output_throughput)],
            ].map(([n, a, b], i) => `<g transform="translate(${i * 358},296)"><rect width="334" height="140" rx="12" class="box"/>
              <text x="22" y="32" font-size="13" font-weight="500" class="t-muted" letter-spacing="1.4">${n.toUpperCase()}</text>
              <text x="22" y="78" font-size="30" class="h" style="fill:var(--bad)">${a}</text><text x="22" y="120" font-size="30" class="h" style="fill:var(--accent)">${b}</text>
              <text x="312" y="76" font-size="14" text-anchor="end" class="t-muted">sync</text><text x="312" y="118" font-size="14" text-anchor="end" class="t-muted">async</text></g>`).join('')}
            <text x="0" y="482" font-size="16">Without CUDA graphs it is worse: ${D.torch.eager.gaps_ge_100us} gaps, ${D.torch.eager.cuda_runtime_calls.toLocaleString()} CUDA launches instead of ${tA.cuda_runtime_calls.toLocaleString()}.</text>
          </g>
          <g data-s="4"><text x="0" y="528" font-size="16" font-weight="500" class="t-warn">Open question: TTFT p50 was higher with async (${Math.round(D.sched.async.p50_ttft_ms)} vs ${Math.round(D.sched.noasync.p50_ttft_ms)} ms). We do not know why yet. Help welcome.</text></g>`);
      },
      notes: [
        'Case two: the GPU waiting for Python. These are real kernel timelines from the PyTorch profiler, 40 milliseconds each.',
        '[→ reveal] Synchronous scheduling. The CPU only starts preparing the next step when the current one has finished. See the red slivers? Each is the GPU idle. In 6 seconds there were 543 gaps longer than 100 microseconds.',
        '[→ reveal] Async scheduling overlaps the CPU work for step N+1 with the GPU running step N. The gaps vanish. 2 left.',
        '[→ reveal] GPU busy goes from 92.5 to 99.8 percent, time per token improves 6 percent, throughput 4 percent. Turn off CUDA graphs too, and you get 118,000 kernel launches instead of 15,000.',
        '[→ reveal] An honest open question: median TTFT was higher with async. We have not explained it yet. If you know, come find me.',
      ],
    },
    // ---------------------------------------------------------------- 15
    {
      chapter: 2, short: 'Case 3 · Preemption', time: '1:20', kicker: 'Case 3 · Preemption',
      title: 'Median fine. p99 stutters.',
      lede: 'KV blocks run out, the scheduler evicts a running request and recomputes it later. Its stream pauses.',
      tool: 'vllm:num_preemptions_total', toolLabel: 'FOUND WITH',
      scene: () => {
        const cells = Array.from({ length: 128 }, (_, k) => `<rect x="${34 + (k % 32) * 42}" y="${36 + Math.floor(k / 32) * 42}" width="36" height="36" rx="5" class="kv-cell" style="--i:${k}"/>`).join('');
        const col = (x, title, r, s, tone) => `<g data-s="${s}"><rect x="${x}" y="236" width="440" height="200" rx="12" class="${tone === 'accent' ? 'box-strong' : 'box'}" ${tone === 'bad' ? 'style="stroke:var(--bad);stroke-width:1.8"' : ''}/>
          <text x="${x + 24}" y="268" font-size="13" font-weight="500" class="t-muted" letter-spacing="1.4">${title}</text>
          <text x="${x + 24}" y="318" font-size="42" class="h" style="fill:var(--${r.preemptions > 10 ? 'bad' : 'accent'})">${r.preemptions} <tspan font-size="16" class="t-muted" font-family="var(--mono)" font-weight="400">preemptions</tspan></text>
          <text x="${x + 24}" y="358" font-size="22">${r.p99_tpot_ms.toFixed(1)} ms <tspan font-size="14" class="t-muted">TPOT p99</tspan></text>
          <text x="${x + 24}" y="390" font-size="22">${r.p50_tpot_ms.toFixed(1)} ms <tspan font-size="14" class="t-muted">TPOT p50</tspan></text>
          <text x="${x + 24}" y="422" font-size="22">${ms(r.p50_ttft_ms)} <tspan font-size="14" class="t-muted">TTFT p50</tspan></text></g>`;
        return svg(`
          ${label(34, 20, 'KV CACHE · 1,024 BLOCKS × 16 TOKENS · EACH CELL = 8 BLOCKS · 64 CLIENTS, 512 IN / 512 OUT')}
          <g class="kv-grid">${cells}</g>
          ${col(0, 'FULL KV · 256 SEQS', kv.kv_full_s256, 2)}
          ${col(484, 'SMALL KV · 64 RUNNING', kv.kv_small_s64, 2, 'bad')}
          ${col(968, 'SMALL KV · 16 RUNNING', kv.kv_small_s16, 3, 'accent')}
          <g data-s="3"><text x="0" y="486" font-size="18" class="h">Cap running requests at 16: preemption gone, TPOT p99 ${kv.kv_small_s64.p99_tpot_ms.toFixed(1)} → ${kv.kv_small_s16.p99_tpot_ms.toFixed(1)} ms.</text>
          <text x="0" y="518" font-size="16" class="t-warn">The price: requests wait longer to start (TTFT p50 ${ms(kv.kv_small_s64.p50_ttft_ms)} → ${ms(kv.kv_small_s16.p50_ttft_ms)}). You choose which clock pays.</text></g>
          <style>
            .kv-cell{fill:var(--surface);stroke:var(--border);transition:fill .3s calc(var(--i) * 6ms)}
            .kv-grid.fill .kv-cell{fill:var(--accent-fill);opacity:.75}
            .kv-grid.evict .kv-cell:nth-child(7n+3){fill:var(--bad-fill);opacity:1;animation:pulse .8s 3}
          </style>`);
      },
      onStep: (host, step) => {
        const g = host.querySelector('.kv-grid');
        if (!g) return;
        g.classList.toggle('fill', step >= 1);
        g.classList.toggle('evict', step === 1 || step === 2);
      },
      notes: [
        'Case three, preemption. We shrank the KV cache to 1,024 blocks, room for about 16 full requests, and sent 64 clients.',
        '[→ reveal] The cache fills. When a running request needs one more block and there is none, the scheduler evicts a whole request, frees its blocks, and recomputes it later. That user sees their stream stop mid-sentence.',
        '[→ reveal] With 64 running: 71 preemptions. Median time per token looks fine, 27 milliseconds. p99 is 52. The median hides it completely; only the preemption counter and p99 show it.',
        '[→ reveal] Cap running requests at 16: one preemption, p99 23 milliseconds. But nothing is free: those requests now wait in the queue, so TTFT gets worse. You are choosing which clock pays. Make that choice on purpose, with this counter on your dashboard.',
      ],
    },
    // ---------------------------------------------------------------- 16
    {
      chapter: 3, short: 'Playbook', time: '0:50', kicker: 'Playbook',
      title: 'Cheapest tool first.',
      lede: 'Keep the always-on layers on. Open a profiler only when they point at a stage.',
      scene: () => `<div style="display:grid;gap:9px">
        ${[
          ['Which clock is slow?', 'vllm bench serve', 'none', 'on'],
          ['Which stage, on average?', 'Prometheus vllm:*', 'always on', 'on'],
          ['Which stage, for this request?', 'OpenTelemetry → Jaeger', '−0.2%', 'on'],
          ['Is the GPU doing math?', 'DCGM profiling fields', 'always on', 'on'],
          ['What is Python doing?', 'py-spy --pid', '−0.3%', 'demand'],
          ['Which kernels, where are the gaps?', 'PyTorch profiler → Perfetto', 'seconds only', 'demand'],
          ['What was in each step?', 'Nsight Systems + NVTX', 'seconds only', 'demand'],
        ].map(([q, t, c, kind], i) => `<div data-s="${i < 4 ? 1 : 2}" class="card" style="display:grid;grid-template-columns:52px 1.3fr 1fr 170px;gap:18px;align-items:center;padding:12px 22px;transition-delay:${(i % 4) * 0.1}s">
          <span class="accent" style="font:600 16px var(--mono)">L${i + 1}</span>
          <span style="color:var(--ink);font:600 20px var(--head)">${q}</span>
          <span style="font:16px var(--mono)">${t}</span>
          <span style="justify-self:end;padding:5px 12px;border-radius:99px;font:13px var(--mono);border:1px solid ${kind === 'on' ? 'var(--accent)' : 'var(--warn)'};color:${kind === 'on' ? 'var(--accent)' : 'var(--warn)'}">${c}</span></div>`).join('')}
        <p data-s="3" style="margin-top:14px;color:var(--ink);font:600 30px var(--head);letter-spacing:-.01em">Tracing finds the slow stage. <span class="accent">Profiling explains it.</span></p>
      </div>`,
      notes: [
        'Here is the whole talk on one slide.',
        '[→ reveal] Four layers you leave on all the time: the benchmark, engine metrics, traces, DCGM. Together they cost under half a percent, and they tell you which clock, which stage, which request.',
        '[→ reveal] Three profilers you open for seconds, only when the first four point at a stage: py-spy for Python, the PyTorch profiler for kernels and gaps, Nsight for what was in each step.',
        '[→ reveal] Tracing finds the slow stage. Profiling explains it.',
      ],
    },
    // ---------------------------------------------------------------- 17
    {
      chapter: 3, short: 'Try it and help', time: '0:50', kicker: 'Take home',
      title: 'No GPU? Start anyway.',
      lede: 'The repo has the dashboards, the collector config and a simulator profile calibrated to these runs.',
      scene: () => `
        <div class="code">
          <div class="c"># laptop · no GPU</div>
          <div><span class="p">$</span> git clone https://${REPO}</div>
          <div><span class="p">$</span> cd observability &amp;&amp; docker compose up -d</div>
          <div><span class="p">$</span> docker run -e POD_IP=127.0.0.1 -p 8000:8000 -v $PWD/../sim:/cfg \\</div>
          <div style="padding-left:30px">ghcr.io/llm-d/llm-d-inference-sim:v1.1.0 --config /cfg/qwen2.5-7b-l40s.yaml</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:24px">
          ${[
            ['Inference span conventions', 'No prefix-cache or preemption attribute on vLLM spans yet. The OTel GenAI semantic conventions are the place.'],
            ['Trace ID → profiler window', 'Nothing links a slow trace to the profile that covered it. A trigger on a slow span could open a short window.'],
            ['Spans in llm-d-inference-sim', 'The simulator mirrors vLLM metrics but emits no spans, so simulated traces stop at the model server.'],
            ['Shared dashboards', 'One set of Grafana dashboards for llm-d and vLLM. Ours is a starting point.'],
          ].map(([h, p], i) => `<div data-s="${i + 1}" class="card" style="padding:20px 22px;min-height:210px"><span class="label accent">Gap 0${i + 1}</span><div style="color:var(--ink);font:600 20px/1.3 var(--head);margin:12px 0 10px">${h}</div><div class="muted" style="font:15px/1.55 var(--head)">${p}</div></div>`).join('')}
        </div>`,
      notes: [
        'You do not need a GPU to start. Clone the repo, bring up the observability stack, and run the llm-d inference simulator with the profile we calibrated from these runs. You get the same dashboards.',
        '[→ reveal ×4] And four gaps we hit, which are good first contributions. Span attributes for prefix-cache hits and preemption. A way to jump from a slow trace to a profile. Spans in the simulator. And shared dashboards for llm-d and vLLM.',
      ],
    },
    // ---------------------------------------------------------------- 18
    {
      chapter: 3, layout: 'end', short: 'Thank you', time: '0:30',
      scene: () => `
        <div style="flex:1.25">
          <span class="eyebrow">Thank you · questions?</span>
          <h1 style="margin-top:22px">Tracing finds the slow stage.<br><em>Profiling explains it.</em></h1>
          <p class="byline">Rudraksh Karpe <span>· rudrakshkarpe.com</span></p>
        </div>
        <div style="flex:1;display:grid;gap:22px">
          <a class="card qr" href="https://${REPO}"><img src="assets/qr-repo.svg" alt="QR code for the repository"/><span><span class="label accent">Repo · data · dashboards</span><b>${REPO}</b></span></a>
          <a class="card qr" href="https://rudrakshkarpe.com/presentations/dissecting-an-inference-request/"><img src="assets/qr-slides.svg" alt="QR code for these slides"/><span><span class="label accent">These slides</span><b>rudrakshkarpe.com/presentations</b></span></a>
        </div>`,
      notes: [
        'That is it. Tracing finds the slow stage, profiling explains it. The data, scripts, dashboards and these slides are on the QR codes. Thank you, happy to take questions.',
      ],
    },
  ];
})();
