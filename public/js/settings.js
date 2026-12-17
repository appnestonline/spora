/* Spora - settings: code lists (generic editor driven by the server's field specs), label templates,
   label sheet geometry with a test sheet, and every rule constant. Nothing is deleted: entries are hidden. */

import { h, icon, link, api, route, refresh, S, toast, fail, sheet, field, input, select, numVal, t, lk, fmtNum, loadBoot, isoDate } from './ui.js';
import { renderLine, labelPreview, sheetPages, sheetPreview, printTestSheet } from './labels.js';

const LISTS = [
  ['species', 'species'], ['strain', 'strains'], ['vessel_type', 'vessels'], ['lid_type', 'lids'], ['recipe', 'recipes'],
  ['location', 'locations'], ['workspace', 'workspaces'], ['method', 'methods'], ['contamination', 'contamination'], ['action', 'actions'],
];
const listKey = Object.fromEntries(LISTS);
const ENUM_PREFIX = { substrate_mode: 'sm_', origin: 'or_', produces_type: 'ty_', sterilization_load: 'ld_' };

function head(backHref, backLabel, title) {
  return h('div', { class: 'view-head' }, link(backHref, { class: 'back-link' }, icon('back', 20), backLabel), h('h1', { text: title }));
}

/* ================================================================ index */

route('/settings', async () => {
  const row = (href, label, sub) => link(href, { class: 'more-row' }, h('span', { class: 'more-main' }, h('strong', { text: label }), sub ? h('span', { class: 'muted', text: sub }) : null), icon('next', 18));
  const B = S.boot;
  return h('div', { class: 'view' },
    head('/more', t('navMore'), t('settingsTitle')),
    h('h2', { class: 'sec-title', text: t('setLists') }),
    h('div', { class: 'list' }, ...LISTS.map(([name, key]) => row(`/settings/list/${name}`, t('ls_' + name), t('nEntries', (B[key] || []).length)))),
    h('h2', { class: 'sec-title', text: t('setLabels') }),
    h('div', { class: 'list' },
      row('/settings/templates', t('templatesTitle'), t('templatesSub')),
      row('/settings/sheet', t('sheetSetup'), `${B.settings.labelSheet.labelW} × ${B.settings.labelSheet.labelH} mm · ${B.settings.labelSheet.cols * B.settings.labelSheet.rows}`)),
    h('h2', { class: 'sec-title', text: t('setRules') }),
    h('div', { class: 'list' }, row('/settings/rules', t('rulesTitle'), t('rulesSub'))));
}, { title: 'settingsTitle', nav: 'more' });

/* ================================================================ code lists */

function rowLabel(name, r) {
  const B = S.boot;
  switch (name) {
    case 'species': return [`${r.code} · ${r.latin_name}`, [lk(r, 'name'), t('sm_' + r.substrate_mode)].filter(Boolean).join(' · ')];
    case 'strain': { const sp = B.species.find((x) => x.id === r.species_id); return [r.name, [sp && sp.code, t('or_' + r.origin), r.source_note].filter(Boolean).join(' · ')]; }
    case 'vessel_type': return [r.name, [r.nominal_volume_ml ? `${fmtNum(r.nominal_volume_ml)} ml` : null, r.material, r.code_prefix ? `${t('lf_code_prefix')}: ${r.code_prefix}` : null].filter(Boolean).join(' · ')];
    case 'lid_type': return [r.name, [r.has_port ? t('lf_has_port') : null, r.has_filter ? t('lf_has_filter') : null].filter(Boolean).join(' · ')];
    case 'recipe': return [r.name, [`${fmtNum(r.base_amount)} ${r.base_unit}`, r.label_name, r.sterilization_load && t('ld_' + r.sterilization_load)].filter(Boolean).join(' · ')];
    default: return [`${r.code} · ${lk(r)}`, name === 'contamination' ? lk(r, 'description') : ''];
  }
}

