/* Spora - shared client core: DOM helper, storage, API, router, sheets, photos, display helpers. No dependencies. */

import { t, lang, fmtDate, fmtDateShort, fmtTime, fmtNum } from './i18n.js';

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
      else if (!svg && ['value', 'checked', 'disabled', 'selected', 'hidden', 'open'].includes(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false || kid === '') continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}

const P = {
  // navigation
  shelf: 'M4 4h16v16H4zM4 9.5h16M4 15h16M8 6.8h.01M8 12.3h.01M8 17.8h.01',
  planner: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  strain: 'M8.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM17 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 21a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z',
  inventory: 'M3 4h18v4H3zM4.5 8v12h15V8M9.5 12h5',
  location: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  analytics: 'M5 20V11M10 20V5M15 20v-8M20 20v-4',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.6a7 7 0 0 1-1.9 1.1L15 20.4h-3.6l-.4-2a7 7 0 0 1-1.9-1.1l-1.9.6-1.8-3.1 1.6-1.2a7 7 0 0 1 0-2.2L5.4 10.2l1.8-3.1 1.9.6A7 7 0 0 1 11 6.6l.4-2H15l.4 2a7 7 0 0 1 1.9 1.1l1.9-.6 1.8 3.1-1.6 1.2a7 7 0 0 1 0 2.1z',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  // actions
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  camera: 'M4 8h3.2L9 5.5h6L16.8 8H20v11H4zM12 16.6a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8z',
  note: 'M5 4h10l4 4v12H5zM14.5 4v4.5H19M8.5 12.5h7M8.5 16h5',
  status: 'M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0zM8.5 12.5l2.5 2.5 5-5.5',
  move: 'M5 9h13l-3.5-3.5M19 15H6l3.5 3.5',
  child: 'M6 4v6a4 4 0 0 0 4 4h8M14.5 10.5 18 14l-3.5 3.5M6 4h.01',
  harvest: 'M4 20h16M6 20l1.5-9h9L18 20M9 11V8a3 3 0 0 1 6 0v3',
  label: 'M3 7.5 7.5 3H20a1 1 0 0 1 1 1v12.5L16.5 21H4a1 1 0 0 1-1-1zM8 9h8M8 13h5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  bin: 'M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13',
  restore: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  inoc: 'M14 3l7 7M17.5 6.5l-9 9a2 2 0 0 1-2.8 0l-1.2-1.2a2 2 0 0 1 0-2.8l9-9M8.5 9.5l2 2M11.5 6.5l2 2M5 19l-2 2',
  print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  logout: 'M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M15 17l5-5-5-5M20 12H9',
  torch: 'M9 2h6l-1 6h-4zM10 8h4v5l-1 9h-2l-1-9z',
  vendor: 'M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v7h14v-7',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  types: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  // item types
  clone: 'M4 12c0-4 3.5-7 8-7s8 3 8 7H4zM10 12v6.5a2 2 0 0 0 4 0V12',
  plate: 'M3 10.5c0-2 4-3.5 9-3.5s9 1.5 9 3.5v3c0 2-4 3.5-9 3.5s-9-1.5-9-3.5zM3 10.5c0 2 4 3.5 9 3.5s9-1.5 9-3.5',
  cup: 'M4 6h16M5.5 6l1.4 13.1a1 1 0 0 0 1 .9h8.2a1 1 0 0 0 1-.9L18.5 6M7 12h10',
  flask: 'M9 3h6M10 3v6l-5 9a1.5 1.5 0 0 0 1.3 2.2h11.4A1.5 1.5 0 0 0 19 18l-5-9V3M7.4 14.5h9.2',
  jar: 'M7.5 3h9v3h-9zM6 6h12v13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM9.5 11h.01M13 13h.01M10 16h.01M14.5 17h.01M15 10.5h.01',
  bag: 'M7 3h10l-1 3H8zM6 6h12v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM9 13h6',
  gift: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7C10.5 4 7 4 7 6s3 1 5 1zM12 7c1.5-3 5-3 5-1s-3 1-5 1z',
  vial: 'M9 3h6M10 3v15a2 2 0 0 0 4 0V3M10 10h4',
  media: 'M7.5 3h9v3h-9zM6 6h12v13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM6 13h12',
  syringe: 'M18 3l3 3M16.5 4.5l3 3M19.5 6 9 16.5 7.5 15 18 4.5M7.5 15 4 18.5M11 10.5l2 2M13.5 8l2 2',
  sporeprint: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 12h.01M8 9h.01M16 9h.01M8 15h.01M16 15h.01M12 7h.01M12 17h.01',
  swab: 'M5 19 15 9M15 9a3 3 0 1 0 4-4 3 3 0 0 0-4 4z',
  tub: 'M3 8h18l-2 11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM2 8h20M7 4h10v4H7z',
  block: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10',
};
const TYPE_ICON = { print: 'sporeprint' };

