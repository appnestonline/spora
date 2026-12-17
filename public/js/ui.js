/* Spora - shared client core: DOM helper, storage, API, router, sheets, photos. No dependencies. */

import { t, lang, fmtDate, fmtDateShort, fmtTime, fmtNum, lk } from './i18n.js';

export const $ = (id) => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';

// localStorage can throw (private mode, quota) - preferences must never break the app
export const store = {
  get(k) { try { return localStorage.getItem('spora:' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('spora:' + k, v); } catch {} },
  remove(k) { try { localStorage.removeItem('spora:' + k); } catch {} },
  json(k, def) { try { return JSON.parse(this.get(k)) ?? def; } catch { return def; } },
};

/* ---------------------------------------------------------------- DOM */

// h('div', {class, text, onclick, ...attrs}, ...children) - textContent only, never innerHTML
export function h(tag, props, ...kids) {
  const svg = tag.startsWith('svg:');
  const el = svg ? document.createElementNS(SVGNS, tag.slice(4)) : document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') { if (svg) el.setAttribute('class', v); else el.className = v; } else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (!svg && ['value', 'checked', 'disabled', 'selected', 'hidden', 'open', 'indeterminate'].includes(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false || kid === '') continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

export function icon(name, size = 22) {
  const P = {
    check: 'M5 12.5l4.5 4.5L19 7.5',
    watch: 'M12 4 2.8 20h18.4L12 4zM12 10v4.5M12 17.3v.2',
    contam: 'M6 6l12 12M18 6 6 18',
    camera: 'M4 8h3.2L9 5.5h6L16.8 8H20v11H4zM12 16.6a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8z',
    pct: 'M7 17 17 7M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16.5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    today: 'M4 6h16v14H4zM4 10h16M8 3.5V7M16 3.5V7',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10',
    label: 'M3 7.5 7.5 3H20a1 1 0 0 1 1 1v12.5L16.5 21H4a1 1 0 0 1-1-1zM8 9h8M8 13h5',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    xfer: 'M5 8h12l-3.5-3.5M19 16H7l3.5 3.5',
    note: 'M5 4h10l4 4v12H5zM14.5 4v4.5H19M8.5 12.5h7M8.5 16h5',
    move: 'M12 3v18M12 3 8.5 6.5M12 3l3.5 3.5M12 21l-3.5-3.5M12 21l3.5-3.5M3 12h18',
    shake: 'M7 4.5h10v15H7zM3.5 8.5v7M20.5 8.5v7',
    state: 'M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0zM12 8v4l3 2',
    bin: 'M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13',
    edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
    tree: 'M12 4v5M12 9H6.5v4M12 9h5.5v4M6.5 13v3M17.5 13v3M4.5 16h4v4h-4zM15.5 16h4v4h-4zM10 2h4v3h-4z',
    plus: 'M12 5v14M5 12h14',
    back: 'M15 5l-7 7 7 7',
    next: 'M9 5l7 7-7 7',
    run: 'M6 10h12v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM4.5 10h15M9 10V7a3 3 0 0 1 6 0v3M12 3V1.5',
    clone: 'M4 12c0-4 3.5-7 8-7s8 3 8 7H4zM10 12v6.5a2 2 0 0 0 4 0V12',
    gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.6a7 7 0 0 1-1.9 1.1L15 20.4h-3.6l-.4-2a7 7 0 0 1-1.9-1.1l-1.9.6-1.8-3.1 1.6-1.2a7 7 0 0 1 0-2.2L5.4 10.2l1.8-3.1 1.9.6A7 7 0 0 1 11 6.6l.4-2H15l.4 2a7 7 0 0 1 1.9 1.1l1.9-.6 1.8 3.1-1.6 1.2a7 7 0 0 1 0 2.1z',
    data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
    recipe: 'M7 3h10v4l-2 2v10a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2V9L7 7zM9.5 13h5',
    logout: 'M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M15 17l5-5-5-5M20 12H9',
    torch: 'M9 2h6l-1 6h-4zM10 8h4v5l-1 9h-2l-1-9z',
    fridge: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5',
    fruit: 'M12 21v-7M12 14c-4 0-6.5-2.5-6.5-5.5S8.5 3 12 3s6.5 2.5 6.5 5.5S16 14 12 14z',
    undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
    print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
    search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
    photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5h.01',
  };
  return h('svg:svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'ico' },
    h('svg:path', { d: P[name] || P.more, fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

export function link(href, props, ...kids) {
  return h('a', { href, 'data-link': '', ...(props || {}) }, ...kids);
}

export function buzz(ms = 12) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch {} }

/* ---------------------------------------------------------------- app state */

export const S = {
  boot: null,          // /api/bootstrap: lookups, templates, settings, enums
  offline: false,      // last response came from the service-worker cache
  round: store.json('round', null),   // {codes, i} - the daily round in progress
  lastWorkspace: store.get('workspace') || '',
};

export function saveRound() {
  if (S.round) store.set('round', JSON.stringify(S.round)); else store.remove('round');
}

// lookups, templates, settings and next codes; reloaded after anything that changes them
export async function loadBoot() {
  S.boot = await api('/api/bootstrap');
  return S.boot;
}

/* ---------------------------------------------------------------- toast */

let toastTimer = null;
export function toast(msg, { action, onAction, ms = 3200, sticky = false } = {}) {
  const el = $('toast');
  el.replaceChildren(h('span', { text: msg }));
  if (action) {
    el.append(h('button', { type: 'button', class: 'toast-act', text: action, onclick: () => { el.hidden = true; onAction(); } }));
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(() => { el.hidden = true; }, action ? Math.max(ms, 6000) : ms);
}
export function hideToast() { $('toast').hidden = true; }

/* ---------------------------------------------------------------- API */

const authListeners = [];
export function onAuthLost(fn) { authListeners.push(fn); }

export async function api(path, { method = 'GET', body, raw, headers } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: raw ? headers : (body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      body: raw || (body !== undefined ? JSON.stringify(body) : undefined),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    const e = new Error(method === 'GET' ? t('errOffline') : t('errNet'));
    e.code = 'net';
    throw e;
  }
  if (method === 'GET') setOffline(res.headers.get('X-Spora-Cache') === '1', res.headers.get('X-Spora-Cached-At'));
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const code = data && data.code;
    const e = new Error(code === 'net' ? (method === 'GET' ? t('errOffline') : t('errNet')) : code === 'auth' ? t('errSession') : (data && data.error) || t('errStatus', res.status));
    e.status = res.status;
    e.code = code;
    e.data = data;
    if (res.status === 401 && code === 'auth') authListeners.forEach((fn) => fn());
    throw e;
  }
  return data;
}

function setOffline(on, at) {
  S.offline = on;
  const el = $('offline');
  if (!el) return;
  el.hidden = !on;
  el.title = on && at ? t('offlineSince', fmtTime(new Date(Number(at)))) : '';
}

// run fn(confirm); on a 409 "confirm" show the warnings and retry with confirm = true
export async function withConfirm(fn, describe) {
  try {
    return await fn(false);
  } catch (e) {
    if (e.code !== 'confirm') throw e;
    const lines = (e.data.warnings || []).map(describe);
    const ok = await confirmSheet(t('confirmTitle'), lines, t('confirmGo'));
    return ok ? fn(true) : null;
  }
}

export function fail(e) {
  buzz([30, 40, 30]);
  toast(e && e.message ? e.message : String(e));
}

/* ---------------------------------------------------------------- router */

const routes = [];
let renderToken = 0;
const scrollMemo = new Map();

export function route(pattern, handler, { title, nav } = {}) {
  const keys = [...pattern.matchAll(/:([a-z]+)/g)].map((m) => m[1]);
  routes.push({ re: new RegExp('^' + pattern.replace(/:([a-z]+)/g, '([^/]+)') + '/?$', 'i'), keys, handler, title, nav });
}

let depth = 0; // in-app pushes, so "back" never leaves the app
window.addEventListener('popstate', () => {
  depth = Math.max(0, depth - 1);
  // an open sheet belongs to the page being left
  document.querySelectorAll('dialog.sheet').forEach((d) => d.dispatchEvent(new Event('cancel')));
  render({ scroll: 'restore' });
});

export function go(path, { replace = false } = {}) {
  if (!replace) scrollMemo.set(location.pathname + location.search, window.scrollY);
  if (path !== location.pathname + location.search) {
    history[replace ? 'replaceState' : 'pushState']({}, '', path);
    if (!replace) depth++;
  }
  render({ scroll: 'top' });
}

export function back(fallback = '/') {
  if (depth > 0) history.back();
  else go(fallback, { replace: true });
}

export async function render({ scroll = 'keep' } = {}) {
  const main = $('app');
  const p = location.pathname;
  const keyNow = p + location.search;
  // keep: re-render in place; top: a new page; restore: back/forward
  const y = scroll === 'keep' ? window.scrollY : scroll === 'restore' ? (scrollMemo.get(keyNow) || 0) : 0;
  for (const r of routes) {
    const m = r.re.exec(p);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const token = ++renderToken;
    document.querySelectorAll('.bnav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === r.nav));
    if (!main.firstChild || scroll === 'top') main.replaceChildren(h('div', { class: 'loading' }, h('div', { class: 'spinner' })));
    try {
      const node = await r.handler(params, new URLSearchParams(location.search));
      if (token !== renderToken) return;
      main.replaceChildren(node);
      document.title = r.title ? `${typeof r.title === 'function' ? r.title(params) : t(r.title)} · Spora` : 'Spora';
      window.scrollTo(0, y);
    } catch (e) {
      if (token !== renderToken) return;
      if (e.code === 'auth') return;
      main.replaceChildren(h('div', { class: 'card empty' },
        h('p', { class: 'err', text: e.message }),
        h('button', { type: 'button', class: 'btn btn-ghost', text: t('retry'), onclick: () => render() })));
    }
    return;
  }
  main.replaceChildren(h('div', { class: 'card empty' }, h('p', { text: t('notFound') }), link('/', { class: 'btn btn-ghost' }, t('navToday'))));
}

export const refresh = () => render({ scroll: 'keep' });

/* ---------------------------------------------------------------- sheets */

// bottom sheet on a native <dialog>; build(close) returns the body; resolves with close(value)
export function sheet(title, build, { cls = '' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const dlg = h('dialog', { class: `sheet ${cls}` });
    const close = (v) => {
      if (done) return;
      done = true;
      resolve(v);
      try { dlg.close(); } catch {}
      dlg.remove();
    };
    dlg.append(
      h('div', { class: 'sheet-head' },
        h('h2', { text: title }),
        h('button', { type: 'button', class: 'sheet-x', 'aria-label': t('close'), onclick: () => close(undefined) }, '✕')),
      h('div', { class: 'sheet-body' }, build(close)));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(undefined); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(undefined); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function confirmSheet(title, lines, okText, { danger = false } = {}) {
  return sheet(title, (close) => h('div', { class: 'stack' },
    ...(lines || []).map((l) => h('p', { class: 'warn-line', text: l })),
    h('div', { class: 'row-2' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-lg', text: t('cancel'), onclick: () => close(false) }),
      h('button', { type: 'button', class: `btn ${danger ? 'btn-danger' : 'btn-primary'} btn-lg`, text: okText || t('ok'), onclick: () => close(true) }))));
}

export function promptSheet(title, { label, value = '', placeholder = '', okText, multiline = false, required = true } = {}) {
  return sheet(title, (close) => {
    const inp = h(multiline ? 'textarea' : 'input', { class: 'inp', value, placeholder, rows: multiline ? 4 : undefined, maxlength: 2000 });
    const submit = (e) => { if (e) e.preventDefault(); const v = inp.value.trim(); if (required && !v) { inp.focus(); return; } close(v); };
    setTimeout(() => inp.focus(), 60);
    return h('form', { class: 'stack', onsubmit: submit },
      label ? h('label', { class: 'field' }, h('span', { text: label }), inp) : inp,
      h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: okText || t('save') }));
  });
}

/* ---------------------------------------------------------------- form bits */

// big tappable chips for one choice out of a few; returns {el, get, set}
export function chips(options, { value = null, allowNone = false, onChange, cls = '' } = {}) {
  let cur = value;
  const el = h('div', { class: `chips ${cls}`, role: 'radiogroup' });
  const paint = () => el.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.v === String(cur);
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  for (const o of options) {
    el.append(h('button', {
      type: 'button', class: 'chip', role: 'radio', dataset: { v: String(o.value) }, title: o.title || null,
      onclick: () => { cur = allowNone && cur === o.value ? null : o.value; paint(); buzz(6); if (onChange) onChange(cur); },
    }, o.sym ? h('span', { class: 'chip-sym', text: o.sym }) : null, o.label));
  }
  paint();
  return { el, get: () => cur, set: (v) => { cur = v; paint(); } };
}

export function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { text: label }), control, hint ? h('small', { class: 'hint', text: hint }) : null);
}

export function input(props) { return h('input', { class: 'inp', ...props }); }

export function select(options, { value = '', empty = null, ...props } = {}) {
  const el = h('select', { class: 'inp', ...props });
  if (empty !== null) el.append(h('option', { value: '', text: empty }));
  for (const o of options) el.append(h('option', { value: String(o.value), text: o.label, selected: String(o.value) === String(value) }));
  return el;
}

export function numVal(el) {
  const s = String(el.value || '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

// "now", editable: a date + time pair for events
export function whenPicker() {
  const now = new Date();
  const d = input({ type: 'date', value: isoDate(now), max: isoDate(new Date(now.getTime() + 864e5)) });
  const tm = input({ type: 'time', value: hhmm(now) });
  const wrap = h('div', { class: 'when' }, d, tm);
  return { el: wrap, get: () => ({ date: d.value || isoDate(new Date()), time: tm.value || null }) };
}

export function isoDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function hhmm(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function nowWhen() { const d = new Date(); return { date: isoDate(d), time: hhmm(d) }; }

/* ---------------------------------------------------------------- domain display helpers */

export function symbol(c) {
  const s = c.state;
  if (s === 'CONTAMINATED') return { sym: '✗', cls: 'sym-bad' };
  if (s === 'NO_GROWTH') return { sym: '⊘', cls: 'sym-bad' };
  if (s === 'USED_UP' || s === 'SPENT' || s === 'GIFTED') return { sym: '●', cls: 'sym-done' };
  if (c.watch) return { sym: '⚠︎', cls: 'sym-watch' };
  if (s === 'STORED') return { sym: '❄︎', cls: 'sym-cold' };
  if (s === 'FRUITING' || s === 'HARVESTING') return { sym: '◆', cls: 'sym-ok' };
  if (c.role === 'CONTROL' && !c.species_code && !c.species_id) return { sym: '□', cls: 'sym-run' };
  if (s === 'PLANNED' || s === 'PREPARED') return { sym: '○', cls: 'sym-done' };
  if (s === 'CLEAN' || s === 'COLONIZED') return { sym: '✓', cls: 'sym-ok' };
  return { sym: '⏳︎', cls: 'sym-run' };
}

export function symEl(c) {
  const s = symbol(c);
  return h('span', { class: `sym ${s.cls}`, text: s.sym, 'aria-hidden': 'true' });
}

export const stateName = (s) => t('st_' + s);
export const typeName = (s) => t('ty_' + s);
export const roleName = (s) => t('ro_' + s);

export function byCode(list, code) { return (list || []).find((x) => x.code === code); }
export function byId(list, id) { return (list || []).find((x) => x.id === id); }
export function lookupLabel(listName, code) {
  const r = byCode(S.boot && S.boot[listName], code);
  return r ? lk(r) : code || '';
}
export function speciesById(id) { return byId(S.boot.species, id); }

export function relDays(days) {
  if (days === null || days === undefined) return t('never');
  if (days <= 0) return t('relToday');
  if (days === 1) return t('relYesterday');
  return t('relDays', days);
}

export function fmtWhen(dateStr, timeStr) {
  return timeStr ? `${fmtDate(dateStr)} ${fmtTime(timeStr)}` : fmtDate(dateStr);
}

export { fmtDate, fmtDateShort, fmtTime, fmtNum, t, lang, lk };

/* ---------------------------------------------------------------- photos */

// open the camera (capture) or the gallery; resolves with File[]
export function pickPhotos({ capture = true, multiple = false } = {}) {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden' });
    if (capture) inp.setAttribute('capture', 'environment');
    if (multiple) inp.multiple = true;
    inp.addEventListener('change', () => { resolve([...inp.files]); inp.remove(); }, { once: true });
    document.body.append(inp);
    inp.click();
    // no reliable "cancel" event everywhere; a stale input is harmless
  });
}

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}

function toJpeg(src, maxPx, quality) {
  const w0 = src.width; const h0 = src.height;
  const scale = Math.min(1, maxPx / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale)); const hh = Math.max(1, Math.round(h0 * scale));
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hh;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, hh);
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve({ blob: b, w, h: hh }) : reject(new Error('encode failed'))), 'image/jpeg', quality));
}