function controlFor(name, key, spec, value, creating, keyField) {
  const B = S.boot;
  let el;
  switch (spec.t) {
    case 'text': el = h('textarea', { class: 'inp', rows: 3, value: value ?? '' }); break;
    case 'bool': {
      const inp = h('input', { type: 'checkbox', checked: !!value });
      return { el: h('label', { class: 'check' }, inp, h('span', { text: t('lf_' + key) })), get: () => inp.checked, plain: true };
    }
    case 'num': case 'int': el = input({ type: 'text', inputmode: 'decimal', value: value ?? '' }); break;
    case 'date': el = input({ type: 'date', value: value || '' }); break;
    case 'enum': el = select(spec.list.map((v) => ({ value: v, label: ENUM_PREFIX[key] ? t(ENUM_PREFIX[key] + v) : v })), { value: value ?? '', empty: '—' }); break;
    case 'fk': el = select((B.species || []).map((s) => ({ value: s.id, label: `${s.code} · ${s.latin_name}` })), { value: value ?? '', empty: '—' }); break;
    default: el = input({ type: 'text', value: value ?? '', maxlength: spec.max || 12, autocapitalize: spec.t === 'code' || spec.t === 'prefix' ? 'characters' : 'sentences' });
  }
  if (key === keyField && !creating) el.disabled = true;
  return {
    el,
    get: () => {
      if (spec.t === 'num' || spec.t === 'int') { const n = numVal(el); if (Number.isNaN(n)) throw new Error(t('errNumber', t('lf_' + key))); return n; }
      return el.value === '' ? null : el.value;
    },
  };
}

function stagesEditor(stages) {
  const rows = S.boot.enums.STAGES.map((st) => {
    const r = (stages || {})[st] || [];
    const a = input({ type: 'text', inputmode: 'numeric', maxlength: 4, value: r[0] ?? '' });
    const b = input({ type: 'text', inputmode: 'numeric', maxlength: 4, value: r[1] ?? '' });
    return { st, a, b };
  });
  return {
    el: h('div', { class: 'stack' }, h('h3', { class: 'sub-title', text: t('stagesTitle') }), h('p', { class: 'muted small', text: t('stagesHint') }),
      ...rows.map(({ st, a, b }) => h('div', { class: 'stage-row' }, h('span', { text: t('sg_' + st) }), a, h('span', { text: '–' }), b, h('span', { class: 'muted', text: t('daysShort') })))),
    get: () => Object.fromEntries(rows.map(({ st, a, b }) => [st, [a.value.trim(), b.value.trim() || a.value.trim()]])),
  };
}

function ingredientsEditor(list) {
  const box = h('div', { class: 'stack' });
  const rows = [];
  const add = (ing = {}) => {
    const r = {
      name: input({ type: 'text', maxlength: 60, value: ing.name || '', placeholder: t('ingredient') }),
      amount: input({ type: 'text', inputmode: 'decimal', value: ing.amount ?? '', placeholder: '5' }),
      unit: input({ type: 'text', maxlength: 10, value: ing.unit || 'g' }),
      notes: input({ type: 'text', maxlength: 200, value: ing.notes || '', placeholder: t('notesShort') }),
    };
    rows.push(r);
    box.append(h('div', { class: 'ing-row' }, r.name, r.amount, r.unit, r.notes));
  };
  (list || []).forEach(add);
  if (!rows.length) add();
  return {
    el: h('div', { class: 'stack' }, h('h3', { class: 'sub-title', text: t('ingredientsTitle') }), h('p', { class: 'muted small', text: t('ingredientsHint') }), box,
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => add() }, icon('plus', 18), t('addIngredient'))),
    get: () => rows.map((r) => ({ name: r.name.value.trim(), amount: r.amount.value.trim().replace(',', '.'), unit: r.unit.value.trim(), notes: r.notes.value.trim() || null }))
      .filter((r) => r.name),
  };
}

