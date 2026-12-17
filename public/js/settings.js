/* Spora - settings: label printing and the sheet, item types, trash, data and backup, about. */

import {
  h, icon, typeIcon, link, api, post, patch, route, go, refresh, S, toast, fail, confirmSheet, field, input, toggle,
  head, numVal, t, lang, fmtDate, typeName, loadBoot, enc,
} from './ui.js';
import { sheetPages, sheetPreview, printTestSheet, itemUrl, labelLines } from './labels.js';

/* ================================================================ index */

route('/settings', async () => {
  const B = S.boot;
  const row = (href, ico, label, sub) => link(href, { class: 'more-row' }, icon(ico), h('span', { class: 'more-main' }, h('strong', { text: label }), sub ? h('span', { class: 'muted', text: sub }) : null), icon('next', 18));
  const g = B.settings.labelSheet;
  return h('div', { class: 'view' },
    head(t('navSettings')),
    h('h2', { class: 'sec-title', text: t('setLabels') }),
    h('div', { class: 'list' },
      row('/labels', 'label', t('navLabels'), t('labelsSub')),
      row('/settings/sheet', 'print', t('sheetSetup'), `${String(g.labelW).replace('.', ',')} × ${String(g.labelH).replace('.', ',')} mm · ${g.cols * g.rows}`)),
    h('h2', { class: 'sec-title', text: t('setItems') }),
    h('div', { class: 'list' },
      row('/settings/types', 'types', t('itemTypes'), t('nTypes', B.types.length)),
      row('/settings/photos', 'camera', t('setPhotos'), `${B.settings.photoMaxPx} px`)),
    h('h2', { class: 'sec-title', text: t('setData') }),
    h('div', { class: 'list' },
      row('/settings/trash', 'bin', t('trash'), t('trashSub')),
      row('/settings/data', 'data', t('dataBackup'), t('dataSub'))),
    h('h2', { class: 'sec-title', text: t('setAbout') }),
    h('div', { class: 'card about' },
      h('p', {}, h('strong', { text: 'Spora' }), ` ${B.version}`),
      h('p', { class: 'muted small', text: t('aboutText') }),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => window.dispatchEvent(new Event('spora:logout')) }, icon('logout', 18), t('logout'))));
}, { title: 'navSettings', nav: 'settings' });

/* ================================================================ label sheet */

const PRESETS = [
  { name: '24 · 70 × 37', g: { pageW: 210, pageH: 297, cols: 3, rows: 8, labelW: 70, labelH: 37, marginTop: 0.5, marginLeft: 0, gapX: 0, gapY: 0 } },
  { name: '24 · 70 × 36', g: { pageW: 210, pageH: 297, cols: 3, rows: 8, labelW: 70, labelH: 36, marginTop: 4.5, marginLeft: 0, gapX: 0, gapY: 0 } },
  { name: '21 · 70 × 42,4', g: { pageW: 210, pageH: 297, cols: 3, rows: 7, labelW: 70, labelH: 42.4, marginTop: 0.1, marginLeft: 0, gapX: 0, gapY: 0 } },
  { name: '21 · 63,5 × 38,1', g: { pageW: 210, pageH: 297, cols: 3, rows: 7, labelW: 63.5, labelH: 38.1, marginTop: 15.15, marginLeft: 7.2, gapX: 2.5, gapY: 0 } },
];
const SHEET_FIELDS = ['pageW', 'pageH', 'cols', 'rows', 'labelW', 'labelH', 'marginTop', 'marginLeft', 'gapX', 'gapY', 'padding', 'qrMm', 'line1Pt', 'line2Pt'];