// resized in the browser (small upload on attic wifi, EXIF incl. GPS dropped by the re-encode)
export async function uploadPhoto(code, file, { eventId, caption, when } = {}) {
  const s = S.boot.settings;
  const src = await decode(file);
  const full = await toJpeg(src, s.photoMaxPx, s.photoQuality);
  const thumb = await toJpeg(src, s.photoThumbPx, 0.8);
  if (src.close) src.close();
  const w = when || nowWhen();
  const qs = new URLSearchParams({ code, date: w.date, time: w.time || '', w: full.w, h: full.h });
  if (eventId) qs.set('event', eventId);
  if (caption) qs.set('caption', caption);
  return api('/api/photos?' + qs, {
    method: 'POST',
    raw: new Blob([thumb.blob, full.blob]),
    headers: { 'Content-Type': 'image/jpeg', 'X-Thumb-Bytes': String(thumb.blob.size) },
  });
}

export async function capturePhotos(code, opts = {}) {
  const files = await pickPhotos({ capture: opts.capture !== false, multiple: !!opts.multiple });
  if (!files.length) return [];
  toast(t('photoSending'), { sticky: true });
  const out = [];
  try {
    for (const f of files) out.push(await uploadPhoto(code, f, opts));
    toast(files.length > 1 ? t('photosSaved', files.length) : t('photoSaved'));
    buzz(15);
  } catch (e) { fail(e); }
  return out;
}

