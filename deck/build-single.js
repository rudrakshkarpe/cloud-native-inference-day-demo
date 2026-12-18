// Builds one self-contained HTML file: node build-single.js
// Inlines the CSS, fonts, data, scripts and images so the deck opens without a server.
const fs = require('fs');
const path = require('path');
const here = (...p) => path.join(__dirname, ...p);
const mime = { '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const dataUri = (file) => 'data:' + mime[path.extname(file)] + ';base64,' + fs.readFileSync(file).toString('base64');
let css = fs.readFileSync(here('deck.css'), 'utf8').replace(/url\((assets\/fonts\/[^)]+)\)/g, (_, f) => 'url(' + dataUri(here(f)) + ')');
const inlineAssets = (js) => js.replace(/(\.\.\/slides\/)?assets\/[\w.-]+\.(png|svg|jpg)/g, (m) => dataUri(here(m)));
const js = ['../slides/data.js', 'slides.js', 'deck.js'].map((f) => inlineAssets(fs.readFileSync(here(f), 'utf8')).replace(/<\/script/gi, '<\\/script'));
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Dissecting an Inference Request</title>
<link rel="icon" href="${dataUri(here('../slides/assets/cncg-mark.png'))}"/>
<style>${css}</style>
</head>
<body>
<div id="deck"></div>
${js.map((s) => '<script>' + s + '</script>').join('\n')}
</body>
</html>
`;
fs.writeFileSync(here('Dissecting_An_Inference_Request.html'), html);
console.log('wrote deck/Dissecting_An_Inference_Request.html', (html.length / 1024).toFixed(0) + ' KB');
