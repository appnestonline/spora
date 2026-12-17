/* Spora - inventory: supplies (stock, low warning, vendors), recipes (subtract supplies when items are made), harvests. */

import {
  h, icon, link, api, post, patch, route, go, back, refresh, S, store, toast, fail, sheet, confirmSheet, field, input, textarea,
  select, toggle, head, fab, tabs, searchBox, emptyState, typeName, typeById, t, enc, loadBoot, fmtNum, fmtDate, numVal,
} from './ui.js';

const qty = (s) => (s.unlimited ? t('untracked') : `${fmtNum(s.quantity, 3)} ${t('unit_' + s.unit)}`);

async function trashThing(kind, id, name, backTo) {
  if (!(await confirmSheet(t('trashQ', name), [t('trashNote')], t('toTrash'), { danger: true }))) return;
  try { await post(`/api/${kind}/${id}/trash`); await loadBoot(); toast(t('trashed', name)); go(backTo, { replace: true }); } catch (e) { fail(e); }
}

function invTabs(cur) {
  return tabs([
    { key: 'supplies', href: '/inventory', label: t('tabSupplies') },
    { key: 'recipes', href: '/inventory/recipes', label: t('tabRecipes') },
    { key: 'harvests', href: '/inventory/harvests', label: t('tabHarvests') },
  ], cur);
}

/* ================================================================ supplies */

route('/inventory', async () => {
  const supplies = (await api('/api/supplies')).supplies;
  let q = '';
  let lowFirst = store.get('lowFirst') === '1';
  const list = h('div', { class: 'list' });
  const paint = () => {
    const rows = supplies.filter((s) => !q || [s.name, s.tags, s.notes, s.vendor_name, s.location_name].filter(Boolean).join(' ').toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => (lowFirst ? b.is_low - a.is_low : 0) || a.name.localeCompare(b.name, 'hr'));
    list.replaceChildren(...(rows.length ? rows.map((s) => link(`/supplies/${s.id}`, { class: 'irow' },
      h('span', { class: 'irow-main' },
        h('span', { class: 'irow-top' }, h('strong', { text: s.name }), s.is_low ? h('span', { class: 'badge badge-warn', text: t('lowStock') }) : null),
        h('span', { class: 'irow-sub', text: [s.location_name, s.vendor_name, s.tags].filter(Boolean).join(' · ') })),
      h('span', { class: `qty ${s.unlimited ? 'muted' : s.quantity <= 0 ? 'bad' : ''}`, text: qty(s) }))) : [emptyState(supplies.length ? t('noMatch') : t('suppliesEmpty'))]));
  };
  const low = toggle(t('lowFirst'), lowFirst, { onChange: (v) => { lowFirst = v; store.set('lowFirst', v ? '1' : '0'); paint(); } });
  paint();
  return h('div', { class: 'view' }, head(t('navInventory')), invTabs('supplies'),
    link('/vendors', { class: 'row-link card' }, icon('vendor', 20), h('strong', { text: t('vendors') }), icon('next', 18)),
    searchBox(t('filterName'), '', (v) => { q = v; paint(); }),
    low.el, list, fab('/supplies/new', t('newSupply')));
}, { title: 'navInventory', nav: 'inventory' });

