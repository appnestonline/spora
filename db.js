/**
 * Spora - SQLite access. node:sqlite (built into Node >= 22.13), no driver to install.
 * (v2: the shelf schema in migrations/001_init.sql)
 *
 *   open(dataDir)   opens DATA_DIR/spora.db, sets pragmas, applies migrations
 *   q(db, sql)      cached prepared statement
 *   tx(db, fn)      runs fn inside BEGIN IMMEDIATE ... COMMIT (synchronous)
 *
 * Migrations are the numbered files in ./migrations, applied once each, in
 * order, inside a transaction, and recorded in schema_migrations with a
 * checksum. An applied migration is never edited: add a new file instead.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { ensureDir } = require('./common');

// node:sqlite still prints an ExperimentalWarning on some Node versions; it is
// noise in the journal, every other warning still gets through
const origEmit = process.emitWarning;
process.emitWarning = function emitWarning(warning, ...args) {
  const type = typeof args[0] === 'string' ? args[0] : args[0] && args[0].type;
  if (type === 'ExperimentalWarning' && /sqlite/i.test(String(warning && warning.message ? warning.message : warning))) return;
  return origEmit.call(process, warning, ...args);
};

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  console.error(`Spora needs Node.js 22.13 or newer (built-in node:sqlite). This is ${process.version}.`);
  process.exit(1);
}

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

function open(dataDir, { migrate: doMigrate = true } = {}) {
  ensureDir(dataDir);
  ensureDir(path.join(dataDir, 'photos'));
  const db = new DatabaseSync(path.join(dataDir, 'spora.db'));
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = NORMAL');
  if (doMigrate) migrate(db);
  return db;
}

function migrationFiles() {
  return fs.readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((f) => {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8').replace(/\r\n/g, '\n');
      return { version: Number(f.slice(0, 3)), name: f, sql, checksum: crypto.createHash('sha256').update(sql).digest('hex') };
    });
}

function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    checksum    TEXT NOT NULL,
    applied_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  )`);
  const applied = new Map(db.prepare('SELECT version, name, checksum FROM schema_migrations').all().map((r) => [r.version, r]));
  // Spora v1 (containers, runs) had a different schema; v2 starts fresh rather than half-converting it
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'container'").get()) {
    throw new Error('This data folder holds Spora v1 data (containers, runs). Spora v2 starts from a new database: '
      + 'stop the service, move the folder aside (mv data data-v1), then run passwd and seed again. See POSTAVLJANJE.md.');
  }
  const done = [];
  for (const m of migrationFiles()) {
    const a = applied.get(m.version);
    if (a) {
      if (a.checksum !== m.checksum) console.warn(`migration ${m.name}: file changed after it was applied (checksum differs) - not re-run`);
      continue;
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, checksum) VALUES (?, ?, ?)').run(m.version, m.name, m.checksum);
      db.exec('COMMIT');
      done.push(m.name);
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw new Error(`migration ${m.name} failed: ${err.message}`);
    }
  }
  if (done.length) console.log(`applied migrations: ${done.join(', ')}`);
  return done;
}

function schemaVersion(db) {
  const r = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get();
  return r ? r.v : 0;
}

const cache = new WeakMap();
function q(db, sql) {
  let m = cache.get(db);
  if (!m) { m = new Map(); cache.set(db, m); }
  let st = m.get(sql);
  if (!st) { st = db.prepare(sql); m.set(sql, st); }
  return st;
}

const depth = new WeakMap();
function tx(db, fn) {
  const d = depth.get(db) || 0;
  if (d > 0) return fn();
  depth.set(db, 1);
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  } finally {
    depth.set(db, 0);
  }
}

// plain objects (node:sqlite returns null-prototype rows)
function plain(row) {
  return row ? { ...row } : row;
}

module.exports = { open, migrate, migrationFiles, schemaVersion, q, tx, plain, MIGRATIONS_DIR };
