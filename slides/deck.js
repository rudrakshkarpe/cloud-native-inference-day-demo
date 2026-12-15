// Dissecting an Inference Request — deck engine.
// Slides come from slides.js (window.SLIDES). Elements with data-s="n" appear at step n.
// Keys: → / Space next, ← back, N notes, S presenter window, C slide list, T theme, F fullscreen, R replay, ? help.
(() => {
  const SLIDES = window.SLIDES;
  const CHAPTERS = window.CHAPTERS;
  const THEME_KEY = 'diir-theme-v1';
  const $ = (s, el = document) => el.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const presenter = new URLSearchParams(location.search).has('presenter');
  const bus = 'BroadcastChannel' in window ? new BroadcastChannel('dissecting-an-inference-request') : null;
  const state = { i: 0, step: 0, max: 0, t0: null };

  try { const t = localStorage.getItem(THEME_KEY); if (t) document.documentElement.dataset.theme = t; } catch (e) {}

  function readHash() {
    const m = location.hash.match(/#\/(\d+)(?:\/(\d+))?/);
    if (m) { state.i = Math.min(SLIDES.length - 1, Math.max(0, +m[1] - 1)); state.step = +(m[2] || 0); }
  }
  function stepsOf(root) {
    let max = 0;
    root.querySelectorAll('[data-s]').forEach((el) => { max = Math.max(max, +el.dataset.s); });
    return max;
  }
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem(THEME_KEY, t); } catch (err) {}
    const lbl = $('#theme-label'); if (lbl) lbl.textContent = t === 'dark' ? 'Dark' : 'Light';
  }
  const isDark = () => document.documentElement.dataset.theme === 'dark';

  // ---------- audience view ----------
  function buildShell() {
    document.body.innerHTML = `
      <div class="viewport"><div class="stage" id="stage">
        <main id="slide" aria-live="polite"></main>
        <footer class="foot">
          <div class="left">
            <span class="brand"><img src="assets/cncg-mark.png" alt="Cloud Native Community Groups New Delhi"/>Cloud Native New Delhi</span>
            <button class="pill" id="theme" aria-label="Switch color theme (T)">☀ <span id="theme-label">${isDark() ? 'Dark' : 'Light'}</span><i class="switch"></i></button>
          </div>
          <div class="right">
            <button class="round" id="prev" aria-label="Previous (←)">←</button>
            <button class="round" id="replay" aria-label="Replay this slide (R)">↺</button>
            <div class="reveal-track" aria-hidden="true"><i id="track"></i></div>
            <span id="steps"></span>
            <button class="round" id="next" aria-label="Next (→)">→</button>
            <span id="count"></span>
          </div>
        </footer>
      </div></div>
      <aside class="notes-panel" id="notes"></aside>
      <div class="overlay" id="toc"><div class="overlay-inner"><h2>Slides</h2><div class="toc" id="toc-list"></div></div></div>
      <div class="overlay" id="help"><div class="overlay-inner"><h2>Keys</h2><div class="keys">
        <kbd>→ Space PgDn</kbd><span>next reveal, then next slide</span>
        <kbd>← PgUp</kbd><span>previous reveal</span>
        <kbd>N</kbd><span>speaker notes on this screen</span>
        <kbd>S</kbd><span>presenter window (notes, timer, next slide), stays in sync</span>
        <kbd>C</kbd><span>slide list</span>
        <kbd>T</kbd><span>light / dark theme</span>
        <kbd>R</kbd><span>replay this slide's reveals</span>
        <kbd>F</kbd><span>full screen</span>
        <kbd>Home / End</kbd><span>first / last slide</span>
      </div></div></div>`;
    $('#prev').onclick = back; $('#next').onclick = next; $('#replay').onclick = replay;
    $('#theme').onclick = () => setTheme(isDark() ? 'light' : 'dark');
    $('#count').onclick = () => toggle('#toc');
    let html = ''; let ch = -1;
    SLIDES.forEach((s, k) => {
      if (s.chapter !== ch) { ch = s.chapter; html += `<h3>${CHAPTERS[ch]}</h3>`; }
      html += `<button data-i="${k}"><span>${pad(k + 1)}</span>${s.short || s.title}<span>${s.time || ''}</span></button>`;
    });
    $('#toc-list').innerHTML = html;
    $('#toc-list').onclick = (e) => { const b = e.target.closest('button'); if (b) { go(+b.dataset.i, 0); toggle('#toc', false); } };
    [$('#toc'), $('#help')].forEach((o) => { o.onclick = (e) => { if (e.target === o) o.classList.remove('open'); }; });
    fit(); addEventListener('resize', fit);
    addEventListener('hashchange', () => { const i = state.i, st = state.step; readHash(); if (state.i !== i || state.step !== st) { const n = state.i, k = state.step; state.i = i; go(n, k); } });
  }
  function fit() {
    const s = Math.min(innerWidth / 1600, innerHeight / 900);
    $('#stage').style.transform = `translate(-50%, -50%) scale(${s})`;
  }

  function slideHTML(s) {
    if (s.layout) return `<section class="slide ${s.layout}-slide">${s.scene()}</section>`;
    return `<section class="slide">
      <span class="eyebrow">${s.kicker}</span>
      <h1>${s.title}</h1>
      ${s.lede ? `<p class="sub">${s.lede}</p>` : ''}
      ${s.tool ? `<div class="tool"><b>${s.toolLabel || 'TOOL'}</b>${s.tool}</div>` : ''}
      <div class="visual">${s.scene()}</div>
    </section>`;
  }

  function render(fresh) {
    const s = SLIDES[state.i];
    const host = $('#slide');
    if (fresh) {
      host.innerHTML = slideHTML(s);
      state.max = stepsOf(host);
      state.step = Math.min(state.step, state.max);
      if (s.mount) s.mount(host);
      // let the browser paint the hidden state before revealing
      requestAnimationFrame(() => requestAnimationFrame(() => apply()));
    } else apply();
    $('#count').textContent = `${state.i + 1} / ${SLIDES.length}`;
    $('#steps').textContent = state.max ? `${state.step}/${state.max}` : '';
    $('#track').style.width = state.max ? `${(state.step / state.max) * 100}%` : '100%';
    $('#prev').disabled = state.i === 0 && state.step === 0;
    $('#next').disabled = state.i === SLIDES.length - 1 && state.step >= state.max;
    document.querySelectorAll('#toc-list button').forEach((b) => b.classList.toggle('cur', +b.dataset.i === state.i));
    $('#notes').innerHTML = notesHTML(s);
    history.replaceState(null, '', `#/${state.i + 1}/${state.step}`);
    bus && bus.postMessage({ i: state.i, step: state.step });
  }
  function apply() {
    const host = $('#slide');
    host.querySelectorAll('[data-s]').forEach((el) => {
      const n = +el.dataset.s;
      el.classList.toggle('on', n <= state.step);
      if (el.dataset.until) el.classList.toggle('dim', state.step >= +el.dataset.until);
    });
    const s = SLIDES[state.i];
    if (s.onStep) s.onStep(host, state.step);
  }
  function notesHTML(s) {
    return `<h3>${s.short || s.title} · ${s.time || ''}</h3>` + (s.notes || []).map((n) => `<p>${n.replace(/\[(→[^\]]*)\]/g, '<span class="cue">[$1]</span>')}</p>`).join('');
  }

  function go(i, step) {
    const fresh = i !== state.i || !$('#slide').firstChild;
    state.i = Math.min(SLIDES.length - 1, Math.max(0, i));
    state.step = step;
    render(fresh);
  }
  function next() {
    if (state.step < state.max) { state.step++; render(false); }
    else if (state.i < SLIDES.length - 1) go(state.i + 1, 0);
  }
  function back() {
    if (state.step > 0) { state.step--; render(false); }
    else if (state.i > 0) { go(state.i - 1, 0); state.step = state.max; render(false); }
  }
  function replay() {
    const target = state.step || state.max;
    $('#slide').innerHTML = ''; go(state.i, 0);
    let n = 0;
    const t = setInterval(() => { if (n++ >= target - 1) clearInterval(t); if (state.step < target) next(); }, 750);
  }
  function toggle(sel, force) { $(sel).classList.toggle('open', force); }

  function keys(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(k)) { e.preventDefault(); next(); }
    else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); back(); }
    else if (k === 'Home') go(0, 0);
    else if (k === 'End') go(SLIDES.length - 1, 0);
    else if (k === 'n' || k === 'N') toggle('#notes');
    else if (k === 'c' || k === 'C') toggle('#toc');
    else if (k === '?') toggle('#help');
    else if (k === 'Escape') { toggle('#toc', false); toggle('#help', false); toggle('#notes', false); }
    else if (k === 'r' || k === 'R') replay();
    else if (k === 't' || k === 'T') setTheme(isDark() ? 'light' : 'dark');
    else if (k === 'f' || k === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); }
    else if (k === 's' || k === 'S') window.open(`${location.pathname}?presenter${location.hash}`, 'diir-presenter', 'width=1200,height=800');
  }

  // ---------- presenter view ----------
  function presenterView() {
    document.body.classList.add('presenter');
    document.body.innerHTML = `<div class="presenter-view">
      <div class="pv-head"><span id="pv-pos"></span><span class="timer" id="pv-timer" title="Click to reset">00:00</span><span>← → drive both windows · click timer to reset</span></div>
      <div class="pv-notes" id="pv-notes"></div>
      <div class="pv-side"><div class="card"><small>NOW</small><div id="pv-now"></div></div><div class="card"><small>NEXT SLIDE</small><div id="pv-next"></div></div><div class="card"><small>PLANNED TIME</small><div id="pv-plan"></div></div></div>
    </div>`;
    const secs = (t) => { if (!t) return 0; const [m, s] = t.split(':').map(Number); return m * 60 + s; };
    const fmt = (x) => `${pad(Math.floor(x / 60))}:${pad(Math.round(x % 60))}`;
    const draw = () => {
      const s = SLIDES[state.i]; const n = SLIDES[state.i + 1];
      $('#pv-pos').textContent = `${state.i + 1} / ${SLIDES.length} · reveal ${state.step}`;
      $('#pv-notes').innerHTML = notesHTML(s);
      $('#pv-now').textContent = s.short || s.title;
      $('#pv-next').textContent = n ? (n.short || n.title) : '— end —';
      const before = SLIDES.slice(0, state.i).reduce((a, x) => a + secs(x.time), 0);
      $('#pv-plan').textContent = `${fmt(before)} → ${fmt(before + secs(s.time))} of ${fmt(SLIDES.reduce((a, x) => a + secs(x.time), 0))}`;
    };
    state.t0 = Date.now();
    setInterval(() => { $('#pv-timer').textContent = fmt((Date.now() - state.t0) / 1000); }, 500);
    $('#pv-timer').onclick = () => { state.t0 = Date.now(); };
    bus && (bus.onmessage = (e) => { if ('i' in e.data) { state.i = e.data.i; state.step = e.data.step; draw(); } });
    addEventListener('keydown', (e) => {
      const map = { ArrowRight: 'next', ' ': 'next', PageDown: 'next', ArrowLeft: 'back', PageUp: 'back' };
      if (map[e.key]) { e.preventDefault(); bus && bus.postMessage({ cmd: map[e.key] }); }
    });
    draw();
  }

  readHash();
  if (presenter) { presenterView(); return; }
  buildShell();
  addEventListener('keydown', keys);
  bus && (bus.onmessage = (e) => { if (e.data.cmd === 'next') next(); if (e.data.cmd === 'back') back(); });
  const want = state.step; state.step = 0; go(state.i, 0); if (want) { state.step = Math.min(want, state.max); render(false); }
})();