function supplyForm(s, onSaved) {
  const B = S.boot;
  const name = input({ type: 'text', value: s.name || '', maxlength: 80, required: true });
  const unit = select(B.units.map((u) => ({ value: u, label: t('unit_' + u) })), { value: s.unit || 'g' });
  const loc = select(B.locations.map((l) => ({ value: l.id, label: l.name })), { value: s.location_id || '', empty: t('noLocation') });
  const vendorSel = select([], {});
  const tagsIn = input({ type: 'text', value: s.tags || '', maxlength: 300, list: 'dl-tags' });
  const unlimited = toggle(t('unlimited'), !!s.unlimited, { onChange: (v) => { stockBox.hidden = v; } });
  const startQty = input({ type: 'text', inputmode: 'decimal', value: '', placeholder: '0' });
  const lowLevel = input({ type: 'text', inputmode: 'decimal', value: s.low_level ?? '' });
  const lowWarn = toggle(t('lowWarn'), !!s.low_warn);
  const reorder = input({ type: 'url', value: s.reorder_url || '', maxlength: 500, placeholder: 'https://' });
  const cost = input({ type: 'text', inputmode: 'decimal', value: s.cost_per_unit ?? '' });
  const notes = textarea({ rows: 2, value: s.notes || '' });
  api('/api/vendors').then((r) => {
    vendorSel.replaceChildren(h('option', { value: '', text: t('noVendor') }), ...r.vendors.map((v) => h('option', { value: String(v.id), text: v.name, selected: v.id === s.vendor_id })));
  }).catch(() => {});
  const stockBox = h('div', { class: 'stack', hidden: !!s.unlimited },
    s.id ? null : field(t('startQty'), startQty),
    h('div', { class: 'grid-2' }, field(t('lowLevel'), lowLevel), h('div', { class: 'field' }, h('span', { text: ' ' }), lowWarn.el)));
  return h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try {
      const n = (el) => { const v = numVal(el); if (Number.isNaN(v)) throw new Error(t('errNumber', el.value)); return v; };
      const body = { name: name.value, unit: unit.value, location_id: loc.value || null, vendor_id: vendorSel.value || null, tags: tagsIn.value,
        unlimited: unlimited.input.checked, low_level: n(lowLevel), low_warn: lowWarn.input.checked, reorder_url: reorder.value, cost_per_unit: n(cost), notes: notes.value };
      if (!s.id) body.quantity = n(startQty);
      const r = s.id ? await patch(`/api/supply/${s.id}`, body) : await post('/api/supply', body);
      await loadBoot();
      toast(t('saved'));
      onSaved(r.id);
    } catch (err) { fail(err); }
  } },
  h('div', { class: 'grid-2 grid-name' }, field(t('name'), name), field(t('baseUnit'), unit)),
  h('div', { class: 'grid-2' }, field(t('location'), loc), field(t('vendor'), vendorSel)),
  field(t('tags'), tagsIn),
  h('div', { class: 'card stack' }, h('h3', { class: 'card-title', text: t('stockSettings') }), unlimited.el, stockBox,
    field(t('reorderLink'), reorder)),
  field(t('costPerUnit'), cost),
  field(t('notes'), notes),
  h('datalist', { id: 'dl-tags' }, ...B.tags.map((x) => h('option', { value: x }))),
  h('div', { class: s.id ? '' : 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') })));
}

route('/supplies/new', async () => h('div', { class: 'view' }, head(t('newSupply'), { backTo: '/inventory', backLabel: t('navInventory') }),
  supplyForm({}, () => go('/inventory', { replace: true }))), { title: 'newSupply', nav: 'inventory' });

function adjustSheet(s) {
  return sheet(t('adjustQty'), (close) => {
    const amount = input({ type: 'text', inputmode: 'decimal', placeholder: '0', class: 'inp inp-xl' });
    const note = input({ type: 'text', maxlength: 300, placeholder: t('adjustNotePh') });
    setTimeout(() => amount.focus(), 60);
    const send = async (mode) => {
      const v = numVal(amount);
      if (v === null || Number.isNaN(v)) { amount.focus(); return; }
      try {
        await post(`/api/supplies/${s.id}/adjust`, mode === 'set' ? { set: v, note: note.value } : { delta: mode === 'add' ? v : -v, note: note.value });
        close(true);
      } catch (e) { fail(e); }
    };
    return h('div', { class: 'stack' },
      h('p', { class: 'muted', text: `${t('now')}: ${qty(s)}` }),
      h('div', { class: 'row-2 row-center-v' }, amount, h('strong', { text: t('unit_' + s.unit) })),
      note,
      h('div', { class: 'grid-3-even' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-lg', text: `− ${t('remove')}`, onclick: () => send('sub') }),
        h('button', { type: 'button', class: 'btn btn-ghost btn-lg', text: `+ ${t('add')}`, onclick: () => send('add') }),
        h('button', { type: 'button', class: 'btn btn-primary btn-lg', text: t('setTo'), onclick: () => send('set') })));
  });
}

route('/supplies/:id', async ({ id }) => {
  const d = await api(`/api/supplies/${Number(id)}`);
  const s = d.supply;
  const reason = (m) => (m.reason === 'recipe' ? t('mv_recipe') : m.reason === 'start' ? t('mv_start') : t('mv_adjust'));
  return h('div', { class: 'view' },
    head(s.name, { backTo: '/inventory', backLabel: t('navInventory') }),
    h('div', { class: 'card qty-card' },
      h('span', { class: 'qty-big', text: qty(s) }),
      s.unlimited ? null : h('button', { type: 'button', class: 'btn btn-primary btn-lg', onclick: () => adjustSheet(s).then((ok) => { if (ok) refresh(); }) }, t('adjustQty')),
      s.reorder_url ? h('a', { class: 'btn btn-ghost', href: s.reorder_url, target: '_blank', rel: 'noopener noreferrer' }, icon('link', 18), t('reorder')) : null),
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('details') }), supplyForm(s, () => back('/inventory'))),
    d.moves.length ? h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('stockHistory') }),
      h('table', { class: 'tbl' }, h('tbody', {}, ...d.moves.map((m) => h('tr', {},
        h('td', { text: fmtDate(m.day) }),
        h('td', {}, reason(m), m.item_code ? h('span', {}, ' · ', link(`/c/${enc(m.item_code)}`, { class: 'code-link', text: m.item_code })) : null, m.note ? h('div', { class: 'muted small', text: m.note }) : null),
        h('td', { class: `num ${m.delta < 0 ? 'bad' : 'ok'}`, text: `${m.delta > 0 ? '+' : ''}${fmtNum(m.delta, 3)}` }),
        h('td', { class: 'num muted', text: fmtNum(m.quantity_after, 3) })))))) : null,
    h('button', { type: 'button', class: 'btn btn-ghost btn-block danger-btn', onclick: () => trashThing('supply', s.id, s.name, '/inventory') }, icon('bin', 18), t('toTrash')));
}, { title: 'navInventory', nav: 'inventory' });

