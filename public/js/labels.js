/* Spora - labels: what goes on a jar, mm-exact A4 sheets, start position on a part-used sheet, print. */

import { h, icon, link, $, api, post, route, go, S, store, toast, fail, buzz, confirmSheet, head, searchBox, symEl, typeIcon, isFinished, t, enc } from './ui.js';
import { encode, svgPath } from './qr.js';

const MM = 96 / 25.4;           // CSS px per mm
const PT = 25.4 / 72;           // mm per pt
const FONT = 'Arial, "Helvetica Neue", Helvetica, sans-serif';

/* ---------------------------------------------------------------- label text (always Croatian: labels live on jars in the house) */

export function fmtLabelDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? `${m[3]}.${m[2]}.${m[1]}.` : '';
}

// line 1: G4 · PO · P3 · ←G2     line 2: 20.12.2026. · Zrno (❄ when stored)
export function labelLines(it) {
  const l1 = [it.code, it.strain_abbr, it.generation !== null && it.generation !== undefined && it.strain_abbr ? `P${it.generation}` : null,
    it.parent_code ? `←${it.parent_code.replace(/~\d+$/, '')}` : null].filter(Boolean).join(' · ');
  const l2 = [fmtLabelDate(it.started_on), it.type_name_hr, it.status === 'stored' ? '❄' : null].filter(Boolean).join(' · ');
  return [l1, l2];
}

/* ---------------------------------------------------------------- one label */

export function qrBase() { return (S.boot.settings.publicUrl || location.origin).replace(/\/+$/, ''); }

export const itemUrl = (code) => `${qrBase()}/c/${enc(code)}`;
export const locationUrl = (id) => `${qrBase()}/l/${id}`;

