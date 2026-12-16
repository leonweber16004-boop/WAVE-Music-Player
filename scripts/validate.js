'use strict';
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
if (!html.includes('href=\"styles.css\"') || !html.includes('src=\"renderer.js\"')) throw new Error('Renderer assets are not linked from index.html.');
const renderer = fs.readFileSync('renderer.js', 'utf8');
new Function(renderer);
const source = html + renderer;
const required = [
  'data-view="dj"',
  'function renderDjView()',
  'const djIncomingAudio = new Audio()',
  'function djApplyCrossfade(progress, baseVolume)',
  'Math.cos(angle)',
  'dj-deck-grid',
  'function analyzeDjTrack(track)',
  'function buildDjSet()',
  'function startDjTransition(force=false)',
  "const WAVE_AUDIO_DB = 'wave-local-audio-v1'",
  "createObjectStore('audio'"
];
for (const token of required) {
  if (!source.includes(token)) throw new Error('Required feature or storage marker missing: ' + token);
}
const main = fs.readFileSync('main.js', 'utf8');
if (!main.includes("path.join(app.getPath('appData'), 'wave-music-player')")) throw new Error('Stable userData path changed.');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
if (pkg.build?.nsis?.deleteAppDataOnUninstall !== false) throw new Error('Uninstall data preservation must remain disabled.');
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
if (lock.version !== pkg.version || lock.packages?.['']?.version !== pkg.version) throw new Error('package.json and package-lock.json versions do not match.');
console.log('WAVE validation passed: renderer JavaScript syntax, DJ features, local database markers, userData path and upgrade data preservation.');


