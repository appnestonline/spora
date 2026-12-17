/* Spora - labels: out-of-date queue, start position on a part-used sheet, mm-exact A4 sheets, print, history. */

import { h, icon, link, $, api, route, go, S, store, toast, fail, buzz, confirmSheet, input, symEl, typeName, t } from './ui.js';
import { encode, svgPath } from './qr.js';

const MM = 96 / 25.4;           // CSS px per mm
const PT = 25.4 / 72;           // mm per pt
const FONT = 'Arial, "Helvetica Neue", Helvetica, sans-serif';
const enc = encodeURIComponent;

/* ---------------------------------------------------------------- template rendering (same rules as the server) */

const DATE_VARS = new Set(['date', 'inoc', 'ster', 'prep', 'stored', 'check', 'until']);
export function fmtLabelDate(s, short) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  if (!m) return '';
  return short ? `${m[3]}.${m[2]}.` : `${m[3]}.${m[2]}.${m[1]}.`;
}
export function renderLine(tpl, vars) {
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

/* ---------------------------------------------------------------- one label */

export function qrBase() { return (S.boot.settings.publicUrl || location.origin).replace(/\/+$/, ''); }

function qrSvg(code, sizeMm) {
  const qr = encode(`${qrBase()}/c/${enc(code)}`, { ecc: 'M' });
  const { d, view } = svgPath(qr, 2);
  return h('svg:svg', { viewBox: `0 0 ${view} ${view}`, width: `${sizeMm}mm`, height: `${sizeMm}mm`, class: 'lbl-qr', 'shape-rendering': 'crispEdges', 'aria-hidden': 'true' },
    h('svg:rect', { width: view, height: view, fill: '#fff' }),
    h('svg:path', { d, fill: '#000' }));
}

let ctx2d = null;
function textMm(text, pt, bold) {
  if (!ctx2d) ctx2d = document.createElement('canvas').getContext('2d');
  ctx2d.font = `${bold ? '700 ' : ''}100px ${FONT}`;
  return (ctx2d.measureText(text).width / 100) * pt * PT;
}

// geometry of the text block; fonts shrink until every line fits (never grow past the setting)
function layout(lines, g) {
  const qr = Math.min(g.qrMm, g.labelH - 2 * g.padding, g.labelW * 0.6);
  const textW = Math.max(5, g.labelW - 2 * g.padding - qr - 2);
  const textH = g.labelH - 2 * g.padding;
  const sizes = lines.map((l, i) => {
    const base = i === 0 ? g.line1Pt : g.line2Pt;
    const w = textMm(l, base, i === 0);
    return w > textW * 0.97 ? Math.max(5, base * (textW * 0.97) / w) : base;
  });
  const gap = 0.8;
  const total = sizes.reduce((a, s) => a + s * PT * 1.18, 0) + gap * Math.max(0, lines.length - 1);
  const k = total > textH ? textH / total : 1;
  return { qr, textW, sizes: sizes.map((s) => Math.max(4.5, s * k)), gap: gap * k };
}

export function labelNode(code, lines, g = S.boot.settings.labelSheet, { outline = g.outline, pos = null } = {}) {
  const L = layout(lines, g);
  const el = h('div', { class: `lbl ${outline ? 'lbl-outline' : ''}` });
  Object.assign(el.style, { width: `${g.labelW}mm`, height: `${g.labelH}mm`, padding: `${g.padding}mm`, gap: '2mm', fontFamily: FONT });
  const text = h('div', { class: 'lbl-text' });
  Object.assign(text.style, { width: `${L.textW}mm`, gap: `${L.gap}mm` });
  lines.forEach((l, i) => {
    const s = h('div', { class: i === 0 ? 'lbl-l1' : 'lbl-l2', text: l });
    s.style.fontSize = `${L.sizes[i].toFixed(2)}pt`;
    text.append(s);
  });
  el.append(qrSvg(code, L.qr), text);
  if (pos !== null) el.dataset.pos = String(pos);
  return el;
}

// on-screen preview of one label at a comfortable size
export function labelPreview(code, lines, widthPx = Math.min(320, window.innerWidth - 64)) {
  const g = S.boot.settings.labelSheet;
  const k = widthPx / (g.labelW * MM);
  const inner = labelNode(code, lines, g, { outline: false });
  inner.style.transform = `scale(${k})`;
  inner.style.transformOrigin = '0 0';
  const box = h('div', { class: 'lbl-preview' }, inner);
  Object.assign(box.style, { width: `${widthPx}px`, height: `${g.labelH * MM * k}px` });
  return box;
}

/* ---------------------------------------------------------------- sheets */

const perSheet = (g) => g.cols * g.rows;

// items: [{code, lines}] placed from start (1-based) in reading order; returns page nodes in mm
export function sheetPages(items, start, g = S.boot.settings.labelSheet, { test = false } = {}) {
  const pages = [];
  const n = perSheet(g);
  let page = null;
  const slots = test ? n : items.length;
  for (let i = 0; i < slots; i++) {
    const abs = start - 1 + i;
    const pi = Math.floor(abs / n);
    const slot = abs % n;
    if (!pages[pi]) {
      page = h('div', { class: 'lbl-page' });
      Object.assign(page.style, { width: `${g.pageW}mm`, height: `${g.pageH}mm` });
      pages[pi] = page;
    }
    const col = slot % g.cols;
    const row = Math.floor(slot / g.cols);
    let node;
    if (test) {
      node = h('div', { class: 'lbl lbl-outline lbl-test' },
        h('span', { class: 'lbl-test-n', text: String(slot + 1) }),
        h('span', { class: 'lbl-test-dim', text: `${g.labelW}×${g.labelH}` }));
      Object.assign(node.style, { width: `${g.labelW}mm`, height: `${g.labelH}mm` });
      if (i === 0) node.append(qrSvg('TEST', Math.min(g.qrMm, g.labelH - 2 * g.padding)));
    } else {
      node = labelNode(items[i].code, items[i].lines, g, { pos: slot + 1 });
    }
    Object.assign(node.style, { position: 'absolute', left: `${g.marginLeft + col * (g.labelW + g.gapX)}mm`, top: `${g.marginTop + row * (g.labelH + g.gapY)}mm` });
    page.append(node);
  }
  if (test && pages[0]) {
    const ruler = h('div', { class: 'lbl-ruler' }, h('span', { text: '50 mm' }));
    pages[0].append(ruler);
  }
  return pages.filter(Boolean);
}

// scaled copy for the screen
export function sheetPreview(pages, g = S.boot.settings.labelSheet, widthPx = Math.min(560, window.innerWidth - 40)) {
  const k = widthPx / (g.pageW * MM);
  return h('div', { class: 'sheet-previews' }, ...pages.map((p, i) => {
    p.style.transform = `scale(${k})`;
    p.style.transformOrigin = '0 0';
    const box = h('div', { class: 'sheet-preview' }, p, h('span', { class: 'sheet-no', text: `${i + 1}` }));
    Object.assign(box.style, { width: `${widthPx}px`, height: `${g.pageH * MM * k}px` });
    return box;
  }));
}

let pageRule = null;
function setPageSize(g) {
  // @page size follows the sheet setting; style.css carries A4 as the fallback
  try {
    if (!pageRule) { pageRule = new CSSStyleSheet(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageRule]; }
    pageRule.replaceSync(`@page { size: ${g.pageW}mm ${g.pageH}mm; margin: 0; }`);
  } catch {}
}

// print the given pages; resolves after the dialog closes (or right away where print() does not block)
export function printPages(pages, g = S.boot.settings.labelSheet) {
  const root = $('print-root');
  root.replaceChildren(...pages.map((p) => { p.style.transform = ''; return p; }));
  setPageSize(g);
  document.body.classList.add('printing');
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      document.body.classList.remove('printing');
      root.replaceChildren();
      resolve();
    };
    window.addEventListener('afterprint', () => setTimeout(finish, 100), { once: true });
    setTimeout(() => {
      window.print();
      setTimeout(finish, 1500);
    }, 60);
  });
}

