/**
 * Spora - domain logic. Every write goes through here, inside one
 * transaction, and leaves an event behind. Pure functions of (db, input);
 * no HTTP in this file.
 *
 *   containers   create, edit, void; codes (prefix + sequence, never reused)
 *   events       recordEvent() is the only way a container's state/location
 *                changes; each link stores state/location before and after
 *   flows        quick-log, transfer (lineage), clone, contamination, runs
 *   labels       templates -> rendered text; out-of-date = differs from the
 *                text last printed for that container
 *   alerts       the Today rules (handoff 7.6), all thresholds in settings
 */
'use strict';

const { q, tx, plain } = require('./db');
const { cleanStr, randomId } = require('./common');

/* ================================================================ errors */

class DomainError extends Error {
  constructor(status, message, code, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
const bad = (msg, extra) => new DomainError(400, msg, 'invalid', extra);
const notFound = (msg) => new DomainError(404, msg, 'notfound');
// warnings the user must confirm (client re-sends with confirm: true)
const needConfirm = (warnings) => new DomainError(409, 'Confirmation needed', 'confirm', { warnings });

/* ================================================================ enums */

const TYPES = ['AGAR', 'LIQUID_CULTURE', 'GRAIN', 'SUBSTRATE', 'GIFT_JAR', 'WATER_STORAGE', 'MEDIA', 'OTHER'];
const STATES = ['PLANNED', 'PREPARED', 'STERILIZED', 'CHECK_PENDING', 'CLEAN', 'INOCULATED', 'COLONIZING', 'COLONIZED',
  'FRUITING', 'HARVESTING', 'SPENT', 'CONTAMINATED', 'NO_GROWTH', 'STORED', 'USED_UP', 'GIFTED'];
const ROLES = ['MASTER', 'WORKING', 'BACKUP', 'TEST', 'PRODUCTION', 'GIFT', 'CONTROL', 'EXPERIMENT'];
const RETIRE_REASONS = ['USED_UP', 'CONTAMINATED', 'NO_GROWTH', 'GIFTED', 'DISCARDED'];
const LOADS = ['AGAR', 'BROTH', 'GRAIN', 'SUPP_SUBSTRATE', 'PASTEURIZED'];
const ORIGINS = ['STORE_CLONE', 'PURCHASED_CULTURE', 'OWN_HARVEST', 'WILD'];
const RUN_RESULTS = ['PLANNED', 'PENDING', 'CLEAN', 'FAILED'];
const TEMPLATE_KINDS = ['MEDIA', 'CLONE', 'TRANSFER', 'GRAIN', 'SUBSTRATE', 'WATER', 'CONTROL', 'DEFAULT'];
const STAGES = ['AGAR_COLONIZED', 'LC_READY', 'GRAIN_COLONIZED', 'SUBSTRATE_COLONIZED', 'PINS_AFTER_SLITS', 'HARVEST_AFTER_PINS', 'NEXT_FLUSH'];

const TERMINAL = new Set(['CONTAMINATED', 'NO_GROWTH', 'USED_UP', 'GIFTED', 'SPENT']);
// states that belong on the daily round
const ROUND_STATES = new Set(['STERILIZED', 'CHECK_PENDING', 'CLEAN', 'INOCULATED', 'COLONIZING', 'COLONIZED', 'FRUITING', 'HARVESTING']);
// a transfer/clone target must still be sterile media
const TARGET_STATES = new Set(['PLANNED', 'PREPARED', 'STERILIZED', 'CHECK_PENDING', 'CLEAN']);

const TYPE_PREFIX = { AGAR: 'A', LIQUID_CULTURE: 'L', GRAIN: 'G', SUBSTRATE: 'S', GIFT_JAR: 'J', WATER_STORAGE: 'W', MEDIA: 'M', OTHER: 'X' };
const STAGE_FOR_TYPE = { AGAR: 'AGAR_COLONIZED', LIQUID_CULTURE: 'LC_READY', GRAIN: 'GRAIN_COLONIZED', SUBSTRATE: 'SUBSTRATE_COLONIZED' };

/* ================================================================ settings */

// Every constant the rules use. The DB stores overrides only.
const DEFAULT_SETTINGS = {
  publicUrl: '',              // QR base URL; empty = the address the app is opened at
  sterDefaultTempC: 117,      // the Tefal at 80 kPa
  sterRefTempC: 121,
  sterZ: 10,                  // z-value, °C
  sterTargets: { AGAR: 20, BROTH: 25, GRAIN: 60, SUPP_SUBSTRATE: 90, PASTEURIZED: 0 },
  runCheckDays: 5,
  uncheckedDays: 3,
  fridgeRefreshDays: 105,     // 3-4 months
  fridgeWarnAheadDays: 14,
  waterCheckMonths: 6,
  grainUnusedDays: 14,
  passageWarn: 6,
  photoMaxPx: 2560,
  photoThumbPx: 480,
  photoQuality: 0.85,
  fridgeMarker: '❄ {stored:short}',
  labelSheet: {
    pageW: 210, pageH: 297, cols: 3, rows: 8, labelW: 70, labelH: 37,
    marginTop: 0.5, marginLeft: 0, gapX: 0, gapY: 0,
    padding: 2.5, qrMm: 24, line1Pt: 13, line2Pt: 10.5, outline: false,
  },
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

const SETTING_RANGES = {
  sterDefaultTempC: [80, 140], sterRefTempC: [100, 140], sterZ: [1, 30], runCheckDays: [0, 60], uncheckedDays: [1, 60],
  fridgeRefreshDays: [7, 1000], fridgeWarnAheadDays: [0, 120], waterCheckMonths: [1, 60], grainUnusedDays: [1, 365],
  passageWarn: [2, 50], photoMaxPx: [640, 6000], photoThumbPx: [120, 1200], photoQuality: [0.4, 1],
};
const SHEET_RANGES = {
  pageW: [50, 500], pageH: [50, 500], cols: [1, 10], rows: [1, 30], labelW: [10, 300], labelH: [10, 300],
  marginTop: [0, 100], marginLeft: [0, 100], gapX: [0, 50], gapY: [0, 50], padding: [0, 20], qrMm: [8, 100],
  line1Pt: [5, 40], line2Pt: [5, 40],
};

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
    } else if (k === 'fridgeMarker') {
      val = cleanStr(v, 40);
    } else if (k === 'sterTargets') {
      val = {};
      for (const load of LOADS) val[load] = num(v && v[load], `sterTargets.${load}`, { min: 0, max: 1000, def: d[load] });
    } else if (k === 'labelSheet') {
      val = {};
      for (const [sk, sd] of Object.entries(d)) {
        if (typeof sd === 'boolean') val[sk] = v && sk in v ? !!v[sk] : sd;
        else val[sk] = num(v && v[sk], `labelSheet.${sk}`, { min: SHEET_RANGES[sk][0], max: SHEET_RANGES[sk][1], def: sd });
      }
      if (['cols', 'rows'].some((x) => !Number.isInteger(val[x]))) throw bad('labelSheet: columns and rows are whole numbers');
    } else {
      const [min, max] = SETTING_RANGES[k] || [-1e9, 1e9];
      val = num(v, k, { min, max });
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

/* ================================================================ dates */

const pad = (n) => String(n).padStart(2, '0');
function localDate(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function localTime(d = new Date()) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function isTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
function addDays(s, n) {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function addMonths(s, n) {
  const [y, m, dd] = s.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(dd, last));
  return first.toISOString().slice(0, 10);
}
function daysBetween(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); }
// labels are always Croatian: 17.12.2026. / 17.12.
function fmtLabelDate(s, short) {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return short ? `${d}.${m}.` : `${d}.${m}.${y}.`;
}

/* ================================================================ input parsing */

function str(v, max, multiline = false) { const s = cleanStr(v, max, multiline); return s || null; }
function num(v, name, { min = -1e12, max = 1e12, int = false, def = null } = {}) {
  if (v === null || v === undefined || v === '') return def;
  const n = typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw bad(`${name}: not a number`);
  if (int && !Number.isInteger(n)) throw bad(`${name}: whole number expected`);
  if (n < min || n > max) throw bad(`${name}: must be between ${min} and ${max}`);
  return n;
}
function oneOf(v, list, name, def = null) {
  if (v === null || v === undefined || v === '') return def;
  if (!list.includes(v)) throw bad(`Unknown ${name}: ${cleanStr(String(v), 30)}`);
  return v;
}
function date(v, name, def = null) {
  if (v === null || v === undefined || v === '') return def;
  if (!isDate(v)) throw bad(`${name}: expected a date (YYYY-MM-DD)`);
  return v;
}
function time(v, name) {
  if (v === null || v === undefined || v === '') return null;
  if (!isTime(v)) throw bad(`${name}: expected HH:MM`);
  return v;
}
const flag = (v) => (v === true || v === 1 || v === '1' ? 1 : 0);
const LOOKUP_CODE_TABLES = { action: 'action', method: 'method', workspace: 'workspace', location: 'location', contamination: 'contamination' };
function code(db, table, v, name) {
  if (v === null || v === undefined || v === '') return null;
  const t = LOOKUP_CODE_TABLES[table];
  const r = q(db, `SELECT code FROM ${t} WHERE code = ?`).get(String(v));
  if (!r) throw bad(`Unknown ${name}: ${cleanStr(String(v), 20)}`);
  return r.code;
}
const ID_TABLES = { species: 'species', strain: 'strain', vessel_type: 'vessel_type', lid_type: 'lid_type', recipe: 'recipe' };
function fk(db, table, v, name) {
  if (v === null || v === undefined || v === '') return null;
  const id = Number(v);
  if (!Number.isInteger(id)) throw bad(`${name}: bad id`);
  const r = q(db, `SELECT * FROM ${ID_TABLES[table]} WHERE id = ?`).get(id);
  if (!r) throw bad(`Unknown ${name}`);
  return r;
}
function when(body) {
  const now = new Date();
  return {
    date: date(body.date, 'date', localDate(now)),
    time: body.time === undefined ? localTime(now) : time(body.time, 'time'),
  };
}

/* ================================================================ codes */

function normCode(v) {
  const s = cleanStr(v, 16).toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z][A-Z0-9-]{0,11}$/.test(s)) throw bad(`Code "${cleanStr(String(v || ''), 16)}": letters and digits, starting with a letter`);
  return s;
}

function prefixFor(type, { vessel, freshClone } = {}) {
  if (vessel && vessel.code_prefix) return vessel.code_prefix.toUpperCase();
  if (freshClone) return 'C';
  return TYPE_PREFIX[type] || 'X';
}

// highest number ever used with this prefix + 1 (voided codes stay taken)
function nextCode(db, prefix, reserved = new Set()) {
  const re = new RegExp(`^${prefix}(\\d+)$`, 'i');
  let max = 0;
  for (const r of q(db, 'SELECT code FROM container').all()) {
    const m = re.exec(r.code);
    if (m) max = Math.max(max, Number(m[1]));
  }
  for (const c of reserved) {
    const m = re.exec(c);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return prefix + (max + 1);
}

function nextRunCode(db) {
  let max = 0;
  for (const r of q(db, 'SELECT code FROM sterilization_run').all()) {
    const m = /^R(\d+)$/i.exec(r.code);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return 'R' + String(max + 1).padStart(2, '0');
}

function suggestCodes(db) {
  const out = {};
  for (const [type, p] of Object.entries(TYPE_PREFIX)) out[type] = nextCode(db, p);
  out.CLONE = nextCode(db, 'C');
  for (const v of q(db, 'SELECT code_prefix FROM vessel_type WHERE code_prefix IS NOT NULL').all()) {
    out['PREFIX_' + v.code_prefix.toUpperCase()] = nextCode(db, v.code_prefix.toUpperCase());
  }
  out.RUN = nextRunCode(db);
  return out;
}

/* ================================================================ containers */

function rowByCode(db, codeStr) {
  const r = q(db, 'SELECT * FROM container WHERE code = ? AND deleted_at IS NULL').get(String(codeStr || ''));
  return plain(r);
}
function mustRow(db, codeStr) {
  const r = rowByCode(db, codeStr);
  if (!r) throw notFound(`No container ${cleanStr(String(codeStr || ''), 16)}`);
  return r;
}
function viewByCode(db, codeStr) {
  return plain(q(db, 'SELECT * FROM v_container WHERE code = ?').get(String(codeStr || '')));
}

const CONTAINER_COLS = ['code', 'type', 'vessel_type_id', 'lid_type_id', 'species_id', 'strain_id', 'parent_container_id',
  'is_fresh_clone', 'clone_source_note', 'passage', 'passage_overridden', 'run_id', 'recipe_id', 'recipe_base_amount',
  'role', 'state', 'location_code', 'coverage_pct', 'watch', 'label_extra', 'notes', 'prepared_at', 'sterilized_at',
  'inoculated_at', 'colonized_at', 'fruiting_started_at', 'stored_at', 'retired_at', 'retired_reason', 'deleted_at', 'delete_reason'];
const COL_SET = new Set(CONTAINER_COLS);

function insertContainer(db, f) {
  const keys = Object.keys(f).filter((k) => COL_SET.has(k) && f[k] !== undefined);
  const r = q(db, `INSERT INTO container (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`)
    .run(...keys.map((k) => f[k]));
  return plain(q(db, 'SELECT * FROM container WHERE id = ?').get(Number(r.lastInsertRowid)));
}

function updateContainer(db, id, patch) {
  const keys = Object.keys(patch).filter((k) => COL_SET.has(k) && patch[k] !== undefined);
  if (!keys.length) return;
  q(db, `UPDATE container SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`)
    .run(...keys.map((k) => patch[k]), id);
}

function locationRow(db, c) { return q(db, 'SELECT * FROM location WHERE code = ?').get(c); }

function stateBeforeFridge(db, containerId) {
  const r = q(db, `SELECT ec.state_before FROM event_container ec JOIN event e ON e.id = ec.event_id
                   WHERE ec.container_id = ? AND ec.state_after = 'STORED' AND e.voided_at IS NULL
                   ORDER BY e.id DESC LIMIT 1`).get(containerId);
  return r && r.state_before && r.state_before !== 'STORED' ? r.state_before : null;
}

// into the fridge = STORED (paused); out of it = back to where it was
function applyLocationRules(db, c, patch, onDate) {
  if (patch.location_code === undefined || patch.location_code === c.location_code) return;
  const to = locationRow(db, patch.location_code);
  const from = locationRow(db, c.location_code);
  if (to && to.is_fridge && !(from && from.is_fridge)) {
    if (patch.state === undefined && !TERMINAL.has(c.state)) patch.state = 'STORED';
    patch.stored_at = onDate;
  } else if (from && from.is_fridge && !(to && to.is_fridge) && c.state === 'STORED' && patch.state === undefined) {
    patch.state = stateBeforeFridge(db, c.id) || (c.species_id ? 'COLONIZED' : 'CLEAN');
  }
}

// dates that follow from a state change
function applyStateDates(c, patch, onDate) {
  if (patch.state === undefined || patch.state === c.state) return;
  const set = (col) => { if (patch[col] === undefined && !c[col]) patch[col] = onDate; };
  if (patch.state === 'PREPARED') set('prepared_at');
  if (patch.state === 'STERILIZED' || patch.state === 'CHECK_PENDING') set('sterilized_at');
  if (patch.state === 'INOCULATED') set('inoculated_at');
  if (patch.state === 'COLONIZED') set('colonized_at');
  if (patch.state === 'FRUITING') set('fruiting_started_at');
}

// seeding/importing tags its events (event.source) without threading a flag through every flow
const sourceOverride = new WeakMap();
function withSource(db, source, fn) {
  sourceOverride.set(db, source);
  try { return fn(); } finally { sourceOverride.delete(db); }
}

/**
 * The only way a container's state or location changes.
 *   ev:    {date, time, action, observation, contamination, coverage, workspace, method, amount, runId, source}
 *   links: [{container, role, patch, created}]
 */
function recordEvent(db, ev, links) {
  if (!links.length) throw bad('An event needs at least one container');
  const r = q(db, `INSERT INTO event (occurred_date, occurred_time, action_code, observation, contamination_code, coverage_pct,
                     workspace_code, method_code, amount, run_id, source, corrects_event_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    ev.date, ev.time ?? null, ev.action, ev.observation ?? null, ev.contamination ?? null, ev.coverage ?? null,
    ev.workspace ?? null, ev.method ?? null, ev.amount ?? null, ev.runId ?? null, sourceOverride.get(db) || ev.source || 'APP', ev.correctsId ?? null);
  const eventId = Number(r.lastInsertRowid);
  const seen = new Set();
  for (const link of links) {
    const c = link.container;
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const patch = { ...(link.patch || {}) };
    let sb = null; let sa = null; let lb = null; let la = null; let before = null;
    if (link.created) {
      sa = c.state;
      la = c.location_code;
      updateContainer(db, c.id, patch);
    } else {
      applyLocationRules(db, c, patch, ev.date);
      applyStateDates(c, patch, ev.date);
      if (patch.state !== undefined && patch.state !== c.state) { sb = c.state; sa = patch.state; }
      if (patch.location_code !== undefined && patch.location_code !== c.location_code) { lb = c.location_code; la = patch.location_code; }
      // what this event changes, as it was before - lets an undo put it back (migration 003)
      const changed = Object.keys(patch).filter((k) => k in c && patch[k] !== c[k]);
      if (changed.length) before = JSON.stringify(Object.fromEntries(changed.map((k) => [k, c[k] ?? null])));
      updateContainer(db, c.id, patch);
    }
    q(db, `INSERT INTO event_container (event_id, container_id, role, state_before, state_after, location_before, location_after, before_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(eventId, c.id, link.role || 'SUBJECT', sb, sa, lb, la, before);
  }
  return eventId;
}

function plannedActuals(db, containerId, recipe, baseAmount) {
  if (!recipe) return;
  const scale = baseAmount && recipe.base_amount ? baseAmount / recipe.base_amount : 1;
  const ins = q(db, `INSERT INTO container_recipe_actual (container_id, sort_order, ingredient_name, planned_amount, unit)
                     VALUES (?, ?, ?, ?, ?)`);
  ins.run(containerId, 0, recipe.base_name || 'water', Math.round((baseAmount || recipe.base_amount) * 100) / 100, recipe.base_unit);
  for (const ing of q(db, 'SELECT * FROM recipe_ingredient WHERE recipe_id = ? ORDER BY sort_order, id').all(recipe.id)) {
    if (ing.name === (recipe.base_name || 'water')) continue;
    ins.run(containerId, ing.sort_order + 1, ing.name, Math.round(ing.amount * scale * 100) / 100, ing.unit);
  }
}

/**
 * Build one or more new container rows from a spec (not yet linked to an event).
 * spec: {type, count, code, vessel_type_id, lid_type_id, recipe_id, recipe_base_amount, role, state,
 *        location_code, species_id, strain_id, passage, notes, label_extra, freshClone}
 */
function buildNew(db, spec, onDate, reserved) {
  const type = oneOf(spec.type, TYPES, 'type');
  if (!type) throw bad('type is required');
  const count = num(spec.count, 'count', { min: 1, max: 60, int: true, def: 1 });
  const vessel = fk(db, 'vessel_type', spec.vessel_type_id, 'vessel');
  const lid = fk(db, 'lid_type', spec.lid_type_id, 'lid');
  const recipe = fk(db, 'recipe', spec.recipe_id, 'recipe');
  const species = fk(db, 'species', spec.species_id, 'species');
  const strain = fk(db, 'strain', spec.strain_id, 'strain');
  if (strain && species && strain.species_id !== species.id) throw bad('That strain belongs to another species');
  const role = oneOf(spec.role, ROLES, 'role', 'WORKING');
  const state = oneOf(spec.state, STATES, 'state', 'PREPARED');
  const location = code(db, 'location', spec.location_code, 'location') || 'INC';
  const baseAmount = num(spec.recipe_base_amount, 'recipe amount', { min: 0, max: 1e6 });
  const prefix = spec.prefix ? normCode(spec.prefix).replace(/\d+$/, '') : prefixFor(type, { vessel, freshClone: spec.freshClone });
  const out = [];
  for (let i = 0; i < count; i++) {
    let c;
    if (i === 0 && spec.code) {
      c = normCode(spec.code);
      if (q(db, 'SELECT 1 FROM container WHERE code = ?').get(c) || reserved.has(c)) throw bad(`Code ${c} is already taken`);
    } else {
      c = nextCode(db, prefix, reserved);
    }
    reserved.add(c);
    out.push({
      fields: {
        code: c, type, vessel_type_id: vessel ? vessel.id : null, lid_type_id: lid ? lid.id : null,
        recipe_id: recipe ? recipe.id : null, recipe_base_amount: baseAmount,
        species_id: species ? species.id : (strain ? strain.species_id : null), strain_id: strain ? strain.id : null,
        passage: num(spec.passage, 'passage', { min: 0, max: 99, int: true }),
        passage_overridden: spec.passage !== undefined && spec.passage !== null && spec.passage !== '' ? 1 : 0,
        role, state, location_code: location,
        notes: str(spec.notes, 2000, true), label_extra: str(spec.label_extra, 40),
        prepared_at: ['PREPARED', 'STERILIZED', 'CHECK_PENDING', 'CLEAN'].includes(state) ? onDate : null,
        run_id: spec.run_id && q(db, 'SELECT 1 FROM sterilization_run WHERE id = ?').get(Number(spec.run_id)) ? Number(spec.run_id) : null,
      },
      recipe, baseAmount,
    });
  }
  return out;
}

function createRows(db, built) {
  return built.map((b) => {
    const row = insertContainer(db, b.fields);
    plannedActuals(db, row.id, b.recipe, b.baseAmount);
    return row;
  });
}

// POST /api/containers - new containers (media, purchased cultures, ...)
function createContainers(db, body) {
  const w = when(body);
  const action = oneOf(body.action, ['PREP', 'BUY', 'NOTE'], 'action', 'PREP');
  return tx(db, () => {
    const built = buildNew(db, body, w.date, new Set());
    const rows = createRows(db, built);
    recordEvent(db, { ...w, action, observation: str(body.observation, 2000, true) },
      rows.map((c) => ({ container: c, role: 'SUBJECT', created: true })));
    return { codes: rows.map((r) => r.code) };
  });
}

// PATCH /api/containers/:code - details; every change lands in audit_log (trigger)
function editContainer(db, codeStr, body) {
  const c = mustRow(db, codeStr);
  const patch = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  if (has('code')) {
    const nc = normCode(body.code);
    if (nc !== c.code) {
      if (q(db, 'SELECT 1 FROM label_print WHERE container_id = ?').get(c.id)) throw bad('This code is on a printed label and can no longer change');
      if (q(db, 'SELECT 1 FROM container WHERE code = ? AND id <> ?').get(nc, c.id)) throw bad(`Code ${nc} is already taken`);
      patch.code = nc;
    }
  }
  if (has('type')) patch.type = oneOf(body.type, TYPES, 'type', c.type);
  if (has('role')) patch.role = oneOf(body.role, ROLES, 'role', c.role);
  if (has('vessel_type_id')) { const v = fk(db, 'vessel_type', body.vessel_type_id, 'vessel'); patch.vessel_type_id = v ? v.id : null; }
  if (has('lid_type_id')) { const v = fk(db, 'lid_type', body.lid_type_id, 'lid'); patch.lid_type_id = v ? v.id : null; }
  if (has('recipe_id')) { const v = fk(db, 'recipe', body.recipe_id, 'recipe'); patch.recipe_id = v ? v.id : null; }
  if (has('recipe_base_amount')) patch.recipe_base_amount = num(body.recipe_base_amount, 'recipe amount', { min: 0, max: 1e6 });
  if (has('strain_id')) {
    const s = fk(db, 'strain', body.strain_id, 'strain');
    if (s && c.species_id && s.species_id !== c.species_id) throw bad('That strain belongs to another species');
    patch.strain_id = s ? s.id : null;
  }
  if (has('species_id')) {
    if (c.parent_container_id) throw bad('Species comes from the parent container');
    const s = fk(db, 'species', body.species_id, 'species');
    patch.species_id = s ? s.id : null;
  }
  for (const k of ['notes', 'clone_source_note']) if (has(k)) patch[k] = str(body[k], 2000, true);
  if (has('label_extra')) patch.label_extra = str(body.label_extra, 40);
  for (const k of ['prepared_at', 'sterilized_at', 'inoculated_at', 'colonized_at', 'fruiting_started_at', 'stored_at']) {
    if (has(k)) patch[k] = date(body[k], k);
  }
  if (has('passage')) {
    const p = num(body.passage, 'passage', { min: 0, max: 99, int: true });
    if (p === null) {
      patch.passage = derivedPassage(db, c);
      patch.passage_overridden = 0;
    } else if (p !== c.passage || !c.passage_overridden) {
      patch.passage = p;
      patch.passage_overridden = p === derivedPassage(db, c) ? 0 : 1;
    }
  }
  return tx(db, () => {
    updateContainer(db, c.id, patch);
    if (Array.isArray(body.actuals)) {
      const upd = q(db, `INSERT INTO container_recipe_actual (container_id, sort_order, ingredient_name, planned_amount, actual_amount, unit)
                         VALUES (?, ?, ?, ?, ?, ?)
                         ON CONFLICT (container_id, ingredient_name) DO UPDATE SET actual_amount = excluded.actual_amount,
                           planned_amount = COALESCE(excluded.planned_amount, planned_amount), unit = COALESCE(excluded.unit, unit)`);
      body.actuals.slice(0, 40).forEach((a, i) => {
        const name = str(a && a.name, 60);
        if (!name) return;
        upd.run(c.id, num(a.sort_order, 'order', { def: i }), name, num(a.planned, `${name} planned`, { min: 0, max: 1e6 }),
          num(a.actual, `${name} actual`, { min: 0, max: 1e6 }), str(a.unit, 10));
      });
    }
    return { code: patch.code || c.code };
  });
}

function derivedPassage(db, c) {
  if (c.is_fresh_clone) return 1;
  if (!c.parent_container_id) return c.passage;
  const p = q(db, 'SELECT passage FROM container WHERE id = ?').get(c.parent_container_id);
  if (!p || p.passage === null) return null;
  return c.type === 'WATER_STORAGE' ? p.passage : p.passage + 1;
}

function voidContainer(db, codeStr, body) {
  const c = mustRow(db, codeStr);
  const reason = str(body.reason, 300);
  if (!reason) throw bad('Say why (created by mistake, duplicate, ...)');
  const kids = q(db, 'SELECT COUNT(*) n FROM container WHERE parent_container_id = ? AND deleted_at IS NULL').get(c.id).n;
  if (kids) throw bad('This container has children - void those first');
  tx(db, () => updateContainer(db, c.id, { deleted_at: new Date().toISOString().slice(0, 19) + 'Z', delete_reason: reason }));
  return { ok: true };
}

/* ================================================================ events: quick log & generic */

// POST /api/quick  {code, kind: ok|watch|coverage, coverage, observation, date, time}
function quickLog(db, body) {
  const c = mustRow(db, body.code);
  const w = when(body);
  const kind = oneOf(body.kind, ['ok', 'watch', 'coverage'], 'kind');
  const ev = { ...w, action: 'CHECK', source: 'QUICK', observation: str(body.observation, 2000, true) };
  const patch = {};
  if (kind === 'ok') { ev.contamination = 'OK'; patch.watch = 0; }
  if (kind === 'watch') patch.watch = 1;
  if (kind === 'coverage') {
    ev.coverage = num(body.coverage, 'coverage', { min: 0, max: 100, int: true });
    if (ev.coverage === null) throw bad('coverage is required');
    patch.coverage_pct = ev.coverage;
    if (c.state === 'INOCULATED' && ev.coverage > 0) patch.state = 'COLONIZING';
  }
  const id = tx(db, () => recordEvent(db, ev, [{ container: c, patch }]));
  return { eventId: id };
}

// POST /api/events  generic event on one or more containers
function addEvent(db, body) {
  const codes = Array.isArray(body.codes) ? body.codes : [body.code];
  const rows = codes.slice(0, 100).map((cc) => mustRow(db, cc));
  const w = when(body);
  const action = code(db, 'action', body.action, 'action');
  if (!action) throw bad('action is required');
  const ev = {
    ...w, action,
    observation: str(body.observation, 4000, true),
    contamination: code(db, 'contamination', body.contamination, 'contamination code'),
    coverage: num(body.coverage, 'coverage', { min: 0, max: 100, int: true }),
    workspace: code(db, 'workspace', body.workspace, 'workspace'),
    method: code(db, 'method', body.method, 'method'),
    amount: str(body.amount, 60),
  };
  const state = oneOf(body.state, STATES, 'state');
  const location = code(db, 'location', body.location, 'location');
  const retire = oneOf(body.retireReason, RETIRE_REASONS, 'retire reason');
  const id = tx(db, () => recordEvent(db, ev, rows.map((c) => {
    const patch = {};
    if (state) patch.state = state;
    if (location) patch.location_code = location;
    if (ev.coverage !== null) patch.coverage_pct = ev.coverage;
    if (body.watch === true || body.watch === false) patch.watch = body.watch ? 1 : 0;
    if (ev.contamination === 'OK') patch.watch = 0;
    if (retire) {
      patch.retired_at = w.date;
      patch.retired_reason = retire;
      const st = { CONTAMINATED: 'CONTAMINATED', NO_GROWTH: 'NO_GROWTH', USED_UP: 'USED_UP', GIFTED: 'GIFTED' }[retire];
      if (st && !state) patch.state = st;
      if (!location) patch.location_code = retire === 'GIFTED' ? 'OUT' : (retire === 'USED_UP' ? c.location_code : 'BIN');
      patch.watch = 0;
    }
    if (body.reactivate && c.retired_at) { patch.retired_at = null; patch.retired_reason = null; }
    return { container: c, patch };
  })));
  return { eventId: id };
}

const EVENT_EDITABLE = ['occurred_date', 'occurred_time', 'observation', 'contamination_code', 'coverage_pct', 'workspace_code', 'method_code', 'amount'];

// PATCH /api/events/:id  correction - the trigger keeps the before-image in audit_log
function editEvent(db, id, body) {
  const e = q(db, 'SELECT * FROM event WHERE id = ?').get(Number(id));
  if (!e) throw notFound('No such event');
  if (e.voided_at) throw bad('This event is voided');
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  const patch = {};
  if (has('date')) patch.occurred_date = date(body.date, 'date') || e.occurred_date;
  if (has('time')) patch.occurred_time = time(body.time, 'time');
  if (has('observation')) patch.observation = str(body.observation, 4000, true);
  if (has('contamination')) patch.contamination_code = code(db, 'contamination', body.contamination, 'contamination code');
  if (has('coverage')) patch.coverage_pct = num(body.coverage, 'coverage', { min: 0, max: 100, int: true });
  if (has('workspace')) patch.workspace_code = code(db, 'workspace', body.workspace, 'workspace');
  if (has('method')) patch.method_code = code(db, 'method', body.method, 'method');
  if (has('amount')) patch.amount = str(body.amount, 60);
  const keys = Object.keys(patch).filter((k) => EVENT_EDITABLE.includes(k));
  if (!keys.length) return { ok: true };
  tx(db, () => q(db, `UPDATE event SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => patch[k]), e.id));
  return { ok: true };
}

function voidEvent(db, id, body) {
  const e = q(db, 'SELECT * FROM event WHERE id = ?').get(Number(id));
  if (!e) throw notFound('No such event');
  if (e.voided_at) return { ok: true };
  const reason = str(body.reason, 300);
  if (!reason) throw bad('Say why the event is voided');
  const restored = [];
  tx(db, () => {
    q(db, "UPDATE event SET voided_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), void_reason = ? WHERE id = ?").run(reason, e.id);
    if (!body.restore) return;
    // put back what the event changed - only where nothing has happened to the container since
    const links = q(db, 'SELECT container_id, before_json FROM event_container WHERE event_id = ? AND before_json IS NOT NULL').all(e.id);
    for (const l of links) {
      const later = q(db, `SELECT 1 FROM event_container ec JOIN event x ON x.id = ec.event_id
                           WHERE ec.container_id = ? AND x.id > ? AND x.voided_at IS NULL LIMIT 1`).get(l.container_id, e.id);
      if (later) continue;
      updateContainer(db, l.container_id, JSON.parse(l.before_json));
      restored.push(l.container_id);
    }
  });
  // whatever was not put back is reported, so the client can say so
  const changed = q(db, `SELECT c.id, c.code, ec.state_before, ec.state_after FROM event_container ec JOIN container c ON c.id = ec.container_id
                         WHERE ec.event_id = ? AND ec.state_after IS NOT NULL`).all(e.id).map(plain)
    .filter((x) => !restored.includes(x.id)).map(({ id, ...x }) => x);
  const codes = restored.length ? q(db, `SELECT code FROM container WHERE id IN (${restored.map(() => '?').join(',')}) ORDER BY code`).all(...restored).map((r) => r.code) : [];
  return { ok: true, restored: codes, changed };
}

/* ================================================================ transfer, clone */

function speciesRow(db, id) { return id ? plain(q(db, 'SELECT * FROM species WHERE id = ?').get(id)) : null; }

// resolve [{code} | {new: spec}] -> rows (new ones created), collecting warnings
function resolveTargets(db, list, onDate, opts, warnings) {
  if (!Array.isArray(list) || !list.length) throw bad('Pick at least one target container');
  if (list.length > 60) throw bad('Too many targets');
  const reserved = new Set();
  const existing = [];
  const toBuild = [];
  for (const t of list) {
    if (t && t.new) {
      toBuild.push(...buildNew(db, { ...t.new, state: 'PREPARED', freshClone: opts.freshClone }, onDate, reserved));
      continue;
    }
    const c = mustRow(db, t && t.code);
    if (opts.sourceId && c.id === opts.sourceId) throw bad('A container cannot be its own target');
    if (c.species_id) throw bad(`${c.code} already holds a culture`);
    if (c.retired_at) throw bad(`${c.code} is retired`);
    if (!TARGET_STATES.has(c.state)) throw bad(`${c.code} is ${c.state} - not usable media`);
    if (c.state !== 'CLEAN') warnings.push({ code: 'TARGET_NOT_CLEAN', container: c.code, state: c.state });
    existing.push(c);
  }
  return { existing, toBuild };
}

function targetType(db, c, requested) {
  if (c.type !== 'MEDIA') return c.type;
  if (requested && requested !== 'MEDIA') return requested;
  const r = c.recipe_id ? q(db, 'SELECT produces_type FROM recipe WHERE id = ?').get(c.recipe_id) : null;
  return (r && r.produces_type) || 'AGAR';
}

// POST /api/transfer - the lineage event
function transfer(db, body) {
  const src = mustRow(db, body.source);
  if (!src.species_id) throw bad(`${src.code} holds no culture to transfer`);
  const w = when(body);
  const warnings = [];
  if (TERMINAL.has(src.state)) warnings.push({ code: 'SOURCE_TERMINAL', container: src.code, state: src.state });
  if (src.watch) warnings.push({ code: 'SOURCE_WATCHED', container: src.code });
  const requestedType = oneOf(body.targetType, TYPES, 'target type');
  const { existing, toBuild } = resolveTargets(db, body.targets, w.date, { sourceId: src.id }, warnings);
  const species = speciesRow(db, src.species_id);
  const settings = getSettings(db);
  const allTypes = [...existing.map((c) => targetType(db, c, requestedType)), ...toBuild.map((b) => targetType(db, b.fields, requestedType))];
  if (species && species.substrate_mode === 'STERILIZED') {
    const unsterile = [...existing.filter((c, i) => allTypes[i] === 'SUBSTRATE' && !c.sterilized_at),
      ...toBuild.filter((b, i) => allTypes[existing.length + i] === 'SUBSTRATE')];
    if (unsterile.length) warnings.push({ code: 'NEEDS_STERILIZED', species: species.code });
  }
  const passage = (type) => (src.passage === null ? null : (type === 'WATER_STORAGE' ? src.passage : src.passage + 1));
  if (allTypes.some((tp) => passage(tp) !== null && passage(tp) >= settings.passageWarn)) {
    warnings.push({ code: 'PASSAGE_HIGH', passage: passage(allTypes.find((tp) => passage(tp) !== null)) });
  }
  if (warnings.length && !body.confirm) throw needConfirm(warnings);

  const ws = code(db, 'workspace', body.workspace, 'workspace');
  const method = code(db, 'method', body.method, 'method');
  return tx(db, () => {
    const created = createRows(db, toBuild);
    const targets = [...existing, ...created];
    const action = allTypes.includes('SUBSTRATE') ? 'INOC' : 'XFER';
    const links = [{
      container: src, role: 'SOURCE',
      patch: body.usedUp ? { state: 'USED_UP', retired_at: w.date, retired_reason: 'USED_UP', watch: 0 } : {},
    }];
    targets.forEach((t, i) => {
      const type = allTypes[i];
      links.push({
        container: t, role: 'TARGET',
        patch: {
          type, species_id: src.species_id, strain_id: src.strain_id, parent_container_id: src.id, is_fresh_clone: 0,
          passage: passage(type), passage_overridden: 0, state: 'INOCULATED', inoculated_at: w.date, coverage_pct: 0, watch: 0,
          ...(t.role === 'CONTROL' ? { role: 'WORKING' } : {}),
        },
      });
    });
    const eventId = recordEvent(db, {
      ...w, action, workspace: ws, method, amount: str(body.amount, 60), observation: str(body.observation, 4000, true),
    }, links);
    return { eventId, targets: targets.map((t) => t.code) };
  });
}

// POST /api/clone - tissue straight from a mushroom
function clone(db, body) {
  const w = when(body);
  let species = fk(db, 'species', body.species_id, 'species');
  let strain = fk(db, 'strain', body.strain_id, 'strain');
  if (strain && !species) species = speciesRow(db, strain.species_id);
  if (!species) throw bad('Pick the species');
  if (strain && strain.species_id !== species.id) throw bad('That strain belongs to another species');
  const warnings = [];
  const { existing, toBuild } = resolveTargets(db, body.targets, w.date, { freshClone: true }, warnings);
  if (warnings.length && !body.confirm) throw needConfirm(warnings);
  const ws = code(db, 'workspace', body.workspace, 'workspace');
  const method = code(db, 'method', body.method, 'method');
  const note = str(body.clone_source_note, 300);
  const requestedType = oneOf(body.targetType, TYPES, 'target type');
  return tx(db, () => {
    if (!strain && body.newStrain && str(body.newStrain.name, 80)) {
      strain = createLookup(db, 'strain', {
        species_id: species.id, name: body.newStrain.name, origin: body.newStrain.origin || 'STORE_CLONE',
        source_note: body.newStrain.source_note, acquired_at: body.newStrain.acquired_at || w.date,
      });
    }
    const created = createRows(db, toBuild);
    const targets = [...existing, ...created];
    const eventId = recordEvent(db, {
      ...w, action: 'CLONE', workspace: ws, method, observation: str(body.observation, 4000, true),
    }, targets.map((t) => ({
      container: t, role: 'TARGET',
      patch: {
        type: targetType(db, t, requestedType), species_id: species.id, strain_id: strain ? strain.id : null,
        parent_container_id: null, is_fresh_clone: 1, clone_source_note: note, passage: 1, passage_overridden: 0,
        state: 'INOCULATED', inoculated_at: w.date, coverage_pct: 0, watch: 0,
        ...(t.role === 'CONTROL' ? { role: 'WORKING' } : {}),
      },
    })));
    return { eventId, targets: targets.map((t) => t.code) };
  });
}

/* ================================================================ contamination */

function relatedContainers(db, codeStr) {
  const c = mustRow(db, codeStr);
  const pick = (rows) => rows.map(plain).filter((r) => r.id !== c.id).map((r) => ({
    code: r.code, state: r.state, type: r.type, species_code: r.species_code, retired: !!r.retired_at, watch: !!r.watch,
  }));
  const V = 'SELECT * FROM v_container';
  const out = {
    run: c.run_id ? pick(q(db, `${V} WHERE run_id = ? ORDER BY code`).all(c.run_id)) : [],
    parent: c.parent_container_id ? pick(q(db, `${V} WHERE id = ?`).all(c.parent_container_id)) : [],
    siblings: c.parent_container_id ? pick(q(db, `${V} WHERE parent_container_id = ? ORDER BY code`).all(c.parent_container_id)) : [],
    children: pick(q(db, `${V} WHERE parent_container_id = ? ORDER BY code`).all(c.id)),
    workspace: [],
    workspaceDay: null,
  };
  // the event that put culture into this container: same workspace, same day
  const origin = q(db, `SELECT e.occurred_date, e.workspace_code FROM event e JOIN event_container ec ON ec.event_id = e.id
                        JOIN workspace w ON w.code = e.workspace_code
                        WHERE ec.container_id = ? AND ec.role = 'TARGET' AND e.voided_at IS NULL AND w.opens_container = 1
                        ORDER BY e.id DESC LIMIT 1`).get(c.id);
  if (origin) {
    out.workspaceDay = { date: origin.occurred_date, workspace: origin.workspace_code };
    out.workspace = pick(q(db, `${V} WHERE id IN (
        SELECT ec.container_id FROM event e JOIN event_container ec ON ec.event_id = e.id
        WHERE e.occurred_date = ? AND e.workspace_code = ? AND e.voided_at IS NULL) ORDER BY code`).all(origin.occurred_date, origin.workspace_code));
  }
  return out;
}

// POST /api/contaminate  {code, contamination, observation, watch: [codes], watchObservation, discard, date, time}
function contaminate(db, body) {
  const c = mustRow(db, body.code);
  const w = when(body);
  const cc = code(db, 'contamination', body.contamination, 'contamination code') || 'UNKNOWN';
  if (cc === 'OK') throw bad('Pick what kind of contamination');
  const watchRows = (Array.isArray(body.watch) ? body.watch : []).slice(0, 100).map((x) => mustRow(db, x)).filter((r) => r.id !== c.id && !r.retired_at);
  return tx(db, () => {
    const eventId = recordEvent(db, { ...w, action: 'CHECK', contamination: cc, observation: str(body.observation, 4000, true) },
      [{ container: c, patch: { state: 'CONTAMINATED', watch: 0 } }]);
    let watchEventId = null;
    if (watchRows.length) {
      watchEventId = recordEvent(db, { ...w, action: 'CHECK', observation: str(body.watchObservation, 1000, true) },
        watchRows.map((r) => ({ container: r, patch: { watch: 1 } })));
    }
    let discardEventId = null;
    if (body.discard) {
      const fresh = mustRow(db, c.code);
      discardEventId = recordEvent(db, { ...w, action: 'DISCARD' },
        [{ container: fresh, patch: { retired_at: w.date, retired_reason: 'CONTAMINATED', location_code: 'BIN' } }]);
    }
    return { eventId, watchEventId, discardEventId };
  });
}

/* ================================================================ sterilization runs */

function eqMinutes(minutes, tempC, s) {
  if (minutes === null || minutes === undefined || tempC === null || tempC === undefined) return null;
  return Math.round(minutes * Math.pow(10, (tempC - s.sterRefTempC) / s.sterZ) * 10) / 10;
}

function runRow(db, codeStr) {
  const r = q(db, 'SELECT * FROM sterilization_run WHERE code = ? AND deleted_at IS NULL').get(String(codeStr || ''));
  if (!r) throw notFound(`No run ${cleanStr(String(codeStr || ''), 10)}`);
  return plain(r);
}

function deriveLoad(db, containerRows, s) {
  let best = null;
  for (const c of containerRows) {
    let load = null;
    if (c.recipe_id) load = (q(db, 'SELECT sterilization_load FROM recipe WHERE id = ?').get(c.recipe_id) || {}).sterilization_load;
    if (!load) load = { GRAIN: 'GRAIN', LIQUID_CULTURE: 'BROTH', AGAR: 'AGAR', SUBSTRATE: 'SUPP_SUBSTRATE' }[c.type] || null;
    if (load && (!best || (s.sterTargets[load] || 0) > (s.sterTargets[best] || 0))) best = load;
  }
  return best;
}

function runInput(db, body, s, current = {}) {
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  const out = {};
  if (has('date') || !current.run_date) out.run_date = date(body.date, 'date', current.run_date || localDate());
  if (has('time')) out.start_time = time(body.time, 'time');
  if (has('minutes')) out.minutes_at_pressure = num(body.minutes, 'minutes', { min: 0, max: 1000 });
  if (has('temp')) out.temp_c = num(body.temp, 'temperature', { min: 50, max: 150, def: s.sterDefaultTempC });
  if (has('water')) out.water_litres = num(body.water, 'water', { min: 0, max: 50 });
  if (has('cooling')) out.cooling = str(body.cooling, 100);
  if (has('loadType')) out.load_type = oneOf(body.loadType, LOADS, 'load type');
  if (has('notes')) out.notes = str(body.notes, 4000, true);
  return out;
}

// POST /api/runs  {code?, date, minutes, temp, water, cooling, loadType, notes,
//                  containers: [codes], newContainers: [{...spec, control}], control: code, complete: bool}
function createRun(db, body) {
  const s = getSettings(db);
  const f = runInput(db, { temp: s.sterDefaultTempC, ...body }, s);
  const runCode = body.code ? normCode(body.code) : nextRunCode(db);
  if (!/^R\d+$/.test(runCode)) throw bad('Run codes look like R05');
  if (q(db, 'SELECT 1 FROM sterilization_run WHERE code = ?').get(runCode)) throw bad(`Run ${runCode} already exists`);
  const existing = (Array.isArray(body.containers) ? body.containers : []).slice(0, 100).map((x) => mustRow(db, x));
  for (const c of existing) {
    if (c.species_id || c.retired_at || !TARGET_STATES.has(c.state)) throw bad(`${c.code} is not uninoculated media - it cannot go into a run`);
  }
  const groups = Array.isArray(body.newContainers) ? body.newContainers.slice(0, 20) : [];
  // one transaction for the run and (optionally) its completion
  return tx(db, () => {
    const res = createRunRows(db, body, s, f, runCode, existing, groups);
    if (body.complete) completeRun(db, runCode, { date: body.completeDate || f.run_date });
    return res;
  });
}

function createRunRows(db, body, s, f, runCode, existing, groups) {
  {
    const reserved = new Set();
    const created = [];
    let controlRow = null;
    for (const g of groups) {
      const built = buildNew(db, { ...g, state: 'PREPARED' }, f.run_date, reserved);
      const rows = createRows(db, built);
      created.push(...rows);
      if (g.control && rows.length) controlRow = rows[rows.length - 1];
    }
    if (body.control) controlRow = [...existing, ...created].find((c) => c.code === String(body.control).toUpperCase()) || controlRow;
    const all = [...existing, ...created];
    if (!all.length) throw bad('A run needs at least one container');
    if (!f.load_type) f.load_type = deriveLoad(db, all, s);
    if (!('cooling' in f)) f.cooling = null; // the column default is an old placeholder, not a value the user typed
    const keys = Object.keys(f);
    const r = q(db, `INSERT INTO sterilization_run (code, ${keys.join(', ')}, control_container_id) VALUES (?, ${keys.map(() => '?').join(', ')}, ?)`)
      .run(runCode, ...keys.map((k) => f[k]), controlRow ? controlRow.id : null);
    const runId = Number(r.lastInsertRowid);
    for (const c of all) {
      q(db, 'INSERT INTO run_container (run_id, container_id) VALUES (?, ?)').run(runId, c.id);
      updateContainer(db, c.id, { run_id: runId, ...(controlRow && c.id === controlRow.id ? { role: 'CONTROL' } : {}) });
    }
    if (created.length) {
      recordEvent(db, { date: f.run_date, time: f.start_time || null, action: 'PREP', runId },
        created.map((c) => ({ container: mustRow(db, c.code), role: 'SUBJECT', created: true })));
    }
    return { code: runCode };
  }
}

function editRun(db, codeStr, body) {
  const s = getSettings(db);
  const r = runRow(db, codeStr);
  const f = runInput(db, body, s, r);
  if (Object.prototype.hasOwnProperty.call(body, 'control')) {
    if (!body.control) f.control_container_id = null;
    else {
      const c = mustRow(db, body.control);
      if (!q(db, 'SELECT 1 FROM run_container WHERE run_id = ? AND container_id = ?').get(r.id, c.id)) throw bad(`${c.code} was not in ${r.code}`);
      f.control_container_id = c.id;
    }
  }
  if (Object.prototype.hasOwnProperty.call(body, 'result')) f.result = oneOf(body.result, RUN_RESULTS, 'result', r.result);
  const keys = Object.keys(f);
  if (!keys.length) return { code: r.code };
  tx(db, () => {
    q(db, `UPDATE sterilization_run SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => f[k]), r.id);
    if (f.control_container_id) updateContainer(db, f.control_container_id, { role: 'CONTROL' });
  });
  return { code: r.code };
}

// POST /api/runs/:code/complete  - off the cooker: contents start their clean check
function completeRun(db, codeStr, body) {
  const s = getSettings(db);
  const r = runRow(db, codeStr);
  if (r.result !== 'PLANNED') throw bad(`${r.code} is already ${r.result}`);
  const f = runInput(db, body, s, r);
  const done = date(body.date, 'date', r.run_date);
  const due = addDays(done, s.runCheckDays);
  return tx(db, () => {
    const upd = { ...f, result: 'PENDING', completed_at: done, check_due: due };
    delete upd.run_date;
    const keys = Object.keys(upd);
    q(db, `UPDATE sterilization_run SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => upd[k]), r.id);
    const contents = q(db, `SELECT c.* FROM container c JOIN run_container rc ON rc.container_id = c.id
                            WHERE rc.run_id = ? AND c.deleted_at IS NULL ORDER BY c.code`).all(r.id).map(plain);
    const links = contents.filter((c) => TARGET_STATES.has(c.state) && !c.species_id)
      .map((c) => ({ container: c, patch: { state: 'CHECK_PENDING', sterilized_at: done } }));
    if (links.length) recordEvent(db, { date: done, time: body.time === undefined ? null : time(body.time, 'time'), action: 'STER', runId: r.id }, links);
    const t = q(db, `INSERT INTO task (title, due_from, due_until, priority, run_id, source, rule_code)
                     VALUES (?, ?, ?, 'HIGH', ?, 'RULE', 'RUN_CHECK')`).run(r.code, due, due, r.id);
    for (const l of links) q(db, 'INSERT INTO task_container (task_id, container_id) VALUES (?, ?)').run(Number(t.lastInsertRowid), l.container.id);
    return { code: r.code, checkDue: due };
  });
}

// POST /api/runs/:code/verdict  {date, results: [{code, contamination}]}  (missing = OK)
function runVerdict(db, codeStr, body) {
  const r = runRow(db, codeStr);
  if (r.result !== 'PENDING') throw bad(`${r.code} is ${r.result}, not waiting for a verdict`);
  const w = when(body);
  const verdicts = new Map();
  for (const x of Array.isArray(body.results) ? body.results : []) {
    const cc = code(db, 'contamination', x && x.contamination, 'contamination code') || 'OK';
    verdicts.set(String(x && x.code || '').toUpperCase(), cc);
  }
  const contents = q(db, `SELECT c.* FROM container c JOIN run_container rc ON rc.container_id = c.id
                          WHERE rc.run_id = ? AND c.deleted_at IS NULL ORDER BY c.code`).all(r.id).map(plain);
  return tx(db, () => {
    const groups = new Map();
    for (const c of contents) {
      if (c.retired_at) continue;
      const cc = verdicts.get(c.code) || 'OK';
      if (cc === 'OK' && c.state !== 'CHECK_PENDING' && !verdicts.has(c.code)) continue;
      if (!groups.has(cc)) groups.set(cc, []);
      const patch = {};
      if (cc === 'OK') { if (c.state === 'CHECK_PENDING') patch.state = 'CLEAN'; patch.watch = 0; } else patch.state = 'CONTAMINATED';
      groups.get(cc).push({ container: c, patch });
    }
    for (const [cc, links] of groups) {
      recordEvent(db, { ...w, action: 'CHECK', contamination: cc, runId: r.id, observation: str(body.observation, 2000, true) }, links);
    }
    const failed = [...groups.keys()].some((k) => k !== 'OK');
    q(db, `UPDATE sterilization_run SET result = ?, verdict_at = ?, clean_until = ? WHERE id = ?`)
      .run(failed ? 'FAILED' : 'CLEAN', w.date, failed ? null : w.date, r.id);
    q(db, `UPDATE task SET status = 'DONE', done_at = ? WHERE run_id = ? AND rule_code = 'RUN_CHECK' AND status = 'PLANNED'`).run(w.date, r.id);
    return { code: r.code, result: failed ? 'FAILED' : 'CLEAN' };
  });
}

function runSummary(r, s) {
  const eq = eqMinutes(r.minutes_at_pressure, r.temp_c, s);
  const target = r.load_type ? s.sterTargets[r.load_type] || 0 : null;
  return { ...plain(r), equivalent_minutes_121c: eq, target_minutes: target, below_target: eq !== null && target ? eq < target : false };
}

function listRuns(db) {
  const s = getSettings(db);
  return q(db, `SELECT r.*, (SELECT COUNT(*) FROM run_container rc WHERE rc.run_id = r.id) AS container_count,
                       cc.code AS control_code, cc.state AS control_state
                FROM sterilization_run r LEFT JOIN container cc ON cc.id = r.control_container_id
                WHERE r.deleted_at IS NULL ORDER BY r.run_date DESC, r.id DESC`).all().map((r) => runSummary(r, s));
}

function getRun(db, codeStr) {
  const s = getSettings(db);
  const r = runRow(db, codeStr);
  const contents = q(db, `SELECT v.*, EXISTS (SELECT 1 FROM run_container rc WHERE rc.run_id = ? AND rc.container_id = v.id) AS in_load
                          FROM v_container v
                          WHERE v.id IN (SELECT container_id FROM run_container WHERE run_id = ?) OR v.run_id = ?
                          ORDER BY v.code`).all(r.id, r.id, r.id).map(plain);
  let control = null;
  if (r.control_container_id) {
    const c = contents.find((x) => x.id === r.control_container_id) || plain(q(db, 'SELECT * FROM v_container WHERE id = ?').get(r.control_container_id));
    if (c) {
      const last = q(db, `SELECT e.contamination_code, e.occurred_date FROM event e JOIN event_container ec ON ec.event_id = e.id
                          WHERE ec.container_id = ? AND e.contamination_code IS NOT NULL AND e.voided_at IS NULL
                          ORDER BY e.id DESC LIMIT 1`).get(c.id);
      control = { code: c.code, state: c.state, last_contamination: last ? last.contamination_code : null, last_seen: last ? last.occurred_date : null };
    }
  }
  const tasks = q(db, 'SELECT * FROM task WHERE run_id = ? ORDER BY id').all(r.id).map(plain);
  return { run: runSummary(r, s), contents, control, tasks };
}

/* ================================================================ tasks */

function updateTask(db, id, body) {
  const t = q(db, 'SELECT * FROM task WHERE id = ?').get(Number(id));
  if (!t) throw notFound('No such task');
  if (t.status !== 'PLANNED') throw bad(`Task is already ${t.status}`);
  const status = oneOf(body.status, ['DONE', 'SKIPPED', 'MOVED'], 'status');
  if (!status) throw bad('status is required');
  const today = localDate();
  return tx(db, () => {
    if (status === 'MOVED') {
      const from = date(body.dueFrom, 'from');
      const until = date(body.dueUntil, 'until', from);
      if (!from || until < from) throw bad('Give the new window');
      const n = q(db, `INSERT INTO task (title, detail, due_from, due_until, priority, run_id, source, rule_code)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(t.title, t.detail, from, until, t.priority, t.run_id, t.source, t.rule_code);
      const nid = Number(n.lastInsertRowid);
      q(db, 'INSERT INTO task_container (task_id, container_id) SELECT ?, container_id FROM task_container WHERE task_id = ?').run(nid, t.id);
      q(db, "UPDATE task SET status = 'MOVED', moved_to_task_id = ?, done_at = ? WHERE id = ?").run(nid, today, t.id);
      return { id: nid };
    }
    q(db, 'UPDATE task SET status = ?, done_at = ? WHERE id = ?').run(status, today, t.id);
    return { id: t.id };
  });
}

/* ================================================================ labels */

function templates(db) {
  const out = {};
  for (const r of q(db, 'SELECT * FROM label_template').all()) out[r.kind] = plain(r);
  return out;
}

function putTemplate(db, kind, body) {
  oneOf(kind, TEMPLATE_KINDS, 'template');
  const line1 = str(body.line1, 120);
  if (!line1) throw bad('Line 1 cannot be empty');
  tx(db, () => q(db, `UPDATE label_template SET line1 = ?, line2 = ?, line3 = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE kind = ?`)
    .run(line1, str(body.line2, 120), str(body.line3, 120), kind));
  return templates(db)[kind];
}

function labelKind(c) {
  if (c.role === 'CONTROL' && !c.species_id) return 'CONTROL';
  if (!c.species_id) return 'MEDIA';
  if (c.type === 'WATER_STORAGE') return 'WATER';
  if (c.type === 'SUBSTRATE') return 'SUBSTRATE';
  if (c.type === 'GRAIN') return 'GRAIN';
  if (c.is_fresh_clone) return 'CLONE';
  if (c.parent_code) return 'TRANSFER';
  return 'DEFAULT';
}

function labelVars(c, kind, s) {
  const mediaDate = c.sterilized_at || c.prepared_at || (c.created_at || '').slice(0, 10);
  return {
    code: c.code,
    sp: c.species_code || '',
    strain: c.strain_name || '',
    p: c.passage === null || c.passage === undefined ? '' : String(c.passage),
    parent: c.parent_code || '',
    recipe: c.recipe_label || c.recipe_name || '',
    run: c.run_code || '',
    date: kind === 'MEDIA' || kind === 'CONTROL' ? mediaDate : (c.inoculated_at || mediaDate),
    inoc: c.inoculated_at || '',
    ster: c.sterilized_at || '',
    prep: c.prepared_at || '',
    stored: c.stored_at || '',
    check: c.inoculated_at ? addMonths(c.inoculated_at, s.waterCheckMonths) : '',
    until: c.sterilized_at ? addDays(c.sterilized_at, s.runCheckDays) : '',
    extra: c.label_extra || '',
    role: c.role || '',
  };
}

const DATE_VARS = new Set(['date', 'inoc', 'ster', 'prep', 'stored', 'check', 'until']);

// segments are joined by " · "; a segment with an empty placeholder disappears
function renderLine(tpl, vars) {
  if (!tpl) return '';
  return tpl.split(/\s*·\s*/).map((seg) => {
    let empty = false;
    const out = seg.replace(/\{([a-z]+)(?::([a-z]+))?\}/g, (m, k, fmt) => {
      if (!(k in vars)) return m;
      let v = vars[k];
      if (v && DATE_VARS.has(k)) v = fmtLabelDate(v, fmt === 'short');
      if (!v) empty = true;
      return v;
    });
    return empty ? '' : out.trim();
  }).filter(Boolean).join(' · ');
}

function renderLabel(c, tpls, s) {
  const kind = labelKind(c);
  const t = tpls[kind] || tpls.DEFAULT;
  const vars = labelVars(c, kind, s);
  const lines = [t.line1, t.line2, t.line3].map((l) => renderLine(l, vars)).filter((l, i) => l || i === 0);
  if (c.state === 'STORED' && s.fridgeMarker) {
    const marker = renderLine(s.fridgeMarker, vars);
    if (marker) {
      if (lines.length < 2) lines.push(marker);
      else lines[lines.length - 1] = [lines[lines.length - 1], marker].filter(Boolean).join(' · ');
    }
  }
  return { kind, templateId: t.id, lines, text: lines.join('\n') };
}

function lastPrints(db) {
  const m = new Map();
  for (const r of q(db, `SELECT lp.container_id, lp.rendered_text, lp.label_version, lp.printed_at FROM label_print lp
                         WHERE lp.label_version = (SELECT MAX(x.label_version) FROM label_print x WHERE x.container_id = lp.container_id)`).all()) {
    m.set(r.container_id, plain(r));
  }
  return m;
}

const needsLabel = (c) => !c.retired_at && !TERMINAL.has(c.state);

function qrPayload(base, c) { return `${base}/c/${encodeURIComponent(c.code)}`; }

function qrBase(s, origin) {
  if (s.publicUrl) return s.publicUrl;
  if (typeof origin === 'string' && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) return origin;
  return '';
}

function labelQueue(db) {
  const s = getSettings(db);
  const tpls = templates(db);
  const prints = lastPrints(db);
  return q(db, 'SELECT * FROM v_container WHERE retired_at IS NULL ORDER BY code').all().map(plain).filter(needsLabel)
    .map((c) => ({ c, l: renderLabel(c, tpls, s), p: prints.get(c.id) }))
    .filter((x) => !x.p || x.p.rendered_text !== x.l.text)
    .map((x) => ({ code: x.c.code, type: x.c.type, species_code: x.c.species_code, state: x.c.state, role: x.c.role, watch: x.c.watch, lines: x.l.lines, kind: x.l.kind,
      printed_version: x.p ? x.p.label_version : null, printed_text: x.p ? x.p.rendered_text : null }));
}

function renderLabels(db, codes) {
  const s = getSettings(db);
  const tpls = templates(db);
  return (Array.isArray(codes) ? codes : []).slice(0, 300).map((cc) => {
    const c = viewByCode(db, cc);
    if (!c) throw notFound(`No container ${cleanStr(String(cc), 16)}`);
    const l = renderLabel(c, tpls, s);
    return { code: c.code, type: c.type, state: c.state, role: c.role, watch: c.watch, species_code: c.species_code, lines: l.lines, kind: l.kind };
  });
}

// POST /api/labels/printed  {codes, positions, markedOnly, origin}
function recordPrints(db, body) {
  const s = getSettings(db);
  const tpls = templates(db);
  const base = qrBase(s, body.origin);
  const codes = (Array.isArray(body.codes) ? body.codes : []).slice(0, 300);
  if (!codes.length) throw bad('No labels to record');
  const positions = Array.isArray(body.positions) ? body.positions : [];
  const batch = randomId(9);
  const w = when(body);
  return tx(db, () => {
    const rows = [];
    codes.forEach((cc, i) => {
      const c = viewByCode(db, cc);
      if (!c) throw notFound(`No container ${cleanStr(String(cc), 16)}`);
      const l = renderLabel(c, tpls, s);
      const v = (q(db, 'SELECT MAX(label_version) v FROM label_print WHERE container_id = ?').get(c.id).v || 0) + 1;
      q(db, `INSERT INTO label_print (container_id, template_id, rendered_text, qr_payload, label_version, sheet_position, batch_id, marked_only)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(c.id, l.templateId, l.text, qrPayload(base, c), v,
        Number.isInteger(positions[i]) ? positions[i] : null, batch, body.markedOnly ? 1 : 0);
      rows.push(mustRow(db, c.code));
    });
    recordEvent(db, { ...w, action: 'LABEL', observation: null }, rows.map((c) => ({ container: c })));
    return { batch, count: rows.length };
  });
}

/* ================================================================ alerts, lists, today */

function containerAlerts(c, today, s) {
  const out = [];
  if (c.retired_at) return out;
  if (ROUND_STATES.has(c.state) && c.type !== 'WATER_STORAGE') {
    const d = c.last_check_date ? daysBetween(c.last_check_date, today) : null;
    if (d === null || d > s.uncheckedDays) out.push({ code: 'UNCHECKED', days: d });
  }
  if (c.passage !== null && c.passage >= s.passageWarn && !TERMINAL.has(c.state)) out.push({ code: 'PASSAGE', passage: c.passage });
  if (c.state === 'STORED' && c.species_id) {
    const base = c.inoculated_at || c.stored_at;
    if (base) {
      const due = addDays(base, s.fridgeRefreshDays);
      if (daysBetween(today, due) <= s.fridgeWarnAheadDays) out.push({ code: 'FRIDGE_REFRESH', due });
    }
  }
  if (c.type === 'WATER_STORAGE' && c.inoculated_at && !TERMINAL.has(c.state)) {
    const due = addMonths(c.inoculated_at, s.waterCheckMonths);
    if (due <= today) out.push({ code: 'WATER_TEST', due });
  }
  if (c.type === 'GRAIN' && c.state === 'COLONIZED' && c.colonized_at) {
    const d = daysBetween(c.colonized_at, today);
    if (d > s.grainUnusedDays) out.push({ code: 'GRAIN_UNUSED', days: d });
  }
  if (c.state === 'CONTAMINATED') out.push({ code: 'NOT_DISCARDED' });
  return out;
}

function enrich(c, ctx) {
  const alerts = containerAlerts(c, ctx.today, ctx.s);
  const label = needsLabel(c) ? renderLabel(c, ctx.tpls, ctx.s) : null;
  const p = ctx.prints.get(c.id);
  const daysSince = c.last_check_date ? daysBetween(c.last_check_date, ctx.today) : null;
  const attention = (c.state === 'CONTAMINATED' ? 1000 : 0) + (c.watch ? 500 : 0)
    + alerts.filter((a) => a.code !== 'UNCHECKED').length * 100 + (ROUND_STATES.has(c.state) ? (daysSince === null ? 90 : daysSince) : 0);
  return {
    ...c,
    days_since_check: daysSince,
    age_days: c.inoculated_at ? daysBetween(c.inoculated_at, ctx.today) : null,
    alerts,
    label_outdated: label ? (!p || p.rendered_text !== label.text) : false,
    attention,
  };
}

function ctxFor(db) {
  return { today: localDate(), s: getSettings(db), tpls: templates(db), prints: lastPrints(db) };
}

function listContainers(db, scope = 'alive') {
  const ctx = ctxFor(db);
  const where = scope === 'all' ? '' : scope === 'retired' ? 'WHERE retired_at IS NOT NULL' : 'WHERE retired_at IS NULL';
  return q(db, `SELECT * FROM v_container ${where} ORDER BY code`).all().map((r) => enrich(plain(r), ctx))
    .sort((a, b) => b.attention - a.attention || a.code.localeCompare(b.code, 'en', { numeric: true }));
}

function todayView(db) {
  const ctx = ctxFor(db);
  const alive = q(db, 'SELECT * FROM v_container WHERE retired_at IS NULL').all().map((r) => enrich(plain(r), ctx));
  const round = alive.filter((c) => ROUND_STATES.has(c.state) && c.type !== 'WATER_STORAGE')
    .sort((a, b) => (a.last_check_at || '').localeCompare(b.last_check_at || '') || a.code.localeCompare(b.code, 'en', { numeric: true }));
  const alerts = [];
  for (const c of alive) for (const a of c.alerts) if (a.code !== 'UNCHECKED') alerts.push({ ...a, container: c.code, species_code: c.species_code, state: c.state });
  const tasks = q(db, `SELECT t.*, r.code AS run_code FROM task t LEFT JOIN sterilization_run r ON r.id = t.run_id
                       WHERE t.status = 'PLANNED' AND t.due_from <= ? ORDER BY t.due_until, t.id`).all(addDays(ctx.today, 1))
    .map((t) => ({ ...plain(t), overdue: t.due_until < ctx.today, due_now: t.due_from <= ctx.today }));
  const runs = q(db, `SELECT * FROM sterilization_run WHERE result = 'PENDING' AND deleted_at IS NULL ORDER BY check_due`).all()
    .map((r) => ({ code: r.code, check_due: r.check_due, overdue: r.check_due ? r.check_due < ctx.today : false, due: r.check_due ? r.check_due <= ctx.today : false }));
  const counts = {};
  for (const c of alive) counts[c.state] = (counts[c.state] || 0) + 1;
  return {
    today: ctx.today,
    tasks, runs, alerts, counts,
    round: round.map((c) => ({
      code: c.code, type: c.type, species_code: c.species_code, passage: c.passage, state: c.state, watch: c.watch,
      role: c.role, coverage_pct: c.coverage_pct, last_check_at: c.last_check_at, days_since_check: c.days_since_check,
      unchecked: c.alerts.some((a) => a.code === 'UNCHECKED'), location_code: c.location_code, label_outdated: c.label_outdated,
    })),
    unchecked: round.filter((c) => c.alerts.some((a) => a.code === 'UNCHECKED')).length,
    labelQueue: alive.filter((c) => c.label_outdated).length,
  };
}

function predicted(db, c) {
  if (!c.species_id || !c.inoculated_at || !['INOCULATED', 'COLONIZING'].includes(c.state)) return null;
  const stage = STAGE_FOR_TYPE[c.type];
  if (!stage) return null;
  const r = q(db, 'SELECT * FROM species_stage WHERE species_id = ? AND stage = ?').get(c.species_id, stage);
  if (!r) return null;
  return { stage, from: addDays(c.inoculated_at, r.days_min), to: addDays(c.inoculated_at, r.days_max) };
}

function containerDetail(db, codeStr) {
  const v = viewByCode(db, codeStr);
  if (!v) {
    const voided = q(db, 'SELECT code, deleted_at, delete_reason FROM container WHERE code = ?').get(String(codeStr || ''));
    if (voided) throw new DomainError(410, `${voided.code} was voided: ${voided.delete_reason || ''}`, 'voided');
    throw notFound(`No container ${cleanStr(String(codeStr || ''), 16)}`);
  }
  const ctx = ctxFor(db);
  const c = enrich(v, ctx);
  const events = q(db, `SELECT e.* FROM event e JOIN event_container ec ON ec.event_id = e.id WHERE ec.container_id = ?
                        ORDER BY e.occurred_date DESC, COALESCE(e.occurred_time, '') DESC, e.id DESC`).all(c.id).map(plain);
  const ids = events.map((e) => e.id);
  const links = new Map();
  const photosByEvent = new Map();
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    for (const l of db.prepare(`SELECT ec.*, c.code FROM event_container ec JOIN container c ON c.id = ec.container_id WHERE ec.event_id IN (${ph})`).all(...ids)) {
      if (!links.has(l.event_id)) links.set(l.event_id, []);
      links.get(l.event_id).push(plain(l));
    }
    for (const p of db.prepare(`SELECT * FROM photo WHERE event_id IN (${ph}) AND voided_at IS NULL ORDER BY id`).all(...ids)) {
      if (!photosByEvent.has(p.event_id)) photosByEvent.set(p.event_id, []);
      photosByEvent.get(p.event_id).push(photoOut(p));
    }
  }
  const tpls = ctx.tpls;
  const label = needsLabel(c) ? renderLabel(c, tpls, ctx.s) : null;
  return {
    container: c,
    species: speciesRow(db, c.species_id),
    parent: c.parent_container_id ? plain(q(db, 'SELECT code, state, type, species_code, passage, retired_at FROM v_container WHERE id = ?').get(c.parent_container_id)) : null,
    children: q(db, 'SELECT code, state, type, species_code, passage, retired_at FROM v_container WHERE parent_container_id = ? ORDER BY code').all(c.id).map(plain),
    events: events.map((e) => ({ ...e, links: links.get(e.id) || [], photos: photosByEvent.get(e.id) || [] })),
    photos: q(db, 'SELECT * FROM photo WHERE container_id = ? AND voided_at IS NULL ORDER BY taken_date, COALESCE(taken_time, \'\'), id').all(c.id).map(photoOut),
    run: c.run_id ? runSummary(q(db, 'SELECT * FROM sterilization_run WHERE id = ?').get(c.run_id), ctx.s) : null,
    actuals: q(db, 'SELECT * FROM container_recipe_actual WHERE container_id = ? ORDER BY sort_order, id').all(c.id).map(plain),
    label: label ? { ...label, outdated: c.label_outdated } : null,
    prints: q(db, 'SELECT label_version, printed_at, rendered_text, marked_only, sheet_position FROM label_print WHERE container_id = ? ORDER BY label_version DESC').all(c.id).map(plain),
    predicted: predicted(db, c),
    derivedPassage: derivedPassage(db, c),
  };
}

function photoOut(p) {
  return { id: p.id, uid: p.uid, event_id: p.event_id, container_id: p.container_id, taken_date: p.taken_date, taken_time: p.taken_time,
    caption: p.caption, width: p.width, height: p.height };
}

// family tree from the root ancestor
function lineage(db, codeStr) {
  const start = mustRow(db, codeStr);
  const all = q(db, 'SELECT id, code, type, state, species_code, passage, parent_container_id, retired_at, is_fresh_clone, role FROM v_container').all().map(plain);
  const byId = new Map(all.map((c) => [c.id, c]));
  let root = byId.get(start.id);
  const seen = new Set();
  while (root && root.parent_container_id && byId.has(root.parent_container_id) && !seen.has(root.id)) {
    seen.add(root.id);
    root = byId.get(root.parent_container_id);
  }
  const kids = new Map();
  for (const c of all) {
    if (!c.parent_container_id) continue;
    if (!kids.has(c.parent_container_id)) kids.set(c.parent_container_id, []);
    kids.get(c.parent_container_id).push(c);
  }
  const build = (c, depth) => ({
    code: c.code, type: c.type, state: c.state, species_code: c.species_code, passage: c.passage, retired: !!c.retired_at,
    role: c.role, fresh: !!c.is_fresh_clone,
    children: depth > 40 ? [] : (kids.get(c.id) || []).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })).map((k) => build(k, depth + 1)),
  });
  return { focus: start.code, root: build(root, 0) };
}

/* ================================================================ photos */

function addPhoto(db, { containerCode, eventId, uid, filePath, thumbPath, width, height, bytes, date: d, time: tm, caption }) {
  const c = mustRow(db, containerCode);
  return tx(db, () => {
    let evId = eventId ? Number(eventId) : null;
    if (evId) {
      const link = q(db, 'SELECT 1 FROM event_container WHERE event_id = ? AND container_id = ?').get(evId, c.id);
      if (!link) throw bad('That event is not on this container');
    } else {
      evId = recordEvent(db, { date: d, time: tm, action: 'PHOTO', source: 'QUICK', observation: caption || null }, [{ container: c }]);
    }
    const r = q(db, `INSERT INTO photo (uid, file_path, thumb_path, taken_date, taken_time, container_id, event_id, caption, width, height, bytes)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(uid, filePath, thumbPath, d, tm, c.id, evId, caption || null, width, height, bytes);
    return { id: Number(r.lastInsertRowid), uid, eventId: evId };
  });
}

function photoByUid(db, uid) {
  return plain(q(db, 'SELECT * FROM photo WHERE uid = ? AND voided_at IS NULL').get(uid));
}

function voidPhoto(db, uid) {
  const p = photoByUid(db, uid);
  if (!p) throw notFound('No such photo');
  tx(db, () => q(db, "UPDATE photo SET voided_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").run(p.id));
  return { ok: true };
}

/* ================================================================ lookups (settings screens) */

const F = {
  str: (max) => ({ t: 'str', max }), text: { t: 'text' }, num: (min, max) => ({ t: 'num', min, max }),
  int: (min, max) => ({ t: 'int', min, max }), bool: { t: 'bool' }, date: { t: 'date' },
  enumOf: (list) => ({ t: 'enum', list }), code: { t: 'code' }, prefix: { t: 'prefix' }, fk: (table) => ({ t: 'fk', table }),
};
const LOOKUPS = {
  species: { key: 'id', required: ['code', 'latin_name', 'substrate_mode'], fields: {
    code: F.code, latin_name: F.str(80), name_hr: F.str(80), name_en: F.str(80), substrate_mode: F.enumOf(['PASTEURIZED', 'STERILIZED']),
    colonization_temp_min: F.num(-10, 50), colonization_temp_max: F.num(-10, 50), fruiting_temp_min: F.num(-10, 50), fruiting_temp_max: F.num(-10, 50),
    fruiting_rh_min: F.num(0, 100), fruiting_rh_max: F.num(0, 100), grain_shake_pct: F.int(0, 100), typical_flushes: F.int(0, 20),
    notes: F.text, active: F.bool } },
  strain: { key: 'id', required: ['species_id', 'name', 'origin'], fields: {
    species_id: F.fk('species'), name: F.str(80), origin: F.enumOf(ORIGINS), acquired_at: F.date, source_note: F.str(300), active: F.bool } },
  vessel_type: { key: 'id', required: ['name'], fields: {
    name: F.str(80), nominal_volume_ml: F.num(0, 100000), material: F.str(30), autoclavable: F.bool, code_prefix: F.prefix, notes: F.text, active: F.bool } },
  lid_type: { key: 'id', required: ['name'], fields: {
    name: F.str(80), has_port: F.bool, has_filter: F.bool, autoclavable: F.bool, notes: F.text, active: F.bool } },
  recipe: { key: 'id', required: ['name', 'base_amount', 'base_unit'], fields: {
    name: F.str(80), label_name: F.str(30), produces_type: F.enumOf(TYPES.filter((x) => x !== 'MEDIA')), sterilization_load: F.enumOf(LOADS),
    base_amount: F.num(0, 1e6), base_unit: F.str(10), base_name: F.str(40), default_sterilization_minutes: F.int(0, 1000), notes: F.text, active: F.bool } },
  location: { key: 'code', required: ['code', 'label_hr', 'label_en'], fields: {
    code: F.code, label_hr: F.str(40), label_en: F.str(40), is_fridge: F.bool, is_gone: F.bool, sort_order: F.int(0, 9999), active: F.bool } },
  workspace: { key: 'code', required: ['code', 'label_hr', 'label_en'], fields: {
    code: F.code, label_hr: F.str(40), label_en: F.str(40), opens_container: F.bool, sort_order: F.int(0, 9999), active: F.bool } },
  method: { key: 'code', required: ['code', 'label_hr', 'label_en'], fields: {
    code: F.code, label_hr: F.str(40), label_en: F.str(40), sort_order: F.int(0, 9999), active: F.bool } },
  contamination: { key: 'code', required: ['code', 'label_hr', 'label_en'], fields: {
    code: F.code, label_hr: F.str(40), label_en: F.str(40), description_hr: F.str(200), description_en: F.str(200),
    is_contamination: F.bool, sort_order: F.int(0, 9999), active: F.bool } },
  action: { key: 'code', required: ['code', 'label_hr', 'label_en'], fields: {
    code: F.code, label_hr: F.str(40), label_en: F.str(40), counts_as_check: F.bool, sort_order: F.int(0, 9999), active: F.bool } },
};

function parseField(db, name, spec, v) {
  switch (spec.t) {
    case 'str': return str(v, spec.max);
    case 'text': return str(v, 4000, true);
    case 'num': return num(v, name, { min: spec.min, max: spec.max });
    case 'int': return num(v, name, { min: spec.min, max: spec.max, int: true });
    case 'bool': return flag(v);
    case 'date': return date(v, name);
    case 'enum': return oneOf(v, spec.list, name);
    case 'code': {
      const s = cleanStr(v, 12).toUpperCase();
      if (!/^[A-Z][A-Z0-9_]{0,11}$/.test(s)) throw bad(`${name}: letters, digits, _`);
      return s;
    }
    case 'prefix': {
      if (v === null || v === undefined || v === '') return null;
      const s = cleanStr(v, 3).toUpperCase();
      if (!/^[A-Z]{1,3}$/.test(s)) throw bad(`${name}: 1-3 letters`);
      return s;
    }
    case 'fk': { const r = fk(db, spec.table, v, name); return r ? r.id : null; }
    default: throw bad('bad field');
  }
}

function lookupFields(db, name, body, creating) {
  const L = LOOKUPS[name];
  if (!L) throw notFound('No such list');
  const out = {};
  for (const [k, spec] of Object.entries(L.fields)) {
    if (!Object.prototype.hasOwnProperty.call(body, k)) continue;
    if (!creating && k === L.key) continue;
    out[k] = parseField(db, k, spec, body[k]);
  }
  if (creating) {
    for (const k of L.required) if (out[k] === null || out[k] === undefined || out[k] === '') throw bad(`${k} is required`);
  } else {
    for (const k of L.required) if (k in out && (out[k] === null || out[k] === '')) throw bad(`${k} is required`);
  }
  return out;
}

const LOOKUP_TABLES = { species: 'species', strain: 'strain', vessel_type: 'vessel_type', lid_type: 'lid_type', recipe: 'recipe',
  location: 'location', workspace: 'workspace', method: 'method', contamination: 'contamination', action: 'action' };

function writeChildren(db, name, id, body) {
  if (name === 'species' && body.stages && typeof body.stages === 'object') {
    db.prepare('DELETE FROM species_stage WHERE species_id = ?').run(id);
    for (const [stage, range] of Object.entries(body.stages)) {
      oneOf(stage, STAGES, 'stage');
      if (!Array.isArray(range) || range[0] === '' || range[0] === null || range[0] === undefined) continue;
      const a = num(range[0], stage, { min: 0, max: 1000, int: true });
      const b = num(range[1], stage, { min: 0, max: 1000, int: true, def: a });
      if (b < a) throw bad(`${stage}: min > max`);
      db.prepare('INSERT INTO species_stage (species_id, stage, days_min, days_max) VALUES (?, ?, ?, ?)').run(id, stage, a, b);
    }
  }
  if (name === 'recipe' && Array.isArray(body.ingredients)) {
    const recipe = q(db, 'SELECT * FROM recipe WHERE id = ?').get(id);
    db.prepare('DELETE FROM recipe_ingredient WHERE recipe_id = ?').run(id);
    body.ingredients.slice(0, 40).forEach((ing, i) => {
      const n = str(ing && ing.name, 60);
      if (!n) return;
      const amount = num(ing.amount, n, { min: 0, max: 1e6 });
      if (amount === null) throw bad(`${n}: amount is required`);
      const unit = str(ing.unit, 10) || 'g';
      const pct = num(ing.percent_of_base, `${n} %`, { min: 0, max: 10000 })
        ?? (recipe.base_amount ? Math.round((amount / recipe.base_amount) * 10000) / 100 : null);
      db.prepare('INSERT INTO recipe_ingredient (recipe_id, sort_order, name, amount, unit, percent_of_base, notes) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, i, n, amount, unit, pct, str(ing.notes, 200));
    });
  }
}

function createLookup(db, name, body) {
  const L = LOOKUPS[name];
  const f = lookupFields(db, name, body, true);
  const table = LOOKUP_TABLES[name];
  return tx(db, () => {
    if (L.key === 'code' && q(db, `SELECT 1 FROM ${table} WHERE code = ?`).get(f.code)) throw bad(`${f.code} already exists`);
    const keys = Object.keys(f);
    let r;
    try {
      r = db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => f[k]));
    } catch (err) {
      if (/UNIQUE/.test(err.message)) throw bad('That name or code already exists');
      throw err;
    }
    const key = L.key === 'code' ? f.code : Number(r.lastInsertRowid);
    if (L.key === 'id') writeChildren(db, name, key, body);
    return plain(db.prepare(`SELECT * FROM ${table} WHERE ${L.key} = ?`).get(key));
  });
}

function updateLookup(db, name, key, body) {
  const L = LOOKUPS[name];
  if (!L) throw notFound('No such list');
  const table = LOOKUP_TABLES[name];
  const k = L.key === 'id' ? Number(key) : String(key);
  const cur = db.prepare(`SELECT * FROM ${table} WHERE ${L.key} = ?`).get(k);
  if (!cur) throw notFound('No such entry');
  const f = lookupFields(db, name, body, false);
  return tx(db, () => {
    const keys = Object.keys(f);
    if (keys.length) {
      try {
        db.prepare(`UPDATE ${table} SET ${keys.map((x) => `${x} = ?`).join(', ')} WHERE ${L.key} = ?`).run(...keys.map((x) => f[x]), k);
      } catch (err) {
        if (/UNIQUE/.test(err.message)) throw bad('That name or code already exists');
        throw err;
      }
    }
    if (L.key === 'id') writeChildren(db, name, k, body);
    return plain(db.prepare(`SELECT * FROM ${table} WHERE ${L.key} = ?`).get(k));
  });
}

function lookups(db) {
  const all = (sql) => q(db, sql).all().map(plain);
  const species = all('SELECT * FROM species ORDER BY code');
  const stages = all('SELECT * FROM species_stage');
  for (const s of species) {
    s.stages = {};
    for (const st of stages.filter((x) => x.species_id === s.id)) s.stages[st.stage] = [st.days_min, st.days_max];
  }
  const recipes = all('SELECT * FROM recipe ORDER BY name');
  const ings = all('SELECT * FROM recipe_ingredient ORDER BY recipe_id, sort_order, id');
  for (const r of recipes) r.ingredients = ings.filter((i) => i.recipe_id === r.id);
  return {
    species, recipes,
    strains: all('SELECT * FROM strain ORDER BY species_id, name'),
    vessels: all('SELECT * FROM vessel_type ORDER BY name'),
    lids: all('SELECT * FROM lid_type ORDER BY name'),
    locations: all('SELECT * FROM location ORDER BY sort_order, code'),
    workspaces: all('SELECT * FROM workspace ORDER BY sort_order, code'),
    methods: all('SELECT * FROM method ORDER BY sort_order, code'),
    contamination: all('SELECT * FROM contamination ORDER BY sort_order, code'),
    actions: all('SELECT * FROM action ORDER BY sort_order, code'),
  };
}

function bootstrap(db) {
  return {
    ...lookups(db),
    templates: templates(db),
    settings: getSettings(db),
    defaults: DEFAULT_SETTINGS,
    codes: suggestCodes(db),
    specs: LOOKUPS,
    today: localDate(),
    enums: { TYPES, STATES, ROLES, RETIRE_REASONS, LOADS, ORIGINS, RUN_RESULTS, TEMPLATE_KINDS, STAGES,
      TERMINAL: [...TERMINAL], ROUND_STATES: [...ROUND_STATES], TARGET_STATES: [...TARGET_STATES], TYPE_PREFIX },
  };
}

/* ================================================================ export */

const EXPORT_TABLES = ['species', 'species_stage', 'strain', 'vessel_type', 'lid_type', 'location', 'workspace', 'method',
  'contamination', 'action', 'recipe', 'recipe_ingredient', 'sterilization_run', 'container', 'container_recipe_actual',
  'run_container', 'event', 'event_container', 'photo', 'task', 'task_container', 'harvest', 'label_template', 'label_print',
  'setting', 'audit_log', 'schema_migrations'];

function exportTable(db, table) {
  if (!EXPORT_TABLES.includes(table)) throw notFound('No such table');
  return db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map(plain);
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
  DomainError, DEFAULT_SETTINGS, TYPES, STATES, ROLES, TERMINAL, ROUND_STATES, EXPORT_TABLES,
  getSettings, putSettings, localDate, localTime, addDays, addMonths, daysBetween, isDate, fmtLabelDate,
  nextCode, nextRunCode, prefixFor, suggestCodes, normCode,
  rowByCode, mustRow, viewByCode, recordEvent, withSource, createContainers, editContainer, voidContainer,
  quickLog, addEvent, editEvent, voidEvent, transfer, clone, relatedContainers, contaminate,
  eqMinutes, createRun, editRun, completeRun, runVerdict, listRuns, getRun, updateTask,
  templates, putTemplate, renderLine, renderLabel, labelQueue, renderLabels, recordPrints, qrBase,
  containerAlerts, listContainers, todayView, containerDetail, lineage,
  addPhoto, photoByUid, voidPhoto,
  createLookup, updateLookup, lookups, bootstrap, exportTable, toCsv, LOOKUPS,
};
