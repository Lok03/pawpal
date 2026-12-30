// Generates the demo art: the "pip" sprite pet, the "pip-still" single-image pet,
// and the tray icons. No dependencies: a tiny PNG writer plus an anti-aliased
// ellipse rasteriser. Run: npm run make-demo
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');

/* ---------- PNG writer ---------- */
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function writePng(file, img) {
  const { w, h, px } = img;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = Math.round(px[y * w * 4 + x]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}

/* ---------- drawing ---------- */
function canvas(w, h) { return { w, h, px: new Float32Array(w * h * 4) }; }
function hex(c) { return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); }
function blend(img, x, y, rgb, a) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h || a <= 0) return;
  const i = (y * img.w + x) * 4; const p = img.px;
  const da = p[i + 3] / 255; const oa = a + da * (1 - a);
  for (let k = 0; k < 3; k++) p[i + k] = oa ? (rgb[k] * a + p[i + k] * da * (1 - a)) / oa : 0;
  p[i + 3] = oa * 255;
}
// filled ellipse, rotated by ang, offset by ox (frame origin)
function ellipse(img, ox, cx, cy, rx, ry, color, ang = 0) {
  const rgb = hex(color); const S = 4;
  const r = Math.max(rx, ry) + 1;
  const ca = Math.cos(ang); const sa = Math.sin(ang);
  for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      let hit = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const dx = x + (sx + 0.5) / S - cx; const dy = y + (sy + 0.5) / S - cy;
        const u = dx * ca + dy * sa; const v = -dx * sa + dy * ca;
        if ((u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1) hit++;
      }
      if (hit) blend(img, ox + x, y, rgb, hit / (S * S));
    }
  }
}
function line(img, ox, x0, y0, x1, y1, wdt, color) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    ellipse(img, ox, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, wdt / 2, wdt / 2, color);
  }
}

/* ---------- Pip: a small round bird-ish blob ---------- */
const F = 96; // frame size
const OUT = '#1E2A3B'; const BODY = '#8FD3FF'; const BELLY = '#E8F7FF'; const BEAK = '#FFB347';

function drawPip(img, ox, o) {
  const { sx = 1, sy = 1, dy = 0, eyes = 'open', wing = 0, lean = 0 } = o;
  const cx = 48 + lean; const base = 90 + dy;
  const rx = 34 * sx; const ry = 32 * sy; const cy = base - ry;
  // feet
  if (dy > -2) { line(img, ox, cx - 10, base - 2, cx - 10, base + 3, 4, BEAK); line(img, ox, cx + 10, base - 2, cx + 10, base + 3, 4, BEAK); }
  // wing (behind body edge)
  ellipse(img, ox, cx + rx * 0.85, cy + 2, 10, 16, OUT, 0.4 + wing);
  ellipse(img, ox, cx + rx * 0.85, cy + 2, 7.5, 13.5, BODY, 0.4 + wing);
  // body
  ellipse(img, ox, cx, cy, rx + 3, ry + 3, OUT);
  ellipse(img, ox, cx, cy, rx, ry, BODY);
  ellipse(img, ox, cx + 4, cy + ry * 0.35, rx * 0.6, ry * 0.5, BELLY);
  // tuft
  ellipse(img, ox, cx - 4, cy - ry - 2, 3, 7, OUT, -0.4);
  // eyes (Pip faces right)
  const ey = cy - ry * 0.2;
  for (const ex of [cx + 2, cx + 20]) {
    if (eyes === 'open') { ellipse(img, ox, ex, ey, 4, 5.5, OUT); ellipse(img, ox, ex + 1.3, ey - 2, 1.4, 1.4, '#FFFFFF'); }
    if (eyes === 'closed') line(img, ox, ex - 4, ey + 1, ex + 4, ey + 1, 2.5, OUT);
    if (eyes === 'happy') { line(img, ox, ex - 4, ey + 2, ex, ey - 2, 2.5, OUT); line(img, ox, ex, ey - 2, ex + 4, ey + 2, 2.5, OUT); }
    if (eyes === 'wide') { ellipse(img, ox, ex, ey, 6, 6, OUT); ellipse(img, ox, ex, ey, 4, 4, '#FFFFFF'); ellipse(img, ox, ex, ey, 2, 2, OUT); }
  }
  // beak
  ellipse(img, ox, cx + 13, ey + 9, 5, 3.5, OUT);
  ellipse(img, ox, cx + 13, ey + 9, 3.6, 2.2, BEAK);
}

function sheet(name, frames) {
  const img = canvas(F * frames.length, F);
  frames.forEach((o, i) => drawPip(img, i * F, o));
  writePng(path.join(ROOT, 'pets', 'pip', name), img);
}

const T = (n, f) => Array.from({ length: n }, (_, i) => f(i / n, i));
sheet('idle.png', T(4, (k) => ({ sy: 1 + 0.03 * Math.sin(k * 2 * Math.PI), sx: 1 - 0.02 * Math.sin(k * 2 * Math.PI), eyes: k === 0.75 ? 'closed' : 'open' })));
sheet('walk.png', T(6, (k) => {
  const s = Math.abs(Math.sin(k * 2 * Math.PI));
  return { dy: -s * 8, sy: 0.95 + 0.07 * s, wing: 0.3 * Math.sin(k * 4 * Math.PI), lean: 2 };
}));
sheet('sleep.png', T(2, (k) => ({ sy: k ? 0.84 : 0.88, sx: 1.08, eyes: 'closed' })));
sheet('drag.png', T(2, (k) => ({ sy: 1.1, sx: 0.92, eyes: 'wide', wing: k ? -0.6 : 0.4 })));
sheet('happy.png', T(6, (k) => ({ dy: -26 * Math.sin(Math.PI * Math.min(k * 1.25, 1)), eyes: 'happy', wing: k < 0.8 ? -0.8 : 0 })));
sheet('land.png', T(4, (k) => ({ sy: 0.75 + 0.25 * k, sx: 1.2 - 0.2 * k, eyes: k < 0.5 ? 'closed' : 'open' })));

// single-image demo pet: one larger, still drawing that the code animates
{
  const img = canvas(F, F); drawPip(img, 0, {});
  writePng(path.join(ROOT, 'pets', 'pip-still', 'pip.png'), img);
}

/* ---------- tray icons ---------- */
function trayIcon(size, color) {
  const img = canvas(size, size); const s = size / 16;
  ellipse(img, 0, 8 * s, 10 * s, 6 * s, 5 * s, color);    // pad
  for (const [x, y] of [[3.2, 5.5], [6.3, 3.4], [9.7, 3.4], [12.8, 5.5]]) ellipse(img, 0, x * s, y * s, 1.8 * s, 2.2 * s, color);
  return img;
}
writePng(path.join(ROOT, 'assets', 'trayTemplate.png'), trayIcon(16, '#000000'));
writePng(path.join(ROOT, 'assets', 'trayTemplate@2x.png'), trayIcon(32, '#000000'));
writePng(path.join(ROOT, 'assets', 'tray.png'), trayIcon(32, '#3B2A1E'));

console.log('Demo art written.');
