#!/usr/bin/env node
/**
 * Spora regression tests. Zero dependencies - plain Node (>= 22.13).
 *
 * Run:  node test.js
 *
 * Part 1: static checks - sources parse, ids used by the client exist in index.html,
 *         every i18n key exists in both languages, no innerHTML / inline script or style,
 *         every static file the server or the service worker names exists.
 * Part 2: QR encoder against known vectors and an independent decoder written from the
 *         spec tables (own GF(256), own zig-zag reader, RS syndromes, payload parse).
 * Part 3: migrations + seed into a throwaway DATA_DIR; a v1 data folder is refused.
 * Part 4: end-to-end - a real server on a free port: auth and CSRF, the shelf (create, child,
 *         codes, status, move with arrival status, harvest, notes, edits), recipes subtracting
 *         supplies, photos, labels, trash and restore, analytics, settings, export, backup,
 *         restore into a fresh instance, and the triggers that refuse deletes.
 * Never touches ./data.
 */
'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = __dirname;
const PASSWORD = 'test-password-' + crypto.randomBytes(4).toString('hex');

let passed = 0;
let failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log(`  ok    ${name}`); } catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${String(e && e.message || e).split('\n').join('\n        ')}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const pad = (n) => String(n).padStart(2, '0');
const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOffset = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
const addDaysIso = (s, n) => { const [y, m, d] = s.split('-').map(Number); return isoLocal(new Date(y, m - 1, d + n)); };

