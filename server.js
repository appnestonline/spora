/**
 * Spora - grow tracker for a home mushroom lab. Single user, on the appnest server.
 *
 * Zero-dependency Node.js server (node:http, node:sqlite, node:crypto):
 *   - SQLite in DATA_DIR/spora.db, versioned SQL migrations in ./migrations
 *   - photos on disk in DATA_DIR/photos (thumbnails made in the browser)
 *   - one password (scrypt, set with `node admin.js passwd`), session cookie
 *     (HttpOnly, Secure, SameSite=Strict), stored server-side as a SHA-256
 *   - JSON API under /api, the app shell for every other page path (QR links
 *     /c/<code> open the item page, /l/<id> a location)
 *
 * Unlike the public appnest tools Spora keeps years of history and has a
 * login - it is a private lab notebook, not an episodic tracker. See README.
 *
 * Run:  node server.js   (PORT default 3010)
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { config, verifyPassword, newToken, hashToken, randomId, cleanStr } = require('./common');
const DB = require('./db');
const D = require('./domain');
const { ZipWriter } = require('./zip');

const CFG = config();
const PUBLIC_DIR = path.join(__dirname, 'public');
const PHOTO_DIR = path.join(CFG.dataDir, 'photos');
const MAX_JSON = 256 * 1024;
const MAX_PHOTO = 20 * 1024 * 1024;
const SESSION_IDLE_MS = 180 * 864e5;  // unused for half a year -> log in again
const SESSION_MAX_MS = 400 * 864e5;
const MAX_SESSIONS = 12;
const COOKIE = CFG.trustProxy ? '__Host-spora' : 'spora';

const db = DB.open(CFG.dataDir);

/* ---------------------------------------------------------------- helpers */

function logErr(label, err) {
  if (err && err.code && err.syscall) console.error(label, err.code, err.syscall);
  else console.error(label, err && err.stack ? err.stack : err);
}

function sendJson(res, status, obj, extra) {
  if (res.headersSent) return res.end();
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(obj));
}

function sendError(res, err) {
  if (err instanceof D.DomainError) {
    return sendJson(res, err.status, { error: err.message, code: err.code, ...(err.extra || {}) });
  }
  // trigger RAISE(ABORT) and constraint failures are the user's to see
  if (err && err.code === 'ERR_SQLITE_ERROR' && /constraint|never|immutable|append-only|can no longer/i.test(err.message)) {
    return sendJson(res, 400, { error: err.message.replace(/^.*?:\s*/, ''), code: 'constraint' });
  }
  logErr('Handler error:', err);
  return sendJson(res, 500, { error: 'Internal server error' });
}