export function printTestSheet(g = S.boot.settings.labelSheet) {
  return printPages(sheetPages([], 1, g, { test: true }), g);
}

/* ---------------------------------------------------------------- the Labels screen */

function startGrid(g, start, count, onPick) {
  const n = perSheet(g);
  const grid = h('div', { class: 'pos-grid', role: 'group', 'aria-label': t('startPos') });
  grid.style.gridTemplateColumns = `repeat(${g.cols}, 1fr)`;
  for (let i = 1; i <= n; i++) {
    const used = i < start;
    const fill = i >= start && i < start + count;
    grid.append(h('button', {
      type: 'button', class: `pos ${used ? 'used' : ''} ${fill ? 'fill' : ''} ${i === start ? 'start' : ''}`, text: String(i),
      'aria-pressed': i === start ? 'true' : 'false', onclick: () => onPick(i),
    }));
  }
  return grid;
}

route('/labels', async (p, qs) => {
  const g = S.boot.settings.labelSheet;
  const add = (qs.get('add') || '').toUpperCase();
  const q = (await api('/api/labels/queue')).queue;
  const items = new Map(q.map((x) => [x.code, x]));
  const selected = new Set(add ? [] : q.map((x) => x.code));
  if (add && !items.has(add)) {
    try { const r = await api('/api/labels/render', { method: 'POST', body: { codes: [add] } }); items.set(add, { ...r.labels[0], extra: true }); } catch (e) { fail(e); }
  }
  if (add && items.has(add)) selected.add(add);
  let start = Math.min(perSheet(g), Math.max(1, Number(store.get('labelStart')) || 1));

  const root = h('div', { class: 'view' });
  const listBox = h('div', { class: 'list' });
  const gridBox = h('div');
  const previewBox = h('div');
  const countEl = h('p', { class: 'muted small' });
  const printBtn = h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block' }, icon('print', 20), t('printLabels'));
  const markBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-block', text: t('markPrinted') });

  const ordered = () => [...items.values()].filter((x) => selected.has(x.code))
    .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));

  function paint() {
    const sel = ordered();
    listBox.replaceChildren(...(items.size ? [...items.values()].sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true })).map((x) => {
      const on = selected.has(x.code);
      return h('button', {
        type: 'button', class: `q-item ${on ? 'on' : ''}`, 'aria-pressed': on ? 'true' : 'false',
        onclick: () => { if (on) selected.delete(x.code); else selected.add(x.code); buzz(6); paint(); },
      },
      h('span', { class: 'q-check', text: on ? '✓' : '' }),
      h('span', { class: 'q-main' },
        h('span', { class: 'q-code' }, symEl(x), h('strong', { text: x.code }), h('span', { class: 'muted small', text: ` ${typeName(x.type)}` })),
        h('span', { class: 'q-lines', text: x.lines.join('\n') }),
        x.printed_text ? h('span', { class: 'q-old', text: x.printed_text }) : null,
        h('span', { class: 'muted small', text: x.extra ? t('reprint') : x.printed_version ? t('labelChangedShort', x.printed_version) : t('labelNeverShort') })));
    }) : [h('p', { class: 'muted pad', text: t('queueEmpty') })]));
    const n = perSheet(g);
    const sheets = sel.length ? Math.ceil((start - 1 + sel.length) / n) : 0;
    countEl.textContent = sel.length ? t('labelsCount', sel.length, sheets, start) : t('labelsNone');
    gridBox.replaceChildren(startGrid(g, start, sel.length, (i) => { start = i; store.set('labelStart', String(i)); paint(); }));
    previewBox.replaceChildren(sel.length ? sheetPreview(sheetPages(sel, start, g), g) : h('span'));
    printBtn.disabled = !sel.length;
    markBtn.disabled = !sel.length;
  }

  async function record(sel, markedOnly) {
    const n = perSheet(g);
    const positions = sel.map((x, i) => ((start - 1 + i) % n) + 1);
    const r = await api('/api/labels/printed', { method: 'POST', body: { codes: sel.map((x) => x.code), positions, markedOnly, origin: location.origin } });
    // next free position on the part-used sheet
    const next = ((start - 1 + sel.length) % n) + 1;
    store.set('labelStart', String(next));
    toast(t('printsRecorded', r.count));
    go('/labels', { replace: true });
  }

  printBtn.addEventListener('click', async () => {
    const sel = ordered();
    if (!sel.length) return;
    await printPages(sheetPages(sel, start, g), g);
    const ok = await confirmSheet(t('printedQ'), [t('printedQNote', sel.length)], t('printedYes'));
    if (ok) { try { await record(sel, false); } catch (e) { fail(e); } }
  });
  markBtn.addEventListener('click', async () => {
    const sel = ordered();
    if (!sel.length) return;
    const ok = await confirmSheet(t('markPrinted'), [t('markPrintedNote', sel.length)], t('markPrinted'));
    if (ok) { try { await record(sel, true); } catch (e) { fail(e); } }
  });

  const addIn = input({ type: 'text', maxlength: 12, autocapitalize: 'characters', placeholder: 'C1', class: 'inp' });
  const addForm = h('form', {
    class: 'row-2', onsubmit: async (e) => {
      e.preventDefault();
      const cc = addIn.value.trim().toUpperCase();
      if (!cc) return;
      try {
        if (!items.has(cc)) {
          const r = await api('/api/labels/render', { method: 'POST', body: { codes: [cc] } });
          items.set(cc, { ...r.labels[0], extra: true, type: (r.labels[0] || {}).type });
        }
        selected.add(cc);
        addIn.value = '';
        paint();
      } catch (err) { fail(err); }
    },
  }, addIn, h('button', { type: 'submit', class: 'btn btn-ghost btn-lg', text: t('add') }));

  root.append(
    h('div', { class: 'view-head' }, h('h1', { text: t('navLabels') }),
      h('div', { class: 'head-acts' }, link('/settings/sheet', { class: 'btn btn-ghost' }, icon('gear', 18), t('sheetSetup')))),
    h('section', { class: 'sec' },
      h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title', text: t('queueTitle') }),
        h('div', { class: 'row-wrap' },
          h('button', { type: 'button', class: 'linkish', text: t('selectAll'), onclick: () => { items.forEach((x) => selected.add(x.code)); paint(); } }),
          h('button', { type: 'button', class: 'linkish', text: t('selectNone'), onclick: () => { selected.clear(); paint(); } }))),
      listBox,
      h('h3', { class: 'sub-title', text: t('reprintAny') }), addForm),
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('startPos') }), h('p', { class: 'muted small', text: t('startPosHint') }), gridBox, countEl),
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('sheetPreview') }), previewBox),
    h('div', { class: 'sticky-actions' }, printBtn),
    markBtn,
    h('p', { class: 'muted small', text: t('printHint') }));
  paint();
  return root;
}, { title: 'navLabels', nav: 'labels' });