/* ================================================================ vendors */

route('/vendors', async () => {
  const vendors = (await api('/api/vendors')).vendors;
  const name = input({ type: 'text', maxlength: 80, placeholder: t('vendorName') });
  return h('div', { class: 'view' }, head(t('vendors'), { backTo: '/inventory', backLabel: t('navInventory') }),
    vendors.length ? h('div', { class: 'list' }, ...vendors.map((v) => link(`/vendors/${v.id}`, { class: 'irow' },
      h('span', { class: 'irow-ico' }, icon('vendor', 22)),
      h('span', { class: 'irow-main' }, h('strong', { text: v.name }), v.url ? h('span', { class: 'irow-sub', text: v.url }) : null),
      h('span', { class: 'count-pill', text: String(v.supply_count) })))) : emptyState(t('noVendors')),
    h('form', { class: 'row-2', onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      try { await post('/api/vendor', { name: name.value }); refresh(); } catch (err) { fail(err); }
    } }, name, h('button', { type: 'submit', class: 'btn btn-primary btn-lg', text: t('add') })));
}, { title: 'vendors', nav: 'inventory' });

route('/vendors/:id', async ({ id }) => {
  const v = await api(`/api/vendor/${Number(id)}`);
  const name = input({ type: 'text', value: v.name, maxlength: 80, required: true });
  const url = input({ type: 'url', value: v.url || '', maxlength: 500, placeholder: 'https://' });
  const notes = textarea({ rows: 3, value: v.notes || '' });
  return h('div', { class: 'view' }, head(v.name, { backTo: '/vendors', backLabel: t('vendors') }),
    h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try { await patch(`/api/vendor/${v.id}`, { name: name.value, url: url.value, notes: notes.value }); toast(t('saved')); back('/vendors'); } catch (err) { fail(err); }
    } }, field(t('name'), name), field(t('website'), url), field(t('notes'), notes),
    h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') })),
    h('button', { type: 'button', class: 'btn btn-ghost btn-block danger-btn', onclick: () => trashThing('vendor', v.id, v.name, '/vendors') }, icon('bin', 18), t('toTrash')));
}, { title: 'vendors', nav: 'inventory' });

