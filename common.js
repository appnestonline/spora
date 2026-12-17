/**
 * Spora - helpers shared by server.js and admin.js. Zero dependencies.
 * Config from the environment (or spora.env next to the code), password
 * hashing (scrypt), session tokens, small validators.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

/* ---------------------------------------------------------------- config */

// KEY=VALUE file next to the code. systemd loads the same file via
// EnvironmentFile=, so admin.js and server.js always agree. Real env wins.
function loadEnvFile(file) {
  let txt;
  try { txt = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

loadEnvFile(path.join(__dirname, 'spora.env'));

function config() {
  return {
    dataDir: process.env.DATA_DIR || path.join(__dirname, 'data'),
    port: Number(process.env.PORT) || 3010,
    host: process.env.HOST || '127.0.0.1',
    trustProxy: process.env.TRUST_PROXY === '1',
  };
}

function ensureDir(dir, mode = 0o700) {
  fs.mkdirSync(dir, { recursive: true, mode });
}

/* ---------------------------------------------------------------- passwords */

// scrypt N=2^15, r=8, p=1: ~32 MB, ~0.1 s per check
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 };

function scrypt(password, salt, len, opts) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, len, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password).normalize('NFC'), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

// used when no password is set yet, so the answer always costs the same time
const DUMMY_HASH = 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

async function verifyPassword(password, stored) {
  const parts = String(stored || DUMMY_HASH).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const got = await scrypt(String(password).normalize('NFC'), Buffer.from(saltB64, 'base64'), expected.length,
    { N: Number(N), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}

// 16 chars from a 32-symbol alphabet without look-alikes = 80 bits
function generatePassword() {
  const A = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i++) {
    s += A[bytes[i] & 31];
    if (i % 4 === 3 && i < 15) s += '-';
  }
  return s;
}

/* ---------------------------------------------------------------- tokens */

function newToken() {
  return crypto.randomBytes(32).toString('base64url'); // 43 chars
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function randomId(bytes = 12) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/* ---------------------------------------------------------------- strings */

// strips C0/C1 controls and Unicode bidi overrides; keeps newlines when asked
function cleanStr(v, maxLen, multiline = false) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string') return '';
  let s = v.replace(/[‎‏‪-‮⁦-⁩]/g, '');
  if (multiline) {
    s = s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, ' ')
      .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  } else {
    s = s.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return s.slice(0, maxLen);
}

module.exports = {
  loadEnvFile, config, ensureDir,
  hashPassword, verifyPassword, generatePassword, DUMMY_HASH,
  newToken, hashToken, randomId, cleanStr,
};
