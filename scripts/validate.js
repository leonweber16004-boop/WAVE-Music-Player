'use strict';
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>/i);
if (!match) throw new Error('No embedded application script found.');
new Function(match[1]);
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
  if (!html.includes(token)) throw new Error('Required feature or storage marker missing: ' + token);
}
const main = fs.readFileSync('main.js', 'utf8');
if (!main.includes("path.join(app.getPath('appData'), 'wave-music-player')")) throw new Error('Stable userData path changed.');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
if (pkg.build?.nsis?.deleteAppDataOnUninstall !== false) throw new Error('Uninstall data preservation must remain disabled.');
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
if (lock.version !== pkg.version || lock.packages?.['']?.version !== pkg.version) throw new Error('package.json and package-lock.json versions do not match.');
console.log('WAVE validation passed: embedded JavaScript syntax, DJ features, local database markers, userData path and upgrade data preservation.');
