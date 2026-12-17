/**
 * Spora - the rules, in one place. Everything the API does goes through here.
 *
 *   items       create (one or many, from a parent or not), status, move, note, harvest, edit, trash
 *   reference   item types, strains, locations, vendors, supplies, recipes: one generic create/update/trash
 *   inventory   stock changes are rows in stock_move; recipes subtract from supplies when items are made
 *   analytics   active, contamination rate, days to colonize, harvest averages - always with n
 *
 * Nothing is deleted. The item log (activity) is append-only (triggers in 001_init.sql).
 */
'use strict';

const { q, tx, plain } = require('./db');
const { cleanStr } = require('./common');

class DomainError extends Error {
  constructor(status, message, code = 'bad', extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
const bad = (msg, code = 'bad') => new DomainError(400, msg, code);
const notFound = (msg) => new DomainError(404, msg, 'notfound');

const STATUSES = ['planned', 'empty', 'colonizing', 'colonized', 'fruiting', 'stored', 'watch', 'used', 'gifted', 'contaminated', 'failed'];
const FINISHED = new Set(['used', 'gifted', 'contaminated', 'failed']);
const CONTAM = ['BAC', 'TRI', 'RHI', 'NEU', 'BLK', 'YST', 'UNKNOWN'];
const UNITS = ['g', 'kg', 'ml', 'l', 'kom'];
// how much of the source went into an item: ml of liquid culture, g of grain, pieces of agar, % of a plate
const SOURCE_UNITS = ['ml', 'g', 'kom', 'pct'];
const ICONS = ['clone', 'plate', 'cup', 'flask', 'jar', 'bag', 'gift', 'vial', 'media', 'syringe', 'print', 'swab', 'tub', 'block'];
const EXPORT_TABLES = ['item_type', 'strain', 'location', 'item', 'activity', 'photo', 'vendor', 'supply', 'stock_move', 'recipe', 'setting'];
const VERSION = '2.1.0';

/* ---------------------------------------------------------------- dates */

const p2 = (n) => String(n).padStart(2, '0');
function localDate(d = new Date()) { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
function localTime(d = new Date()) { return `${p2(d.getHours())}:${p2(d.getMinutes())}`; }
function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
function daysBetween(a, b) {
  const t = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 864e5);
}
function addDays(s, n) {
  const d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)) + n));
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}

/* ---------------------------------------------------------------- input checks */

function str(v, max, name, { required = false, multiline = false, upper = false } = {}) {
  let s = cleanStr(v, max, multiline);
  if (upper) s = s.toUpperCase();
  if (required && !s) throw bad(`${name}: required`, 'fields');
  return s || null;
}
function num(v, name, { min = -1e12, max = 1e12, int = false, def = null } = {}) {
  if (v === null || v === undefined || v === '') return def;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) throw bad(`${name}: ${int ? 'whole number' : 'number'} between ${min} and ${max}`);
  return n;
}
function bool(v) { return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0; }
function day(v, name = 'date', def = localDate()) {
  if (v === null || v === undefined || v === '') return def;
  if (!isDate(v)) throw bad(`${name}: YYYY-MM-DD`);
  return v;
}
function time(v) {
  if (v === null || v === undefined || v === '') return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw bad('time: HH:MM');
  return v;
}
function url(v, name) {
  const s = cleanStr(v, 500);
  if (!s) return null;
  if (!/^https?:\/\/[^\s<>"]+$/i.test(s)) throw bad(`${name}: http(s) address`);
  return s;
}
// "R02, st ,  master" -> "R02, st, master" (order kept, duplicates dropped case-insensitively)
function tags(v) {
  const list = (Array.isArray(v) ? v : String(v || '').split(','))
    .map((x) => cleanStr(x, 30)).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const x of list) { const k = x.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(x); } }
  return out.length ? out.slice(0, 20).join(', ') : null;
}
function status(v, name = 'status') {
  if (!STATUSES.includes(v)) throw bad(`${name}: one of ${STATUSES.join(', ')}`);
  return v;
}
function contam(v) {
  if (v === null || v === undefined || v === '') return null;
  if (!CONTAM.includes(v)) throw bad(`contamination: one of ${CONTAM.join(', ')}`);
  return v;
}
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

/* ---------------------------------------------------------------- settings */

const DEFAULT_SETTINGS = {
  publicUrl: '',              // address printed in the QR; empty = the address the app is opened at
  photoMaxPx: 2560,
  photoThumbPx: 480,
  photoQuality: 0.85,
  labelSheet: {
    pageW: 210, pageH: 297, cols: 3, rows: 8, labelW: 70, labelH: 37,
    marginTop: 0.5, marginLeft: 0, gapX: 0, gapY: 0,
    padding: 2.5, qrMm: 24, line1Pt: 13, line2Pt: 10.5, outline: false,
  },
};
const SETTING_RANGES = { photoMaxPx: [640, 6000], photoThumbPx: [120, 1200], photoQuality: [0.4, 1] };
const SHEET_RANGES = {
  pageW: [50, 500], pageH: [50, 500], cols: [1, 10], rows: [1, 30], labelW: [10, 300], labelH: [10, 300],
  marginTop: [0, 100], marginLeft: [0, 100], gapX: [0, 50], gapY: [0, 50], padding: [0, 20], qrMm: [8, 100],
  line1Pt: [5, 40], line2Pt: [5, 40],
};

function getSettings(db) {
  const out = structuredClone(DEFAULT_SETTINGS);
  for (const r of q(db, 'SELECT key, value FROM setting').all()) {
    if (!(r.key in DEFAULT_SETTINGS)) continue;
    let v;
    try { v = JSON.parse(r.value); } catch { continue; }
    const d = DEFAULT_SETTINGS[r.key];
    if (d && typeof d === 'object') out[r.key] = { ...d, ...(v && typeof v === 'object' ? v : {}) };
    else if (typeof v === typeof d) out[r.key] = v;
  }
  return out;
}

