/* Spora - QR code encoder (ISO/IEC 18004), byte mode, versions 1-10. No dependencies.
 * Follows the structure of Project Nayuki's reference implementation:
 * data bits -> Reed-Solomon blocks -> interleave -> zig-zag placement -> best of 8 masks.
 * Verified in test.js by an independent decoder (format info, RS syndromes, payload). */

const ECL = { L: { ord: 0, bits: 1 }, M: { ord: 1, bits: 0 }, Q: { ord: 2, bits: 3 }, H: { ord: 3, bits: 2 } };
// index [ecl.ord][version]; version 0 unused
const EC_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
];
const NUM_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
];
const MAX_VERSION = 10;

function rawDataModules(ver) {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}

function dataCodewords(ver, ecl) {
  return Math.floor(rawDataModules(ver) / 8) - EC_PER_BLOCK[ecl.ord][ver] * NUM_BLOCKS[ecl.ord][ver];
}

function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree) {
  const r = new Array(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = gfMul(r[j], root);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return r;
}

export function rsRemainder(data, divisor) {
  const r = divisor.map(() => 0);
  for (const b of data) {
    const factor = b ^ r.shift();
    r.push(0);
    divisor.forEach((coef, i) => { r[i] ^= gfMul(coef, factor); });
  }
  return r;
}
export function rsEcc(data, degree) { return rsRemainder(data, rsDivisor(degree)); }

function alignmentPositions(ver) {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const size = ver * 4 + 17;
  const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const out = [6];
  for (let pos = size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
  return out;
}

export function formatBits(ecl, mask) {
  const data = (ecl.bits << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

export function versionBits(ver) {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

class Matrix {
  constructor(ver) {
    this.ver = ver;
    this.size = ver * 4 + 17;
    this.m = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
    this.fn = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
  }
  set(x, y, dark) { this.m[y][x] = dark; this.fn[y][x] = true; }
}

function drawFunctionPatterns(q, ecl) {
  const n = q.size;
  for (let i = 0; i < n; i++) { q.set(6, i, i % 2 === 0); q.set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx; const y = cy + dy;
        if (x < 0 || y < 0 || x >= n || y >= n) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        q.set(x, y, d !== 2 && d !== 4);
      }
    }
  };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  const al = alignmentPositions(q.ver);
  for (let i = 0; i < al.length; i++) {
    for (let j = 0; j < al.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) q.set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  drawFormat(q, ecl, 0);
  if (q.ver >= 7) {
    const bits = versionBits(q.ver);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) !== 0;
      const a = n - 11 + (i % 3); const b = Math.floor(i / 3);
      q.set(a, b, bit); q.set(b, a, bit);
    }
  }
}

function drawFormat(q, ecl, mask) {
  const bits = formatBits(ecl, mask);
  const bit = (i) => ((bits >>> i) & 1) !== 0;
  const n = q.size;
  for (let i = 0; i <= 5; i++) q.set(8, i, bit(i));
  q.set(8, 7, bit(6)); q.set(8, 8, bit(7)); q.set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) q.set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) q.set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) q.set(8, n - 15 + i, bit(i));
  q.set(8, n - 8, true); // dark module
}

function drawCodewords(q, data) {
  const n = q.size;
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? n - 1 - vert : vert;
        if (!q.fn[y][x] && i < data.length * 8) {
          q.m[y][x] = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
          i++;
        }
      }
    }
  }
}

function applyMask(q, mask) {
  const f = MASKS[mask];
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (!q.fn[y][x] && f(x, y)) q.m[y][x] = !q.m[y][x];
}

function penalty(q) {
  const n = q.size;
  let score = 0;
  const addHistory = (len, hist) => { if (hist[0] === 0) len += n; hist.pop(); hist.unshift(len); };
  const countPatterns = (hist) => {
    const k = hist[1];
    const core = k > 0 && hist[2] === k && hist[3] === k * 3 && hist[4] === k && hist[5] === k;
    return (core && hist[0] >= k * 4 && hist[6] >= k ? 1 : 0) + (core && hist[6] >= k * 4 && hist[0] >= k ? 1 : 0);
  };
  const terminate = (color, len, hist) => {
    if (color) { addHistory(len, hist); len = 0; }
    addHistory(len + n, hist);
    return countPatterns(hist);
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let a = 0; a < n; a++) {
      let color = false; let run = 0; const hist = [0, 0, 0, 0, 0, 0, 0];
      for (let b = 0; b < n; b++) {
        const v = pass === 0 ? q.m[a][b] : q.m[b][a];
        if (v === color) {
          run++;
          if (run === 5) score += 3; else if (run > 5) score++;
        } else {
          addHistory(run, hist);
          if (!color) score += countPatterns(hist) * 40;
          color = v; run = 1;
        }
      }
      score += terminate(color, run, hist) * 40;
    }
  }
  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const c = q.m[y][x];
      if (c === q.m[y][x + 1] && c === q.m[y + 1][x] && c === q.m[y + 1][x + 1]) score += 3;
    }
  }
  let dark = 0;
  for (const row of q.m) for (const v of row) if (v) dark++;
  const total = n * n;
  score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}

/**
 * encode(text, {ecc: 'M', mask: null}) -> {size, version, ecc, mask, modules: boolean[][]}
 */
export function encode(text, { ecc = 'M', mask = null, minVersion = 1 } = {}) {
  const ecl = ECL[ecc];
  if (!ecl) throw new Error('bad ECC level');
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  let ver = minVersion;
  for (; ver <= MAX_VERSION; ver++) {
    const countBits = ver <= 9 ? 8 : 16;
    if (4 + countBits + bytes.length * 8 <= dataCodewords(ver, ecl) * 8) break;
  }
  if (ver > MAX_VERSION) throw new Error('Text too long for a QR label');
  const cap = dataCodewords(ver, ecl) * 8;
  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  // split into blocks, add EC, interleave
  const numBlocks = NUM_BLOCKS[ecl.ord][ver];
  const ecLen = EC_PER_BLOCK[ecl.ord][ver];
  const raw = Math.floor(rawDataModules(ver) / 8);
  const numShort = numBlocks - (raw % numBlocks);
  const shortLen = Math.floor(raw / numBlocks);
  const div = rsDivisor(ecLen);
  const blocks = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - ecLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ec = rsRemainder(dat, div);
    if (i < numShort) dat.push(0);
    blocks.push(dat.concat(ec));
  }
  const all = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((b, j) => { if (i !== shortLen - ecLen || j >= numShort) all.push(b[i]); });
  }

  const q = new Matrix(ver);
  drawFunctionPatterns(q, ecl);
  drawCodewords(q, all);
  let best = mask;
  if (best === null) {
    let min = Infinity;
    for (let mk = 0; mk < 8; mk++) {
      applyMask(q, mk);
      drawFormat(q, ecl, mk);
      const p = penalty(q);
      if (p < min) { min = p; best = mk; }
      applyMask(q, mk);
    }
  }
  applyMask(q, best);
  drawFormat(q, ecl, best);
  return { size: q.size, version: ver, ecc, mask: best, modules: q.m };
}

// SVG path data for the dark modules (one path, crisp at any print size)
export function svgPath(qr, border = 2) {
  let d = '';
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) if (qr.modules[y][x]) d += `M${x + border} ${y + border}h1v1h-1z`;
  }
  return { d, view: qr.size + border * 2 };
}
