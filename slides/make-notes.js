// Regenerate SPEAKER_NOTES.md from slides.js so the notes file never drifts from the deck.
// usage: node make-notes.js > SPEAKER_NOTES.md
global.window = {};
require('./data.js');
require('./slides.js');
const S = window.SLIDES;
const secs = (t) => { const [m, s] = (t || '0:00').split(':').map(Number); return m * 60 + s; };
const fmt = (x) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
let at = 0;
const out = [
  '# Dissecting an Inference Request: speaker notes',
  '',
  'Cloud Native Inference Day, New Delhi. 25 minute slot: about 20 minutes of talk, 5 minutes of questions.',
  `Planned talk time: ${fmt(S.reduce((a, s) => a + secs(s.time), 0))}, which leaves slack for the room.`,
  '',
  '`[→ reveal]` means press → once. Every number on screen comes from `data.js`, generated from the demo repo\'s `summary.json`.',
  '',
];
S.forEach((s, i) => {
  out.push(`## ${i + 1}. ${s.short || s.title} (${s.time}, starts at ${fmt(at)})`, '');
  if (s.title && s.layout !== 'title') out.push(`**On screen:** ${s.title.replace(/<[^>]+>/g, '')}`, '');
  (s.notes || []).forEach((n) => out.push(n.replace(/\\'/g, "'"), ''));
  at += secs(s.time);
});
console.log(out.join('\n'));