function putSettings(db, patch) {
  if (!patch || typeof patch !== 'object') throw bad('Expected an object of settings');
  const writes = [];
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULT_SETTINGS)) throw bad(`Unknown setting: ${cleanStr(k, 40)}`);
    const d = DEFAULT_SETTINGS[k];
    let val;
    if (k === 'publicUrl') {
      val = cleanStr(v, 200).replace(/\/+$/, '');
      if (val && !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(val)) throw bad('publicUrl: e.g. https://spora.appnest.online');
    } else if (k === 'labelSheet') {
      val = {};
      for (const [sk, sd] of Object.entries(d)) {
        if (typeof sd === 'boolean') val[sk] = v && sk in v ? !!v[sk] : sd;
        else val[sk] = num(v && v[sk], `labelSheet.${sk}`, { min: SHEET_RANGES[sk][0], max: SHEET_RANGES[sk][1], def: sd });
      }
      if (['cols', 'rows'].some((x) => !Number.isInteger(val[x]))) throw bad('labelSheet: columns and rows are whole numbers');
    } else {
      const [min, max] = SETTING_RANGES[k];
      val = num(v, k, { min, max, def: d });
    }
    writes.push([k, JSON.stringify(val)]);
  }
  tx(db, () => {
    for (const [k, v] of writes) {
      q(db, `INSERT INTO setting (key, value) VALUES (?, ?)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`).run(k, v);
    }
  });
  return getSettings(db);
}

/* ---------------------------------------------------------------- reference data: one generic CRUD */

// field kinds: str, text, upper, tags, int, num, bool, url, unit, icon, status, ref:<table>, days, ingredients
const ENTITIES = {
  item_type: { label: 'item type', fields: {
    prefix: ['upper', 3, true], name_hr: ['str', 40, true], name_en: ['str', 40, true], icon: ['icon'],
    colonize_days: ['int', 1, 365], in_planner: ['bool'], sort: ['int', -1000, 100000],
  } },
  strain: { label: 'strain', fields: {
    name: ['str', 80, true], abbr: ['upper', 12, true], species: ['str', 80], description: ['text', 4000],
    tags: ['tags'], colonize_days: ['days'],
  } },
  location: { label: 'location', fields: {
    name: ['str', 60, true], code: ['upper', 12], description: ['text', 1000], arrival_status: ['status'], sort: ['int', -1000, 100000],
  } },
  vendor: { label: 'vendor', fields: { name: ['str', 80, true], url: ['url'], notes: ['text', 2000] } },
  supply: { label: 'supply', fields: {
    name: ['str', 80, true], unit: ['unit', true], unlimited: ['bool'], low_level: ['num', 0, 1e9], low_warn: ['bool'],
    location_id: ['ref', 'location'], vendor_id: ['ref', 'vendor'], reorder_url: ['url'], cost_per_unit: ['num', 0, 1e9],
    tags: ['tags'], notes: ['text', 2000],
  } },
  recipe: { label: 'recipe', fields: {
    name: ['str', 80, true], type_id: ['ref', 'item_type'], yields: ['str', 120], ingredients: ['ingredients'], instructions: ['text', 4000],
  } },
};

function mustRef(db, table, id, name) {
  if (id === null || id === undefined || id === '') return null;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw bad(`${name}: unknown`);
  const r = q(db, `SELECT * FROM ${table} WHERE id = ?`).get(n);
  if (!r) throw bad(`${name}: unknown`);
  if (r.deleted_at) throw bad(`${name}: in the trash`);
  return plain(r);
}

function fieldValue(db, kind, k, v) {
  const [type, a, b] = kind;
  switch (type) {
    case 'str': return str(v, a, k, { required: b });
    case 'upper': {
      const s = str(v, a, k, { required: b, upper: true });
      if (s && !/^[A-Z0-9][A-Z0-9.-]*$/.test(s)) throw bad(`${k}: letters and digits`);
      if (s && k === 'prefix' && !/^[A-Z]{1,3}$/.test(s)) throw bad('prefix: 1-3 letters');
      return s;
    }
    case 'text': return str(v, a, k, { multiline: true });
    case 'tags': return tags(v);
    case 'int': return num(v, k, { min: a, max: b, int: true });
    case 'num': return num(v, k, { min: a, max: b });
    case 'bool': return bool(v);
    case 'url': return url(v, k);
    case 'unit': if (!UNITS.includes(v)) throw bad(`unit: one of ${UNITS.join(', ')}`); return v;
    case 'icon': if (v && !ICONS.includes(v)) throw bad(`icon: one of ${ICONS.join(', ')}`); return v || 'jar';
    case 'status': return v ? status(v, k) : null;
    case 'ref': { const r = mustRef(db, a, v, k); return r ? r.id : null; }
    case 'days': {
      if (!v || typeof v !== 'object') return null;
      const out = {};
      for (const [tid, d] of Object.entries(v)) {
        if (d === null || d === '' || d === undefined) continue;
        if (!q(db, 'SELECT 1 FROM item_type WHERE id = ?').get(Number(tid))) continue;
        out[String(Number(tid))] = num(d, 'days', { min: 1, max: 365, int: true });
      }
      return Object.keys(out).length ? JSON.stringify(out) : null;
    }
    case 'ingredients': {
      const list = Array.isArray(v) ? v : [];
      if (list.length > 40) throw bad('ingredients: at most 40');
      return JSON.stringify(list.map((x, i) => {
        const sup = x && x.supply_id ? mustRef(db, 'supply', x.supply_id, `ingredient ${i + 1}`) : null;
        const name = str(x && x.name, 80, `ingredient ${i + 1}`) || (sup ? sup.name : null);
        if (!name) throw bad(`ingredient ${i + 1}: name or supply`, 'fields');
        const unit = x && x.unit ? String(x.unit) : sup ? sup.unit : 'g';
        if (!UNITS.includes(unit)) throw bad(`ingredient ${i + 1}: unit`);
        return { supply_id: sup ? sup.id : null, name, amount: num(x && x.amount, `ingredient ${i + 1}`, { min: 0, max: 1e7, def: 0 }), unit };
      }));
    }
    default: throw new Error(`field kind ${type}`);
  }
}

