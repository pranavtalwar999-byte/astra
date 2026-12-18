// Copies the web game into desktop/game so the Mac app carries its own copy of every file.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'game');
const ITEMS = ['index.html', 'camera.js', 'lib', 'anim', 'chars', 'models', 'music', 'statues', 'tex', 'vo'];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const item of ITEMS) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) { console.warn('missing', item); continue; }
  fs.cpSync(src, path.join(OUT, item), { recursive: true });
}
console.log('Game copied into desktop/game');