function qrSvg(text, sizeMm) {
  const qr = encode(text, { ecc: 'M' });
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

// qr: the full text in the code (an item or location URL)
export function labelNode(qr, lines, g = S.boot.settings.labelSheet, { outline = g.outline, pos = null } = {}) {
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
  el.append(qrSvg(qr, L.qr), text);
  if (pos !== null) el.dataset.pos = String(pos);
  return el;
}

// on-screen preview of one label at a comfortable size
export function labelPreview(qr, lines, widthPx = Math.min(320, window.innerWidth - 64)) {
  const g = S.boot.settings.labelSheet;
  const k = widthPx / (g.labelW * MM);
  const inner = labelNode(qr, lines, g, { outline: false });
  inner.style.transform = `scale(${k})`;
  inner.style.transformOrigin = '0 0';
  const box = h('div', { class: 'lbl-preview' }, inner);
  Object.assign(box.style, { width: `${widthPx}px`, height: `${g.labelH * MM * k}px` });
  return box;
}

/* ---------------------------------------------------------------- sheets */

const perSheet = (g) => g.cols * g.rows;

// items: [{qr, lines}] placed from start (1-based) in reading order; returns page nodes in mm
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
      if (i === 0) node.append(qrSvg(itemUrl('TEST'), Math.min(g.qrMm, g.labelH - 2 * g.padding)));
    } else {
      node = labelNode(items[i].qr, items[i].lines, g, { pos: slot + 1 });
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

const byCode = (a, b) => a.code.localeCompare(b.code, 'en', { numeric: true });

// ?codes=G4,G5 preselects those; ?loc=3 prints a label for a location; otherwise items never labelled are preselected
route('/labels', async (p, qs) => {
  const g = S.boot.settings.labelSheet;
  const locId = Number(qs.get('loc')) || null;
  const pre = (qs.get('codes') || '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  const all = (await api('/api/items?scope=all')).items;
  const loc = locId ? S.boot.locations.find((l) => l.id === locId) : null;
  // the list offers every item still on the shelf, plus any finished one asked for by code
  const offered = all.filter((it) => !isFinished(it.status) || pre.includes(it.code)).sort(byCode);
  const selected = new Set(loc ? [] : pre.length ? pre : offered.filter((it) => !it.labelled_at).map((it) => it.code));
  let start = Math.min(perSheet(g), Math.max(1, Number(store.get('labelStart')) || 1));
  let q = '';

  const listBox = h('div', { class: 'list' });
  const gridBox = h('div');
  const previewBox = h('div');
  const countEl = h('p', { class: 'muted small' });
  const printBtn = h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block' }, icon('print', 20), t('printLabels'));

  const chosen = () => (loc
    ? [{ qr: locationUrl(loc.id), lines: [loc.name, loc.code || t('location')] }]
    : offered.filter((it) => selected.has(it.code)).map((it) => ({ code: it.code, qr: itemUrl(it.code), lines: labelLines(it) })));

  function paintList() {
    const rows = offered.filter((it) => !q || [it.code, it.strain_abbr, it.strain_name, it.tags].filter(Boolean).join(' ').toLowerCase().includes(q.toLowerCase()));
    listBox.replaceChildren(...(rows.length ? rows.map((it) => {
      const on = selected.has(it.code);
      const [l1, l2] = labelLines(it);
      return h('button', {
        type: 'button', class: `q-item ${on ? 'on' : ''}`, 'aria-pressed': on ? 'true' : 'false',
        onclick: () => { if (on) selected.delete(it.code); else selected.add(it.code); buzz(6); paint(); },
      },
      h('span', { class: 'q-check', text: on ? '✓' : '' }),
      h('span', { class: 'q-ico' }, typeIcon(it.type_icon, 20)),
      h('span', { class: 'q-main' },
        h('span', { class: 'q-lines', text: `${l1}\n${l2}` }),
        h('span', { class: 'muted small' }, symEl(it.status), ' ', it.labelled_at ? t('labelledOn', it.labelled_at.slice(8, 10) + '.' + it.labelled_at.slice(5, 7) + '.') : t('neverLabelled'))));
    }) : [h('p', { class: 'muted pad', text: t('noMatch') })]));
  }

  function paint() {
    const sel = chosen();
    if (!loc) paintList();
    const n = perSheet(g);
    const sheets = sel.length ? Math.ceil((start - 1 + sel.length) / n) : 0;
    countEl.textContent = sel.length ? t('labelsCount', sel.length, sheets, start) : t('labelsNone');
    gridBox.replaceChildren(startGrid(g, start, sel.length, (i) => { start = i; store.set('labelStart', String(i)); paint(); }));
    previewBox.replaceChildren(sel.length ? sheetPreview(sheetPages(sel, start, g), g) : h('span'));
    printBtn.disabled = !sel.length;
  }

  printBtn.addEventListener('click', async () => {
    const sel = chosen();
    if (!sel.length) return;
    await printPages(sheetPages(sel, start, g), g);
    const ok = await confirmSheet(t('printedQ'), [t('printedQNote', sel.length)], t('printedYes'));
    if (!ok) return;
    const n = perSheet(g);
    store.set('labelStart', String(((start - 1 + sel.length) % n) + 1)); // next free spot on a part-used sheet
    try {
      if (!loc) await post('/api/labels/printed', { codes: sel.map((x) => x.code) });
      toast(t('printsRecorded', sel.length));
      go(loc ? `/l/${loc.id}` : '/labels', { replace: true });
    } catch (e) { fail(e); }
  });

  const root = h('div', { class: 'view' },
    head(loc ? `${t('locationLabel')} · ${loc.name}` : t('navLabels'), {
      backTo: loc ? `/l/${loc.id}` : null,
      acts: [link('/settings/sheet', { class: 'btn btn-ghost' }, icon('gear', 18), t('sheetSetup'))],
    }));
  if (!loc) {
    root.append(h('section', { class: 'sec' },
      h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title', text: t('pickItems') }),
        h('div', { class: 'row-wrap' },
          h('button', { type: 'button', class: 'linkish', text: t('selectUnlabelled'), onclick: () => { selected.clear(); offered.filter((it) => !it.labelled_at).forEach((it) => selected.add(it.code)); paint(); } }),
          h('button', { type: 'button', class: 'linkish', text: t('selectNone'), onclick: () => { selected.clear(); paint(); } }))),
      searchBox(t('filterCode'), '', (v) => { q = v; paintList(); }),
      listBox));
  }
  root.append(
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('startPos') }), h('p', { class: 'muted small', text: t('startPosHint') }), gridBox, countEl),
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('sheetPreview') }), previewBox),
    h('div', { class: 'sticky-actions' }, printBtn),
    h('p', { class: 'muted small', text: t('printHint') }));
  paint();
  return root;
}, { title: 'navLabels', nav: 'labels' });