export function icon(name, size = 22) {
  return h('svg:svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'ico' },
    h('svg:path', { d: P[name] || P.more, fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}
export function typeIcon(name, size = 22) { return icon(TYPE_ICON[name] || name, size); }

export function link(href, props, ...kids) {
  return h('a', { href, 'data-link': '', ...(props || {}) }, ...kids);
}

export function buzz(ms = 12) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch {} }

/* ---------------------------------------------------------------- app state */

export const S = {
  boot: null,          // /api/bootstrap: types, strains, locations, recipes, settings
  offline: false,      // last response came from the service-worker cache
};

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
export const post = (path, body = {}) => api(path, { method: 'POST', body });
export const patch = (path, body = {}) => api(path, { method: 'PATCH', body });

function setOffline(on, at) {
  S.offline = on;
  const el = $('offline');
  if (!el) return;
  el.hidden = !on;
  el.title = on && at ? t('offlineSince', fmtTime(new Date(Number(at)))) : '';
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
  const y = scroll === 'keep' ? window.scrollY : scroll === 'restore' ? (scrollMemo.get(keyNow) || 0) : 0;
  for (const r of routes) {
    const m = r.re.exec(p);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const token = ++renderToken;
    document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav.split(' ').includes(r.nav)));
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
        h('button', { type: 'button', class: 'btn btn-ghost', text: t('retry'), onclick: () => render() }),
        link('/', { class: 'btn btn-ghost' }, t('navShelf'))));
    }
    return;
  }
  main.replaceChildren(h('div', { class: 'card empty' }, h('p', { text: t('notFound') }), link('/', { class: 'btn btn-ghost' }, t('navShelf'))));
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
      type: 'button', class: `chip ${o.cls || ''}`, role: 'radio', dataset: { v: String(o.value) }, title: o.title || null,
      onclick: () => { cur = allowNone && cur === o.value ? null : o.value; paint(); buzz(6); if (onChange) onChange(cur); },
    }, o.icon || null, o.sym ? h('span', { class: 'chip-sym', text: o.sym }) : null, o.label));
  }
  paint();
  return { el, get: () => cur, set: (v) => { cur = v; paint(); } };
}

export function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { text: label }), control, hint ? h('small', { class: 'hint', text: hint }) : null);
}

export function input(props) { return h('input', { class: 'inp', ...props }); }
export function textarea(props) { return h('textarea', { class: 'inp', rows: 3, maxlength: 4000, ...props }); }

export function select(options, { value = '', empty = null, ...props } = {}) {
  const el = h('select', { class: 'inp', ...props });
  if (empty !== null) el.append(h('option', { value: '', text: empty }));
  for (const o of options) el.append(h('option', { value: String(o.value), text: o.label, selected: String(o.value) === String(value ?? '') }));
  return el;
}

// iOS-style switch with a label; returns {el, input}
export function toggle(label, checked = false, { onChange } = {}) {
  const inp = h('input', { type: 'checkbox', class: 'sw-input', checked: !!checked });
  if (onChange) inp.addEventListener('change', () => onChange(inp.checked));
  return { el: h('label', { class: 'sw' }, inp, h('span', { class: 'sw-track', 'aria-hidden': 'true' }), h('span', { class: 'sw-label', text: label })), input: inp };
}

