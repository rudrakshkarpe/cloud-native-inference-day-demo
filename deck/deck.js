// Deck engine. Same controls as the Code Mode deck: a 1600 × 900 canvas scaled to fit,
// presenter window synced over BroadcastChannel, overview, timer, light and dark theme.
(() => {
  const S = window.SLIDES;
  const N = S.length;
  const KEY = 'cnid-dissect-talk';
  const TALK_SECONDS = S.reduce((a, s) => a + s.duration, 0);
  const params = new URLSearchParams(location.search);
  const presenter = params.has('presenter');
  const fmt = (s) => (s < 0 ? '−' : '') + String(Math.floor(Math.abs(s) / 60)).padStart(2, '0') + ':' + String(Math.abs(s) % 60).padStart(2, '0');
  const pad = (n) => String(n).padStart(2, '0');
  const icon = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const I = {
    replay: icon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
    grid: icon('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
    presenter: icon('<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/>'),
    sun: icon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    moon: icon('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
    expand: icon('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
    left: icon('<path d="M19 12H5M12 19l-7-7 7-7"/>'),
    right: icon('<path d="M5 12h14M12 5l7 7-7 7"/>'),
  };

  // ---------------------------------------------------------------- state
  let st = { index: 0, elapsed: 0, running: false, slideStart: 0 };
  let theme = 'dark';
  let replay = 0;
  let overview = false;
  let help = false;
  const ui = {}; // per-slide interactive state (poll levels, quiz picks), synced to the other window
  window.DECK_UI = ui;

  try {
    const saved = JSON.parse(localStorage.getItem(KEY + '-state') || 'null');
    if (saved && Number.isInteger(saved.index) && saved.index >= 0 && saved.index < N && Number.isFinite(saved.elapsed)) {
      st = { index: saved.index, running: !!saved.running, slideStart: saved.slideStart || 0,
        elapsed: saved.elapsed + (saved.running ? Math.max(0, Math.floor((Date.now() - saved.updatedAt) / 1000)) : 0) };
    }
    const t = localStorage.getItem(KEY + '-theme');
    if (t === 'light' || t === 'dark') theme = t;
  } catch (e) {}
  if (params.get('theme') === 'light' || params.get('theme') === 'dark') theme = params.get('theme');
  const initial = Number(params.get('slide'));
  if (params.has('slide') && Number.isInteger(initial) && initial >= 0 && initial < N) st.index = initial;

  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(KEY) : null;
  const publish = (patch) => {
    st = { ...st, ...patch };
    try { localStorage.setItem(KEY + '-state', JSON.stringify({ ...st, updatedAt: Date.now() })); } catch (e) {}
    bc && bc.postMessage({ type: 'state', state: st });
  };

  // ---------------------------------------------------------------- shell
  const root = document.getElementById('deck');
  root.innerHTML = '<main class="presentation-shell' + (presenter ? ' presenter-shell' : '') + '">' +
    '<div class="app-topbar"><span class="presentation-context"></span><div class="topbar-right"><span class="edition">Cloud Native Inference Day · New Delhi</span><button class="shortcut-help" title="Keyboard shortcuts" data-act="help">?</button></div></div>' +
    '<div class="presentation-main"><div class="stage-area"><div class="slide-canvas"><div class="slide-inner"></div><div class="canvas-footer"><span></span><span class="cf-num"></span></div></div></div>' +
    (presenter ? '<aside class="presenter-notes"></aside>' : '') + '</div>' +
    '<footer class="control-bar"><div class="slide-position"><span class="sp-num"></span><span class="muted sp-total"></span><span class="control-divider"></span><span class="sp-section"></span></div>' +
    '<div class="control-actions">' +
    '<button class="timer-mini" title="Start or pause the timer (T)" data-act="timer"></button><span class="control-divider"></span>' +
    '<button title="Replay animation (R)" aria-label="Replay animation" data-act="replay">' + I.replay + '</button>' +
    '<button title="Slide overview (O)" aria-label="Slide overview" data-act="overview">' + I.grid + '</button>' +
    '<button title="Presenter mode (P)" aria-label="Open presenter mode" data-act="presenter">' + I.presenter + '</button>' +
    '<button title="Theme (B)" aria-label="Switch theme" data-act="theme" class="theme-btn"></button>' +
    '<button title="Fullscreen (F)" aria-label="Toggle fullscreen" data-act="fullscreen">' + I.expand + '</button>' +
    '<span class="control-divider"></span>' +
    '<button title="Previous slide" aria-label="Previous slide" data-act="prev">' + I.left + '</button>' +
    '<button class="next-button" title="Next slide" aria-label="Next slide" data-act="next">' + I.right + '</button>' +
    '</div></footer><div class="overall-progress"><div></div></div><div class="layer"></div></main>';
  const $ = (s) => root.querySelector(s);
  const shell = $('.presentation-shell');
  const area = $('.stage-area');
  const canvas = $('.slide-canvas');
  const inner = $('.slide-inner');

  const resize = () => {
    const sc = Math.min(area.clientWidth / 1600, area.clientHeight / 900);
    canvas.style.transform = 'scale(' + sc + ')';
  };
  new ResizeObserver(resize).observe(area);

  // ---------------------------------------------------------------- slide rendering
  const header = (s, i) => s.bare ? '' :
    '<header class="slide-header"><div class="slide-eyebrow"><span>' + s.section + '</span><span>' + pad(i) + '</span></div><h2>' + s.title + '</h2></header>';
  window.slideHTML = (i) => header(S[i], i) + S[i].body(ui[S[i].id] || (ui[S[i].id] = {}));

  const applyDelays = (el) => el.querySelectorAll('[data-d]').forEach((e) => e.style.setProperty('--d', e.getAttribute('data-d') + 's'));
  let shownIndex = -1, shownReplay = -1;
  function renderSlide(force) {
    const s = S[st.index];
    if (!force && shownIndex === st.index && shownReplay === replay) return;
    const settled = shownIndex === st.index && shownReplay === replay; // interactive update: no entrance motion
    shownIndex = st.index; shownReplay = replay;
    canvas.dataset.slide = s.id;
    inner.className = 'slide-inner' + (settled ? ' settled' : ' enter');
    inner.innerHTML = window.slideHTML(st.index);
    applyDelays(inner);
    $('.cf-num').textContent = st.index === 0 || s.bare ? '' : pad(st.index) + ' / ' + (N - 1);
    s.mount && s.mount(inner, ui[s.id], update);
  }
  // Interactive slides call update(patch) to change their state; it re-renders in both windows.
  function update(id, patch) {
    Object.assign(ui[id] || (ui[id] = {}), patch);
    bc && bc.postMessage({ type: 'ui', id, value: ui[id] });
    if (S[st.index].id === id) renderSlide(true);
  }
  window.DECK_UPDATE = update;

  function renderChrome() {
    const s = S[st.index];
    shell.dataset.theme = theme;
    $('.presentation-context').textContent = st.index === 0 ? '' : s.section;
    $('.sp-num').textContent = pad(st.index);
    $('.sp-total').textContent = '/ ' + (N - 1);
    $('.sp-section').textContent = s.section || s.title;
    $('.overall-progress > div').style.width = (st.index / (N - 1)) * 100 + '%';
    $('[data-act="prev"]').disabled = st.index === 0;
    $('[data-act="next"]').disabled = st.index === N - 1;
    $('.theme-btn').innerHTML = theme === 'dark' ? I.sun : I.moon;
    $('.timer-mini').innerHTML = fmt(st.elapsed) + (st.running ? '' : ' ·  paused');
    document.title = (st.index ? pad(st.index) + ' · ' : '') + 'Dissecting an Inference Request';
    if (presenter) renderNotes();
  }
  function renderNotes() {
    const s = S[st.index];
    const allotted = S.slice(0, st.index + 1).reduce((a, x) => a + x.duration, 0);
    const onSlide = st.elapsed - st.slideStart;
    $('.presenter-notes').innerHTML =
      '<span class="eyebrow">Presenter view · private window</span>' +
      '<div class="presenter-clock"><strong class="' + (st.elapsed > TALK_SECONDS ? 'over' : '') + '">' + fmt(st.elapsed) + '</strong><span>/ ' + fmt(TALK_SECONDS) + '</span></div>' +
      '<div class="timer-actions"><button data-act="timer">' + (st.running ? 'Pause' : 'Start') + '</button><button data-act="reset">Reset</button></div>' +
      '<div class="pace-info"><span>This slide <b class="' + (onSlide > s.duration ? 'over' : '') + '">' + fmt(onSlide) + ' / ' + fmt(s.duration) + '</b></span>' +
      '<span>Agenda target by the end of this slide <b>' + fmt(allotted) + '</b></span></div>' +
      '<h3>' + pad(st.index) + ' · ' + s.title.replace(/<[^>]+>/g, '') + '</h3>' +
      [].concat(s.notes).map((p) => '<p class="note">' + p + '</p>').join('') +
      '<div class="up-next"><span>UP NEXT</span><strong>' + (S[st.index + 1] ? S[st.index + 1].title.replace(/<[^>]+>/g, '') : 'End of talk') + '</strong></div>';
  }
  function renderLayer() {
    const layer = $('.layer');
    if (overview) {
      layer.innerHTML = '<div class="overview-backdrop" role="dialog" aria-modal="true" aria-label="Slide overview"><div class="overview-heading"><div><span class="eyebrow">The complete talk · ' + fmt(TALK_SECONDS) + '</span><h2>Slide overview</h2></div><button data-act="close" aria-label="Close overview">×</button></div><div class="overview-grid">' +
        S.map((s, i) => '<div role="button" tabindex="0" data-go="' + i + '" class="' + (i === st.index ? 'current' : '') + '"><span class="overview-index">' + pad(i) + '<span>' + fmt(s.duration) + '</span></span><div class="thumb"><div class="static"><div class="slide-inner">' + window.slideHTML(i) + '</div></div></div><strong>' + s.title.replace(/<[^>]+>/g, '') + '</strong></div>').join('') + '</div></div>';
      layer.querySelectorAll('.thumb').forEach((t) => { t.firstChild.style.transform = 'scale(' + t.clientWidth / 1600 + ')'; });
    } else if (help) {
      layer.innerHTML = '<div class="help-backdrop" data-act="close"><div class="help-dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"><button class="close-help" data-act="close" aria-label="Close">×</button><h3>Presentation controls</h3><p>Keyboard shortcuts</p>' +
        [['← / → / Space', 'Navigate slides'], ['Home / End', 'First / last slide'], ['O', 'Slide overview'], ['R', 'Replay slide animations'], ['F', 'Toggle fullscreen'], ['P / N', 'Open private presenter window'], ['T', 'Start or pause speaker timer'], ['B', 'Switch dark and white theme'], ['1–4, Enter', 'Pick and reveal on a quiz'], ['Esc', 'Close overview or help']]
          .map(([k, l]) => '<div><span>' + l + '</span><kbd>' + k + '</kbd></div>').join('') + '</div></div>';
    } else layer.innerHTML = '';
  }
  function render(force) { renderSlide(force); renderChrome(); renderLayer(); }

  // ---------------------------------------------------------------- actions
  function go(n) {
    const next = Math.max(0, Math.min(N - 1, n));
    overview = false;
    if (next === st.index) { renderLayer(); return; }
    const patch = { index: next, slideStart: st.elapsed };
    if (next === 1 && !st.running) patch.running = true; // the clock starts when the talk does
    publish(patch);
    render();
    if (patch.running) startTicking();
  }
  function setTheme(t) {
    theme = t;
    try { localStorage.setItem(KEY + '-theme', t); } catch (e) {}
    bc && bc.postMessage({ type: 'theme', theme: t });
    renderChrome();
  }
  function toggleTimer() { publish({ running: !st.running }); renderChrome(); startTicking(); }
  function fullscreen() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); }
  function openPresenter() {
    const url = location.href.split('#')[0].split('?')[0] + '?presenter=1';
    window.open(url, KEY + '-presenter', 'width=1440,height=1000');
  }
  let tick = null, last = Date.now();
  function startTicking() {
    clearInterval(tick);
    if (!st.running || presenter) return; // the audience window owns the clock
    last = Date.now();
    tick = setInterval(() => {
      const d = Math.floor((Date.now() - last) / 1000);
      if (d < 1) return;
      last += d * 1000;
      publish({ elapsed: st.elapsed + d });
      renderChrome();
    }, 250);
  }

  root.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]');
    if (g) return go(+g.dataset.go);
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'close' && (e.target === a || a.classList.contains('close-help') || a.tagName === 'BUTTON')) { overview = false; help = false; renderLayer(); }
    if (act === 'help') { help = true; renderLayer(); }
    if (act === 'overview') { overview = true; renderLayer(); }
    if (act === 'replay') { replay++; renderSlide(); }
    if (act === 'presenter') openPresenter();
    if (act === 'theme') setTheme(theme === 'dark' ? 'light' : 'dark');
    if (act === 'fullscreen') fullscreen();
    if (act === 'prev') go(st.index - 1);
    if (act === 'next') go(st.index + 1);
    if (act === 'timer') toggleTimer();
    if (act === 'reset') { publish({ elapsed: 0, slideStart: 0, running: false }); startTicking(); renderChrome(); }
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.matches && e.target.matches('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (['ArrowRight', 'ArrowDown', ' ', 'ArrowLeft', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(k)) e.preventDefault();
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === ' ' || k === 'PageDown') go(st.index + 1);
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') go(st.index - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(N - 1);
    else if (k === 'Enter' && e.target.matches && e.target.matches('[data-go]')) go(+e.target.dataset.go);
    else if (k === 'Escape') { overview = false; help = false; renderLayer(); }
    else if (k === '?') { help = !help; renderLayer(); }
    else {
      const l = k.toLowerCase();
      if (l === 'o') { overview = !overview; renderLayer(); }
      if (l === 'r') { replay++; renderSlide(); }
      if (l === 'f') fullscreen();
      if (l === 'p' || l === 'n') openPresenter();
      if (l === 't') toggleTimer();
      if (l === 'b') setTheme(theme === 'dark' ? 'light' : 'dark');
      const s = S[st.index];
      s.key && s.key(k, ui[s.id] || (ui[s.id] = {}), update);
    }
  });

  if (bc) {
    bc.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'state') { const moved = m.state.index !== st.index; st = m.state; if (moved) overview = false; render(); }
      if (m.type === 'theme') { theme = m.theme; renderChrome(); }
      if (m.type === 'ui') { ui[m.id] = m.value; if (S[st.index].id === m.id) renderSlide(true); }
      if (m.type === 'request' && !presenter) {
        bc.postMessage({ type: 'state', state: st });
        bc.postMessage({ type: 'theme', theme });
        Object.keys(ui).forEach((id) => bc.postMessage({ type: 'ui', id, value: ui[id] }));
      }
    };
    bc.postMessage({ type: 'request' });
  }
  resize();
  render();
  startTicking();
})();
