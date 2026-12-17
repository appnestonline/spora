#!/usr/bin/env node
/**
 * Spora admin CLI. Zero dependencies. Run on the server as the service user, in the app folder:
 *
 *   node admin.js passwd [--ask]          set the password (generated, or typed with --ask); logs out every device
 *   node admin.js logout                  end all sessions (lost phone)
 *   node admin.js seed                    load the 17.12.2026 lab (handoff) into an EMPTY database
 *   node admin.js status                  counts, schema version, sessions, data folder size
 *   node admin.js backup [dir] [--keep=N] consistent zip (spora.db + photos) into dir (default ./backups), keep the newest N
 *   node admin.js restore <file.zip> [--force]   restore a backup into DATA_DIR (empty, or --force keeps the old one aside)
 *   node admin.js sql "<SELECT ...>"      read-only query, printed as a table
 *
 * --ask types the password yourself (hidden). Without a TTY it reads one line from stdin.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { config, hashPassword, generatePassword, randomId } = require('./common');
const DB = require('./db');
const { ZipWriter, readZip } = require('./zip');

const CFG = config();
const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const positional = argv.filter((a) => !a.startsWith('--'));

function die(msg, code = 1) { console.error(msg); process.exit(code); }

// root writing into the service user's data dir would leave files the service can't open
if (typeof process.getuid === 'function' && process.getuid() === 0 && !flag('force-root')) {
  let owner = 0;
  try { owner = fs.statSync(CFG.dataDir).uid; } catch {}
  if (owner !== 0) die('Run this as the service user, e.g.:  sudo -u deploy node admin.js ...  (or add --force-root)');
}

function readHidden(prompt) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      let buf = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (c) => { buf += c; });
      process.stdin.on('end', () => resolve(buf.split(/\r?\n/)[0]));
      return;
    }
    process.stdout.write(prompt);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let pw = '';
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false); stdin.pause(); stdin.removeListener('data', onData);
          process.stdout.write('\n');
          return resolve(pw);
        }
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') pw = pw.slice(0, -1); else pw += c;
      }
    };
    stdin.on('data', onData);
  });
}

function printTable(rows) {
  if (!rows.length) return console.log('(no rows)');
  const cols = Object.keys(rows[0]);
  const cell = (v) => (v === null || v === undefined ? '' : String(v).replace(/\n/g, '⏎'));
  const w = cols.map((c) => Math.min(48, Math.max(c.length, ...rows.map((r) => cell(r[c]).length))));
  const line = (vals) => vals.map((v, i) => v.slice(0, w[i]).padEnd(w[i])).join('  ');
  console.log(line(cols));
  console.log(w.map((n) => '-'.repeat(n)).join('  '));
  for (const r of rows) console.log(line(cols.map((c) => cell(r[c]))));
  console.log(`(${rows.length} row${rows.length === 1 ? '' : 's'})`);
}

function dirSize(dir) {
  let n = 0;
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  for (const it of items) {
    const p = path.join(dir, it.name);
    n += it.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return n;
}

async function writeBackup(db, file) {
  const tmp = path.join(CFG.dataDir, `.backup-${randomId(6)}.db`);
  const fd = fs.openSync(file + '.tmp', 'w', 0o600);
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const z = new ZipWriter((buf) => { fs.writeSync(fd, buf); });
    await z.add('spora.db', fs.readFileSync(tmp));
    const walk = (dir, base) => {
      let items = [];
      try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
      return items.flatMap((it) => (it.isDirectory() ? walk(path.join(dir, it.name), `${base}/${it.name}`)
        : /\.jpg$/.test(it.name) ? [{ abs: path.join(dir, it.name), name: `${base}/${it.name}` }] : []));
    };
    let photos = 0;
    for (const f of walk(path.join(CFG.dataDir, 'photos'), 'photos')) {
      await z.add(f.name, fs.readFileSync(f.abs), { mtime: fs.statSync(f.abs).mtime, compress: false });
      photos++;
    }
    await z.finish();
    fs.closeSync(fd);
    fs.renameSync(file + '.tmp', file);
    return photos;
  } catch (err) {
    try { fs.closeSync(fd); } catch {}
    try { fs.unlinkSync(file + '.tmp'); } catch {}
    throw err;
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

const SAFE_ENTRY = /^(spora\.db|photos\/\d{4}\/\d{2}\/[A-Za-z0-9_-]{16}(_t)?\.jpg)$/;

function restore(file) {
  if (!file || !fs.existsSync(file)) die('Usage: node admin.js restore <backup.zip> [--force]');
  const dbFile = path.join(CFG.dataDir, 'spora.db');
  if (fs.existsSync(dbFile)) {
    if (!flag('force')) die(`${dbFile} exists. Stop the service, then re-run with --force (the current data folder is moved aside, not deleted).`);
    const aside = `${CFG.dataDir.replace(/[\\/]+$/, '')}.before-restore-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.renameSync(CFG.dataDir, aside);
    console.log(`Moved the current data folder to ${aside}`);
  }
  fs.mkdirSync(CFG.dataDir, { recursive: true, mode: 0o700 });
  const entries = readZip(file);
  let n = 0;
  let sawDb = false;
  try {
    for (const e of entries) {
      if (e.name === 'RESTORE.txt' || e.name.endsWith('/')) continue;
      if (!SAFE_ENTRY.test(e.name)) { console.warn(`skipped unexpected entry: ${e.name}`); continue; }
      const dest = path.join(CFG.dataDir, ...e.name.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
      fs.writeFileSync(dest, e.read(), { mode: 0o600 });
      if (e.name === 'spora.db') sawDb = true;
      n++;
    }
  } finally { entries.close(); }
  if (!sawDb) die('The archive has no spora.db - not a Spora backup?');
  const db = DB.open(CFG.dataDir);
  const c = db.prepare('SELECT COUNT(*) n FROM item').get().n;
  const e = db.prepare('SELECT COUNT(*) n FROM activity').get().n;
  const p = db.prepare('SELECT COUNT(*) n FROM photo').get().n;
  console.log(`Restored ${n} files into ${CFG.dataDir}: ${c} items, ${e} log entries, ${p} photos (schema v${DB.schemaVersion(db)}).`);
}

async function main() {
  const cmd = positional[0];
  switch (cmd) {
    case 'passwd': {
      let pw;
      let generated = false;
      if (flag('ask')) {
        pw = await readHidden('New password: ');
        if (process.stdin.isTTY && (await readHidden('Again:        ')) !== pw) die('Passwords do not match.');
        if (pw.length < 10) die('Use at least 10 characters.');
      } else { pw = generatePassword(); generated = true; }
      const hash = await hashPassword(pw);
      const db = DB.open(CFG.dataDir);
      DB.tx(db, () => {
        db.prepare(`INSERT INTO auth (id, password_hash) VALUES (1, ?)
                    ON CONFLICT (id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`).run(hash);
        db.prepare('DELETE FROM session').run();
      });
      console.log('Password set. Every device has to log in again.');
      if (generated) console.log(`Password: ${pw}\n(shown once - let your phone's password manager keep it)`);
      return;
    }
    case 'logout': {
      const db = DB.open(CFG.dataDir);
      const n = db.prepare('DELETE FROM session').run().changes;
      return console.log(`Ended ${n} session(s).`);
    }
    case 'seed': {
      const db = DB.open(CFG.dataDir);
      const r = require('./seed').seed(db);
      console.log(`Seeded: ${r.items} items (${r.active} on the shelf), ${r.activity} log entries, ${r.strains} strains, ${r.supplies} supplies, ${r.recipes} recipes.`);
      console.log('\nAssumptions to check against your tracker:');
      for (const a of r.assumptions) console.log(`  - ${a}`);
      return;
    }
    case 'status': {
      const db = DB.open(CFG.dataDir);
      const one = (sql) => db.prepare(sql).get().n;
      console.log(`data folder     ${CFG.dataDir}  (${(dirSize(CFG.dataDir) / 1048576).toFixed(1)} MB)`);
      console.log(`schema version  ${DB.schemaVersion(db)}`);
      console.log(`password set    ${one('SELECT COUNT(*) n FROM auth') ? 'yes' : 'NO - node admin.js passwd'}`);
      console.log(`sessions        ${one('SELECT COUNT(*) n FROM session')}`);
      console.log(`items           ${one('SELECT COUNT(*) n FROM item WHERE deleted_at IS NULL')} (${one("SELECT COUNT(*) n FROM item WHERE deleted_at IS NULL AND status NOT IN ('used', 'gifted', 'contaminated', 'failed')")} on the shelf)`);
      console.log(`log entries     ${one('SELECT COUNT(*) n FROM activity')}`);
      console.log(`photos          ${one('SELECT COUNT(*) n FROM photo WHERE hidden_at IS NULL')}`);
      console.log(`strains         ${one('SELECT COUNT(*) n FROM strain WHERE deleted_at IS NULL')}`);
      console.log(`supplies        ${one('SELECT COUNT(*) n FROM supply WHERE deleted_at IS NULL')}`);
      console.log(`recipes         ${one('SELECT COUNT(*) n FROM recipe WHERE deleted_at IS NULL')}`);
      return;
    }
    case 'backup': {
      const dir = path.resolve(positional[1] || path.join(__dirname, 'backups'));
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const db = DB.open(CFG.dataDir);
      const d = new Date();
      const p2 = (n) => String(n).padStart(2, '0');
      const file = path.join(dir, `spora-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.zip`);
      const photos = await writeBackup(db, file);
      console.log(`Wrote ${file} (${(fs.statSync(file).size / 1048576).toFixed(1)} MB, ${photos} photo files).`);
      const keepArg = argv.find((a) => a.startsWith('--keep='));
      if (keepArg) {
        const keep = Number(keepArg.slice(7));
        if (!Number.isInteger(keep) || keep < 1) die('--keep needs a whole number of at least 1, e.g. --keep=14');
        // names sort by time (spora-backup-YYYY-MM-DD-HHMM.zip); only our own files are ever removed
        const old = fs.readdirSync(dir).filter((f) => /^spora-backup-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/.test(f)).sort().reverse().slice(keep);
        for (const f of old) fs.unlinkSync(path.join(dir, f));
        if (old.length) console.log(`Removed ${old.length} older backup(s), kept ${keep}.`);
      }
      return;
    }
    case 'restore': return restore(positional[1]);
    case 'sql': {
      const sql = positional.slice(1).join(' ');
      if (!sql) die('Usage: node admin.js sql "SELECT ..."');
      const file = path.join(CFG.dataDir, 'spora.db');
      if (!fs.existsSync(file)) die(`No database at ${file}`);
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(file, { readOnly: true });
      try { printTable(db.prepare(sql).all()); } catch (err) { die(err.message); }
      return;
    }
    default:
      console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 14).map((l) => l.replace(/^ \* ?/, '')).join('\n'));
      process.exit(cmd ? 1 : 0);
  }
}

main().catch((err) => die(err.message));
