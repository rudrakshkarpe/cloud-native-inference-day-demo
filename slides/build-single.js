// Build one self-contained HTML file for presenting offline: styles, scripts, fonts and images inlined.
// usage: node build-single.js   (writes Dissecting_An_Inference_Request.html next to this file)
// Open Runde is inlined. IBM Plex Mono still loads from Google Fonts when online; offline it falls back to the system monospace font.
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const mime = { '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const inlineAssets = (text) => text.replace(/assets\/[\w./-]+\.(png|gif|svg|woff2)/g, (ref) => {
  const buf = fs.readFileSync(path.join(dir, ref));
  return `data:${mime[path.extname(ref)]};base64,${buf.toString('base64')}`;
});

let html = read('index.html');
html = html.replace('<link rel="stylesheet" href="deck.css" />', () => `<style>${inlineAssets(read('deck.css'))}</style>`);
html = inlineAssets(html);
for (const f of ['data.js', 'slides.js', 'deck.js']) {
  html = html.replace(`<script src="${f}"></script>`, () => `<script>${inlineAssets(read(f))}</script>`);
}
if (/(src|href)="(?!https?:|data:|#)[^"]+"/.test(html.replace(/<script>[\s\S]*?<\/script>/g, ''))) {
  throw new Error('a local reference was not inlined');
}
const out = path.join(dir, 'Dissecting_An_Inference_Request.html');
fs.writeFileSync(out, html);
console.log(`${path.basename(out)}: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