export function thumbUrl(p) { return `/photos/${p.uid}_t.jpg`; }
export function photoUrl(p) { return `/photos/${p.uid}.jpg`; }

// full-screen viewer with big prev/next targets
export function viewPhotos(list, start = 0) {
  if (!list.length) return;
  let i = start;
  const img = h('img', { class: 'viewer-img', alt: '' });
  const cap = h('div', { class: 'viewer-cap' });
  const show = () => {
    const p = list[i];
    img.src = photoUrl(p);
    cap.textContent = `${i + 1} / ${list.length} · ${fmtWhen(p.taken_date, p.taken_time)}${p.caption ? ' · ' + p.caption : ''}`;
  };
  const step = (d) => { i = (i + d + list.length) % list.length; show(); };
  sheet('', () => {
    let x0 = null;
    const wrap = h('div', { class: 'viewer' },
      img,
      h('button', { type: 'button', class: 'viewer-nav prev', 'aria-label': t('prev'), onclick: () => step(-1) }, icon('back', 30)),
      h('button', { type: 'button', class: 'viewer-nav next', 'aria-label': t('next'), onclick: () => step(1) }, icon('next', 30)),
      cap);
    wrap.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    wrap.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      x0 = null;
    });
    show();
    return wrap;
  }, { cls: 'sheet-viewer' });
}
