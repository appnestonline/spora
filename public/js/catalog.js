/* Spora - strains, locations, analytics. */

import {
  h, icon, typeIcon, link, api, post, patch, route, go, back, S, toast, fail, confirmSheet, field, input, textarea, select,
  head, fab, searchBox, emptyState, symEl, typeName, t, loadBoot, lang, fmtNum, fmtDate,
} from './ui.js';
import { itemRow } from './shelf.js';

const ACTIVE = ['planned', 'empty', 'colonizing', 'colonized', 'fruiting', 'stored', 'watch'];

async function trashThing(kind, id, name, backTo) {
  if (!(await confirmSheet(t('trashQ', name), [t('trashNote')], t('toTrash'), { danger: true }))) return;
  try { await post(`/api/${kind}/${id}/trash`); await loadBoot(); toast(t('trashed', name)); go(backTo, { replace: true }); } catch (e) { fail(e); }
}

/* ================================================================ strains */

route('/strains', async () => {
  const B = S.boot;
  let q = '';
  const list = h('div', { class: 'list' });
  const paint = () => {
    const rows = B.strains.filter((s) => !q || [s.name, s.abbr, s.species, s.tags, s.description].filter(Boolean).join(' ').toLowerCase().includes(q.toLowerCase()));
    list.replaceChildren(...(rows.length ? rows.map((s) => link(`/strains/${s.id}`, { class: 'irow' },
      h('span', { class: 'abbr abbr-lg', text: s.abbr }),
      h('span', { class: 'irow-main' }, h('strong', { text: s.name }), h('span', { class: 'irow-sub', text: [s.species, s.tags].filter(Boolean).join(' · ') })),
      h('span', { class: 'count-pill', text: String(s.active_count) }))) : [emptyState(t('noStrains'))]));
  };
  paint();
  return h('div', { class: 'view' }, head(t('navStrains')),
    searchBox(t('strainSearch'), '', (v) => { q = v; paint(); }), list, fab('/strains/new', t('newStrain')));
}, { title: 'navStrains', nav: 'strains' });

function strainForm(s, onSaved) {
  const B = S.boot;
  const name = input({ type: 'text', value: s.name || '', maxlength: 80, required: true });
  const abbr = input({ type: 'text', value: s.abbr || '', maxlength: 12, autocapitalize: 'characters', class: 'inp code-inp', required: true });
  const species = input({ type: 'text', value: s.species || '', maxlength: 80, placeholder: 'Pleurotus ostreatus' });
  const desc = textarea({ rows: 4, value: s.description || '' });
  const tagsIn = input({ type: 'text', value: s.tags || '', maxlength: 300, list: 'dl-tags' });
  const days = Object.fromEntries(B.types.map((ty) => [ty.id, input({ type: 'number', inputmode: 'numeric', min: 1, max: 365,
    value: (s.colonize_days || {})[ty.id] ?? '', placeholder: ty.colonize_days ? String(ty.colonize_days) : '–', class: 'inp inp-num' })]));
  return h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try {
      const body = { name: name.value, abbr: abbr.value, species: species.value, description: desc.value, tags: tagsIn.value,
        colonize_days: Object.fromEntries(Object.entries(days).map(([k, el]) => [k, el.value === '' ? null : Number(el.value)])) };
      const r = s.id ? await patch(`/api/strain/${s.id}`, body) : await post('/api/strain', body);
      await loadBoot();
      toast(t('saved'));
      onSaved(r.id);
    } catch (err) { fail(err); }
  } },
  h('div', { class: 'grid-2 grid-name' }, field(t('name'), name), field(t('abbr'), abbr, t('abbrHint'))),
  field(t('species'), species),
  field(t('description'), desc),
  field(t('tags'), tagsIn, t('tagsHint')),
  h('details', { class: 'card details' }, h('summary', { text: t('strainItemSettings') }),
    h('p', { class: 'muted small', text: t('strainDaysHint') }),
    h('div', { class: 'days-grid' }, ...B.types.map((ty) => h('label', { class: 'days-row' }, typeIcon(ty.icon, 18), h('span', { text: typeName(ty) }), days[ty.id], h('span', { class: 'muted small', text: t('daysShort') }))))),
  h('datalist', { id: 'dl-tags' }, ...B.tags.map((x) => h('option', { value: x }))),
  h('div', { class: s.id ? '' : 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') })));
}

route('/strains/new', async () => h('div', { class: 'view' }, head(t('newStrain'), { backTo: '/strains', backLabel: t('navStrains') }),
  strainForm({}, (id) => go(`/strains/${id}`, { replace: true }))), { title: 'newStrain', nav: 'strains' });

route('/strains/:id', async ({ id }) => {
  const s = await api(`/api/strain/${Number(id)}`);
  const items = (await api('/api/items?scope=all')).items.filter((it) => it.strain_id === s.id);
  const active = items.filter((it) => ACTIVE.includes(it.status));
  const done = items.length - active.length;
  return h('div', { class: 'view' },
    head(s.name, { backTo: '/strains', backLabel: t('navStrains') }),
    s.deleted_at ? h('div', { class: 'banner banner-bad' }, h('span', { text: t('inTrash') })) : null,
    h('section', { class: 'sec' },
      h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title', text: `${t('activeItems')} · ${active.length}` }),
        link(`/?strain=${s.id}&show=all`, { class: 'linkish', text: t('allOfStrain', items.length, done) }),
        link(`/new?strain=${s.id}`, { class: 'btn btn-ghost' }, icon('plus', 18), t('newItem'))),
      active.length ? h('div', { class: 'list' }, ...active.map((it) => itemRow(it))) : h('p', { class: 'muted', text: t('noActive') })),
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('details') }), strainForm(s, () => back('/strains'))),
    h('button', { type: 'button', class: 'btn btn-ghost btn-block danger-btn', onclick: () => trashThing('strain', s.id, s.name, '/strains') }, icon('bin', 18), t('toTrash')));
}, { title: 'navStrains', nav: 'strains' });

