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
 * Part 3: migrations + seed into a throwaway DATA_DIR.
 * Part 4: end-to-end - a real server on a free port: auth and CSRF, the seven Phase 1
 *         acceptance criteria through the API, photos, export, backup, restore into a
 *         fresh instance, and the triggers that refuse deletes.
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
    const grab = (src, re) => { const m = src.match(re); assert.ok(m, `pattern ${re} not found`); return m[1]; };
    const lists = [...grab(src['settings.js'], /const LISTS = \[([\s\S]*?)\];/).matchAll(/\['([a-z_]+)'/g)].map((m) => 'ls_' + m[1]);
    const sheet = [...grab(src['settings.js'], /const SHEET_FIELDS = \[([^\]]*)\]/).matchAll(/'([A-Za-z0-9]+)'/g)].map((m) => 'sh_' + m[1]);
    const rules = [...grab(src['settings.js'], /const RULES = \[([\s\S]*?)\n\];/).matchAll(/'([A-Za-z0-9]+)'/g)].map((m) => m[1]).map((k) => (k.startsWith('set') ? k : 'set_' + k));
    const dates = [...grab(src['forms.js'], /const dates = \[([^\]]*)\]/).matchAll(/'([a-z_]+)'/g)].map((m) => 'd_' + m[1]);
    const other = ['flt_species', 'flt_type', 'flt_state', 'flt_location', 'flt_role', 'quickSaved_ok', 'quickSaved_watch', 'quickSaved_coverage',
      'lr_SOURCE', 'lr_TARGET', 'src_APP', 'src_QUICK', 'src_SEED', 'src_IMPORT', 'src_RULE'];
    const missing = [...lists, ...sheet, ...rules, ...dates, ...other].filter((k) => !hasKey(k));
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
  const BACKUPS = path.join(TMP, 'backups');
  const admin = (args, { dataDir = DATA, input } = {}) => spawnSync(process.execPath, [path.join(ROOT, 'admin.js'), ...args],
    { cwd: ROOT, encoding: 'utf8', input, env: { ...process.env, DATA_DIR: dataDir } });
  const servers = [];

  try {
    await check('admin.js seed loads the 17.12.2026 state into an empty database', () => {
      const r = admin(['seed']);
      assert.strictEqual(r.status, 0, r.stderr || r.stdout);
      const again = admin(['seed']);
      assert.notStrictEqual(again.status, 0, 'seed ran twice');
    });
    await check('admin.js status: 21 containers (11 alive), 4 runs, no state drift', () => {
      const r = admin(['status']);
      assert.strictEqual(r.status, 0, r.stderr);
      assert.match(r.stdout, /containers\s+21 \(11 alive\)/);
      assert.match(r.stdout, /runs\s+4/);
      assert.match(r.stdout, /state drift\s+none/);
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
      const r = await C.raw('GET', '/api/today');
      assert.strictEqual(r.status, 401);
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
      const a = await C.raw('POST', '/api/quick', { body: { code: 'C3', kind: 'ok' }, headers: { origin: 'https://evil.example' } });
      assert.strictEqual(a.status, 403);
      const b = await C.raw('POST', '/api/quick', { body: { code: 'C3', kind: 'ok' }, headers: { 'sec-fetch-site': 'cross-site' } });
      assert.strictEqual(b.status, 403);
    });
    await check('security headers and the app shell for QR links', async () => {
      const r = await C.raw('GET', '/c/G1');
      assert.strictEqual(r.status, 200);
      assert.match(r.headers.get('content-type'), /text\/html/);
      const csp = r.headers.get('content-security-policy');
      assert.match(csp, /default-src 'self'/);
      assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), csp);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.strictEqual(r.headers.get('x-frame-options'), 'DENY');
      assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
      assert.match(await r.text(), /<script type="module" src="\/js\/app\.js"><\/script>/);
      const js = await C.raw('GET', '/js/app.js');
      assert.strictEqual(js.status, 200);
      assert.match(js.headers.get('content-type'), /javascript/);
      assert.strictEqual((await C.raw('GET', '/js/nope.js')).status, 404);
      assert.strictEqual((await C.raw('GET', '/server.js')).status, 404);
      assert.strictEqual((await C.raw('GET', '/%2e%2e/server.js')).status, 404);
      assert.strictEqual((await C.raw('GET', '/api/nope')).status, 404);
    });

    let B;
    await check('bootstrap: lookups, settings, enums; dynamic i18n keys all exist', async () => {
      B = await C.get('/api/bootstrap');
      assert.ok(B.species.length >= 3 && B.locations.length >= 7 && B.templates);
      const E = B.enums;
      const want = [
        ...E.STATES.map((x) => 'st_' + x), ...E.TYPES.map((x) => 'ty_' + x), ...E.ROLES.map((x) => 'ro_' + x),
        ...E.RETIRE_REASONS.map((x) => 'rr_' + x), ...E.LOADS.map((x) => 'ld_' + x), ...E.ORIGINS.map((x) => 'or_' + x),
        ...E.RUN_RESULTS.map((x) => 'rs_' + x), ...E.TEMPLATE_KINDS.map((x) => 'tk_' + x), ...E.STAGES.map((x) => 'sg_' + x),
        ...['AGAR_COLONIZED', 'LC_READY', 'GRAIN_COLONIZED', 'SUBSTRATE_COLONIZED'].map((x) => 'predicted_' + x),
        ...B.specs.species.fields.substrate_mode.list.map((x) => 'sm_' + x),
        ...[...new Set(Object.values(B.specs).flatMap((s) => Object.keys(s.fields)))].map((x) => 'lf_' + x),
      ];
      const missing = want.filter((k) => !hasKey(k));
      assert.deepStrictEqual(missing, [], `missing: ${missing.join(', ')}`);
    });
    await check('seed runs: 121 °C equivalents R01 11.9 · R02 35.8 · R03 23.9 · R04 23.9', async () => {
      const eq = {};
      for (const code of ['R01', 'R02', 'R03', 'R04']) eq[code] = (await C.get(`/api/runs/${code}`)).run.equivalent_minutes_121c;
      assert.deepStrictEqual(eq, { R01: 11.9, R02: 35.8, R03: 23.9, R04: 23.9 });
    });

    const today = dayOffset(0);
    const jpeg = (tag) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`spora-test-${tag}`), Buffer.from([0xff, 0xd9])]);
    let photoUid = null;

    await check('AC1: 8 jars, each logged clean with a photo (well under 2 minutes)', async () => {
      const round = (await C.get('/api/today')).round.slice(0, 8);
      assert.strictEqual(round.length, 8, 'round shorter than 8');
      const t0 = Date.now();
      for (const r of round) {
        await C.post('/api/quick', { code: r.code, kind: 'ok', date: today });
        const thumb = jpeg('t-' + r.code); const full = jpeg('f-' + r.code);
        const p = await C.upload(`/api/photos?code=${r.code}&date=${today}&w=1600&h=1200`, thumb, full);
        assert.ok(p.uid && p.eventId, JSON.stringify(p));
        photoUid = photoUid || p.uid;
      }
      const ms = Date.now() - t0;
      assert.ok(ms < 120000, `${ms} ms`);
      for (const r of round) {
        const d = await C.get(`/api/containers/${r.code}`);
        assert.strictEqual(d.container.last_check_date, today, `${r.code} last check`);
        assert.ok(d.photos.length >= 1, `${r.code} has no photo`);
      }
    });
    await check('photos are served to the logged-in user only, byte for byte', async () => {
      const r = await C.raw('GET', `/photos/${photoUid}_t.jpg`);
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.headers.get('content-type'), 'image/jpeg');
      assert.match(r.headers.get('cache-control'), /private/);
      const buf = Buffer.from(await r.arrayBuffer());
      assert.ok(buf.toString().startsWith(jpeg('t-x').subarray(0, 4).toString()) && buf.toString().includes('spora-test-t-'));
      const anon = await fetch(`${S1.base}/photos/${photoUid}.jpg`);
      assert.strictEqual(anon.status, 401);
      const notJpeg = await C.raw('POST', '/api/photos?code=C3', { raw: Buffer.from('hello world!'), headers: { 'content-type': 'image/jpeg', 'x-thumb-bytes': '5' } });
      assert.strictEqual(notJpeg.status, 400);
    });
    await check('quick log can be undone (event voided, never deleted)', async () => {
      const r = await C.post('/api/quick', { code: 'C3', kind: 'watch', observation: 'test - undo me' });
      assert.ok(r.eventId);
      assert.strictEqual((await C.get('/api/containers/C3')).container.watch, 1);
      const v = await C.post(`/api/events/${r.eventId}/void`, { reason: 'undo', restore: true });
      assert.deepStrictEqual(v.restored, ['C3']);
      const d = await C.get('/api/containers/C3');
      const ev = d.events.find((e) => e.id === r.eventId);
      assert.ok(ev && ev.voided_at, 'voided event still listed with voided_at');
      assert.strictEqual(d.container.watch, 0, 'watch flag rolled back');
    });
    await check('undo of coverage puts back state and coverage; nothing is rolled back over a later event', async () => {
      const before = (await C.get('/api/containers/C3')).container;
      const r = await C.post('/api/quick', { code: 'C3', kind: 'coverage', coverage: 90 });
      assert.strictEqual((await C.get('/api/containers/C3')).container.coverage_pct, 90);
      await C.post(`/api/events/${r.eventId}/void`, { reason: 'undo', restore: true });
      const after = (await C.get('/api/containers/C3')).container;
      assert.deepStrictEqual([after.state, after.coverage_pct], [before.state, before.coverage_pct]);
      const a = await C.post('/api/quick', { code: 'C3', kind: 'watch' });
      await C.post('/api/quick', { code: 'C3', kind: 'ok' });
      const v = await C.post(`/api/events/${a.eventId}/void`, { reason: 'late undo', restore: true });
      assert.deepStrictEqual(v.restored, [], 'a later event blocks the rollback');
    });

    let runCode;
    await check('AC2: a run with 6 jars shows its equivalent and a check task 5 days out', async () => {
      const r = await C.post('/api/runs', { date: today, minutes: 90, temp: 117, complete: true,
        newContainers: [{ type: 'GRAIN', count: 6, control: true }] });
      runCode = r.code;
      const d = await C.get(`/api/runs/${runCode}`);
      assert.strictEqual(d.contents.filter((c) => c.in_load).length, 6);
      assert.strictEqual(d.run.equivalent_minutes_121c, 35.8);
      assert.strictEqual(d.run.load_type, 'GRAIN');
      assert.strictEqual(d.run.below_target, true, 'GRAIN target is 60 min');
      assert.strictEqual(d.run.check_due, dayOffset(5));
      assert.ok(d.control && d.control.code, 'control jar set');
      assert.ok(d.tasks.some((t) => t.due_from === dayOffset(5) && t.status === 'PLANNED'), JSON.stringify(d.tasks));
      assert.ok(d.contents.every((c) => c.state === 'CHECK_PENDING'), 'contents wait for the check');
    });
    await check('run verdict: control clean -> run CLEAN, contents CLEAN', async () => {
      await C.post(`/api/runs/${runCode}/verdict`, { date: today, results: [] });
      const d = await C.get(`/api/runs/${runCode}`);
      assert.strictEqual(d.run.result, 'CLEAN');
      assert.ok(d.contents.every((c) => c.state === 'CLEAN'), d.contents.map((c) => `${c.code}:${c.state}`).join(' '));
      assert.ok(d.tasks.every((t) => t.status !== 'PLANNED'), 'check task closed');
    });

    let newAgar;
    await check('AC3: transfer C3 -> new agar fills species, parent and passage', async () => {
      const c3 = (await C.get('/api/containers/C3')).container;
      const r = await C.postConfirm('/api/transfer', { source: 'C3', targets: [{ new: { type: 'AGAR', count: 1 } }], workspace: 'SAB' });
      assert.strictEqual(r.targets.length, 1);
      newAgar = r.targets[0];
      assert.match(newAgar, /^A\d+$/);
      const d = await C.get(`/api/containers/${newAgar}`);
      assert.strictEqual(d.container.species_code, c3.species_code);
      assert.strictEqual(d.container.strain_name, c3.strain_name);
      assert.strictEqual(d.container.parent_code, 'C3');
      assert.strictEqual(d.container.passage, c3.passage + 1);
      assert.strictEqual(d.container.state, 'INOCULATED');
      assert.ok(d.events[0].links.some((l) => l.code === 'C3' && l.role === 'SOURCE'));
      const lin = await C.get('/api/lineage/C3');
      assert.ok(JSON.stringify(lin.root).includes(`"${newAgar}"`), 'new jar in the lineage tree');
    });

    await check('AC4: print from position 5, history recorded, code locked, the QR opens the jar', async () => {
      const queue = (await C.get('/api/labels/queue')).queue;
      assert.ok(queue.some((q) => q.code === newAgar), 'new agar is in the label queue');
      const codes = [newAgar, ...queue.filter((q) => q.code !== newAgar).slice(0, 2).map((q) => q.code)];
      const rendered = (await C.post('/api/labels/render', { codes })).labels;
      assert.strictEqual(rendered.length, 3);
      assert.ok(rendered[0].lines[0].startsWith(newAgar + ' · '), rendered[0].lines[0]);
      await C.post('/api/labels/printed', { codes, positions: [5, 6, 7], origin: S1.base });
      const after = (await C.get('/api/labels/queue')).queue;
      assert.ok(!after.some((q) => codes.includes(q.code)), 'printed labels left the queue');
      const d = await C.get(`/api/containers/${newAgar}`);
      assert.strictEqual(d.prints[0].sheet_position, 5);
      assert.strictEqual(d.label.outdated, false);
      const rename = await C.raw('PATCH', `/api/containers/${newAgar}`, { body: { code: 'A99' } });
      assert.strictEqual(rename.status, 400, 'printed code must not change');
      // "scan one of those labels": the QR the label carries decodes to a URL that opens the jar
      const url = qrDecode(QR.encode(`${S1.base}/c/${newAgar}`).modules).text;
      const u = new URL(url);
      assert.strictEqual(u.pathname, `/c/${newAgar}`);
      assert.strictEqual((await C.raw('GET', u.pathname)).status, 200);
      assert.strictEqual((await C.get(`/api/containers/${decodeURIComponent(u.pathname.slice(3))}`)).container.code, newAgar);
    });
    await check('label goes out of date when its text changes, and back in the queue', async () => {
      await C.post('/api/quick', { code: newAgar, kind: 'coverage', coverage: 30 });
      const stateBefore = (await C.get(`/api/containers/${newAgar}`)).container.state;
      await C.post('/api/events', { codes: [newAgar], action: 'FRIDGE', location: 'FR' });
      const d = await C.get(`/api/containers/${newAgar}`);
      assert.strictEqual(d.container.state, 'STORED', 'fridge sets STORED');
      assert.strictEqual(d.label.outdated, true, 'the ❄ date changes the label');
      assert.ok((await C.get('/api/labels/queue')).queue.some((q) => q.code === newAgar));
      await C.post('/api/events', { codes: [newAgar], action: 'FRIDGE', location: 'INC' });
      assert.strictEqual((await C.get(`/api/containers/${newAgar}`)).container.state, stateBefore, 'leaving the fridge restores the state');
    });

    await check('AC5: contaminated -> see what shares its run -> discard with a reason', async () => {
      const rel = await C.get('/api/containers/G2/related');
      const runMates = (rel.run || []).map((c) => c.code);
      assert.ok(runMates.includes('G1') && runMates.includes('G3'), `run mates: ${runMates}`);
      await C.postConfirm('/api/contaminate', { code: 'G2', contamination: 'TRI', observation: 'green patch', watch: ['G1'], discard: true });
      const d = await C.get('/api/containers/G2');
      assert.strictEqual(d.container.state, 'CONTAMINATED');
      assert.ok(d.container.retired_at, 'retired');
      assert.strictEqual(d.container.retired_reason, 'CONTAMINATED');
      assert.ok(d.events.some((e) => e.contamination_code === 'TRI'));
      assert.strictEqual((await C.get('/api/containers/G1')).container.watch, 1, 'G1 is watched');
      const alive = (await C.get('/api/containers?scope=alive')).containers.map((c) => c.code);
      assert.ok(!alive.includes('G2'), 'G2 left the alive list');
      assert.ok((await C.get('/api/containers?scope=all')).containers.some((c) => c.code === 'G2'), 'but is kept');
    });

    let oldRun; let oldMedia;
    await check('AC6: Today shows overdue checks and jars unchecked for 3+ days', async () => {
      const r = await C.post('/api/runs', { date: dayOffset(-7), minutes: 60, temp: 121, complete: true, newContainers: [{ type: 'MEDIA', count: 1 }] });
      oldRun = r.code;
      oldMedia = (await C.get(`/api/runs/${oldRun}`)).contents[0].code;
      const t = await C.get('/api/today');
      assert.ok(t.tasks.some((x) => x.run_code === oldRun && x.overdue), `tasks: ${JSON.stringify(t.tasks.map((x) => [x.run_code, x.overdue]))}`);
      assert.ok(t.runs.some((x) => x.code === oldRun && x.overdue));
      const row = t.round.find((x) => x.code === oldMedia);
      assert.ok(row && row.unchecked && row.days_since_check >= 3, JSON.stringify(row));
      assert.ok(t.unchecked >= 1);
      assert.ok(t.labelQueue >= 1);
      // round order: longest unchecked first
      const ages = t.round.map((x) => x.last_check_at || '');
      assert.deepStrictEqual(ages, [...ages].sort());
    });
    await check('event correction is kept in the audit log', async () => {
      const ev = (await C.get(`/api/containers/${newAgar}`)).events.find((e) => e.action_code === 'CHECK' || e.action_code === 'XFER');
      await C.raw('PATCH', `/api/events/${ev.id}`, { body: { observation: 'corrected text' } }).then(async (r) => assert.strictEqual(r.status, 200, await r.text()));
      const ex = await C.get('/api/export/json');
      assert.ok(ex.tables.audit_log.some((a) => a.table_name === 'event' && a.row_id === ev.id), 'audit row for the event');
    });
    await check('settings: constants are editable and validated', async () => {
      const r = await C.raw('PUT', '/api/settings', { body: { uncheckedDays: 4 } });
      assert.strictEqual(r.status, 200, await r.text());
      assert.strictEqual((await C.get('/api/bootstrap')).settings.uncheckedDays, 4);
      assert.strictEqual((await C.raw('PUT', '/api/settings', { body: { uncheckedDays: -2 } })).status, 400);
      await C.raw('PUT', '/api/settings', { body: { uncheckedDays: 3 } });
    });

    let counts;
    await check('AC7a: JSON export has every table, CSV export is a zip of CSVs', async () => {
      const ex = await C.get('/api/export/json');
      const D = require('./domain');
      assert.deepStrictEqual(Object.keys(ex.tables).sort(), [...D.EXPORT_TABLES].sort());
      counts = { container: ex.tables.container.length, event: ex.tables.event.length, photo: ex.tables.photo.length, run: ex.tables.sterilization_run.length };
      const csv = await C.raw('GET', '/api/export/csv');
      assert.strictEqual(csv.status, 200);
      const file = path.join(TMP, 'export.zip');
      fs.writeFileSync(file, Buffer.from(await csv.arrayBuffer()));
      const { readZip } = require('./zip');
      const z = readZip(file);
      try {
        assert.strictEqual(z.length, D.EXPORT_TABLES.length);
        const c = z.find((e) => e.name === 'container.csv').read().toString('utf8');
        assert.ok(c.startsWith('﻿'), 'BOM');
        assert.strictEqual(c.trim().split('\r\n').length, counts.container + 1);
      } finally { z.close(); }
    });
    let backupFile;
    await check('AC7b: backup zip from the app holds the database and every photo', async () => {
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

    await check('AC7c: restore into a fresh instance - same data, photos, password', async () => {
      const r = admin(['restore', backupFile], { dataDir: DATA2 });
      assert.strictEqual(r.status, 0, r.stderr || r.stdout);
      const S2 = await startServer(DATA2, servers);
      const C2 = client(S2.base);
      const login = await C2.raw('POST', '/api/login', { body: { password: PASSWORD } });
      assert.strictEqual(login.status, 200);
      C2.cookie = login.headers.get('set-cookie').split(';')[0];
      const ex = await C2.get('/api/export/json');
      assert.deepStrictEqual({ container: ex.tables.container.length, event: ex.tables.event.length, photo: ex.tables.photo.length, run: ex.tables.sterilization_run.length }, counts);
      assert.strictEqual((await C2.get(`/api/containers/${newAgar}`)).container.parent_code, 'C3');
      assert.strictEqual((await C2.raw('GET', `/photos/${photoUid}.jpg`)).status, 200);
      const st = admin(['status'], { dataDir: DATA2 });
      assert.match(st.stdout, /state drift\s+none/);
      const again = admin(['restore', backupFile], { dataDir: DATA2 });
      assert.notStrictEqual(again.status, 0, 'restore over existing data needs --force');
    });

    await check('the database refuses deletes of history and renames of printed codes', () => {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(path.join(DATA, 'spora.db'));
      try {
        for (const [sql, re] of [
          ['DELETE FROM event WHERE id = (SELECT MIN(id) FROM event)', /append-only/],
          ['DELETE FROM event_container WHERE event_id = (SELECT MIN(event_id) FROM event_container)', /append-only/],
          ['DELETE FROM container WHERE code = \'G2\'', /never deleted/],
          ['DELETE FROM photo', /never deleted/],
          ['DELETE FROM label_print', /never deleted/],
          ['DELETE FROM sterilization_run', /never deleted/],
          ['DELETE FROM audit_log', /append-only/],
          [`UPDATE container SET code = 'A98' WHERE code = '${newAgar}'`, /printed label/],
        ]) assert.throws(() => db.exec(sql), re, sql);
      } finally { db.close(); }
    });
    await check('no state drift after the whole run', async () => {
      const st = admin(['status']);
      assert.match(st.stdout, /state drift\s+none/, st.stdout);
    });
    await check('logout ends the session', async () => {
      await C.post('/api/logout', {});
      assert.strictEqual((await C.raw('GET', '/api/today')).status, 401);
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
    post: (p, body) => c.json('POST', p, body),
    // the client re-sends with confirm: true after showing the warnings
    async postConfirm(p, body) {
      try { return await c.post(p, body); } catch (e) {
        if (e.status === 409 && e.body && e.body.code === 'confirm') return c.post(p, { ...body, confirm: true });
        throw e;
      }
    },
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
