#!/usr/bin/env node
/* Draws the Spora mushroom into public/icon-192.png, icon-512.png and apple-touch-icon.png.
   Zero dependencies: a 4x4 supersampled rasterizer and a hand-written PNG encoder (node:zlib).
   Run: node tools/make-icons.js */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BROWN = [0x7d, 0x5a, 0x3c];
const CREAM = [0xf3, 0xec, 0xe5];

// shape in a 64-unit box (same drawing as favicon.svg); returns colour or null for a point
function shade(x, y, { round }) {
  // rounded square background (or full bleed for maskable / apple icons)
  if (round) {
    const r = 14;
    const cx = Math.min(Math.max(x, r), 64 - r);
    const cy = Math.min(Math.max(y, r), 64 - r);
    if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return null;
  }
  // spots on the cap
  const spots = [[23, 24, 3], [36, 19, 2.5], [43, 27, 2.8]];
  for (const [sx, sy, sr] of spots) if ((x - sx) ** 2 + (y - sy) ** 2 <= sr * sr) return BROWN;
  // cap: half ellipse centred (32, 34), rx 23, ry 23, y <= 34
  if (y <= 34 && ((x - 32) / 23) ** 2 + ((y - 34) / 23) ** 2 <= 1) return CREAM;
  // stem: x 26..38 from y 34 to 48, rounded bottom (radius 6 at y 48)
  if (x >= 26 && x <= 38 && y >= 34 && y <= 48) return CREAM;
  if (y > 48 && (x - 32) ** 2 + (y - 48) ** 2 <= 36) return CREAM;
  return BROWN;
}

function render(size, opts) {
  const ss = 4;
  const px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          // maskable: draw the art at 80 % in the safe zone
          const k = opts.inset ? 0.8 : 1;
          const u = ((i + (sx + 0.5) / ss) / size - 0.5) / k * 64 + 32;
          const v = ((j + (sy + 0.5) / ss) / size - 0.5) / k * 64 + 32;
          const inside = u >= 0 && u <= 64 && v >= 0 && v <= 64;
          const c = inside ? shade(u, v, opts) : (opts.round ? null : BROWN);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
        }
      }
      const n = ss * ss;
      const o = (j * size + i) * 4;
      if (a) { px[o] = Math.round(r / (a / 255)); px[o + 1] = Math.round(g / (a / 255)); px[o + 2] = Math.round(b / (a / 255)); }
      px[o + 3] = Math.round(a / n);
    }
  }
  return png(size, size, px);
}

function crc32(buf) { return zlib.crc32(buf) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const out = path.join(__dirname, '..', 'public');
fs.writeFileSync(path.join(out, 'icon-192.png'), render(192, { round: true }));
fs.writeFileSync(path.join(out, 'icon-512.png'), render(512, { round: false, inset: true }));
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), render(180, { round: false, inset: false }));
console.log('icons written to', out);