/* ================================================================ locations */

route('/locations', async () => {
  const B = S.boot;
  return h('div', { class: 'view' }, head(t('navLocations')),
    B.locations.length ? h('div', { class: 'list' }, ...B.locations.map((l) => link(`/l/${l.id}`, { class: 'irow' },
      h('span', { class: 'irow-ico' }, icon('location', 24)),
      h('span', { class: 'irow-main' }, h('span', { class: 'irow-top' }, h('strong', { text: l.name }), l.code ? h('span', { class: 'irow-strain', text: l.code }) : null),
        h('span', { class: 'irow-sub', text: [l.description, l.arrival_status ? t('arrivalShort', t('st_' + l.arrival_status)) : null].filter(Boolean).join(' · ') })),
      h('span', { class: 'count-pill', text: String(l.item_count) })))) : emptyState(t('noLocations')),
    h('p', { class: 'muted small', text: t('locationsHint') }),
    fab('/locations/new', t('newLocation')));
}, { title: 'navLocations', nav: 'locations' });

function locationForm(l, onSaved) {
  const name = input({ type: 'text', value: l.name || '', maxlength: 60, required: true });
  const code = input({ type: 'text', value: l.code || '', maxlength: 12, autocapitalize: 'characters', class: 'inp code-inp' });
  const desc = textarea({ rows: 2, value: l.description || '' });
  const arrival = select(ACTIVE.map((s) => ({ value: s, label: t('st_' + s) })), { value: l.arrival_status || '', empty: t('arrivalKeep') });
  const sort = input({ type: 'number', inputmode: 'numeric', value: l.sort ?? 0 });
  return h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    try {
      const body = { name: name.value, code: code.value, description: desc.value, arrival_status: arrival.value || null, sort: Number(sort.value) || 0 };
      const r = l.id ? await patch(`/api/location/${l.id}`, body) : await post('/api/location', body);
      await loadBoot();
      toast(t('saved'));
      onSaved(r.id);
    } catch (err) { fail(err); }
  } },
  h('div', { class: 'grid-2 grid-name' }, field(t('name'), name), field(t('shortCode'), code)),
  field(t('description'), desc),
  field(t('arrivalStatus'), arrival, t('arrivalHelp')),
  field(t('sortOrder'), sort),
  h('div', { class: l.id ? '' : 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') })));
}

route('/locations/new', async () => h('div', { class: 'view' }, head(t('newLocation'), { backTo: '/locations', backLabel: t('navLocations') }),
  locationForm({}, (id) => go(`/l/${id}`, { replace: true }))), { title: 'newLocation', nav: 'locations' });

route('/l/:id', async ({ id }) => {
  const d = await api(`/api/locations/${Number(id)}`);
  const l = d.location;
  return h('div', { class: 'view' },
    head(l.name, { backTo: '/locations', backLabel: t('navLocations'), acts: [link(`/labels?loc=${l.id}`, { class: 'btn btn-ghost' }, icon('label', 18), t('locationLabel'))] }),
    l.description ? h('p', { class: 'muted', text: l.description }) : null,
    l.arrival_status ? h('p', { class: 'small' }, symEl(l.arrival_status), ' ', t('arrivalShort', t('st_' + l.arrival_status))) : null,
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: `${t('itemsHere')} · ${d.items.length}` }),
      d.items.length ? h('div', { class: 'list' }, ...d.items.map((it) => itemRow(it))) : h('p', { class: 'muted', text: t('nothingHere') })),
    h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('details') }), locationForm(l, () => go(`/l/${l.id}`, { replace: true }))),
    h('button', { type: 'button', class: 'btn btn-ghost btn-block danger-btn', onclick: () => trashThing('location', l.id, l.name, '/locations') }, icon('bin', 18), t('toTrash')));
}, { title: 'navLocations', nav: 'locations' });

/* ================================================================ analytics */

const PERIODS = ['7', '30', '90', '365', 'all'];