/* ================================================================ recipes */

route('/inventory/recipes', async () => {
  const recipes = (await api('/api/recipes')).recipes;
  return h('div', { class: 'view' }, head(t('navInventory')), invTabs('recipes'),
    recipes.length ? h('div', { class: 'list' }, ...recipes.map((r) => link(`/recipes/${r.id}`, { class: 'irow' },
      h('span', { class: 'irow-main' }, h('strong', { text: r.name }),
        h('span', { class: 'irow-sub', text: [typeById(r.type_id) ? typeName(typeById(r.type_id)) : null, r.yields].filter(Boolean).join(' · ') }),
        h('span', { class: 'irow-meta', text: r.ingredients.map((g) => `${g.name} ${fmtNum(g.amount, 3)} ${t('unit_' + g.unit)}`).join(' · ') })),
      icon('next', 18)))) : emptyState(t('noRecipes')),
    h('p', { class: 'muted small', text: t('recipesHint') }),
    fab('/recipes/new', t('newRecipe')));
}, { title: 'tabRecipes', nav: 'inventory' });

async function recipeForm(r, onSaved) {
  const B = S.boot;
  const supplies = (await api('/api/supplies')).supplies;
  const name = input({ type: 'text', value: r.name || '', maxlength: 80, required: true });
  const typeSel = select(B.types.map((x) => ({ value: x.id, label: typeName(x) })), { value: r.type_id || '', empty: t('anyType') });
  const yields = input({ type: 'text', value: r.yields || '', maxlength: 120, placeholder: '250 ml' });
  const instr = textarea({ rows: 4, value: r.instructions || '' });
  const rowsBox = h('div', { class: 'stack' });
  const rows = [];
  const addRow = (g = {}) => {
    const sup = select(supplies.map((s) => ({ value: s.id, label: s.name })), { value: g.supply_id || '', empty: t('notInStock') });
    const nm = input({ type: 'text', value: g.supply_id ? '' : g.name || '', maxlength: 80, placeholder: t('ingredientName') });
    const amt = input({ type: 'text', inputmode: 'decimal', value: g.amount ?? '', placeholder: '0', class: 'inp inp-num' });
    const un = select(B.units.map((u) => ({ value: u, label: t('unit_' + u) })), { value: g.unit || 'g', class: 'inp inp-unit' });
    const syncName = () => { nm.hidden = !!sup.value; if (sup.value) { const s = supplies.find((x) => String(x.id) === sup.value); if (s) un.value = s.unit; } };
    sup.addEventListener('change', syncName);
    const row = { sup, nm, amt, un };
    const el = h('div', { class: 'ing-row card' }, sup, nm, h('div', { class: 'ing-amt' }, amt, un,
      h('button', { type: 'button', class: 'btn btn-ghost', 'aria-label': t('remove'), onclick: () => { rows.splice(rows.indexOf(row), 1); el.remove(); } }, icon('bin', 18))));
    row.el = el;
    rows.push(row);
    rowsBox.append(el);
    syncName();
  };
  (r.ingredients || []).forEach(addRow);
  if (!rows.length) addRow();
  return h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try {
      const ingredients = rows.map((x) => {
        const a = numVal(x.amt);
        if (Number.isNaN(a)) throw new Error(t('errNumber', x.amt.value));
        return { supply_id: x.sup.value ? Number(x.sup.value) : null, name: x.sup.value ? null : x.nm.value, amount: a || 0, unit: x.un.value };
      }).filter((x) => x.supply_id || (x.name && x.name.trim()));
      const body = { name: name.value, type_id: typeSel.value || null, yields: yields.value, instructions: instr.value, ingredients };
      const res = r.id ? await patch(`/api/recipe/${r.id}`, body) : await post('/api/recipe', body);
      await loadBoot();
      toast(t('saved'));
      onSaved(res.id);
    } catch (err) { fail(err); }
  } },
  field(t('name'), name),
  h('div', { class: 'grid-2' }, field(t('forType'), typeSel), field(t('yields'), yields)),
  h('h3', { class: 'sub-title', text: t('ingredients') }),
  rowsBox,
  h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => addRow() }, icon('plus', 18), t('addIngredient')),
  field(t('instructions'), instr),
  h('div', { class: r.id ? '' : 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') })));
}

route('/recipes/new', async () => h('div', { class: 'view' }, head(t('newRecipe'), { backTo: '/inventory/recipes', backLabel: t('tabRecipes') }),
  await recipeForm({}, () => go('/inventory/recipes', { replace: true }))), { title: 'newRecipe', nav: 'inventory' });

route('/recipes/:id', async ({ id }) => {
  const r = await api(`/api/recipe/${Number(id)}`);
  return h('div', { class: 'view' }, head(r.name, { backTo: '/inventory/recipes', backLabel: t('tabRecipes') }),
    await recipeForm(r, () => back('/inventory/recipes')),
    h('button', { type: 'button', class: 'btn btn-ghost btn-block danger-btn', onclick: () => trashThing('recipe', r.id, r.name, '/inventory/recipes') }, icon('bin', 18), t('toTrash')));
}, { title: 'tabRecipes', nav: 'inventory' });

/* ================================================================ harvests ("stock") */

route('/inventory/harvests', async () => {
  const list = (await api('/api/harvests')).harvests;
  const by = new Map();
  for (const x of list) {
    const k = x.strain_name || t('noStrain');
    const g = by.get(k) || { name: k, abbr: x.strain_abbr, n: 0, fresh: 0, dry: 0 };
    g.n++; g.fresh += x.weight_g || 0; g.dry += x.dry_g || 0;
    by.set(k, g);
  }
  return h('div', { class: 'view' }, head(t('navInventory')), invTabs('harvests'),
    list.length ? h('div', { class: 'stack' },
      h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { text: t('strain') }), h('th', { class: 'num', text: 'n' }), h('th', { class: 'num', text: t('freshG') }), h('th', { class: 'num', text: t('dryG') }))),
        h('tbody', {}, ...[...by.values()].map((g) => h('tr', {}, h('td', { text: g.name }), h('td', { class: 'num', text: String(g.n) }),
          h('td', { class: 'num', text: fmtNum(g.fresh, 1) }), h('td', { class: 'num', text: g.dry ? fmtNum(g.dry, 1) : '–' }))))),
      h('div', { class: 'list' }, ...list.map((x) => link(`/c/${enc(x.code)}`, { class: 'irow' },
        h('span', { class: 'irow-main' },
          h('span', { class: 'irow-top' }, h('strong', { text: x.code }), x.strain_abbr ? h('span', { class: 'irow-strain', text: x.strain_abbr }) : null, h('span', { class: 'muted small', text: `#${x.flush}` })),
          h('span', { class: 'irow-sub', text: fmtDate(x.day) + (x.text ? ` · ${x.text}` : '') })),
        h('span', { class: 'qty', text: [x.weight_g ? `${fmtNum(x.weight_g, 1)} g` : null, x.dry_g ? `${fmtNum(x.dry_g, 1)} g ${t('dry')}` : null].filter(Boolean).join(' · ') }))))) : emptyState(t('noHarvests')));
}, { title: 'tabHarvests', nav: 'inventory' });