function entitySpec(kind) {
  const spec = ENTITIES[kind];
  if (!spec) throw notFound('Unknown list');
  return spec;
}

function createEntity(db, kind, body) {
  const spec = entitySpec(kind);
  const cols = [];
  const vals = [];
  for (const [k, f] of Object.entries(spec.fields)) {
    const v = fieldValue(db, f, k, body[k]);
    if (v === null && f[2] === true && f[0] !== 'ref') throw bad(`${k}: required`, 'fields');
    if (v !== null) { cols.push(k); vals.push(v); }
  }
  return tx(db, () => {
    let id;
    try {
      id = Number(q(db, `INSERT INTO ${kind} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...vals).lastInsertRowid);
    } catch (e) { throw uniqueError(e, spec); }
    if (kind === 'supply') {
      const qty = num(body.quantity, 'quantity', { min: -1e9, max: 1e9, def: 0 });
      if (qty) moveStock(db, id, { delta: qty, reason: 'start', note: null });
    }
    return { id, row: getEntity(db, kind, id) };
  });
}

function uniqueError(e, spec) {
  if (e && /UNIQUE/i.test(e.message)) return bad(`This ${spec.label} code is already used.`, 'duplicate');
  return e;
}

function updateEntity(db, kind, id, body) {
  const spec = entitySpec(kind);
  const row = mustRef(db, kind, id, spec.label);
  const sets = [];
  const vals = [];
  for (const [k, f] of Object.entries(spec.fields)) {
    if (!(k in body)) continue;
    const v = fieldValue(db, f, k, body[k]);
    if (v === null && f[2] === true && f[0] !== 'ref') throw bad(`${k}: required`, 'fields');
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  if (!sets.length) return { id: row.id, row: getEntity(db, kind, row.id) };
  if (kind !== 'item_type') sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')");
  try { q(db, `UPDATE ${kind} SET ${sets.join(', ')} WHERE id = ?`).run(...vals, row.id); } catch (e) { throw uniqueError(e, spec); }
  return { id: row.id, row: getEntity(db, kind, row.id) };
}

function trashEntity(db, kind, id, restore = false) {
  entitySpec(kind);
  const n = Number(id);
  const r = q(db, `SELECT id, deleted_at FROM ${kind} WHERE id = ?`).get(n);
  if (!r) throw notFound('Not found');
  if (kind === 'item_type' && !restore) {
    const live = q(db, 'SELECT COUNT(*) n FROM item WHERE type_id = ? AND deleted_at IS NULL').get(n).n;
    if (live) throw bad(`${live} items have this type - change them first.`, 'inuse');
  }
  q(db, `UPDATE ${kind} SET deleted_at = ? WHERE id = ?`).run(restore ? null : nowIso(), n);
  return { ok: true };
}

function getEntity(db, kind, id) {
  const r = plain(q(db, `SELECT * FROM ${kind} WHERE id = ?`).get(Number(id)));
  if (!r) throw notFound('Not found');
  return decodeRow(kind, r);
}
function decodeRow(kind, r) {
  if (kind === 'recipe') r.ingredients = safeJson(r.ingredients, []);
  if (kind === 'strain') r.colonize_days = safeJson(r.colonize_days, {}) || {};
  return r;
}
function safeJson(s, def) { try { return s ? JSON.parse(s) : def; } catch { return def; } }

/* ---------------------------------------------------------------- items */

const CODE_RE = /^[A-Z][A-Z0-9-]{0,11}$/;
function normCode(v) { return String(v || '').trim().toUpperCase(); }

function itemRow(db, code) {
  const c = normCode(code);
  return c ? plain(q(db, 'SELECT * FROM item WHERE code = ?').get(c)) : null;
}
function mustItem(db, code, { allowTrash = false } = {}) {
  const r = itemRow(db, code);
  if (!r) throw notFound(`No item ${normCode(code) || '?'}`);
  if (r.deleted_at && !allowTrash) throw bad(`${r.code} is in the trash`, 'trash');
  return r;
}

// the next codes are the lowest numbers no item outside the trash uses (a trashed item gives its code up)
function nextCodes(db, prefix, count = 1) {
  const re = new RegExp(`^${prefix.replace(/[^A-Z0-9]/g, '')}(\\d+)$`);
  const used = new Set();
  for (const r of q(db, 'SELECT code FROM item WHERE code LIKE ? AND deleted_at IS NULL').all(`${prefix}%`)) {
    const m = re.exec(r.code);
    if (m) used.add(Number(m[1]));
  }
  const out = [];
  for (let n = 1; out.length < count; n++) if (!used.has(n)) out.push(`${prefix}${n}`);
  return out;
}

// a released code: G1 -> G1~5 (id 5). '~' is never part of a real code, so it cannot clash.
const baseCode = (code) => String(code).replace(/~\d+$/, '');

// make `code` free for a new or restored item: a trashed holder gives it up, a live one keeps it
function takeCode(db, code, forId = null) {
  const holder = itemRow(db, code);
  if (!holder || holder.id === forId) return;
  if (!holder.deleted_at) throw bad(`${code} already exists`, 'duplicate');
  q(db, "UPDATE item SET code = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").run(`${holder.code}~${holder.id}`, holder.id);
  addActivity(db, holder.id, { day: localDate(), time: localTime(), kind: 'edit', text: 'code' });
}

function sourceAmount(b) {
  const amount = num(b.source_amount, 'amount taken from the source', { min: 0, max: 1e6 });
  if (!amount) return { source_amount: null, source_unit: null };
  const unit = b.source_unit || 'ml';
  if (!SOURCE_UNITS.includes(unit)) throw bad(`unit: one of ${SOURCE_UNITS.join(', ')}`);
  if (unit === 'pct' && amount > 100) throw bad('amount taken from the source: at most 100 %');
  return { source_amount: amount, source_unit: unit };
}

// the new parent must not descend from this item
function noLoop(db, item, parent) {
  for (let cur = parent; cur; cur = cur.parent_id ? plain(q(db, 'SELECT * FROM item WHERE id = ?').get(cur.parent_id)) : null) {
    if (cur.id === item.id) throw bad('That would make the item its own ancestor.');
  }
}

function addActivity(db, itemId, a) {
  const r = q(db, `INSERT INTO activity (item_id, day, time, kind, status_from, status_to, contam, location_from, location_to,
                     related_item_id, flush, weight_g, dry_g, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(itemId, a.day, a.time || null, a.kind, a.status_from || null, a.status_to || null, a.contam || null,
      a.location_from || null, a.location_to || null, a.related_item_id || null, a.flush ?? null, a.weight_g ?? null, a.dry_g ?? null, a.text || null);
  return Number(r.lastInsertRowid);
}

function when(body) {
  return { day: day(body.day), time: body.time === undefined ? localTime() : time(body.time) };
}

function listItems(db, scope = 'active') {
  const where = scope === 'all' ? 'deleted_at IS NULL'
    : scope === 'finished' ? `deleted_at IS NULL AND status IN ('used', 'gifted', 'contaminated', 'failed')`
      : `deleted_at IS NULL AND status NOT IN ('used', 'gifted', 'contaminated', 'failed')`;
  return q(db, `SELECT * FROM v_item WHERE ${where} ORDER BY started_on DESC, id DESC`).all().map(plain);
}

function createItems(db, b) {
  const type = mustRef(db, 'item_type', b.type_id, 'type');
  if (!type) throw bad('type: required', 'fields');
  const parent = b.parent ? mustItem(db, b.parent) : null;
  const strain = b.strain_id ? mustRef(db, 'strain', b.strain_id, 'strain') : parent && parent.strain_id ? mustRef(db, 'strain', parent.strain_id, 'strain') : null;
  const count = num(b.count, 'count', { min: 1, max: 50, int: true, def: 1 });
  const st = b.status ? status(b.status) : strain ? 'colonizing' : 'empty';
  if (FINISHED.has(st)) throw bad('A new item starts on the shelf, not finished.');
  const generation = num(b.generation, 'generation', { min: 0, max: 99, int: true,
    def: parent ? (parent.generation || 0) + 1 : strain ? 1 : null });
  const loc = b.location_id !== undefined ? mustRef(db, 'location', b.location_id, 'location') : parent && parent.location_id ? { id: parent.location_id } : null;
  const recipe = mustRef(db, 'recipe', b.recipe_id, 'recipe');
  const times = recipe ? num(b.recipe_times, 'recipe_times', { min: 0, max: 100, def: 0 }) : 0;
  const started = day(b.started_on, 'started_on');
  const desc = str(b.description, 4000, 'description', { multiline: true });
  const tg = tags(b.tags);
  const note = str(b.note, 2000, 'note', { multiline: true });
  const src = parent ? sourceAmount(b) : { source_amount: null, source_unit: null };

  let codes;
  if (b.code && count === 1) {
    const c = normCode(b.code);
    if (!CODE_RE.test(c)) throw bad('code: a letter, then letters/digits (G4)');
    const holder = itemRow(db, c);
    if (holder && !holder.deleted_at) throw bad(`${c} already exists`, 'duplicate');
    codes = [c];
  } else codes = nextCodes(db, type.prefix, count);

  return tx(db, () => {
    const made = [];
    for (const code of codes) {
      takeCode(db, code);
      const id = Number(q(db, `INSERT INTO item (code, type_id, strain_id, parent_id, generation, status, location_id, recipe_id,
                                 started_on, colonized_on, description, tags, source_amount, source_unit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(code, type.id, strain ? strain.id : null, parent ? parent.id : null, generation, st, loc ? loc.id : null,
          recipe ? recipe.id : null, started, st === 'colonized' ? started : null, desc, tg, src.source_amount, src.source_unit).lastInsertRowid);
      addActivity(db, id, { day: started, time: null, kind: 'created', status_to: st, location_to: loc ? loc.id : null,
        related_item_id: parent ? parent.id : null, text: note });
      if (parent) addActivity(db, parent.id, { day: started, time: null, kind: 'child', related_item_id: id });
      made.push({ id, code });
    }
    if (recipe && times > 0) {
      const label = made.length > 1 ? `${made[0].code}–${made[made.length - 1].code}` : made[0].code;
      for (const ing of safeJson(recipe.ingredients, [])) {
        if (!ing.supply_id || !ing.amount) continue;
        const sup = q(db, 'SELECT id, unlimited, deleted_at FROM supply WHERE id = ?').get(ing.supply_id);
        if (!sup || sup.unlimited || sup.deleted_at) continue;
        moveStock(db, sup.id, { delta: -ing.amount * times, reason: 'recipe', item_id: made[0].id, note: `${label} · ${recipe.name} ×${times}`, day: started });
      }
    }
    if (parent && bool(b.parent_used) && !FINISHED.has(parent.status)) {
      setStatus(db, parent, 'used', { day: started, time: null, text: null });
    }
    return { codes: made.map((m) => m.code) };
  });
}

function setStatus(db, item, st, { day: d, time: tm, contam: cc = null, text = null }) {
  const colonized = st === 'colonized' && !item.colonized_on ? d : item.colonized_on;
  const finished = FINISHED.has(st) ? (FINISHED.has(item.status) ? item.finished_on : d) : null;
  q(db, `UPDATE item SET status = ?, contam = ?, colonized_on = ?, finished_on = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`)
    .run(st, st === 'contaminated' ? cc : null, colonized, finished, item.id);
  return addActivity(db, item.id, { day: d, time: tm, kind: 'status', status_from: item.status, status_to: st, contam: st === 'contaminated' ? cc : null, text });
}

function changeStatus(db, code, b) {
  const item = mustItem(db, code);
  const st = status(b.status);
  const cc = contam(b.contam);
  const text = str(b.note, 2000, 'note', { multiline: true });
  if (st === item.status && !text && cc === item.contam) throw bad('That is already its status.', 'nochange');
  const w = when(b);
  return tx(db, () => ({ activity_id: setStatus(db, item, st, { ...w, contam: cc, text }) }));
}

// an empty or planned item gets its mycelium: source, how much of it, strain, P#; the start date becomes this day
function inoculate(db, code, b) {
  const item = mustItem(db, code);
  if (!['planned', 'empty'].includes(item.status)) throw bad(`${item.code} is not empty or planned.`, 'status');
  const old = item.parent_id ? plain(q(db, 'SELECT * FROM item WHERE id = ?').get(item.parent_id)) : null;
  const parent = 'parent' in b ? (b.parent ? mustItem(db, b.parent) : null) : old;
  if (parent) noLoop(db, item, parent);
  const strain = b.strain_id ? mustRef(db, 'strain', b.strain_id, 'strain')
    : parent && parent.strain_id ? { id: parent.strain_id } : item.strain_id ? { id: item.strain_id } : null;
  const generation = parent ? (parent.generation || 0) + 1
    : num(b.generation, 'generation', { min: 0, max: 99, int: true, def: item.generation ?? (strain ? 1 : null) });
  const src = parent ? sourceAmount(b) : { source_amount: null, source_unit: null };
  const w = when(b);
  const text = str(b.note, 2000, 'note', { multiline: true });
  return tx(db, () => {
    q(db, `UPDATE item SET parent_id = ?, strain_id = ?, generation = ?, started_on = ?, source_amount = ?, source_unit = ?,
             status = 'colonizing', updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`)
      .run(parent ? parent.id : null, strain ? strain.id : null, generation, w.day, src.source_amount, src.source_unit, item.id);
    const id = addActivity(db, item.id, { ...w, kind: 'status', status_from: item.status, status_to: 'colonizing',
      related_item_id: parent ? parent.id : null, text });
    if (parent && (!old || old.id !== parent.id)) addActivity(db, parent.id, { ...w, kind: 'child', related_item_id: item.id });
    if (parent && bool(b.parent_used) && !FINISHED.has(parent.status)) setStatus(db, parent, 'used', { ...w, text: null });
    return { activity_id: id };
  });
}

function moveItem(db, code, b) {
  const item = mustItem(db, code);
  const loc = b.location_id ? mustRef(db, 'location', b.location_id, 'location') : null;
  const to = loc ? loc.id : null;
  if (to === item.location_id) throw bad('It is already there.', 'nochange');
  const w = when(b);
  const text = str(b.note, 2000, 'note', { multiline: true });
  // "on arrival" status of the new place (fridge -> stored), unless the caller chose one or the item is finished
  let st = b.status ? status(b.status) : loc && loc.arrival_status && !FINISHED.has(item.status) ? loc.arrival_status : null;
  if (st === item.status) st = null;
  return tx(db, () => {
    q(db, "UPDATE item SET location_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").run(to, item.id);
    const id = addActivity(db, item.id, { ...w, kind: 'move', location_from: item.location_id, location_to: to, text });
    if (st) setStatus(db, { ...item, location_id: to }, st, { ...w, text: null });
    return { activity_id: id, status: st || item.status };
  });
}

function addNote(db, code, b) {
  const item = mustItem(db, code);
  const text = str(b.text, 4000, 'text', { multiline: true });
  const kind = b.kind === 'photo' ? 'photo' : 'note';
  if (!text && kind === 'note') throw bad('Write something.', 'fields');
  return { activity_id: addActivity(db, item.id, { ...when(b), kind, text }) };
}

function addHarvest(db, code, b) {
  const item = mustItem(db, code);
  const w = num(b.weight_g, 'fresh weight', { min: 0, max: 1e6 });
  const d = num(b.dry_g, 'dry weight', { min: 0, max: 1e6 });
  if (!w && !d) throw bad('Enter the fresh or the dry weight.', 'fields');
  const last = q(db, "SELECT MAX(flush) m FROM activity WHERE item_id = ? AND kind = 'harvest'").get(item.id).m || 0;
  const flush = num(b.flush, 'flush', { min: 1, max: 99, int: true, def: last + 1 });
  return { activity_id: addActivity(db, item.id, { ...when(b), kind: 'harvest', flush, weight_g: w, dry_g: d,
    text: str(b.note, 2000, 'note', { multiline: true }) }), flush };
}

const ITEM_EDIT = ['type_id', 'strain_id', 'parent', 'generation', 'source_amount', 'source_unit', 'recipe_id', 'started_on', 'colonized_on', 'finished_on', 'description', 'tags'];

function editItem(db, code, b) {
  const item = mustItem(db, code);
  const next = {};
  if ('type_id' in b) { const r = mustRef(db, 'item_type', b.type_id, 'type'); if (!r) throw bad('type: required', 'fields'); next.type_id = r.id; }
  if ('strain_id' in b) { const r = mustRef(db, 'strain', b.strain_id, 'strain'); next.strain_id = r ? r.id : null; }
  if ('parent' in b) {
    const p = b.parent ? mustItem(db, b.parent) : null;
    if (p) noLoop(db, item, p);
    next.parent_id = p ? p.id : null;
  }
  if ('generation' in b) next.generation = num(b.generation, 'generation', { min: 0, max: 99, int: true });
  if ('source_amount' in b) Object.assign(next, sourceAmount(b));
  if ('recipe_id' in b) { const r = mustRef(db, 'recipe', b.recipe_id, 'recipe'); next.recipe_id = r ? r.id : null; }
  if ('started_on' in b) next.started_on = day(b.started_on, 'started_on');
  if ('colonized_on' in b) next.colonized_on = b.colonized_on ? day(b.colonized_on, 'colonized_on') : null;
  if ('finished_on' in b) next.finished_on = b.finished_on ? day(b.finished_on, 'finished_on') : null;
  if ('description' in b) next.description = str(b.description, 4000, 'description', { multiline: true });
  if ('tags' in b) next.tags = tags(b.tags);
  const changed = Object.keys(next).filter((k) => (next[k] ?? null) !== (item[k] ?? null));
  if (!changed.length) return { ok: true, changed: [] };
  return tx(db, () => {
    q(db, `UPDATE item SET ${changed.map((k) => `${k} = ?`).join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`)
      .run(...changed.map((k) => next[k]), item.id);
    addActivity(db, item.id, { day: localDate(), time: localTime(), kind: 'edit', text: changed.map((k) => (k === 'parent_id' ? 'parent' : k)).join(',') });
    return { ok: true, changed };
  });
}

function trashItem(db, code, restore = false) {
  const item = mustItem(db, code, { allowTrash: true });
  if (!!item.deleted_at === !restore) return { ok: true, code: item.code };
  if (!restore) {
    return tx(db, () => {
      q(db, 'UPDATE item SET deleted_at = ? WHERE id = ?').run(nowIso(), item.id);
      addActivity(db, item.id, { day: localDate(), time: localTime(), kind: 'trash' });
      return { ok: true, code: item.code };
    });
  }
  // back under its own code if no item outside the trash has it now, otherwise under the next free one
  const base = baseCode(item.code);
  const holder = itemRow(db, base);
  const prefix = (/^([A-Z]+)\d+$/.exec(base) || [])[1] || q(db, 'SELECT prefix FROM item_type WHERE id = ?').get(item.type_id).prefix;
  const back = holder && holder.id !== item.id && !holder.deleted_at ? nextCodes(db, prefix, 1)[0] : base;
  return tx(db, () => {
    takeCode(db, back, item.id);
    q(db, "UPDATE item SET deleted_at = NULL, code = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").run(back, item.id);
    addActivity(db, item.id, { day: localDate(), time: localTime(), kind: 'restore', text: back !== base ? `${base} → ${back}` : null });
    return { ok: true, code: back };
  });
}

function markLabelled(db, codes) {
  if (!Array.isArray(codes) || !codes.length || codes.length > 500) throw bad('codes: a list');
  const at = nowIso();
  return tx(db, () => {
    let n = 0;
    for (const c of codes) n += Number(q(db, 'UPDATE item SET labelled_at = ? WHERE code = ? AND deleted_at IS NULL').run(at, normCode(c)).changes);
    return { count: n };
  });
}

function photosOf(db, itemId) {
  return q(db, 'SELECT uid, activity_id, day, time, caption, width, height FROM photo WHERE item_id = ? AND hidden_at IS NULL ORDER BY day DESC, id DESC').all(itemId).map(plain);
}

function itemDetail(db, code) {
  const base = mustItem(db, code, { allowTrash: true });
  const item = plain(q(db, 'SELECT * FROM v_item WHERE id = ?').get(base.id));
  const children = q(db, 'SELECT code, status, type_icon, strain_abbr, generation, source_amount, source_unit, deleted_at FROM v_item WHERE parent_id = ? ORDER BY id').all(item.id).map(plain);
  // how much was taken from this item, per unit (children outside the trash)
  const taken = q(db, `SELECT source_unit AS unit, SUM(source_amount) AS total, COUNT(*) AS n FROM item
                        WHERE parent_id = ? AND deleted_at IS NULL AND source_amount IS NOT NULL GROUP BY source_unit ORDER BY n DESC`).all(item.id).map(plain);
  const photos = photosOf(db, item.id);
  const byAct = new Map();
  for (const p of photos) { if (!byAct.has(p.activity_id)) byAct.set(p.activity_id, []); byAct.get(p.activity_id).push(p); }
  const activity = q(db, `SELECT a.*, lf.name AS location_from_name, lt.name AS location_to_name, r.code AS related_code,
                                 r.source_amount AS related_amount, r.source_unit AS related_unit
                            FROM activity a
                            LEFT JOIN location lf ON lf.id = a.location_from
                            LEFT JOIN location lt ON lt.id = a.location_to
                            LEFT JOIN item r ON r.id = a.related_item_id
                           WHERE a.item_id = ? ORDER BY a.day DESC, COALESCE(a.time, '') DESC, a.id DESC`).all(item.id)
    .map((a) => ({ ...plain(a), photos: byAct.get(a.id) || [] }));
  const lastFlush = q(db, "SELECT MAX(flush) m FROM activity WHERE item_id = ? AND kind = 'harvest'").get(item.id).m || 0;
  const estimate = item.colonize_days && ['colonizing', 'watch', 'planned'].includes(item.status) ? addDays(item.started_on, item.colonize_days) : null;
  return { item, children, taken, photos, activity, next_flush: lastFlush + 1, estimate, age_days: daysBetween(item.started_on, item.finished_on || localDate()) };
}

/* ---------------------------------------------------------------- photos */

function addPhoto(db, p) {
  const item = mustItem(db, p.code);
  return tx(db, () => {
    let activityId = p.activityId ? Number(p.activityId) : null;
    if (activityId) {
      const a = q(db, 'SELECT item_id FROM activity WHERE id = ?').get(activityId);
      if (!a || a.item_id !== item.id) throw bad('That log entry belongs to another item.');
    } else {
      activityId = addActivity(db, item.id, { day: p.day, time: p.time, kind: 'photo' });
    }
    q(db, `INSERT INTO photo (uid, item_id, activity_id, file_path, thumb_path, width, height, bytes, day, time, caption)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(p.uid, item.id, activityId, p.filePath, p.thumbPath, p.width, p.height, p.bytes, p.day, p.time, p.caption);
    return { uid: p.uid, activity_id: activityId };
  });
}
function photoByUid(db, uid) { return plain(q(db, 'SELECT * FROM photo WHERE uid = ?').get(uid)); }
function hidePhoto(db, uid) {
  const n = q(db, "UPDATE photo SET hidden_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE uid = ? AND hidden_at IS NULL").run(uid).changes;
  if (!n) throw notFound('No such photo');
  return { ok: true };
}

/* ---------------------------------------------------------------- inventory */

function moveStock(db, supplyId, { delta, reason, item_id = null, note = null, day: d = localDate() }) {
  const s = q(db, 'SELECT quantity FROM supply WHERE id = ?').get(supplyId);
  const after = Math.round((s.quantity + delta) * 1000) / 1000;
  q(db, "UPDATE supply SET quantity = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").run(after, supplyId);
  q(db, 'INSERT INTO stock_move (supply_id, day, delta, quantity_after, reason, item_id, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(supplyId, d, delta, after, reason, item_id, note);
  return after;
}

function adjustSupply(db, id, b) {
  const s = mustRef(db, 'supply', id, 'supply');
  let delta;
  if (b.set !== undefined && b.set !== null && b.set !== '') delta = num(b.set, 'quantity', { min: -1e9, max: 1e9 }) - s.quantity;
  else delta = num(b.delta, 'change', { min: -1e9, max: 1e9 });
  if (!delta) throw bad('No change.', 'nochange');
  return tx(db, () => ({ quantity: moveStock(db, s.id, { delta, reason: 'adjust', note: str(b.note, 300, 'note') }) }));
}

function listSupplies(db) {
  return q(db, `SELECT s.*, l.name AS location_name, v.name AS vendor_name,
                       (s.low_warn = 1 AND s.unlimited = 0 AND s.low_level IS NOT NULL AND s.quantity <= s.low_level) AS is_low
                  FROM supply s LEFT JOIN location l ON l.id = s.location_id LEFT JOIN vendor v ON v.id = s.vendor_id
                 WHERE s.deleted_at IS NULL ORDER BY s.name COLLATE NOCASE`).all().map(plain);
}
function supplyDetail(db, id) {
  const s = getEntity(db, 'supply', id);
  const moves = q(db, `SELECT m.*, i.code AS item_code FROM stock_move m LEFT JOIN item i ON i.id = m.item_id
                        WHERE m.supply_id = ? ORDER BY m.id DESC LIMIT 200`).all(s.id).map(plain);
  return { supply: s, moves };
}
function listRecipes(db) {
  return q(db, 'SELECT * FROM recipe WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE').all().map((r) => decodeRow('recipe', plain(r)));
}
function listVendors(db) {
  return q(db, `SELECT v.*, (SELECT COUNT(*) FROM supply s WHERE s.vendor_id = v.id AND s.deleted_at IS NULL) AS supply_count
                  FROM vendor v WHERE v.deleted_at IS NULL ORDER BY v.name COLLATE NOCASE`).all().map(plain);
}
function listHarvests(db) {
  return q(db, 'SELECT * FROM v_harvest ORDER BY day DESC, id DESC').all().map(plain);
}

/* ---------------------------------------------------------------- lookups for the client */

function bootstrap(db) {
  const types = q(db, `SELECT t.*, (SELECT COUNT(*) FROM item i WHERE i.type_id = t.id AND i.deleted_at IS NULL) AS item_count
                         FROM item_type t WHERE t.deleted_at IS NULL ORDER BY t.sort, t.id`).all().map(plain);
  for (const t of types) { t.next_codes = nextCodes(db, t.prefix, 50); t.next_code = t.next_codes[0]; }
  const strains = q(db, `SELECT s.*, (SELECT COUNT(*) FROM item i WHERE i.strain_id = s.id AND i.deleted_at IS NULL
                           AND i.status NOT IN ('used', 'gifted', 'contaminated', 'failed')) AS active_count
                           FROM strain s WHERE s.deleted_at IS NULL ORDER BY s.name COLLATE NOCASE`).all().map((r) => decodeRow('strain', plain(r)));
  const locations = q(db, `SELECT l.*, (SELECT COUNT(*) FROM item i WHERE i.location_id = l.id AND i.deleted_at IS NULL
                             AND i.status NOT IN ('used', 'gifted', 'contaminated', 'failed')) AS item_count
                             FROM location l WHERE l.deleted_at IS NULL ORDER BY l.sort, l.name COLLATE NOCASE`).all().map(plain);
  const recipes = q(db, 'SELECT id, name, type_id, yields FROM recipe WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE').all().map(plain);
  const tagSet = new Map();
  for (const r of q(db, 'SELECT tags FROM item WHERE tags IS NOT NULL AND deleted_at IS NULL UNION ALL SELECT tags FROM supply WHERE tags IS NOT NULL AND deleted_at IS NULL UNION ALL SELECT tags FROM strain WHERE tags IS NOT NULL AND deleted_at IS NULL').all()) {
    for (const t of r.tags.split(',')) { const s = t.trim(); if (s && !tagSet.has(s.toLowerCase())) tagSet.set(s.toLowerCase(), s); }
  }
  return {
    version: VERSION, today: localDate(), settings: getSettings(db), types, strains, locations, recipes,
    tags: [...tagSet.values()].sort((a, b) => a.localeCompare(b, 'hr', { numeric: true })),
    statuses: STATUSES, finished: [...FINISHED], contam: CONTAM, units: UNITS, source_units: SOURCE_UNITS, icons: ICONS,
  };
}

function trashList(db) {
  const rows = (sql) => q(db, sql).all().map(plain);
  return {
    items: rows('SELECT code, status, type_icon, strain_abbr, deleted_at FROM v_item WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'),
    strains: rows('SELECT id, name, abbr, deleted_at FROM strain WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'),
    locations: rows('SELECT id, name, deleted_at FROM location WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'),
    supplies: rows('SELECT id, name, deleted_at FROM supply WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'),
    recipes: rows('SELECT id, name, deleted_at FROM recipe WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'),
    vendors: rows('SELECT id, name, deleted_at FROM vendor WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'),
    item_types: rows('SELECT id, prefix, name_hr, name_en, deleted_at FROM item_type WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'),
  };
}

function locationDetail(db, id) {
  const loc = getEntity(db, 'location', id);
  const items = q(db, `SELECT * FROM v_item WHERE location_id = ? AND deleted_at IS NULL
                         AND status NOT IN ('used', 'gifted', 'contaminated', 'failed') ORDER BY code`).all(loc.id).map(plain);
  return { location: loc, items };
}

/* ---------------------------------------------------------------- analytics */

const hasTag = (row, tag) => !tag || String(row.tags || '').split(',').some((t) => t.trim().toLowerCase() === tag.toLowerCase());
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (x) => (x === null ? null : Math.round(x * 10) / 10);

// every number carries its n; "rate" = contaminated / items that left the shelf or are still on it, in the filter
function analytics(db, b) {
  const days = b.days === 'all' || !b.days ? null : num(b.days, 'days', { min: 1, max: 3650, int: true });
  const strainId = b.strain ? Number(b.strain) : null;
  const typeId = b.type ? Number(b.type) : null;
  const tag = cleanStr(b.tag, 30);
  const today = localDate();
  const from = days ? addDays(today, -days + 1) : null;
  const all = q(db, 'SELECT * FROM v_item WHERE deleted_at IS NULL').all().map(plain)
    .filter((i) => (!strainId || i.strain_id === strainId) && (!typeId || i.type_id === typeId) && hasTag(i, tag));
  const inWindow = (d) => !from || (d && d >= from && d <= today);

  const active = all.filter((i) => !FINISHED.has(i.status));
  const born = all.filter((i) => inWindow(i.started_on) && i.status !== 'planned');   // made in the window ("cohort")
  const contaminated = born.filter((i) => i.status === 'contaminated');
  const col = all.filter((i) => i.colonized_on && inWindow(i.colonized_on)).map((i) => daysBetween(i.started_on, i.colonized_on)).filter((d) => d >= 0);
  const ids = new Set(all.map((i) => i.id));
  const harvests = q(db, 'SELECT * FROM v_harvest').all().map(plain).filter((h) => ids.has(h.item_id) && inWindow(h.day));
  const fresh = harvests.map((h) => h.weight_g).filter((x) => x > 0);
  const dry = harvests.map((h) => h.dry_g).filter((x) => x > 0);
  const lostInWindow = all.filter((i) => i.status === 'contaminated' && inWindow(i.finished_on));

  const group = (keyFn) => {
    const m = new Map();
    for (const i of born) {
      for (const k of keyFn(i)) {
        if (!k) continue;
        const g = m.get(k) || { key: k, n: 0, contaminated: 0 };
        g.n++;
        if (i.status === 'contaminated') g.contaminated++;
        m.set(k, g);
      }
    }
    return [...m.values()].map((g) => ({ ...g, rate: g.n ? Math.round((g.contaminated / g.n) * 1000) / 10 : null }))
      .sort((a, z) => z.n - a.n || String(a.key).localeCompare(String(z.key)));
  };

  return {
    from, to: today,
    active: { n: active.length },
    contam_rate: { n: born.length, contaminated: contaminated.length, rate: born.length ? Math.round((contaminated.length / born.length) * 1000) / 10 : null },
    days_to_colonize: { n: col.length, avg: round1(avg(col)), min: col.length ? Math.min(...col) : null, max: col.length ? Math.max(...col) : null },
    harvest: { n: harvests.length, fresh_avg: round1(avg(fresh)), fresh_total: round1(fresh.reduce((a, x) => a + x, 0)), fresh_n: fresh.length,
      dry_avg: round1(avg(dry)), dry_total: round1(dry.reduce((a, x) => a + x, 0)), dry_n: dry.length },
    contaminated_in_window: { n: lostInWindow.length },
    by_type: group((i) => [i.type_name_hr && `${i.type_id}`]).map((g) => {
      const t = all.find((i) => String(i.type_id) === g.key);
      return { ...g, label_hr: t.type_name_hr, label_en: t.type_name_en };
    }),
    by_strain: group((i) => [i.strain_id && `${i.strain_id}`]).map((g) => {
      const s = all.find((i) => String(i.strain_id) === g.key);
      return { ...g, label: s.strain_name };
    }),
    by_tag: group((i) => String(i.tags || '').split(',').map((t) => t.trim()).filter(Boolean)),
  };
}

/* ---------------------------------------------------------------- export */

function exportTable(db, t) {
  if (!EXPORT_TABLES.includes(t)) throw notFound('Unknown table');
  return db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map(plain);
}
function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n') + '\r\n';
}

module.exports = {
  DomainError, STATUSES, FINISHED, CONTAM, UNITS, SOURCE_UNITS, ICONS, EXPORT_TABLES, VERSION, DEFAULT_SETTINGS,
  localDate, localTime, isDate, daysBetween, addDays, getSettings, putSettings,
  createEntity, updateEntity, trashEntity, getEntity,
  nextCodes, itemRow, mustItem, listItems, createItems, changeStatus, inoculate, moveItem, addNote, addHarvest, editItem, trashItem,
  markLabelled, itemDetail, addPhoto, photoByUid, hidePhoto,
  adjustSupply, listSupplies, supplyDetail, listRecipes, listVendors, listHarvests,
  bootstrap, trashList, locationDetail, analytics, exportTable, toCsv, ITEM_EDIT,
};