async function editEntry(name, row) {
  const spec = S.boot.specs[name];
  const creating = !row;
  const res = await sheet(creating ? t('addEntry', t('ls_' + name)) : rowLabel(name, row)[0], (close) => {
    const ctrls = Object.entries(spec.fields).map(([k, f]) => [k, controlFor(name, k, f, row ? row[k] : (k === 'active' ? 1 : null), creating, spec.key)]);
    const stages = name === 'species' ? stagesEditor(row && row.stages) : null;
    const ings = name === 'recipe' ? ingredientsEditor(row && row.ingredients) : null;
    const form = h('form', {
      class: 'stack', novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        try {
          const body = {};
          for (const [k, c] of ctrls) { if (!creating && k === spec.key) continue; body[k] = c.get(); }
          if (stages) body.stages = stages.get();
          if (ings) body.ingredients = ings.get();
          close(body);
        } catch (err) { fail(err); }
      },
    }, ...ctrls.map(([k, c]) => (c.plain ? c.el : field(t('lf_' + k) + (spec.required.includes(k) ? ' *' : ''), c.el))),
    stages ? stages.el : null, ings ? ings.el : null,
    h('p', { class: 'muted small', text: t('hideNote') }),
    h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') }));
    return form;
  });
  if (!res) return;
  try {
    if (creating) await api(`/api/lookups/${name}`, { method: 'POST', body: res });
    else await api(`/api/lookups/${name}/${encodeURIComponent(row[spec.key])}`, { method: 'PATCH', body: res });
    await loadBoot();
    toast(t('saved'));
    refresh();
  } catch (e) { fail(e); }
}