route('/analytics', async (p, qs) => {
  const B = S.boot;
  const f = { days: PERIODS.includes(qs.get('days')) ? qs.get('days') : '90', strain: qs.get('strain') || '', type: qs.get('type') || '', tag: qs.get('tag') || '' };
  let harvestMode = 'fresh';
  const box = h('div', { class: 'stack' });

  const tile = (ico, value, label, n, extra) => h('div', { class: 'tile' }, icon(ico, 26), h('strong', { class: 'tile-val', text: value }),
    h('span', { class: 'tile-label', text: label }), h('span', { class: 'tile-n', text: `n = ${n}` }), extra || null);

  async function load() {
    const u = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    history.replaceState({}, '', '/analytics?' + u);
    box.replaceChildren(h('div', { class: 'loading' }, h('div', { class: 'spinner' })));
    try {
      const a = await api('/api/analytics?' + u);
      paint(a);
    } catch (e) { box.replaceChildren(h('p', { class: 'err', text: e.message })); }
  }

  function paint(a) {
    const hv = harvestMode === 'fresh' ? [a.harvest.fresh_avg, a.harvest.fresh_n, a.harvest.fresh_total] : [a.harvest.dry_avg, a.harvest.dry_n, a.harvest.dry_total];
    const seg = h('div', { class: 'seg' }, ...['dry', 'fresh'].map((m) => h('button', { type: 'button', class: m === harvestMode ? 'on' : '', text: t(m === 'fresh' ? 'freshCap' : 'dryCap'),
      onclick: () => { harvestMode = m; paint(a); } })));
    const table = (title, rows, labelOf) => h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: title }),
      rows.length ? h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { text: '' }), h('th', { class: 'num', text: 'n' }), h('th', { class: 'num', text: t('contaminatedShort') }), h('th', { class: 'num', text: '%' }))),
        h('tbody', {}, ...rows.map((r) => h('tr', {}, h('td', { text: labelOf(r) }), h('td', { class: 'num', text: String(r.n) }), h('td', { class: 'num', text: String(r.contaminated) }),
          h('td', { class: `num ${r.rate >= 50 ? 'bad' : ''}`, text: r.rate === null ? '–' : fmtNum(r.rate, 1) }))))) : h('p', { class: 'muted', text: t('noData') }));
    box.replaceChildren(
      h('div', { class: 'card' },
        h('h2', { class: 'card-title', text: t('overview') }),
        h('p', { class: 'muted small', text: a.from ? `${fmtDate(a.from)} – ${fmtDate(a.to)}` : t('allTime') }),
        h('div', { class: 'tiles' },
          tile('shelf', String(a.active.n), t('activeItems'), a.active.n),
          tile('status', a.contam_rate.rate === null ? '–' : `${fmtNum(a.contam_rate.rate, 1)} %`, t('contamRate'), a.contam_rate.n),
          tile('analytics', a.days_to_colonize.avg === null ? '–' : fmtNum(a.days_to_colonize.avg, 1), t('avgDaysColonize'), a.days_to_colonize.n,
            a.days_to_colonize.n > 1 ? h('span', { class: 'tile-n', text: `${a.days_to_colonize.min}–${a.days_to_colonize.max} ${t('daysShort')}` }) : null),
          tile('harvest', hv[0] === null ? '–' : `${fmtNum(hv[0], 1)} g`, t('avgHarvest'), hv[1], h('div', {}, seg, hv[1] ? h('span', { class: 'tile-n', text: `${t('total')} ${fmtNum(hv[2], 1)} g` }) : null)))),
      h('div', { class: 'card' },
        h('h2', { class: 'card-title', text: t('contamSummary') }),
        h('dl', { class: 'kv' },
          h('dt', {}, h('strong', { text: t('contamInWindow') }), h('small', { class: 'muted', text: t('contamInWindowSub') })), h('dd', { text: String(a.contaminated_in_window.n) }),
          h('dt', {}, h('strong', { text: t('cohortLoss') }), h('small', { class: 'muted', text: t('cohortLossSub', a.contam_rate.contaminated, a.contam_rate.n) })),
          h('dd', { text: a.contam_rate.rate === null ? '–' : `${fmtNum(a.contam_rate.rate, 1)} %` }))),
      table(t('byType'), a.by_type, (r) => (lang() === 'hr' ? r.label_hr : r.label_en)),
      table(t('byStrain'), a.by_strain, (r) => r.label),
      table(t('byTag'), a.by_tag, (r) => r.key),
      h('p', { class: 'muted small', text: t('analyticsNote') }));
  }

  const sel = (opts, k, empty) => {
    const el = select(opts, { value: f[k], empty, class: 'inp inp-sm' });
    el.addEventListener('change', () => { f[k] = el.value; load(); });
    return el;
  };
  load();
  return h('div', { class: 'view' }, head(t('navAnalytics')),
    h('div', { class: 'flt-row' },
      sel(PERIODS.map((x) => ({ value: x, label: t('period_' + x) })), 'days', null),
      sel(B.strains.map((x) => ({ value: x.id, label: `${x.abbr} · ${x.name}` })), 'strain', t('fltAnyStrain')),
      sel(B.types.map((x) => ({ value: x.id, label: typeName(x) })), 'type', t('fltAnyType')),
      sel(B.tags.map((x) => ({ value: x, label: x })), 'tag', t('fltAnyTag'))),
    box);
}, { title: 'navAnalytics', nav: 'analytics' });