export function numVal(el) {
  const s = String(el.value || '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function isoDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function hhmm(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

// a date (today) + time (now) pair, editable
export function whenPicker() {
  const now = new Date();
  const d = input({ type: 'date', value: isoDate(now), max: isoDate(new Date(now.getTime() + 864e5)) });
  const tm = input({ type: 'time', value: hhmm(now) });
  return { el: h('div', { class: 'when' }, d, tm), get: () => ({ day: d.value || isoDate(new Date()), time: tm.value || null }) };
}

// page header: optional back link, title, right-hand actions
export function head(title, { backTo, backLabel, acts = [] } = {}) {
  return h('div', { class: 'view-head' },
    backTo ? h('a', { href: backTo, class: 'back-link', onclick: (e) => { e.preventDefault(); back(backTo); } }, icon('back', 18), backLabel || t('back')) : null,
    title ? h('h1', { text: title }) : null,
    acts.length ? h('div', { class: 'head-acts' }, ...acts) : null);
}

export function fab(href, label) {
  return link(href, { class: 'fab', 'aria-label': label, title: label }, icon('plus', 28));
}

export function tabs(list, current) {
  return h('div', { class: 'tabs', role: 'tablist' }, ...list.map((x) => link(x.href, {
    class: `tab ${x.key === current ? 'on' : ''}`, role: 'tab', 'aria-selected': x.key === current ? 'true' : 'false',
  }, x.label)));
}

export function searchBox(placeholder, value, onInput) {
  const inp = input({ type: 'search', placeholder, value: value || '', autocomplete: 'off', class: 'inp search-inp' });
  inp.addEventListener('input', () => onInput(inp.value));
  return h('label', { class: 'search' }, icon('search', 20), inp);
}

export function emptyState(text, extra) {
  return h('div', { class: 'empty-state' }, h('p', { text }), extra || null);
}

/* ---------------------------------------------------------------- domain display helpers */

const SYM = {
  planned: ['○', 'sym-done'], empty: ['□', 'sym-empty'], colonizing: ['⏳︎', 'sym-run'], colonized: ['✓', 'sym-ok'],
  fruiting: ['◆', 'sym-ok'], stored: ['❄︎', 'sym-cold'], watch: ['⚠︎', 'sym-watch'], used: ['●', 'sym-done'],
  gifted: ['●', 'sym-done'], contaminated: ['✗', 'sym-bad'], failed: ['⊘', 'sym-bad'],
};
export function symEl(status) {
  const [s, cls] = SYM[status] || ['·', 'sym-done'];
  return h('span', { class: `sym ${cls}`, text: s, 'aria-hidden': 'true' });
}
export function statusChip(status) {
  return h('span', { class: `st st-${status}` }, symEl(status), h('span', { text: t('st_' + status) }));
}
export const statusName = (s) => t('st_' + s);
export const isFinished = (s) => S.boot.finished.includes(s);
export const typeName = (row) => (row ? (lang() === 'hr' ? row.name_hr : row.name_en) : '');
export const itemTypeName = (it) => (lang() === 'hr' ? it.type_name_hr : it.type_name_en);
export const typeById = (id) => S.boot.types.find((x) => x.id === Number(id));
export const strainById = (id) => S.boot.strains.find((x) => x.id === Number(id));
export const locationById = (id) => S.boot.locations.find((x) => x.id === Number(id));
export const tagList = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
export const enc = encodeURIComponent;
// a trashed item whose code went to a new item is stored as G1~5; people see G1
export const shownCode = (c) => String(c || '').replace(/~\d+$/, '');
export const isReleased = (c) => /~\d+$/.test(String(c || ''));
// "G4–G6" for a run, "G2, G5, G6" when codes freed by the trash fill the gaps
export function codeList(codes) {
  const nums = codes.map((c) => Number((/(\d+)$/.exec(c) || [])[1]));
  const run = codes.length > 1 && nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  if (run) return `${codes[0]}–${codes[codes.length - 1]}`;
  return codes.length > 6 ? `${codes.slice(0, 5).join(', ')}, … ${codes[codes.length - 1]}` : codes.join(', ');
}
// 5 ml, 2 kom, 25 %
export const fmtAmount = (n, unit) => (n ? `${fmtNum(n)} ${t('unit_' + unit)}` : '');
// "taken from the source": a number and a unit; the last unit used is remembered
export function amountInput({ amount = null, unit = null } = {}) {
  const num = input({ type: 'text', inputmode: 'decimal', placeholder: '5', class: 'inp inp-num', value: amount ? fmtNum(amount, 3) : '' });
  const sel = select(S.boot.source_units.map((u) => ({ value: u, label: t('unit_' + u) })), { value: unit || store.get('srcUnit') || 'ml', class: 'inp inp-unit' });
  sel.addEventListener('change', () => store.set('srcUnit', sel.value));
  return {
    el: h('div', { class: 'row-2 row-center-v' }, num, sel),
    get() {
      const n = numVal(num);
      if (n !== null && (Number.isNaN(n) || n < 0)) throw new Error(t('errNumber', t('sourceAmount')));
      return { source_amount: n || null, source_unit: n ? sel.value : null };
    },
  };
}

export function relDays(days) {
  if (days === null || days === undefined) return t('never');
  if (days <= 0) return t('relToday');
  if (days === 1) return t('relYesterday');
  return t('relDays', days);
}
export function daysSince(dateStr) {
  if (!dateStr) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!m) return null;
  const a = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((b - a) / 864e5);
}
export function fmtWhen(day, time) { return time ? `${fmtDate(day)} ${fmtTime(time)}` : fmtDate(day); }

export { fmtDate, fmtDateShort, fmtTime, fmtNum, t, lang };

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

// resized in the browser (small upload on attic wifi; EXIF incl. GPS dropped by the re-encode)
export async function uploadPhoto(code, file, { activityId, caption } = {}) {
  const s = S.boot.settings;
  const src = await decode(file);
  const full = await toJpeg(src, s.photoMaxPx, s.photoQuality);
  const thumb = await toJpeg(src, s.photoThumbPx, 0.8);
  if (src.close) src.close();
  const now = new Date();
  const qs = new URLSearchParams({ code, date: isoDate(now), time: hhmm(now), w: full.w, h: full.h });
  if (activityId) qs.set('activity', activityId);
  if (caption) qs.set('caption', caption);
  return api('/api/photos?' + qs, {
    method: 'POST',
    raw: new Blob([thumb.blob, full.blob]),
    headers: { 'Content-Type': 'image/jpeg', 'X-Thumb-Bytes': String(thumb.blob.size) },
  });
}

// the first photo makes the log entry, the rest join it
export async function capturePhotos(code, { capture = true, multiple = false, activityId = null } = {}) {
  const files = await pickPhotos({ capture, multiple });
  if (!files.length) return [];
  toast(t('photoSending'), { sticky: true });
  const out = [];
  let act = activityId;
  try {
    for (const f of files) {
      const r = await uploadPhoto(code, f, { activityId: act });
      act = r.activity_id;
      out.push(r);
    }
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
    cap.textContent = `${i + 1} / ${list.length} · ${fmtWhen(p.day, p.time)}${p.caption ? ' · ' + p.caption : ''}`;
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