async function main() {
  /* ======================================================== Part 1: static */
  console.log('static checks');

  const indexHtml = read('public', 'index.html');
  const clientFiles = fs.readdirSync(path.join(ROOT, 'public', 'js')).filter((f) => f.endsWith('.js'));
  const src = Object.fromEntries(clientFiles.map((f) => [f, read('public', 'js', f)]));
  const allClient = Object.values(src).join('\n') + read('public', 'sw.js');

  for (const f of ['server.js', 'domain.js', 'db.js', 'common.js', 'admin.js', 'seed.js', 'zip.js', 'tools/make-icons.js']) {
    await check(`${f} parses`, () => new vm.Script(read(f).replace(/^#!.*\n/, ''), { filename: f }));
  }
  await check('client modules parse (node --check)', () => {
    const bad = [];
    for (const f of [...clientFiles.map((x) => path.join('public', 'js', x)), path.join('public', 'sw.js')]) {
      const r = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' });
      if (r.status !== 0) bad.push(`${f}: ${r.stderr.split('\n').slice(0, 4).join(' ')}`);
    }
    assert.deepStrictEqual(bad, []);
  });
  await check('manifest is valid JSON and its icons exist', () => {
    const m = JSON.parse(read('public', 'manifest.webmanifest'));
    for (const i of m.icons) assert.ok(fs.existsSync(path.join(ROOT, 'public', i.src.replace(/^\//, ''))), `missing ${i.src}`);
  });
  await check("every $('id') the client uses exists in index.html", () => {
    const ids = [...new Set([...allClient.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map((m) => m[1]))];
    assert.ok(ids.length >= 10, `suspiciously few ids (${ids.length})`);
    const missing = ids.filter((id) => !indexHtml.includes(`id="${id}"`));
    assert.deepStrictEqual(missing, [], `ids missing from index.html: ${missing.join(', ')}`);
  });
  await check('index.html: no inline script, style or event handler', () => {
    const scripts = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length >= 1);
    for (const s of scripts) { assert.match(s[1], /\bsrc="\/[^"]+"/, 'script without src'); assert.strictEqual(s[2].trim(), '', 'script with a body'); }
    assert.ok(!/<style\b/i.test(indexHtml), '<style> element');
    assert.ok(!/\sstyle\s*=/i.test(indexHtml), 'style= attribute');
    assert.ok(!/\son[a-z]+\s*=/i.test(indexHtml), 'on*= attribute');
    assert.ok(!/(src|href)="https?:\/\//i.test(indexHtml), 'third-party resource');
  });
  await check('client: no innerHTML, eval, document.write or style attributes', () => {
    const bad = [];
    for (const [f, s] of Object.entries(src)) {
      for (const re of [/\.innerHTML\b/, /\.outerHTML\b/, /insertAdjacentHTML/, /document\.write/, /\beval\s*\(/, /new Function\s*\(/, /setAttribute\(\s*'style'/, /setAttribute\(\s*'on/]) {
        if (re.test(s)) bad.push(`${f}: ${re}`);
      }
      if (/fetch\(\s*['`]https?:/.test(s) || /import\s.*from\s+['"]https?:/.test(s)) bad.push(`${f}: third-party request`);
    }
    assert.deepStrictEqual(bad, []);
  });

  const I18N = (await import(pathToFileURL(path.join(ROOT, 'public', 'js', 'i18n.js')).href)).I18N;
  const hasKey = (k) => Object.prototype.hasOwnProperty.call(I18N.hr, k) && Object.prototype.hasOwnProperty.call(I18N.en, k);
  await check('i18n: hr and en have exactly the same keys', () => {
    const onlyHr = Object.keys(I18N.hr).filter((k) => !(k in I18N.en));
    const onlyEn = Object.keys(I18N.en).filter((k) => !(k in I18N.hr));
    assert.deepStrictEqual([onlyHr, onlyEn], [[], []], `only hr: ${onlyHr.join(', ')} | only en: ${onlyEn.join(', ')}`);
  });
  await check("i18n: every literal t('key') and data-i18n key exists in both languages", () => {
    const keys = new Set();
    for (const m of allClient.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'(?!\s*\+)/g)) keys.add(m[1]);
    for (const m of indexHtml.matchAll(/data-i18n(?:-label|-ph)?="([A-Za-z0-9_]+)"/g)) keys.add(m[1]);
    assert.ok(keys.size > 150, `suspiciously few keys (${keys.size})`);
    const missing = [...keys].filter((k) => !hasKey(k));
    assert.deepStrictEqual(missing, [], `missing: ${missing.join(', ')}`);
  });
  await check('i18n: keys built from client-side lists exist', () => {
    const grab = (s, re) => { const m = s.match(re); assert.ok(m, `pattern ${re} not found`); return m[1]; };
    const words = (s) => [...s.matchAll(/'([A-Za-z0-9_]+)'/g)].map((m) => m[1]);
    const D = require('./domain');
    const keys = [
      ...words(grab(src['settings.js'], /const SHEET_FIELDS = \[([^\]]*)\]/)).map((k) => 'sh_' + k), 'sh_outline',
      ...words(grab(src['shelf.js'], /const SORTS = \[([^\]]*)\]/)).map((k) => 'sort_' + k),
      ...words(grab(src['catalog.js'], /const PERIODS = \[([^\]]*)\]/)).map((k) => 'period_' + k),
      ...D.ITEM_EDIT.map((k) => 'fld_' + k), ...['start', 'adjust', 'recipe'].map((k) => 'mv_' + k),
      ...D.STATUSES.map((k) => 'st_' + k), ...D.CONTAM.map((k) => 'cc_' + k), ...D.UNITS.map((k) => 'unit_' + k),
      ...D.SOURCE_UNITS.map((k) => 'unit_' + k), 'fld_code',
      ...['created', 'move', 'harvest', 'child', 'edit', 'photo', 'trash', 'restore'].map((k) => 'log_' + k), 'freshCap', 'dryCap',
    ];
    const missing = keys.filter((k) => !hasKey(k));
    assert.deepStrictEqual(missing, [], `missing: ${missing.join(', ')}`);
  });
  await check('every item type icon and every nav icon has a path in ui.js', () => {
    const D = require('./domain');
    const navIcons = [...indexHtml.matchAll(/data-ico="([a-z]+)"/g)].map((m) => m[1]);
    const missing = [...D.ICONS, ...navIcons].filter((n) => !new RegExp(`\\n  ${n}: '`).test(src['ui.js']) && n !== 'print');
    assert.deepStrictEqual(missing, [], `missing: ${missing.join(', ')}`);
  });

  await check('every file the server serves and the service worker caches exists', () => {
    const server = read('server.js');
    const block = server.match(/const STATIC = \{([\s\S]*?)\};/);
    assert.ok(block, 'STATIC map not found');
    const files = [...block[1].matchAll(/'(\/[^']*)':\s*'([^']+)'/g)].map((m) => ({ url: m[1], file: m[2] }));
    assert.ok(files.length >= 12, `few static files (${files.length})`);
    const missing = files.filter((x) => !fs.existsSync(path.join(ROOT, 'public', x.file))).map((x) => x.file);
    assert.deepStrictEqual(missing, [], `missing: ${missing.join(', ')}`);
    const urls = new Set(files.map((x) => x.url));
    const notServed = clientFiles.filter((f) => !urls.has('/js/' + f));
    assert.deepStrictEqual(notServed, [], `client modules not in STATIC: ${notServed.join(', ')}`);
    const sw = read('public', 'sw.js');
    const shell = [...(sw.match(/const SHELL_FILES = \[([\s\S]*?)\]/) || ['', ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    assert.ok(shell.length >= 8, `service worker shell list not found or short (${shell.length})`);
    const notInStatic = shell.filter((u) => u !== '/' && !urls.has(u));
    assert.deepStrictEqual(notInStatic, [], `cached but not served: ${notInStatic.join(', ')}`);
    const notCached = clientFiles.filter((f) => !shell.includes('/js/' + f));
    assert.deepStrictEqual(notCached, [], `client modules missing from the offline shell: ${notCached.join(', ')}`);
  });

  /* ======================================================== Part 2: QR */
  console.log('\nQR encoder');
  const QR = await import(pathToFileURL(path.join(ROOT, 'public', 'js', 'qr.js')).href);
  const qrDecode = makeDecoder();

  await check('Reed-Solomon matches the published "HELLO WORLD" 1-M vector', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    assert.deepStrictEqual(QR.rsEcc(data, 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });
  await check('format and version bits match the spec tables', () => {
    assert.strictEqual(QR.formatBits({ bits: 1 }, 0), 0x77c4);
    assert.strictEqual(QR.formatBits({ bits: 0 }, 0), 0x5412);
    assert.strictEqual(QR.formatBits({ bits: 3 }, 0), 0x355f);
    assert.strictEqual(QR.formatBits({ bits: 2 }, 0), 0x1689);
    assert.strictEqual(QR.formatBits({ bits: 0 }, 5), 0x40ce);
    assert.strictEqual(QR.versionBits(7), 0x07c94);
    assert.strictEqual(QR.versionBits(10), 0x0a4d3);
  });
  await check('round trip: every version 1-10, every mask, decoded independently', () => {
    const seen = new Set();
    for (let len = 1; len <= 213; len += 7) {
      const text = 'https://spora.appnest.online/c/'.repeat(8).slice(0, len);
      for (const mask of [null, len % 8]) {
        const qr = QR.encode(text, { ecc: 'M', mask });
        seen.add(qr.version);
        const out = qrDecode(qr.modules);
        assert.strictEqual(out.text, text, `v${qr.version} mask ${qr.mask}`);
        assert.strictEqual(out.mask, qr.mask);
      }
    }
    for (let mask = 0; mask < 8; mask++) assert.strictEqual(qrDecode(QR.encode('G4', { mask }).modules).text, 'G4');
    assert.deepStrictEqual([...seen].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
  await check('round trip: a real label URL and UTF-8 text', () => {
    for (const text of ['https://spora.appnest.online/c/G4', 'http://127.0.0.1:3010/c/U12', 'Čisto · ž đ ć š · 17.12.2026.']) {
      assert.strictEqual(qrDecode(QR.encode(text).modules).text, text);
    }
  });
  await check('text longer than version 10 holds is refused', () => {
    assert.throws(() => QR.encode('x'.repeat(214)), /too long/);
  });

  /* ======================================================== Part 3: migrations + seed */
  console.log('\nmigrations and seed');
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'spora-test-'));
  const DATA = path.join(TMP, 'data');
  const DATA2 = path.join(TMP, 'restored');
  const DATA_V1 = path.join(TMP, 'v1');
  const BACKUPS = path.join(TMP, 'backups');
  const admin = (args, { dataDir = DATA, input } = {}) => spawnSync(process.execPath, [path.join(ROOT, 'admin.js'), ...args],
    { cwd: ROOT, encoding: 'utf8', input, env: { ...process.env, DATA_DIR: dataDir } });
  const servers = [];

  try {
    await check('admin.js seed loads the handoff state into an empty database, once', () => {
      const r = admin(['seed']);
      assert.strictEqual(r.status, 0, r.stderr || r.stdout);
      assert.match(r.stdout, /21 items \(11 on the shelf\)/);
      const again = admin(['seed']);
      assert.notStrictEqual(again.status, 0, 'seed ran twice');
    });
    await check('admin.js status: items, strains, supplies, recipes', () => {
      const r = admin(['status']);
      assert.strictEqual(r.status, 0, r.stderr);
      assert.match(r.stdout, /items\s+21 \(11 on the shelf\)/);
      assert.match(r.stdout, /strains\s+3/);
      assert.match(r.stdout, /supplies\s+21/);
      assert.match(r.stdout, /recipes\s+5/);
    });
    await check('every migration is applied once with the checksum of its file', () => {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(path.join(DATA, 'spora.db'), { readOnly: true });
      const rows = db.prepare('SELECT version, name, checksum FROM schema_migrations ORDER BY version').all();
      db.close();
      const files = fs.readdirSync(path.join(ROOT, 'migrations')).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
      assert.deepStrictEqual(rows.map((r) => r.name), files);
      for (const r of rows) {
        const sum = crypto.createHash('sha256').update(read('migrations', r.name).replace(/\r\n/g, '\n')).digest('hex');
        assert.strictEqual(r.checksum, sum, r.name);
      }
    });
    await check('a v1 data folder is refused with a clear message (never migrated in place)', () => {
      fs.mkdirSync(DATA_V1, { recursive: true });
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(path.join(DATA_V1, 'spora.db'));
      db.exec('CREATE TABLE container (id INTEGER PRIMARY KEY, code TEXT)');
      db.close();
      const r = admin(['status'], { dataDir: DATA_V1 });
      assert.notStrictEqual(r.status, 0);
      assert.match(r.stderr + r.stdout, /Spora v1 data/);
    });
    await check('admin.js passwd --ask sets the password from stdin', () => {
      const r = admin(['passwd', '--ask'], { input: PASSWORD + '\n' });
      assert.strictEqual(r.status, 0, r.stderr || r.stdout);
    });

    /* ====================================================== Part 4: end-to-end */
    console.log('\nend-to-end (real server, throwaway data)');
    const S1 = await startServer(DATA, servers);
    const C = client(S1.base);

    await check('health answers without a login, everything else wants one', async () => {
      assert.strictEqual((await C.raw('GET', '/api/health')).status, 200);
      assert.strictEqual((await C.raw('GET', '/api/bootstrap')).status, 401);
      assert.strictEqual((await C.raw('GET', '/api/items')).status, 401);
      assert.strictEqual((await C.raw('GET', '/photos/AAAAAAAAAAAAAAAA.jpg')).status, 401);
    });
    await check('wrong password is refused, the right one gets a strict cookie', async () => {
      const bad = await C.raw('POST', '/api/login', { body: { password: 'nope-nope-nope' } });
      assert.strictEqual(bad.status, 401);
      const r = await C.raw('POST', '/api/login', { body: { password: PASSWORD } });
      assert.strictEqual(r.status, 200, await r.text());
      const sc = r.headers.get('set-cookie') || '';
      assert.match(sc, /^spora=[A-Za-z0-9_-]{20,}/);
      assert.match(sc, /HttpOnly/i);
      assert.match(sc, /SameSite=Strict/i);
      C.cookie = sc.split(';')[0];
      assert.strictEqual((await C.raw('GET', '/api/me')).status, 200);
    });
    await check('cross-site writes are refused (Origin and Sec-Fetch-Site)', async () => {
      const a = await C.raw('POST', '/api/items/C3/note', { body: { text: 'x' }, headers: { origin: 'https://evil.example' } });
      assert.strictEqual(a.status, 403);
      const b = await C.raw('POST', '/api/items/C3/note', { body: { text: 'x' }, headers: { 'sec-fetch-site': 'cross-site' } });
      assert.strictEqual(b.status, 403);
    });
    await check('security headers and the app shell for QR links (/c/ and /l/)', async () => {
      for (const p of ['/c/G1', '/l/2', '/planner', '/inventory/recipes']) {
        const r = await C.raw('GET', p);
        assert.strictEqual(r.status, 200, p);
        assert.match(r.headers.get('content-type'), /text\/html/);
        const csp = r.headers.get('content-security-policy');
        assert.match(csp, /default-src 'self'/);
        assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), csp);
        assert.match(csp, /frame-ancestors 'none'/);
        assert.strictEqual(r.headers.get('x-frame-options'), 'DENY');
        assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
        assert.match(await r.text(), /<script type="module" src="\/js\/app\.js"><\/script>/);
      }
      const js = await C.raw('GET', '/js/shelf.js');
      assert.strictEqual(js.status, 200);
      assert.match(js.headers.get('content-type'), /javascript/);
      assert.strictEqual((await C.raw('GET', '/js/views.js')).status, 404);
      assert.strictEqual((await C.raw('GET', '/server.js')).status, 404);
      assert.strictEqual((await C.raw('GET', '/%2e%2e/server.js')).status, 404);
      assert.strictEqual((await C.raw('GET', '/api/nope')).status, 404);
    });

    let B;
    await check('bootstrap: types with next codes, strains, locations, enums; dynamic i18n keys exist', async () => {
      B = await C.get('/api/bootstrap');
      assert.strictEqual(B.version, require('./domain').VERSION);
      assert.deepStrictEqual(B.types.map((x) => x.prefix), ['C', 'A', 'U', 'L', 'G', 'S', 'J', 'W', 'M']);
      const next = Object.fromEntries(B.types.map((x) => [x.prefix, x.next_code]));
      assert.deepStrictEqual(next, { C: 'C4', A: 'A1', U: 'U13', L: 'L2', G: 'G4', S: 'S1', J: 'J1', W: 'W1', M: 'M3' });
      assert.deepStrictEqual(B.strains.map((s) => s.abbr).sort(), ['HE', 'PE', 'PO']);
      assert.ok(B.locations.some((l) => l.code === 'FR' && l.arrival_status === 'stored'), 'fridge stores on arrival');
      for (const tag of ['R01', 'R02', 'R03', 'R04', 'master', 'test']) assert.ok(B.tags.includes(tag), `tag ${tag}`);
      const want = [...B.statuses.map((x) => 'st_' + x), ...B.contam.map((x) => 'cc_' + x), ...B.units.map((x) => 'unit_' + x)];
      const missing = want.filter((k) => !hasKey(k));
      assert.deepStrictEqual(missing, [], `missing: ${missing.join(', ')}`);
      for (const ic of B.icons) assert.ok(src['ui.js'].includes(`  ${ic}: '`) || src['ui.js'].includes(`${ic}: 'sporeprint'`), `icon ${ic} has no path in ui.js`);
    });
    await check('seeded shelf: 11 active items; C1 stored in the fridge; G3 is P2 from C2', async () => {
      const act = (await C.get('/api/items?scope=active')).items;
      assert.strictEqual(act.length, 11);
      const all = (await C.get('/api/items?scope=all')).items;
      assert.strictEqual(all.length, 21);
      const c1 = all.find((x) => x.code === 'C1');
      assert.strictEqual(c1.status, 'stored');
      assert.strictEqual(c1.location_name, 'Hladnjak');
      const g3 = all.find((x) => x.code === 'G3');
      assert.deepStrictEqual([g3.parent_code, g3.generation, g3.strain_abbr, g3.type_prefix], ['C2', 2, 'PO', 'G']);
      const contaminated = all.filter((x) => x.status === 'contaminated').map((x) => x.code).sort();
      assert.deepStrictEqual(contaminated, ['L1', 'U1', 'U2', 'U3', 'U5', 'U6', 'U7', 'U8', 'U9']);
      const d = await C.get('/api/items/C1');
      assert.deepStrictEqual(d.activity.map((a) => a.kind).reverse().slice(0, 3), ['created', 'status', 'move']);
    });

    const today = dayOffset(0);
    let created;
    await check('create: two substrates from G3 take strain, P3 and the next codes; the parent logs a child', async () => {
      const sType = B.types.find((x) => x.prefix === 'S');
      created = await C.post('/api/items', { type_id: sType.id, parent: 'g3', count: 2, started_on: today, tags: 'R05, ST', description: 'probni supstrat' });
      assert.deepStrictEqual(created.codes, ['S1', 'S2']);
      const s1 = (await C.get('/api/items/S1')).item;
      assert.deepStrictEqual([s1.parent_code, s1.generation, s1.strain_abbr, s1.status, s1.location_name, s1.tags],
        ['G3', 3, 'PO', 'colonizing', 'Inkubacija', 'R05, ST']);
      const g3 = await C.get('/api/items/G3');
      assert.ok(g3.children.some((c) => c.code === 'S1') && g3.children.some((c) => c.code === 'S2'));
      assert.ok(g3.activity.some((a) => a.kind === 'child' && a.related_code === 'S2'));
      assert.strictEqual((await C.get('/api/bootstrap')).types.find((x) => x.prefix === 'S').next_code, 'S3');
    });
    await check('create: a chosen code is taken once, the next code fills the lowest gap; finished statuses are refused', async () => {
      const cType = B.types.find((x) => x.prefix === 'C');
      const r = await C.post('/api/items', { type_id: cType.id, strain_id: B.strains.find((s) => s.abbr === 'HE').id, code: 'c9', started_on: today });
      assert.deepStrictEqual(r.codes, ['C9']);
      const dup = await C.raw('POST', '/api/items', { body: { type_id: cType.id, code: 'C9' } });
      assert.strictEqual(dup.status, 400);
      const fin = await C.raw('POST', '/api/items', { body: { type_id: cType.id, status: 'used' } });
      assert.strictEqual(fin.status, 400);
      assert.strictEqual((await C.get('/api/bootstrap')).types.find((x) => x.prefix === 'C').next_code, 'C4');
    });
    await check('recipes subtract tracked supplies ×N and log every stock move; untracked ones are left alone', async () => {
      const jar = await C.post('/api/supply', { name: 'Test staklenka', unit: 'kom', quantity: 10, low_level: 4, low_warn: true });
      const rye = await C.post('/api/supply', { name: 'Test raž', unit: 'g', unlimited: true });
      const rec = await C.post('/api/recipe', { name: 'Test zrno', type_id: B.types.find((x) => x.prefix === 'G').id, yields: '1 staklenka',
        ingredients: [{ supply_id: jar.id, amount: 1, unit: 'kom' }, { supply_id: rye.id, amount: 150, unit: 'g' }, { name: 'voda', amount: 200, unit: 'ml' }] });
      const r = await C.post('/api/items', { type_id: B.types.find((x) => x.prefix === 'M').id, count: 3, recipe_id: rec.id, recipe_times: 3, started_on: today });
      assert.deepStrictEqual(r.codes, ['M3', 'M4', 'M5']);
      const d = await C.get(`/api/supplies/${jar.id}`);
      assert.strictEqual(d.supply.quantity, 7);
      assert.deepStrictEqual(d.moves.map((m) => [m.reason, m.delta, m.quantity_after]), [['recipe', -3, 7], ['start', 10, 10]]);
      assert.strictEqual(d.moves[0].item_code, 'M3');
      const low = (await C.get('/api/supplies')).supplies.find((s) => s.id === jar.id);
      assert.strictEqual(low.is_low, 0);
      await C.post(`/api/supplies/${jar.id}/adjust`, { delta: -4, note: 'razbijene' });
      assert.strictEqual((await C.get('/api/supplies')).supplies.find((s) => s.id === jar.id).is_low, 1);
      await C.post(`/api/supplies/${jar.id}/adjust`, { set: 12 });
      assert.strictEqual((await C.get(`/api/supplies/${jar.id}`)).supply.quantity, 12);
      assert.strictEqual((await C.get(`/api/supplies/${rye.id}`)).moves.length, 0, 'untracked supply changed');
      const m3 = (await C.get('/api/items/M3')).item;
      assert.deepStrictEqual([m3.status, m3.generation, m3.strain_id], ['empty', null, null]);
    });
    await check('status: colonized date is kept, contamination code only with contaminated', async () => {
      await C.post('/api/items/S1/status', { status: 'colonized', day: today, time: '09:15' });
      let s1 = (await C.get('/api/items/S1')).item;
      assert.strictEqual(s1.colonized_on, today);
      await C.post('/api/items/S1/status', { status: 'fruiting', day: today });
      await C.post('/api/items/S2/status', { status: 'contaminated', contam: 'TRI', note: 'zelene mrlje', day: today });
      const s2 = await C.get('/api/items/S2');
      assert.deepStrictEqual([s2.item.status, s2.item.contam, s2.item.finished_on], ['contaminated', 'TRI', today]);
      assert.strictEqual(s2.activity[0].text, 'zelene mrlje');
      const same = await C.raw('POST', '/api/items/S1/status', { body: { status: 'fruiting' } });
      assert.strictEqual(same.status, 400, 'same status without a note');
      s1 = (await C.get('/api/items/S1')).item;
      assert.strictEqual(s1.colonized_on, today);
      const badCc = await C.raw('POST', '/api/items/S1/status', { body: { status: 'contaminated', contam: 'XYZ' } });
      assert.strictEqual(badCc.status, 400);
    });
    await check('move: the fridge stores on arrival; a finished item keeps its status', async () => {
      const fr = B.locations.find((l) => l.code === 'FR');
      const r = await C.post('/api/items/C3/move', { location_id: fr.id, day: today });
      assert.strictEqual(r.status, 'stored');
      const c3 = await C.get('/api/items/C3');
      assert.deepStrictEqual([c3.item.status, c3.item.location_name], ['stored', 'Hladnjak']);
      assert.deepStrictEqual(c3.activity.slice(0, 2).map((a) => a.kind).sort(), ['move', 'status']);
      const r2 = await C.post('/api/items/S2/move', { location_id: fr.id, day: today });
      assert.strictEqual(r2.status, 'contaminated');
      const loc = await C.get(`/api/locations/${fr.id}`);
      assert.ok(loc.items.some((x) => x.code === 'C3') && !loc.items.some((x) => x.code === 'S2'));
    });
    await check('harvest: flushes count up, weights are required, the harvest list sums them', async () => {
      await C.post('/api/items/S1/harvest', { weight_g: 412.5, day: today });
      await C.post('/api/items/S1/harvest', { weight_g: 230, dry_g: 21.4, day: today });
      const none = await C.raw('POST', '/api/items/S1/harvest', { body: { note: 'ništa' } });
      assert.strictEqual(none.status, 400);
      const d = await C.get('/api/items/S1');
      assert.strictEqual(d.next_flush, 3);
      const h = (await C.get('/api/harvests')).harvests.filter((x) => x.code === 'S1');
      assert.deepStrictEqual(h.map((x) => x.flush).sort(), [1, 2]);
      assert.strictEqual(h.reduce((a, x) => a + x.weight_g, 0), 642.5);
    });
    await check('note and edit: edits are logged by field; the code cannot change; no parent loops', async () => {
      await C.post('/api/items/S1/note', { text: 'Prvi primordiji.', day: today, time: '18:00' });
      const e = await C.json('PATCH', '/api/items/S1', { description: 'novi opis', tags: 'R05', generation: 3 });
      assert.deepStrictEqual(e.changed.sort(), ['description', 'tags']);
      const d = await C.get('/api/items/S1');
      assert.ok(d.activity.some((a) => a.kind === 'edit' && a.text === 'description,tags'));
      assert.ok(d.activity.some((a) => a.kind === 'note' && a.text === 'Prvi primordiji.' && a.time === '18:00'));
      const loop = await C.raw('PATCH', '/api/items/G3', { body: { parent: 'S1' } });
      assert.strictEqual(loop.status, 400);
      const self = await C.raw('PATCH', '/api/items/G3', { body: { parent: 'G3' } });
      assert.strictEqual(self.status, 400);
    });
    await check('parent used: making a child can mark the parent used', async () => {
      const r = await C.post('/api/items', { type_id: B.types.find((x) => x.prefix === 'G').id, parent: 'C9', parent_used: true, started_on: today });
      assert.deepStrictEqual(r.codes, ['G4']);
      const c9 = (await C.get('/api/items/C9')).item;
      assert.deepStrictEqual([c9.status, c9.finished_on], ['used', today]);
    });

    await check('inoculate: an empty item gets its source, the amount taken, strain and P#; the source sums what was taken', async () => {
      const gType = B.types.find((x) => x.prefix === 'G');
      const code = (await C.post('/api/items', { type_id: gType.id, status: 'empty', started_on: dayOffset(-3) })).codes[0];
      let d = await C.get(`/api/items/${code}`);
      assert.deepStrictEqual([d.item.status, d.item.parent_code, d.item.strain_id], ['empty', null, null]);
      for (const body of [{ parent: 'L1', source_amount: 120, source_unit: 'pct' }, { parent: 'L1', source_amount: 2, source_unit: 'cup' }, { parent: code }]) {
        assert.strictEqual((await C.raw('POST', `/api/items/${code}/inoculate`, { body })).status, 400, JSON.stringify(body));
      }
      await C.post(`/api/items/${code}/inoculate`, { parent: 'l1', source_amount: '5,5', source_unit: 'ml', day: today, time: '16:00', note: 'iz LC' });
      d = await C.get(`/api/items/${code}`);
      assert.deepStrictEqual([d.item.status, d.item.parent_code, d.item.generation, d.item.strain_abbr, d.item.source_amount, d.item.source_unit, d.item.started_on],
        ['colonizing', 'L1', 3, 'PO', 5.5, 'ml', today]);
      const ev = d.activity[0];
      assert.deepStrictEqual([ev.kind, ev.status_from, ev.status_to, ev.related_code, ev.text, ev.time], ['status', 'empty', 'colonizing', 'L1', 'iz LC', '16:00']);
      assert.strictEqual((await C.raw('POST', `/api/items/${code}/inoculate`, { body: { parent: 'L1' } })).status, 400, 'inoculated twice');
      let l1 = await C.get('/api/items/L1');
      assert.ok(l1.activity.some((a) => a.kind === 'child' && a.related_code === code && a.related_amount === 5.5 && a.related_unit === 'ml'));
      assert.deepStrictEqual(l1.taken, [{ unit: 'ml', total: 5.5, n: 1 }]);
      const two = await C.post('/api/items', { type_id: gType.id, parent: 'L1', count: 2, source_amount: 10, source_unit: 'ml', started_on: today });
      l1 = await C.get('/api/items/L1');
      assert.deepStrictEqual(l1.taken, [{ unit: 'ml', total: 25.5, n: 3 }]);
      await C.json('PATCH', `/api/items/${two.codes[0]}`, { source_amount: 12, source_unit: 'ml' });
      const e = await C.get(`/api/items/${two.codes[0]}`);
      assert.strictEqual(e.item.source_amount, 12);
      assert.ok(e.activity.some((a) => a.kind === 'edit' && a.text === 'source_amount'));
      const emp = (await C.post('/api/items', { type_id: gType.id, status: 'empty', started_on: today })).codes[0];
      await C.post(`/api/items/${emp}/inoculate`, { parent: 'U10', source_amount: 100, source_unit: 'pct', parent_used: true, day: today });
      const u10 = (await C.get('/api/items/U10')).item;
      assert.deepStrictEqual([u10.status, u10.finished_on], ['used', today], 'the source is marked used up');
      assert.strictEqual((await C.get(`/api/items/${emp}`)).item.strain_id, u10.strain_id);
    });

    const jpeg = (tag) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`spora-test-${tag}`), Buffer.from([0xff, 0xd9])]);
    let photoUid = null;
    await check('photos: the first makes a log entry, the next joins it; served to the logged-in user only', async () => {
      const p1 = await C.upload(`/api/photos?code=G1&date=${today}&time=10:00&w=1600&h=1200`, jpeg('t1'), jpeg('f1'));
      assert.ok(p1.uid && p1.activity_id, JSON.stringify(p1));
      const p2 = await C.upload(`/api/photos?code=G1&date=${today}&w=1600&h=1200&activity=${p1.activity_id}`, jpeg('t2'), jpeg('f2'));
      assert.strictEqual(p2.activity_id, p1.activity_id);
      photoUid = p1.uid;
      const d = await C.get('/api/items/G1');
      assert.strictEqual(d.photos.length, 2);
      assert.strictEqual(d.item.photo_count, 2);
      assert.strictEqual(d.activity.find((a) => a.id === p1.activity_id).photos.length, 2);
      const r = await C.raw('GET', `/photos/${photoUid}_t.jpg`);
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.headers.get('content-type'), 'image/jpeg');
      assert.match(r.headers.get('cache-control'), /private/);
      assert.ok(Buffer.from(await r.arrayBuffer()).toString().includes('spora-test-t1'));
      assert.strictEqual((await fetch(`${S1.base}/photos/${photoUid}.jpg`)).status, 401);
      const notJpeg = await C.raw('POST', '/api/photos?code=G1', { raw: Buffer.from('hello world!'), headers: { 'content-type': 'image/jpeg', 'x-thumb-bytes': '5' } });
      assert.strictEqual(notJpeg.status, 400);
      const other = await C.raw('POST', `/api/photos?code=G2&activity=${p1.activity_id}`, { raw: Buffer.concat([jpeg('a'), jpeg('b')]), headers: { 'content-type': 'image/jpeg', 'x-thumb-bytes': String(jpeg('a').length) } });
      assert.strictEqual(other.status, 400, 'a photo cannot join another item\'s log entry');
    });
    await check('hiding a photo keeps the file and the row', async () => {
      const d0 = await C.get('/api/items/G1');
      await C.post(`/api/photos/${d0.photos[1].uid}/hide`);
      const d = await C.get('/api/items/G1');
      assert.strictEqual(d.photos.length, 1);
      assert.strictEqual((await C.raw('GET', `/photos/${d0.photos[1].uid}.jpg`)).status, 200);
    });
    await check('labels: printing marks items as labelled', async () => {
      const r = await C.post('/api/labels/printed', { codes: ['S1', 'g4'] });
      assert.strictEqual(r.count, 2);
      const all = (await C.get('/api/items?scope=all')).items;
      assert.ok(all.find((x) => x.code === 'G4').labelled_at);
      assert.ok(!all.find((x) => x.code === 'G1').labelled_at);
    });
    await check('trash: an item, a strain and a supply go to the trash and come back', async () => {
      await C.post('/api/items/M5/trash');
      assert.ok(!(await C.get('/api/items?scope=all')).items.some((x) => x.code === 'M5'));
      const strain = await C.post('/api/strain', { name: 'Test soj', abbr: 'TS', species: 'Pleurotus djamor', colonize_days: { [B.types[0].id]: 9 } });
      await C.post(`/api/strain/${strain.id}/trash`);
      const sup = (await C.get('/api/supplies')).supplies.find((s) => s.name === 'Test raž');
      await C.post(`/api/supply/${sup.id}/trash`);
      const tr = await C.get('/api/trash');
      assert.deepStrictEqual([tr.items.map((x) => x.code), tr.strains.map((x) => x.abbr), tr.supplies.map((x) => x.name)], [['M5'], ['TS'], ['Test raž']]);
      const m5 = await C.get('/api/items/M5');
      assert.ok(m5.item.deleted_at, 'a trashed item can still be opened (from its QR) while nobody took its code');
      const r = await C.post('/api/items/M5/restore');
      assert.strictEqual(r.code, 'M5');
      await C.post(`/api/strain/${strain.id}/restore`);
      assert.ok((await C.get('/api/items?scope=all')).items.some((x) => x.code === 'M5'));
      assert.ok((await C.get('/api/bootstrap')).strains.some((s) => s.abbr === 'TS'));
      const again = await C.get('/api/items/M5');
      assert.deepStrictEqual(again.activity.slice(0, 2).map((a) => [a.kind, a.text]), [['restore', null], ['trash', null]]);
    });
    await check('a code in the trash goes to the next new item; restored, the old item gets the next free code', async () => {
      const mType = B.types.find((x) => x.prefix === 'M');
      for (const c of ['M4', 'M5']) await C.post(`/api/items/${c}/trash`);
      const next = (await C.get('/api/bootstrap')).types.find((x) => x.prefix === 'M').next_codes;
      assert.deepStrictEqual(next.slice(0, 3), ['M4', 'M5', 'M6']);
      assert.strictEqual(next.length, 50);
      assert.deepStrictEqual((await C.post('/api/items', { type_id: mType.id, count: 3, started_on: today })).codes, ['M4', 'M5', 'M6']);
      const tr = (await C.get('/api/trash')).items.map((x) => x.code);
      assert.ok(tr.length === 2 && tr.every((c) => /^M[45]~\d+$/.test(c)), tr.join(', '));
      const old = await C.get(`/api/items/${tr.find((c) => c.startsWith('M4~'))}`);
      assert.ok(old.item.deleted_at);
      assert.deepStrictEqual([old.activity[0].kind, old.activity[0].text], ['edit', 'code']);
      assert.strictEqual((await C.get('/api/items/M4')).item.deleted_at, null, '/c/M4 now opens the new item');
      const r = await C.post(`/api/items/${old.item.code}/restore`);
      assert.strictEqual(r.code, 'M7');
      const back = await C.get('/api/items/M7');
      assert.deepStrictEqual([back.item.id, back.activity[0].kind, back.activity[0].text], [old.item.id, 'restore', 'M4 → M7']);
      await C.post('/api/items/M6/trash');
      assert.deepStrictEqual((await C.post('/api/items', { type_id: mType.id, code: 'm6', started_on: today })).codes, ['M6'], 'a typed code held by a trashed item is free');
      assert.strictEqual((await C.raw('POST', '/api/items', { body: { type_id: mType.id, code: 'M6' } })).status, 400);
      assert.strictEqual((await C.post('/api/items/M6/restore')).code, 'M6', 'restoring a live item changes nothing');
    });
    await check('strain colonization days override the type default in the estimate', async () => {
      const po = B.strains.find((s) => s.abbr === 'PO');
      const gType = B.types.find((x) => x.prefix === 'G');
      await C.json('PATCH', `/api/strain/${po.id}`, { colonize_days: { [gType.id]: 10 } });
      const d = await C.get('/api/items/G2');
      assert.strictEqual(d.item.colonize_days, 10);
      assert.strictEqual(d.estimate, addDaysIso(d.item.started_on, 10));
      const s = await C.get(`/api/strain/${po.id}`);
      assert.deepStrictEqual(s.colonize_days, { [gType.id]: 10 });
    });
    await check('item types: new type gets codes from its prefix; prefixes are unique', async () => {
      const t = await C.post('/api/item_type', { prefix: 'b', name_hr: 'Blok', name_en: 'Block', icon: 'block', colonize_days: 30, in_planner: true });
      const r = await C.post('/api/items', { type_id: t.id, parent: 'G2', started_on: today });
      assert.deepStrictEqual(r.codes, ['B1']);
      const dup = await C.raw('POST', '/api/item_type', { body: { prefix: 'B', name_hr: 'x', name_en: 'x' } });
      assert.strictEqual(dup.status, 400);
    });
    await check('analytics: counts, contamination rate and groupings follow the filters', async () => {
      const a = await C.get('/api/analytics?days=all');
      const all = (await C.get('/api/items?scope=all')).items;
      assert.strictEqual(a.active.n, all.filter((x) => !['used', 'gifted', 'contaminated', 'failed'].includes(x.status)).length);
      const born = all.filter((x) => x.status !== 'planned');
      assert.strictEqual(a.contam_rate.n, born.length);
      assert.strictEqual(a.contam_rate.contaminated, born.filter((x) => x.status === 'contaminated').length);
      assert.strictEqual(a.harvest.fresh_total, 642.5);
      assert.strictEqual(a.harvest.dry_total, 21.4);
      const cups = a.by_type.find((r) => r.label_hr === 'Čašica (agar)');
      assert.deepStrictEqual([cups.n, cups.contaminated], [12, 8]);
      assert.ok(a.by_tag.some((r) => r.key === 'R03'));
      const he = await C.get(`/api/analytics?days=all&strain=${B.strains.find((s) => s.abbr === 'HE').id}`);
      assert.ok(he.contam_rate.n < a.contam_rate.n && he.contam_rate.n > 0);
      const week = await C.get('/api/analytics?days=7');
      assert.strictEqual(week.to, today);
      assert.ok(week.contam_rate.n <= a.contam_rate.n);
    });
    await check('settings: label sheet and QR address are validated', async () => {
      const ok = await C.raw('PUT', '/api/settings', { body: { publicUrl: 'https://spora.appnest.online/', labelSheet: { ...B.settings.labelSheet, cols: 3, rows: 7, labelH: 42.4 } } });
      assert.strictEqual(ok.status, 200, await ok.text());
      const s = (await C.get('/api/bootstrap')).settings;
      assert.strictEqual(s.publicUrl, 'https://spora.appnest.online');
      assert.strictEqual(s.labelSheet.rows, 7);
      assert.strictEqual((await C.raw('PUT', '/api/settings', { body: { publicUrl: 'javascript:alert(1)' } })).status, 400);
      assert.strictEqual((await C.raw('PUT', '/api/settings', { body: { labelSheet: { ...s.labelSheet, cols: 2.5 } } })).status, 400);
      assert.strictEqual((await C.raw('PUT', '/api/settings', { body: { nope: 1 } })).status, 400);
    });

    let counts;
    await check('JSON export has every table, CSV export is a zip of CSVs', async () => {
      const ex = await C.get('/api/export/json');
      const D = require('./domain');
      assert.deepStrictEqual(Object.keys(ex.tables).sort(), [...D.EXPORT_TABLES].sort());
      counts = { item: ex.tables.item.length, activity: ex.tables.activity.length, photo: ex.tables.photo.length, stock_move: ex.tables.stock_move.length };
      const csv = await C.raw('GET', '/api/export/csv');
      assert.strictEqual(csv.status, 200);
      const file = path.join(TMP, 'export.zip');
      fs.writeFileSync(file, Buffer.from(await csv.arrayBuffer()));
      const { readZip } = require('./zip');
      const z = readZip(file);
      try {
        assert.strictEqual(z.length, D.EXPORT_TABLES.length);
        const c = z.find((e) => e.name === 'item.csv').read().toString('utf8');
        assert.ok(c.startsWith('﻿'), 'BOM');
        assert.strictEqual(c.trim().split('\r\n').length, counts.item + 1);
      } finally { z.close(); }
    });
    let backupFile;
    await check('backup zip from the app holds the database and every photo', async () => {
      const r = await C.raw('GET', '/api/backup');
      assert.strictEqual(r.status, 200);
      backupFile = path.join(TMP, 'from-app.zip');
      fs.writeFileSync(backupFile, Buffer.from(await r.arrayBuffer()));
      const { readZip } = require('./zip');
      const z = readZip(backupFile);
      try {
        const names = z.map((e) => e.name);
        assert.ok(names.includes('spora.db'), names.join(', '));
        assert.strictEqual(names.filter((n) => n.startsWith('photos/') && n.endsWith('.jpg')).length, counts.photo * 2);
      } finally { z.close(); }
    });
    await check('admin.js backup --keep prunes only its own older zips', async () => {
      fs.mkdirSync(BACKUPS, { recursive: true });
      fs.writeFileSync(path.join(BACKUPS, 'spora-backup-2020-01-01-0000.zip'), 'old');
      fs.writeFileSync(path.join(BACKUPS, 'spora-backup-2020-01-02-0000.zip'), 'old');
      fs.writeFileSync(path.join(BACKUPS, 'notes.txt'), 'keep me');
      const r = admin(['backup', BACKUPS, '--keep=2']);
      assert.strictEqual(r.status, 0, r.stderr);
      const left = fs.readdirSync(BACKUPS).sort();
      assert.deepStrictEqual(left.filter((f) => f.endsWith('.zip')).length, 2);
      assert.ok(left.includes('notes.txt') && left.includes('spora-backup-2020-01-02-0000.zip') && !left.includes('spora-backup-2020-01-01-0000.zip'), left.join(', '));
    });
    await check('restore into a fresh instance - same data, photos, password', async () => {
      const r = admin(['restore', backupFile], { dataDir: DATA2 });
      assert.strictEqual(r.status, 0, r.stderr || r.stdout);
      const S2 = await startServer(DATA2, servers);
      const C2 = client(S2.base);
      const login = await C2.raw('POST', '/api/login', { body: { password: PASSWORD } });
      assert.strictEqual(login.status, 200);
      C2.cookie = login.headers.get('set-cookie').split(';')[0];
      const ex = await C2.get('/api/export/json');
      assert.deepStrictEqual({ item: ex.tables.item.length, activity: ex.tables.activity.length, photo: ex.tables.photo.length, stock_move: ex.tables.stock_move.length }, counts);
      assert.strictEqual((await C2.get('/api/items/S1')).item.parent_code, 'G3');
      assert.strictEqual((await C2.raw('GET', `/photos/${photoUid}.jpg`)).status, 200);
      const again = admin(['restore', backupFile], { dataDir: DATA2 });
      assert.notStrictEqual(again.status, 0, 'restore over existing data needs --force');
    });

    await check('the database refuses deletes of history and renames of printed codes', () => {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(path.join(DATA, 'spora.db'));
      db.exec("INSERT INTO vendor (name) VALUES ('Test dobavljač')");
      try {
        for (const [sql, re] of [
          ['DELETE FROM activity WHERE id = (SELECT MIN(id) FROM activity)', /append-only/],
          ['UPDATE activity SET text = \'x\' WHERE id = (SELECT MIN(id) FROM activity)', /append-only/],
          ['DELETE FROM stock_move', /append-only/],
          ['UPDATE stock_move SET delta = 0', /append-only/],
          ["DELETE FROM item WHERE code = 'G2'", /never deleted/],
          ['DELETE FROM photo', /never deleted/],
          ['DELETE FROM strain', /never deleted/],
          ['DELETE FROM location', /never deleted/],
          ['DELETE FROM supply', /never deleted/],
          ['DELETE FROM recipe', /never deleted/],
          ['DELETE FROM vendor', /never deleted/],
          ['DELETE FROM item_type', /never deleted/],
          ["UPDATE item SET code = 'X98' WHERE code = 'S1'", /never changes/],
        ]) assert.throws(() => db.exec(sql), re, sql);
      } finally { db.close(); }
    });
    await check('logout ends the session', async () => {
      await C.post('/api/logout', {});
      assert.strictEqual((await C.raw('GET', '/api/bootstrap')).status, 401);
    });
  } finally {
    for (const s of servers) await s.stop();
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

/* ================================================================ helpers */

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

async function startServer(dataDir, list) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT, env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), HOST: '127.0.0.1', TRUST_PROXY: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const exited = new Promise((r) => child.once('exit', r));
  const s = {
    base, port,
    stop: async () => { if (child.exitCode === null) { child.kill(); await exited; } },
  };
  list.push(s);
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`server exited: ${log}`);
    try { if ((await fetch(base + '/api/health')).ok) return s; } catch {}
    await sleep(100);
  }
  throw new Error(`server did not start: ${log}`);
}

function client(base) {
  const c = {
    cookie: null,
    async raw(method, p, { body, raw, headers = {} } = {}) {
      const h = { origin: base, ...(c.cookie ? { cookie: c.cookie } : {}), ...headers };
      if (body !== undefined) h['content-type'] = 'application/json';
      return fetch(base + p, { method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
    },
    async json(method, p, body) {
      const r = await c.raw(method, p, { body });
      const text = await r.text();
      let j; try { j = JSON.parse(text); } catch { j = { raw: text }; }
      if (!r.ok) { const e = new Error(`${method} ${p} -> ${r.status}: ${j.error || text}`); e.status = r.status; e.body = j; throw e; }
      return j;
    },
    get: (p) => c.json('GET', p),
    post: (p, body = {}) => c.json('POST', p, body),
    async upload(p, thumb, full) {
      const r = await c.raw('POST', p, { raw: Buffer.concat([thumb, full]), headers: { 'content-type': 'image/jpeg', 'x-thumb-bytes': String(thumb.length) } });
      const j = await r.json();
      if (!r.ok) throw new Error(`upload -> ${r.status}: ${j.error}`);
      return j;
    },
  };
  return c;
}

/* QR decoder, written from the ISO/IEC 18004 tables, sharing no code with public/js/qr.js.
   ECC level M only (the level labels use), versions 1-10, no error correction needed
   because the input is a perfect matrix: it checks the RS syndromes instead. */
function makeDecoder() {
  // version -> [EC codewords per block, [[block count, data codewords], ...]]  (level M)
  const BLOCKS_M = {
    1: [10, [[1, 16]]], 2: [16, [[1, 28]]], 3: [26, [[1, 44]]], 4: [18, [[2, 32]]], 5: [24, [[2, 43]]],
    6: [16, [[4, 27]]], 7: [18, [[4, 31]]], 8: [22, [[2, 38], [2, 39]]], 9: [22, [[3, 36], [2, 37]]], 10: [26, [[4, 43], [1, 44]]],
  };
  const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
  const EXP = new Array(512); const LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  const bch = (data, bitsData, gen, genDeg) => {
    let r = data << genDeg;
    for (let i = bitsData + genDeg - 1; i >= genDeg; i--) if ((r >>> i) & 1) r ^= gen << (i - genDeg);
    return (data << genDeg) | r;
  };
  const MASK = [
    (i, j) => (i + j) % 2 === 0, (i) => i % 2 === 0, (i, j) => j % 3 === 0, (i, j) => (i + j) % 3 === 0,
    (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0, (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
    (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0, (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
  ];

  return function decode(m) {
    const n = m.length;
    const ver = (n - 17) / 4;
    if (!BLOCKS_M[ver]) throw new Error(`unsupported size ${n}`);
    const dark = (x, y) => !!m[y][x];
    // fixed patterns
    for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        if (dark(cx + dx, cy + dy) !== (ring !== 2)) throw new Error('finder pattern broken');
      }
    }
    for (let k = 8; k < n - 8; k++) if (dark(k, 6) !== (k % 2 === 0) || dark(6, k) !== (k % 2 === 0)) throw new Error('timing pattern broken');
    if (!dark(8, n - 8)) throw new Error('dark module missing');
    // format information, both copies
    let f1 = 0; let f2 = 0;
    const c1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    c1.forEach(([x, y], i) => { if (dark(x, y)) f1 |= 1 << i; });
    for (let i = 0; i < 8; i++) if (dark(n - 1 - i, 8)) f2 |= 1 << i;
    for (let i = 8; i < 15; i++) if (dark(8, n - 15 + i)) f2 |= 1 << i;
    if (f1 !== f2) throw new Error('format copies differ');
    let mask = -1;
    for (let mk = 0; mk < 8; mk++) if ((bch(mk, 5, 0x537, 10) ^ 0x5412) === f1) mask = mk;   // level M = 00
    if (mask < 0) throw new Error(`format ${f1.toString(2)} is not level M`);
    if (ver >= 7) {
      let v1 = 0; let v2 = 0;
      for (let i = 0; i < 18; i++) { if (dark(n - 11 + (i % 3), Math.floor(i / 3))) v1 |= 1 << i; if (dark(Math.floor(i / 3), n - 11 + (i % 3))) v2 |= 1 << i; }
      if (v1 !== v2 || v1 !== bch(ver, 6, 0x1f25, 12)) throw new Error('version information wrong');
    }
    // which modules carry data
    const fn = Array.from({ length: n }, () => new Array(n).fill(false));
    const mark = (x0, y0, w, h) => { for (let y = Math.max(0, y0); y < Math.min(n, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(n, x0 + w); x++) fn[y][x] = true; };
    mark(0, 0, 9, 9); mark(n - 8, 0, 8, 9); mark(0, n - 8, 9, 8);
    for (const ax of ALIGN[ver]) for (const ay of ALIGN[ver]) if (!fn[ay][ax]) mark(ax - 2, ay - 2, 5, 5);
    mark(6, 0, 1, n); mark(0, 6, n, 1);
    if (ver >= 7) { mark(n - 11, 0, 3, 6); mark(0, n - 11, 6, 3); }
    // zig-zag from the bottom right, two columns at a time, skipping the timing column
    const bits = [];
    let up = true;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col = 5;
      for (let k = 0; k < n; k++) {
        const row = up ? n - 1 - k : k;
        for (const x of [col, col - 1]) if (!fn[row][x]) bits.push(dark(x, row) !== MASK[mask](row, x) ? 1 : 0);
      }
      up = !up;
    }
    const [ec, groups] = BLOCKS_M[ver];
    const dataLens = groups.flatMap(([count, len]) => new Array(count).fill(len));
    const total = dataLens.reduce((a, b) => a + b + ec, 0);
    if (bits.length < total * 8 || bits.length - total * 8 > 7) throw new Error(`module count ${bits.length} vs ${total} codewords`);
    const cw = [];
    for (let i = 0; i < total; i++) cw.push(bits.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0));
    // de-interleave
    const blocks = dataLens.map(() => ({ data: [], ec: [] }));
    let p = 0;
    for (let i = 0; i < Math.max(...dataLens); i++) blocks.forEach((b, j) => { if (i < dataLens[j]) b.data.push(cw[p++]); });
    for (let i = 0; i < ec; i++) blocks.forEach((b) => b.ec.push(cw[p++]));
    // every block must be a codeword: zero syndromes at alpha^0 .. alpha^(ec-1)
    blocks.forEach((b, j) => {
      const poly = [...b.data, ...b.ec];
      for (let k = 0; k < ec; k++) {
        let s = 0;
        for (const c of poly) s = gmul(s, EXP[k]) ^ c;
        if (s !== 0) throw new Error(`block ${j}: syndrome ${k} is ${s}`);
      }
    });
    const data = blocks.flatMap((b) => b.data);
    let bp = 0;
    const take = (len) => { let v = 0; for (let i = 0; i < len; i++, bp++) v = (v << 1) | ((data[bp >>> 3] >>> (7 - (bp & 7))) & 1); return v; };
    if (take(4) !== 0b0100) throw new Error('not byte mode');
    const len = take(ver <= 9 ? 8 : 16);
    const bytes = [];
    for (let i = 0; i < len; i++) bytes.push(take(8));
    const term = Math.min(4, data.length * 8 - bp);
    if (take(term) !== 0) throw new Error('terminator missing');
    bp = Math.ceil(bp / 8) * 8;
    for (let k = 0; bp < data.length * 8; k++) if (take(8) !== (k % 2 ? 0x11 : 0xec)) throw new Error('bad padding');
    return { text: Buffer.from(bytes).toString('utf8'), version: ver, mask };
  };
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