function readRaw(req, res, max, cb) {
  let size = 0;
  const chunks = [];
  let aborted = false;
  req.on('data', (c) => {
    size += c.length;
    if (size > max) {
      if (!aborted) sendJson(res, 413, { error: 'Request too large' });
      aborted = true;
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on('end', () => { if (!aborted) cb(Buffer.concat(chunks)); });
  req.on('error', () => {});
}

function readJson(req, res, cb) {
  if (!(req.headers['content-type'] || '').includes('application/json')) {
    return sendJson(res, 415, { error: 'Content-Type must be application/json' });
  }
  readRaw(req, res, MAX_JSON, (buf) => {
    let obj;
    try { obj = JSON.parse(buf.toString('utf8') || '{}'); } catch { return sendJson(res, 400, { error: 'Invalid JSON' }); }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return sendJson(res, 400, { error: 'Expected a JSON object' });
    Promise.resolve().then(() => cb(obj)).catch((err) => sendError(res, err));
  });
}

/* ---------------------------------------------------------------- rate limiting */

const rlApi = new Map();
const rlLogin = new Map();
const rlFail = { count: 0, windowStart: 0, windowMs: 3600_000 };

function limited(map, key, max, windowMs) {
  const now = Date.now();
  let e = map.get(key);
  if (!e || now - e.windowStart >= windowMs) { e = { count: 0, windowStart: now, windowMs }; map.set(key, e); }
  e.count++;
  return e.count <= max ? 0 : Math.max(1, Math.ceil((e.windowStart + windowMs - now) / 1000));
}
setInterval(() => {
  const now = Date.now();
  for (const m of [rlApi, rlLogin]) for (const [k, e] of m) if (now - e.windowStart > e.windowMs) m.delete(k);
}, 600_000).unref();

function clientIp(req) {
  if (CFG.trustProxy) {
    const xf = req.headers['x-forwarded-for'];
    if (xf) { const parts = xf.split(','); return parts[parts.length - 1].trim(); }
  }
  return req.socket.remoteAddress || 'unknown';
}

// CSRF belt and braces on top of SameSite=Strict + JSON/JPEG-only bodies
function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (origin) { try { return new URL(origin).host === req.headers.host; } catch { return false; } }
  return true;
}

/* ---------------------------------------------------------------- sessions */

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function sessionCookie(token, maxAgeSec) {
  const p = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`];
  if (CFG.trustProxy) p.push('Secure');
  return p.join('; ');
}

function getSession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const h = hashToken(token);
  const s = DB.q(db, 'SELECT * FROM session WHERE token_hash = ?').get(h);
  if (!s) return null;
  const now = Date.now();
  if (now - s.seen_ms > SESSION_IDLE_MS || now - s.created_ms > SESSION_MAX_MS) {
    DB.q(db, 'DELETE FROM session WHERE token_hash = ?').run(h);
    return null;
  }
  if (now - s.seen_ms > 3600_000) {
    DB.q(db, 'UPDATE session SET seen_ms = ? WHERE token_hash = ?').run(now, h);
    res.setHeader('Set-Cookie', sessionCookie(token, Math.floor(SESSION_IDLE_MS / 1000)));
  }
  return { hash: h };
}

function purgeSessions() {
  try {
    const now = Date.now();
    DB.q(db, 'DELETE FROM session WHERE seen_ms < ? OR created_ms < ?').run(now - SESSION_IDLE_MS, now - SESSION_MAX_MS);
  } catch (err) { logErr('Session purge failed:', err); }
}
purgeSessions();
setInterval(purgeSessions, 3600_000).unref();

async function apiLogin(req, res, body, ip) {
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
  if (!password) return sendJson(res, 400, { error: 'Enter the password.', code: 'fields' });
  const now = Date.now();
  if (now - rlFail.windowStart > rlFail.windowMs) { rlFail.count = 0; rlFail.windowStart = now; }
  if (rlFail.count >= 20) return sendJson(res, 429, { error: 'Too many failed attempts. Try again in an hour.', code: 'locked' }, { 'Retry-After': '3600' });
  const auth = DB.q(db, 'SELECT password_hash FROM auth WHERE id = 1').get();
  const ok = (await verifyPassword(password, auth ? auth.password_hash : null)) && !!auth;
  if (!auth) return sendJson(res, 503, { error: 'No password set yet - run: node admin.js passwd', code: 'nopassword' });
  if (!ok) {
    rlFail.count++;
    console.log(`login failed ip=${ip}`);
    return sendJson(res, 401, { error: 'Wrong password.', code: 'badlogin' });
  }
  const token = newToken();
  DB.tx(db, () => {
    DB.q(db, 'INSERT INTO session (token_hash, created_ms, seen_ms, user_agent) VALUES (?, ?, ?, ?)')
      .run(hashToken(token), now, now, cleanStr(req.headers['user-agent'], 160));
    DB.q(db, `DELETE FROM session WHERE token_hash NOT IN (SELECT token_hash FROM session ORDER BY seen_ms DESC LIMIT ${MAX_SESSIONS})`).run();
  });
  console.log(`login ok ip=${ip}`);
  return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(token, Math.floor(SESSION_IDLE_MS / 1000)) });
}

/* ---------------------------------------------------------------- static files */

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg',
};

const STATIC = {
  '/style.css': 'style.css',
  '/js/app.js': 'js/app.js',
  '/js/i18n.js': 'js/i18n.js',
  '/js/qr.js': 'js/qr.js',
  '/js/ui.js': 'js/ui.js',
  '/js/labels.js': 'js/labels.js',
  '/js/shelf.js': 'js/shelf.js',
  '/js/item.js': 'js/item.js',
  '/js/catalog.js': 'js/catalog.js',
  '/js/inventory.js': 'js/inventory.js',
  '/js/settings.js': 'js/settings.js',
  '/sw.js': 'sw.js',
  '/favicon.svg': 'favicon.svg',
  '/favicon.ico': 'favicon.svg',
  '/icon-192.png': 'icon-192.png',
  '/icon-512.png': 'icon-512.png',
  '/apple-touch-icon.png': 'apple-touch-icon.png',
  '/manifest.webmanifest': 'manifest.webmanifest',
};

function serveFile(req, res, abs, { status = 200, cache = 'no-cache', type } = {}) {
  fs.stat(abs, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const lastMod = st.mtime.toUTCString();
    if (status === 200 && req.headers['if-modified-since'] === lastMod) {
      res.writeHead(304, { 'Last-Modified': lastMod, 'Cache-Control': cache });
      return res.end();
    }
    const headers = { 'Content-Type': type || MIME[path.extname(abs)] || 'application/octet-stream', 'Cache-Control': cache,
      'Last-Modified': lastMod, 'Content-Length': st.size };
    res.writeHead(status, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(abs).on('error', () => res.destroy()).pipe(res);
  });
}

/* ---------------------------------------------------------------- photos */

const JPEG = (b) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

function apiPhotoUpload(req, res, url) {
  const ct = req.headers['content-type'] || '';
  if (!ct.startsWith('image/jpeg')) return sendJson(res, 415, { error: 'Send image/jpeg' });
  const thumbLen = Number(req.headers['x-thumb-bytes']);
  readRaw(req, res, MAX_PHOTO, (buf) => {
    try {
      if (!Number.isInteger(thumbLen) || thumbLen <= 0 || thumbLen >= buf.length) return sendJson(res, 400, { error: 'Bad thumbnail length' });
      const thumb = buf.subarray(0, thumbLen);
      const full = buf.subarray(thumbLen);
      if (!JPEG(thumb) || !JPEG(full)) return sendJson(res, 400, { error: 'Not a JPEG' });
      const p = url.searchParams;
      const d = D.isDate(p.get('date')) ? p.get('date') : D.localDate();
      const tm = /^([01]\d|2[0-3]):[0-5]\d$/.test(p.get('time') || '') ? p.get('time') : null;
      D.mustItem(db, p.get('code'));
      const uid = randomId(12);
      const rel = path.posix.join('photos', d.slice(0, 4), d.slice(5, 7));
      const dir = path.join(CFG.dataDir, rel);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const write = (name, data) => {
        const tmp = path.join(dir, name + '.tmp');
        fs.writeFileSync(tmp, data, { mode: 0o600 });
        fs.renameSync(tmp, path.join(dir, name));
      };
      write(`${uid}.jpg`, full);
      write(`${uid}_t.jpg`, thumb);
      const num = (k) => { const n = Number(p.get(k)); return Number.isInteger(n) && n > 0 && n < 20000 ? n : null; };
      let out;
      try {
        out = D.addPhoto(db, {
          code: p.get('code'), activityId: p.get('activity') || null, uid,
          filePath: `${rel}/${uid}.jpg`, thumbPath: `${rel}/${uid}_t.jpg`,
          width: num('w'), height: num('h'), bytes: full.length, day: d, time: tm, caption: cleanStr(p.get('caption'), 300) || null,
        });
      } catch (err) {
        // the files were written a moment ago and no row points at them: don't leave orphans in the backups
        for (const f of [`${uid}.jpg`, `${uid}_t.jpg`]) { try { fs.unlinkSync(path.join(dir, f)); } catch {} }
        throw err;
      }
      sendJson(res, 200, out);
    } catch (err) { sendError(res, err); }
  });
}

function servePhoto(req, res, uid, thumb) {
  const p = D.photoByUid(db, uid);
  if (!p) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  const rel = thumb ? p.thumb_path : p.file_path;
  const abs = path.join(CFG.dataDir, rel);
  if (!abs.startsWith(PHOTO_DIR)) { res.writeHead(404); return res.end(); }
  return serveFile(req, res, abs, { cache: 'private, max-age=31536000, immutable', type: 'image/jpeg' });
}

/* ---------------------------------------------------------------- export & backup */

function stamp() { return D.localDate(); }

function writerFor(res) {
  return (buf) => new Promise((resolve, reject) => {
    if (res.destroyed) return reject(new Error('client went away'));
    if (res.write(buf)) resolve(); else res.once('drain', resolve);
  });
}

async function apiExportCsv(res) {
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Cache-Control': 'no-store',
    'Content-Disposition': `attachment; filename="spora-csv-${stamp()}.zip"` });
  const z = new ZipWriter(writerFor(res));
  for (const t of D.EXPORT_TABLES) await z.add(`${t}.csv`, Buffer.from('﻿' + D.toCsv(D.exportTable(db, t)), 'utf8'));
  await z.finish();
  res.end();
}

function apiExportJson(res) {
  const tables = {};
  for (const t of D.EXPORT_TABLES) tables[t] = D.exportTable(db, t);
  const body = JSON.stringify({ app: 'spora', exported_at: new Date().toISOString(), schema_version: DB.schemaVersion(db), tables }, null, 1);
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Disposition': `attachment; filename="spora-export-${stamp()}.json"` });
  res.end(body);
}

function listPhotoFiles(dir, base = 'photos') {
  const out = [];
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const it of items) {
    const abs = path.join(dir, it.name);
    if (it.isDirectory()) out.push(...listPhotoFiles(abs, `${base}/${it.name}`));
    else if (it.isFile() && /\.jpg$/.test(it.name)) out.push({ abs, name: `${base}/${it.name}` });
  }
  return out;
}

// consistent copy of the database while the app keeps running
function snapshot(target) {
  try { fs.unlinkSync(target); } catch {}
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
}

const RESTORE_TXT = `Spora backup
============
spora.db   SQLite database (consistent snapshot, VACUUM INTO)
photos/    photo files referenced by the photo table

Restore into a fresh instance:
  node admin.js restore <this file>.zip
or by hand: stop the service, put spora.db and photos/ into DATA_DIR, start it.
`;

async function apiBackup(res) {
  const tmp = path.join(CFG.dataDir, `.backup-${randomId(6)}.db`);
  try {
    snapshot(tmp);
    res.writeHead(200, { 'Content-Type': 'application/zip', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="spora-backup-${stamp()}.zip"` });
    const z = new ZipWriter(writerFor(res));
    await z.add('RESTORE.txt', Buffer.from(RESTORE_TXT));
    await z.add('spora.db', fs.readFileSync(tmp));
    for (const f of listPhotoFiles(PHOTO_DIR)) {
      const st = fs.statSync(f.abs);
      await z.add(f.name, fs.readFileSync(f.abs), { mtime: st.mtime, compress: false });
    }
    await z.finish();
    res.end();
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

/* ---------------------------------------------------------------- routes */

const routes = [];
function route(method, re, fn) { routes.push({ method, re, fn }); }
const J = (fn) => (ctx) => readJson(ctx.req, ctx.res, (body) => sendJson(ctx.res, 200, fn(ctx, body)));
const G = (fn) => (ctx) => sendJson(ctx.res, 200, fn(ctx));
const P = (ctx, i) => decodeURIComponent(ctx.m[i]);

const LISTS = 'item_type|strain|location|vendor|supply|recipe';

route('GET', /^\/api\/bootstrap$/, G(() => D.bootstrap(db)));
// the shelf
route('GET', /^\/api\/items$/, G((c) => ({ items: D.listItems(db, c.url.searchParams.get('scope') || 'active') })));
route('POST', /^\/api\/items$/, J((c, b) => D.createItems(db, b)));
route('GET', /^\/api\/items\/([^/]+)$/, G((c) => D.itemDetail(db, P(c, 1))));
route('PATCH', /^\/api\/items\/([^/]+)$/, J((c, b) => D.editItem(db, P(c, 1), b)));
route('POST', /^\/api\/items\/([^/]+)\/status$/, J((c, b) => D.changeStatus(db, P(c, 1), b)));
route('POST', /^\/api\/items\/([^/]+)\/inoculate$/, J((c, b) => D.inoculate(db, P(c, 1), b)));
route('POST', /^\/api\/items\/([^/]+)\/move$/, J((c, b) => D.moveItem(db, P(c, 1), b)));
route('POST', /^\/api\/items\/([^/]+)\/note$/, J((c, b) => D.addNote(db, P(c, 1), b)));
route('POST', /^\/api\/items\/([^/]+)\/harvest$/, J((c, b) => D.addHarvest(db, P(c, 1), b)));
route('POST', /^\/api\/items\/([^/]+)\/trash$/, J((c) => D.trashItem(db, P(c, 1))));
route('POST', /^\/api\/items\/([^/]+)\/restore$/, J((c) => D.trashItem(db, P(c, 1), true)));
route('POST', /^\/api\/labels\/printed$/, J((c, b) => D.markLabelled(db, b.codes)));
// reference lists: one shape for all of them
route('POST', new RegExp(`^/api/(${LISTS})$`), J((c, b) => D.createEntity(db, c.m[1], b)));
route('GET', new RegExp(`^/api/(${LISTS})/(\\d+)$`), G((c) => D.getEntity(db, c.m[1], c.m[2])));
route('PATCH', new RegExp(`^/api/(${LISTS})/(\\d+)$`), J((c, b) => D.updateEntity(db, c.m[1], c.m[2], b)));
route('POST', new RegExp(`^/api/(${LISTS})/(\\d+)/trash$`), J((c) => D.trashEntity(db, c.m[1], c.m[2])));
route('POST', new RegExp(`^/api/(${LISTS})/(\\d+)/restore$`), J((c) => D.trashEntity(db, c.m[1], c.m[2], true)));
route('GET', /^\/api\/locations\/(\d+)$/, G((c) => D.locationDetail(db, c.m[1])));
// inventory
route('GET', /^\/api\/supplies$/, G(() => ({ supplies: D.listSupplies(db) })));
route('GET', /^\/api\/supplies\/(\d+)$/, G((c) => D.supplyDetail(db, c.m[1])));
route('POST', /^\/api\/supplies\/(\d+)\/adjust$/, J((c, b) => D.adjustSupply(db, c.m[1], b)));
route('GET', /^\/api\/recipes$/, G(() => ({ recipes: D.listRecipes(db) })));
route('GET', /^\/api\/vendors$/, G(() => ({ vendors: D.listVendors(db) })));
route('GET', /^\/api\/harvests$/, G(() => ({ harvests: D.listHarvests(db) })));
// the rest
route('GET', /^\/api\/analytics$/, G((c) => D.analytics(db, Object.fromEntries(c.url.searchParams))));
route('GET', /^\/api\/trash$/, G(() => D.trashList(db)));
route('PUT', /^\/api\/settings$/, J((c, b) => ({ settings: D.putSettings(db, b) })));
route('POST', /^\/api\/photos$/, (c) => apiPhotoUpload(c.req, c.res, c.url));
route('POST', /^\/api\/photos\/([A-Za-z0-9_-]{16})\/hide$/, J((c) => D.hidePhoto(db, c.m[1])));
route('GET', /^\/api\/export\/json$/, (c) => apiExportJson(c.res));
route('GET', /^\/api\/export\/csv$/, (c) => apiExportCsv(c.res).catch((err) => { logErr('CSV export failed:', err); c.res.destroy(); }));
route('GET', /^\/api\/backup$/, (c) => apiBackup(c.res).catch((err) => {
  logErr('Backup failed:', err);
  if (!c.res.headersSent) sendJson(c.res, 500, { error: err.message }); else c.res.destroy();
}));

/* ---------------------------------------------------------------- server */

function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const ip = clientIp(req);

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (CFG.trustProxy) res.setHeader('Strict-Transport-Security', 'max-age=15552000');

  if (p.startsWith('/api/') || p.startsWith('/photos/')) {
    const wait = limited(rlApi, ip, 3000, 15 * 60_000);
    if (wait) return sendJson(res, 429, { error: 'Too many requests. Try again in a few minutes.' }, { 'Retry-After': String(wait) });
    const write = req.method !== 'GET' && req.method !== 'HEAD';
    if (write && !sameOrigin(req)) return sendJson(res, 403, { error: 'Cross-site request refused.' });

    if (p === '/api/health') return sendJson(res, 200, { ok: true });
    if (p === '/api/login' && req.method === 'POST') {
      const w = limited(rlLogin, ip, 10, 15 * 60_000);
      if (w) return sendJson(res, 429, { error: 'Too many login attempts. Try again later.', code: 'ratelimit' }, { 'Retry-After': String(w) });
      return readJson(req, res, (body) => apiLogin(req, res, body, ip));
    }
    const sess = getSession(req, res);
    if (p === '/api/logout' && req.method === 'POST') {
      if (sess) DB.q(db, 'DELETE FROM session WHERE token_hash = ?').run(sess.hash);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
    }
    if (!sess) return sendJson(res, 401, { error: 'Please log in.', code: 'auth' });
    if (p === '/api/me') return sendJson(res, 200, { ok: true });

    const ph = /^\/photos\/([A-Za-z0-9_-]{16})(_t)?\.jpg$/.exec(p);
    if (ph && (req.method === 'GET' || req.method === 'HEAD')) return servePhoto(req, res, ph[1], !!ph[2]);

    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.re.exec(p);
      if (!m) continue;
      try { return r.fn({ req, res, url, m }); } catch (err) { return sendError(res, err); }
    }
    return sendJson(res, 404, { error: 'Not found' });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    return res.end('Method not allowed');
  }
  if (STATIC[p]) return serveFile(req, res, path.join(PUBLIC_DIR, STATIC[p]));
  // every page path is the app shell: /, /c/G2, /runs, /settings/... (QR codes land on /c/<code>)
  if (/^\/[A-Za-z0-9/_.-]*$/.test(p) && !/\.[a-z0-9]{2,5}$/i.test(p)) return serveFile(req, res, path.join(PUBLIC_DIR, 'index.html'));
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  return res.end('Not found');
}

const server = http.createServer((req, res) => {
  try { handle(req, res); } catch (err) { sendError(res, err); }
});

process.on('uncaughtException', (err) => logErr('Uncaught exception:', err));
process.on('unhandledRejection', (err) => logErr('Unhandled rejection:', err));

server.listen(CFG.port, CFG.host, () => {
  const auth = DB.q(db, 'SELECT 1 FROM auth WHERE id = 1').get();
  console.log(`Spora running on http://${CFG.host}:${CFG.port} - data in ${CFG.dataDir}${auth ? '' : ' - NO PASSWORD SET: node admin.js passwd'}`);
});