route('/settings/sheet', async () => {
  const B = S.boot;
  let g = { ...B.settings.labelSheet };
  let samples = [];
  try {
    samples = (await api('/api/items?scope=active')).items.slice(0, 6).map((it) => ({ qr: itemUrl(it.code), lines: labelLines(it) }));
  } catch {}
  if (!samples.length) samples = [{ qr: itemUrl('G4'), lines: ['G4 · PO · P3 · ←G2', '20.12.2026. · Zrno'] }, { qr: itemUrl('M3'), lines: ['M3', '17.12.2026. · Podloga (prazna)'] }];
  const ins = Object.fromEntries(SHEET_FIELDS.map((k) => [k, input({ type: 'text', inputmode: 'decimal', value: String(g[k]).replace('.', ',') })]));
  const outline = h('input', { type: 'checkbox', checked: !!g.outline });
  const url = input({ type: 'url', maxlength: 200, value: B.settings.publicUrl || '', placeholder: 'https://spora.appnest.online' });
  const prev = h('div');
  const read = () => {
    const out = { ...g };
    for (const k of SHEET_FIELDS) { const n = numVal(ins[k]); if (n === null || Number.isNaN(n)) throw new Error(t('errNumber', t('sh_' + k))); out[k] = n; }
    out.outline = outline.checked;
    return out;
  };
  const paint = () => {
    try { g = read(); } catch { return; }
    prev.replaceChildren(sheetPreview(sheetPages(samples, 1, g), g));
  };
  Object.values(ins).forEach((i) => i.addEventListener('input', paint));
  outline.addEventListener('change', paint);
  const preset = (p) => { Object.entries(p.g).forEach(([k, v]) => { ins[k].value = String(v).replace('.', ','); }); paint(); };
  paint();
  const save = async () => {
    try {
      const v = read();
      await api('/api/settings', { method: 'PUT', body: { labelSheet: v, publicUrl: url.value.trim() } });
      await loadBoot();
      toast(t('saved'));
    } catch (e) { fail(e); }
  };
  const grp = (title, keys) => h('div', { class: 'stack' }, h('h3', { class: 'sub-title', text: title }),
    h('div', { class: 'grid-2' }, ...keys.map((k) => field(t('sh_' + k), ins[k]))));
  return h('div', { class: 'view' },
    head(t('sheetSetup'), { backTo: '/settings', backLabel: t('navSettings') }),
    h('div', { class: 'card prose' }, h('p', { text: t('sheetHelp1') }), h('p', { text: t('sheetHelp2') })),
    h('h3', { class: 'sub-title', text: t('presets') }),
    h('div', { class: 'row-wrap' }, ...PRESETS.map((p) => h('button', { type: 'button', class: 'btn btn-ghost', text: p.name, onclick: () => preset(p) }))),
    grp(t('shPage'), ['pageW', 'pageH', 'cols', 'rows']),
    grp(t('shLabel'), ['labelW', 'labelH', 'marginTop', 'marginLeft', 'gapX', 'gapY']),
    grp(t('shContent'), ['padding', 'qrMm', 'line1Pt', 'line2Pt']),
    h('label', { class: 'check' }, outline, h('span', { text: t('sh_outline') })),
    field(t('set_publicUrl'), url, t('publicUrlHint')),
    h('h3', { class: 'sub-title', text: t('sheetPreview') }), prev,
    h('button', { type: 'button', class: 'btn btn-ghost btn-lg btn-block', onclick: () => { try { printTestSheet(read()); } catch (e) { fail(e); } } }, icon('print', 20), t('printTest')),
    h('div', { class: 'sticky-actions' }, h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block', text: t('save'), onclick: save })));
}, { title: 'sheetSetup', nav: 'settings' });

/* ================================================================ item types */

route('/settings/types', async () => {
  const B = S.boot;
  return h('div', { class: 'view' },
    head(t('itemTypes'), { backTo: '/settings', backLabel: t('navSettings') }),
    h('p', { class: 'muted small', text: t('typesHint') }),
    h('div', { class: 'list' }, ...B.types.map((ty) => link(`/settings/types/${ty.id}`, { class: 'irow' },
      h('span', { class: 'irow-ico' }, typeIcon(ty.icon, 24)),
      h('span', { class: 'irow-main' },
        h('span', { class: 'irow-top' }, h('strong', { text: typeName(ty) }), h('span', { class: 'irow-strain', text: ty.prefix })),
        h('span', { class: 'irow-sub', text: [ty.colonize_days ? `${ty.colonize_days} ${t('daysShort')}` : null, ty.in_planner ? t('inPlanner') : null, t('nItems', ty.item_count)].filter(Boolean).join(' · ') })),
      icon('next', 18)))),
    link('/settings/types/new', { class: 'btn btn-primary btn-lg btn-block' }, icon('plus', 20), t('newType')));
}, { title: 'itemTypes', nav: 'settings' });

function typeForm(ty) {
  const B = S.boot;
  const creating = !ty.id;
  const prefix = input({ type: 'text', value: ty.prefix || '', maxlength: 3, autocapitalize: 'characters', class: 'inp code-inp', required: true, disabled: !creating && ty.item_count > 0 });
  const nameHr = input({ type: 'text', value: ty.name_hr || '', maxlength: 40, required: true });
  const nameEn = input({ type: 'text', value: ty.name_en || '', maxlength: 40, required: true });
  let iconName = ty.icon || 'jar';
  const iconBox = h('div', { class: 'chips chips-icons', role: 'radiogroup' });
  const paintIcons = () => iconBox.replaceChildren(...B.icons.map((n) => h('button', {
    type: 'button', class: `chip chip-icon ${n === iconName ? 'on' : ''}`, 'aria-label': n, title: n, role: 'radio', 'aria-checked': n === iconName ? 'true' : 'false',
    onclick: () => { iconName = n; paintIcons(); },
  }, typeIcon(n, 22))));
  paintIcons();
  const days = input({ type: 'number', inputmode: 'numeric', min: 1, max: 365, value: ty.colonize_days ?? '' });
  const planner = toggle(t('showInPlanner'), creating ? true : !!ty.in_planner);
  const sort = input({ type: 'number', inputmode: 'numeric', value: ty.sort ?? (B.types.length + 1) * 10 });
  return h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try {
      const body = { name_hr: nameHr.value, name_en: nameEn.value, icon: iconName, colonize_days: days.value === '' ? null : Number(days.value), in_planner: planner.input.checked, sort: Number(sort.value) || 0 };
      if (!prefix.disabled) body.prefix = prefix.value;
      if (creating) await post('/api/item_type', body); else await patch(`/api/item_type/${ty.id}`, body);
      await loadBoot();
      toast(t('saved'));
      go('/settings/types', { replace: true });
    } catch (err) { fail(err); }
  } },
  h('div', { class: 'grid-2' }, field(t('codePrefix'), prefix, creating ? t('prefixHint') : ty.item_count ? t('prefixFixed') : null), field(t('colonizeDays'), days, t('colonizeDaysHint'))),
  h('div', { class: 'grid-2' }, field(t('nameHr'), nameHr), field(t('nameEn'), nameEn)),
  field(t('icon'), iconBox),
  planner.el,
  field(t('sortOrder'), sort),
  h('div', { class: 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') })));
}

route('/settings/types/new', async () => h('div', { class: 'view' }, head(t('newType'), { backTo: '/settings/types', backLabel: t('itemTypes') }), typeForm({})),
  { title: 'newType', nav: 'settings' });

route('/settings/types/:id', async ({ id }) => {
  const ty = S.boot.types.find((x) => x.id === Number(id)) || await api(`/api/item_type/${Number(id)}`);
  const trash = async () => {
    if (!(await confirmSheet(t('trashQ', typeName(ty)), [t('trashTypeNote')], t('toTrash'), { danger: true }))) return;
    try { await post(`/api/item_type/${ty.id}/trash`); await loadBoot(); go('/settings/types', { replace: true }); } catch (e) { fail(e); }
  };
  return h('div', { class: 'view' }, head(typeName(ty), { backTo: '/settings/types', backLabel: t('itemTypes') }), typeForm(ty),
    h('button', { type: 'button', class: 'btn btn-ghost btn-block danger-btn', onclick: trash }, icon('bin', 18), t('toTrash')));
}, { title: 'itemTypes', nav: 'settings' });

/* ================================================================ photos */

route('/settings/photos', async () => {
  const s = S.boot.settings;
  const max = input({ type: 'number', inputmode: 'numeric', min: 800, max: 6000, value: s.photoMaxPx });
  const thumb = input({ type: 'number', inputmode: 'numeric', min: 160, max: 1200, value: s.photoThumbPx });
  const qual = input({ type: 'text', inputmode: 'decimal', value: String(s.photoQuality).replace('.', ',') });
  return h('div', { class: 'view' }, head(t('setPhotos'), { backTo: '/settings', backLabel: t('navSettings') }),
    h('p', { class: 'muted small', text: t('photosHint') }),
    h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const qv = numVal(qual);
        if (qv === null || Number.isNaN(qv)) throw new Error(t('errNumber', t('photoQuality')));
        await api('/api/settings', { method: 'PUT', body: { photoMaxPx: Number(max.value), photoThumbPx: Number(thumb.value), photoQuality: qv } });
        await loadBoot();
        toast(t('saved'));
      } catch (err) { fail(err); }
    } },
    h('div', { class: 'grid-2' }, field(t('photoMaxPx'), max), field(t('photoThumbPx'), thumb)),
    field(t('photoQuality'), qual, '0,5 – 0,95'),
    h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') })));
}, { title: 'setPhotos', nav: 'settings' });

