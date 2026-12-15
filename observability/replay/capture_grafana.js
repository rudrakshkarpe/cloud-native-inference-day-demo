// usage: [CLIP=x,y,w,h] node capture_grafana.js <url> <outdir> <frames> [width] [height]
// Loads a Grafana dashboard once, then masks every time-series plot area from the right
// and slides the mask away frame by frame, so the recorded series "draws" left to right.
const { chromium } = require('playwright');
const fs = require('fs');
const CLIP = process.env.CLIP ? (([x, y, width, height]) => ({ x, y, width, height }))(process.env.CLIP.split(',').map(Number)) : undefined;

(async () => {
  const [url, out, framesArg, w = '1600', h = '900'] = process.argv.slice(2);
  const frames = parseInt(framesArg, 10);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(4000);
  // hide Grafana chrome bits that distract in a slide
  await page.addStyleTag({ content: `
    .mask-cover{position:absolute;top:-12px;bottom:-4px;right:-8px;pointer-events:none;z-index:5}
    .mask-cover::before{content:"";position:absolute;left:0;top:0;bottom:0;width:2px;background:#73ff9a;box-shadow:0 0 10px #73ff9a}
  ` });
  if (frames <= 1) {
    await page.screenshot({ path: `${out}/full.png`, clip: CLIP });
    await browser.close();
    return;
  }
  await page.evaluate(() => {
    document.querySelectorAll('.u-over').forEach((el) => {
      if (el.clientHeight < 100) return; // skip stat sparklines
      const panel = el.closest('[class*="panel-container"], section') || el.parentElement;
      const bg = getComputedStyle(panel).backgroundColor || '#181b1f';
      const m = document.createElement('div');
      m.className = 'mask-cover';
      m.style.background = bg;
      el.style.position = el.style.position || 'absolute';
      el.appendChild(m);
    });
  });
  for (let i = 0; i <= frames; i++) {
    const frac = i / frames;
    await page.evaluate((f) => {
      document.querySelectorAll('.mask-cover').forEach((m) => {
        m.style.left = `${f * 100}%`;
        m.style.display = f >= 1 ? 'none' : 'block';
      });
    }, frac);
    await page.screenshot({ path: `${out}/f${String(i).padStart(3, "0")}.png`, clip: CLIP });
  }
  // hold the last frame
  for (let k = 0; k < Math.round(frames / 3); k++) fs.copyFileSync(`${out}/f${String(frames).padStart(3, '0')}.png`, `${out}/f${String(frames + 1 + k).padStart(3, '0')}.png`);
  await browser.close();
})();
