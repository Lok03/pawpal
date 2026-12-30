// Checks a pet's pictures: size, transparent background, where the feet are.
// Run: npm run check-art -- bunny-girl
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(() => {
  const name = process.argv.find((a, i) => i > 1 && !a.startsWith('-') && fs.existsSync(path.join(__dirname, '..', 'pets', a))) || 'bunny-girl';
  const dir = path.join(__dirname, '..', 'pets', name);
  const def = JSON.parse(fs.readFileSync(path.join(dir, 'pet.json'), 'utf8'));
  const files = { idle: def.image, ...(def.images || {}) };
  if (def.parts) { files['parts.body'] = def.parts.body; files['parts.head'] = def.parts.head; }
  console.log(`\n${def.name || name}: pets/${name}/`);
  let main = null;
  for (const [pose, file] of Object.entries(files)) {
    const full = path.join(dir, file);
    if (!fs.existsSync(full)) { console.log(`  ✗ ${pose.padEnd(10)} ${file} is missing`); continue; }
    const img = nativeImage.createFromPath(full);
    const { width: w, height: h } = img.getSize();
    const px = img.toBitmap(); // BGRA
    let minX = w; let minY = h; let maxX = -1; let maxY = -1; let soft = 0; let solid = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = px[(y * w + x) * 4 + 3];
        if (a > 200) { solid++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; } else if (a > 10) soft++;
      }
    }
    const corner = px[3];
    const notes = [];
    if (corner > 10) notes.push('background is NOT transparent');
    if (soft > solid * 0.25) notes.push('lots of half-transparent pixels (glow or shadow?)');
    const own = pose === 'ball'; // the ball is drawn on its own, any size
    if (!main) main = { w, h };
    else if (!own && (w !== main.w || h !== main.h)) notes.push(`canvas ${w}×${h} differs from idle ${main.w}×${main.h}`);
    const feet = { x: Math.round((minX + maxX) / 2), y: maxY };
    const set = (def.anchors && def.anchors[pose]) || def.anchor;
    if (set && !own && pose !== 'idle' && pose !== 'happy' && (Math.abs(set.x - feet.x) > w * 0.04 || Math.abs(set.y - feet.y) > h * 0.02)) {
      notes.push(`feet look like {"x": ${feet.x}, "y": ${feet.y}}; add to "anchors" if it hops`);
    }
    console.log(`  ${notes.length ? '!' : '✓'} ${pose.padEnd(10)} ${file.padEnd(18)} ${w}×${h}  art [${minX},${minY}]–[${maxX},${maxY}]  feet≈(${feet.x}, ${feet.y})${notes.length ? `\n      → ${notes.join('\n      → ')}` : ''}`);
  }
  console.log('');
  app.quit();
});