route('/settings/list/:name', async ({ name }) => {
  const spec = S.boot.specs[name];
  if (!spec) throw new Error(t('notFound'));
  const rows = S.boot[listKey[name]] || [];
  return h('div', { class: 'view' },
    head('/settings', t('settingsTitle'), t('ls_' + name)),
    h('div', { class: 'list' }, ...rows.map((r) => {
      const [a, b] = rowLabel(name, r);
      return h('button', { type: 'button', class: `more-row ${r.active === 0 ? 'inactive' : ''}`, onclick: () => editEntry(name, r) },
        h('span', { class: 'more-main' }, h('strong', { text: a }), b ? h('span', { class: 'muted', text: b }) : null,
          r.active === 0 ? h('span', { class: 'mini-tag', text: t('hidden') }) : null),
        icon('edit', 18));
    })),
    h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block', onclick: () => editEntry(name, null) }, icon('plus', 20), t('addEntry', t('ls_' + name))));
}, { title: 'settingsTitle', nav: 'more' });

/* ================================================================ label templates */

const SAMPLE = {
  MEDIA: { code: 'M3', recipe: 'AGAR 2 %', run: 'R09' },
  CLONE: { code: 'C4', sp: 'PO', p: '1' },
  TRANSFER: { code: 'A2', sp: 'PE', p: '2', parent: 'M2' },
  GRAIN: { code: 'G4', sp: 'PO', p: '3', parent: 'G2', run: 'R10' },
  SUBSTRATE: { code: 'S1', sp: 'PO', p: '4', parent: 'G1', extra: '1,2 kg bukva' },
  WATER: { code: 'W1', sp: 'PO', parent: 'C3' },
  CONTROL: { code: 'M4', run: 'R09' },
  DEFAULT: { code: 'X1', sp: 'PO', p: '2' },
};
function sampleVars(kind) {
  const today = isoDate();
  const plus = (days, months = 0) => { const d = new Date(); d.setMonth(d.getMonth() + months); d.setDate(d.getDate() + days); return isoDate(d); };
  return { code: '', sp: '', strain: '', p: '', parent: '', recipe: '', run: '', inoc: today, ster: today, prep: today, stored: today, extra: '', role: '',
    date: today, check: plus(0, S.boot.settings.waterCheckMonths), until: plus(S.boot.settings.runCheckDays), ...SAMPLE[kind] };
}

route('/settings/templates', async () => {
  const B = S.boot;
  const cards = B.enums.TEMPLATE_KINDS.map((kind) => {
    const tpl = B.templates[kind] || {};
    const ins = ['line1', 'line2', 'line3'].map((k) => input({ type: 'text', maxlength: 120, value: tpl[k] || '', class: 'inp mono' }));
    const prev = h('div', { class: 'tpl-preview' });
    const paint = () => {
      const vars = sampleVars(kind);
      const lines = ins.map((i) => renderLine(i.value.trim(), vars)).filter((l, i) => l || i === 0);
      prev.replaceChildren(labelPreview(vars.code, lines, Math.min(280, window.innerWidth - 80)));
    };
    ins.forEach((i) => i.addEventListener('input', paint));
    paint();
    const save = async () => {
      try {
        await api(`/api/templates/${kind}`, { method: 'PUT', body: { line1: ins[0].value.trim(), line2: ins[1].value.trim() || null, line3: ins[2].value.trim() || null } });
        await loadBoot();
        toast(t('saved'));
      } catch (e) { fail(e); }
    };
    return h('div', { class: 'card tpl-card' },
      h('div', { class: 'sec-head' }, h('strong', { text: t('tk_' + kind) }), h('span', { class: 'muted small', text: kind })),
      ...ins.map((i, n) => field(t('tplLine', n + 1), i)), prev,
      h('button', { type: 'button', class: 'btn btn-ghost', text: t('save'), onclick: save }));
  });
  return h('div', { class: 'view' },
    head('/settings', t('settingsTitle'), t('templatesTitle')),
    h('div', { class: 'card prose' }, h('p', { text: t('tplHelp1') }), h('p', { class: 'mono small', text: '{code} {sp} {strain} {p} {parent} {recipe} {run} {date} {inoc} {ster} {prep} {stored} {check} {until} {extra} {role}' }), h('p', { text: t('tplHelp2') })),
    ...cards);
}, { title: 'templatesTitle', nav: 'more' });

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
    samples = (await api('/api/labels/queue')).queue.slice(0, 6).map((x) => ({ code: x.code, lines: x.lines }));
  } catch {}
  if (!samples.length) samples = [{ code: 'G4', lines: ['G4 · PO · P3 · ←G2', '20.12.2026. · R10'] }, { code: 'M3', lines: ['M3 · AGAR 2 %', 'R09 · 17.12.2026.'] }];
  const ins = Object.fromEntries(SHEET_FIELDS.map((k) => [k, input({ type: 'text', inputmode: 'decimal', value: String(g[k]).replace('.', ',') })]));
  const outline = h('input', { type: 'checkbox', checked: !!g.outline });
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
      await api('/api/settings', { method: 'PUT', body: { labelSheet: v } });
      await loadBoot();
      toast(t('saved'));
    } catch (e) { fail(e); }
  };
  const grp = (title, keys) => h('div', { class: 'stack' }, h('h3', { class: 'sub-title', text: title }),
    h('div', { class: 'grid-2' }, ...keys.map((k) => field(t('sh_' + k), ins[k]))));
  return h('div', { class: 'view' },
    head('/labels', t('navLabels'), t('sheetSetup')),
    h('div', { class: 'card prose' }, h('p', { text: t('sheetHelp1') }), h('p', { text: t('sheetHelp2') })),
    h('h3', { class: 'sub-title', text: t('presets') }),
    h('div', { class: 'row-wrap' }, ...PRESETS.map((p) => h('button', { type: 'button', class: 'btn btn-ghost', text: p.name, onclick: () => preset(p) }))),
    grp(t('shPage'), ['pageW', 'pageH', 'cols', 'rows']),
    grp(t('shLabel'), ['labelW', 'labelH', 'marginTop', 'marginLeft', 'gapX', 'gapY']),
    grp(t('shContent'), ['padding', 'qrMm', 'line1Pt', 'line2Pt']),
    h('label', { class: 'check' }, outline, h('span', { text: t('sh_outline') })),
    h('h3', { class: 'sub-title', text: t('sheetPreview') }), prev,
    h('button', { type: 'button', class: 'btn btn-ghost btn-lg btn-block', onclick: () => { try { printTestSheet(read()); } catch (e) { fail(e); } } }, icon('print', 20), t('printTest')),
    h('div', { class: 'sticky-actions' }, h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block', text: t('save'), onclick: save })));
}, { title: 'sheetSetup', nav: 'labels' });

