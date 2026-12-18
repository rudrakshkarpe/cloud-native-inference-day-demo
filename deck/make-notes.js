// Writes the speaker notes as Markdown: node make-notes.js > SPEAKER_NOTES.md
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of [path.join(__dirname, '../slides/data.js'), path.join(__dirname, 'slides.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
const S = ctx.window.SLIDES;
const fmt = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const strip = (t) => t.replace(/<[^>]+>/g, '');
const total = S.reduce((a, s) => a + s.duration, 0);
let at = 0;
const out = ['# Dissecting an Inference Request: speaker notes (deck/)', '',
  'Cloud Native Inference Day, New Delhi. 25 minute slot. Planned talk time: ' + fmt(total) + ', which leaves time for questions.', '',
  'Generated from deck/slides.js by make-notes.js. Numbers come from slides/data.js.', ''];
S.forEach((s, i) => {
  out.push('## ' + String(i).padStart(2, '0') + '. ' + strip(s.title) + ' (' + fmt(s.duration) + ', starts at ' + fmt(at) + ')', '');
  if (!s.bare) out.push('**' + s.section + '**', '');
  [].concat(s.notes).forEach((p) => out.push(strip(p), ''));
  at += s.duration;
});
process.stdout.write(out.join('\n'));
