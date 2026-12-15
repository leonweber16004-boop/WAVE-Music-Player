const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.resolve(__dirname, '..');
const repositoryRoot = path.resolve(appRoot, '..');
const source = path.join(repositoryRoot, 'index.html');
const outputDir = path.join(appRoot, 'www');

if (!fs.existsSync(source)) {
  console.error('WAVE: index.html was not found in the repository root.');
  process.exit(1);
}
fs.mkdirSync(outputDir, { recursive: true });
fs.copyFileSync(source, path.join(outputDir, 'index.html'));
console.log('WAVE: Android web app prepared from the shared WAVE interface.');