/* ================================================================ rules and constants */

const RULES = [
  ['setRound', ['uncheckedDays', 'runCheckDays']],
  ['setSter', ['sterDefaultTempC', 'sterRefTempC', 'sterZ']],
  ['setAlerts', ['passageWarn', 'fridgeRefreshDays', 'fridgeWarnAheadDays', 'waterCheckMonths', 'grainUnusedDays']],
  ['setPhotos', ['photoMaxPx', 'photoThumbPx', 'photoQuality']],
];

route('/settings/rules', async () => {
  const B = S.boot;
  const s = B.settings;
  const D = B.defaults;
  const ins = {};
  const numField = (k) => {
    ins[k] = input({ type: 'text', inputmode: 'decimal', value: String(s[k]).replace('.', ',') });
    return field(t('set_' + k), ins[k], t('defaultIs', String(D[k]).replace('.', ',')));
  };
  const targets = Object.fromEntries(B.enums.LOADS.map((l) => [l, input({ type: 'text', inputmode: 'decimal', value: String(s.sterTargets[l]) })]));
  const marker = input({ type: 'text', maxlength: 40, value: s.fridgeMarker || '' });
  const url = input({ type: 'url', maxlength: 200, value: s.publicUrl || '', placeholder: 'https://spora.appnest.online' });
  const save = async () => {
    try {
      const body = {};
      for (const [k, inp] of Object.entries(ins)) {
        const n = numVal(inp);
        if (n === null || Number.isNaN(n)) throw new Error(t('errNumber', t('set_' + k)));
        if (n !== s[k]) body[k] = n;
      }
      const st = {};
      for (const [l, inp] of Object.entries(targets)) { const n = numVal(inp); if (n === null || Number.isNaN(n)) throw new Error(t('errNumber', t('ld_' + l))); st[l] = n; }
      if (JSON.stringify(st) !== JSON.stringify(s.sterTargets)) body.sterTargets = st;
      if (marker.value.trim() !== (s.fridgeMarker || '')) body.fridgeMarker = marker.value.trim();
      if (url.value.trim() !== (s.publicUrl || '')) body.publicUrl = url.value.trim();
      if (!Object.keys(body).length) { toast(t('noChanges')); return; }
      await api('/api/settings', { method: 'PUT', body });
      await loadBoot();
      toast(t('saved'));
      refresh();
    } catch (e) { fail(e); }
  };
  return h('div', { class: 'view' },
    head('/settings', t('settingsTitle'), t('rulesTitle')),
    ...RULES.map(([title, keys]) => h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t(title) }), h('div', { class: 'grid-2' }, ...keys.map(numField)))),
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('setTargets') }), h('p', { class: 'muted small', text: t('setTargetsHint') }),
      h('div', { class: 'grid-2' }, ...B.enums.LOADS.map((l) => field(t('ld_' + l), targets[l], t('defaultIs', D.sterTargets[l])))))
    ,
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('setLabelsRules') }),
      field(t('set_fridgeMarker'), marker, t('fridgeMarkerHint', D.fridgeMarker)),
      field(t('set_publicUrl'), url, t('publicUrlHint'))),
    h('div', { class: 'sticky-actions' }, h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block', text: t('save'), onclick: save })));
}, { title: 'rulesTitle', nav: 'more' });