/* ================================================================ trash */

route('/settings/trash', async () => {
  const d = await api('/api/trash');
  const restore = async (url, name) => {
    try {
      const r = await post(url);
      await loadBoot();
      toast(r.code && r.code !== name.split(' · ')[0] ? t('restoredAs', r.code) : t('restored', name));
      refresh();
    } catch (e) { fail(e); }
  };
  const group = (title, rows, label, url) => (rows.length ? h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: `${title} · ${rows.length}` }),
    h('div', { class: 'list' }, ...rows.map((r) => h('div', { class: 'irow' },
      h('span', { class: 'irow-main' }, h('strong', { text: label(r) }), h('span', { class: 'irow-sub', text: t('trashedOn', fmtDate(r.deleted_at.slice(0, 10))) })),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => restore(url(r), label(r)) }, icon('restore', 18), t('restore')))))) : null);
  const any = Object.values(d).some((x) => x.length);
  return h('div', { class: 'view' }, head(t('trash'), { backTo: '/settings', backLabel: t('navSettings') }),
    h('p', { class: 'muted small', text: t('trashHint') }),
    any ? null : h('p', { class: 'muted center pad', text: t('trashEmpty') }),
    group(t('items'), d.items, (r) => [r.code.replace(/~\d+$/, ''), r.strain_abbr, /~\d+$/.test(r.code) ? t('codeTakenShort') : null].filter(Boolean).join(' · '), (r) => `/api/items/${enc(r.code)}/restore`),
    group(t('navStrains'), d.strains, (r) => r.name, (r) => `/api/strain/${r.id}/restore`),
    group(t('navLocations'), d.locations, (r) => r.name, (r) => `/api/location/${r.id}/restore`),
    group(t('tabSupplies'), d.supplies, (r) => r.name, (r) => `/api/supply/${r.id}/restore`),
    group(t('tabRecipes'), d.recipes, (r) => r.name, (r) => `/api/recipe/${r.id}/restore`),
    group(t('vendors'), d.vendors, (r) => r.name, (r) => `/api/vendor/${r.id}/restore`),
    group(t('itemTypes'), d.item_types, (r) => `${r.prefix} · ${lang() === 'hr' ? r.name_hr : r.name_en}`, (r) => `/api/item_type/${r.id}/restore`));
}, { title: 'trash', nav: 'settings' });

/* ================================================================ data */

route('/settings/data', async () => {
  const dl = (href, ico, title, sub) => h('a', { class: 'more-row', href, download: '' }, icon(ico), h('span', { class: 'more-main' }, h('strong', { text: title }), h('span', { class: 'muted', text: sub })));
  return h('div', { class: 'view' }, head(t('dataBackup'), { backTo: '/settings', backLabel: t('navSettings') }),
    h('div', { class: 'list' },
      dl('/api/backup', 'data', t('backupZip'), t('backupSub')),
      dl('/api/export/csv', 'data', t('exportCsv'), t('exportCsvSub')),
      dl('/api/export/json', 'data', t('exportJson'), t('exportJsonSub'))),
    h('div', { class: 'card prose' }, h('p', { text: t('backupHelp1') }), h('p', { text: t('backupHelp2') })));
}, { title: 'dataBackup', nav: 'settings' });
