/* Spora - the shelf (home), the grow planner, scanning, and making new items. */

import {
  h, icon, typeIcon, link, api, post, route, go, S, store, toast, fail, buzz, chips, field, input, textarea, select, toggle,
  head, fab, searchBox, emptyState, symEl, statusChip, itemTypeName, typeName, typeById, isFinished,
  tagList, relDays, daysSince, fmtDate, t, enc, loadBoot, shownCode, codeList, amountInput,
} from './ui.js';

/* ================================================================ shelf rows */

export function itemRow(it, { showDays = true } = {}) {
  const since = daysSince(it.last_activity);
  const age = daysSince(it.started_on);
  const strain = it.strain_abbr ? `${it.strain_abbr}${it.generation ? ' · P' + it.generation : ''}` : '';
  return link(`/c/${enc(it.code)}`, { class: `irow ${isFinished(it.status) ? 'done' : ''}` },
    h('span', { class: 'irow-ico' }, typeIcon(it.type_icon, 24)),
    h('span', { class: 'irow-main' },
      h('span', { class: 'irow-top' },
        h('strong', { class: 'irow-code', text: it.code }),
        strain ? h('span', { class: 'irow-strain', text: strain }) : null,
        it.parent_code ? h('span', { class: 'irow-parent', text: `←${shownCode(it.parent_code)}` }) : null),
      h('span', { class: 'irow-sub', text: [it.strain_name || itemTypeName(it), it.location_name].filter(Boolean).join(' · ') }),
      showDays ? h('span', { class: 'irow-meta', text: [isFinished(it.status) ? fmtDate(it.finished_on) : t('dayN', age), t('lastLog', relDays(since))].join(' · ') }) : null),
    statusChip(it.status));
}

/* ================================================================ My Shelf */

const SORTS = ['new', 'code', 'quiet', 'old'];

route('/', async (p, qs) => {
  const saved = store.json('shelf', {});
  const f = {
    q: qs.get('q') ?? '', show: qs.get('show') || saved.show || 'active', type: qs.get('type') || '', loc: qs.get('loc') || '',
    strain: qs.get('strain') || '', tag: qs.get('tag') || '', sort: SORTS.includes(saved.sort) ? saved.sort : 'new',
  };
  const items = (await api('/api/items?scope=all')).items;
  const B = S.boot;
  const listBox = h('div', { class: 'list' });
  const countEl = h('span', { class: 'muted small' });

  const matches = (it) => {
    if (f.show === 'active' && isFinished(it.status)) return false;
    if (f.show === 'done' && !isFinished(it.status)) return false;
    if (!['active', 'done', 'all'].includes(f.show) && it.status !== f.show) return false;
    if (f.type && it.type_id !== Number(f.type)) return false;
    if (f.loc && it.location_id !== Number(f.loc)) return false;
    if (f.strain && it.strain_id !== Number(f.strain)) return false;
    if (f.tag && !tagList(it.tags).some((x) => x.toLowerCase() === f.tag.toLowerCase())) return false;
    if (f.q) {
      const hay = [it.code, it.strain_name, it.strain_abbr, it.strain_species, it.tags, it.description, it.parent_code, it.location_name, itemTypeName(it)]
        .filter(Boolean).join(' ').toLowerCase();
      if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  };
  const cmpCode = (a, b) => a.code.localeCompare(b.code, 'en', { numeric: true });
  const sorter = {
    new: (a, b) => b.started_on.localeCompare(a.started_on) || b.id - a.id,
    old: (a, b) => a.started_on.localeCompare(b.started_on) || a.id - b.id,
    code: cmpCode,
    quiet: (a, b) => String(a.last_activity).localeCompare(String(b.last_activity)) || cmpCode(a, b),
  };

  function paint() {
    store.set('shelf', JSON.stringify({ show: f.show, sort: f.sort }));
    const rows = items.filter(matches).sort(sorter[f.sort]);
    countEl.textContent = t('nItems', rows.length);
    listBox.replaceChildren(...(rows.length ? rows.map((it) => itemRow(it)) : [emptyState(items.length ? t('shelfNoMatch') : t('shelfEmpty'))]));
    listBox.classList.toggle('list-empty', !rows.length);
    const u = new URLSearchParams();
    for (const k of ['q', 'type', 'loc', 'strain', 'tag']) if (f[k]) u.set(k, f[k]);
    if (f.show !== 'active') u.set('show', f.show);
    history.replaceState({}, '', '/' + (u.toString() ? '?' + u : ''));
  }

  const showSel = select([
    { value: 'active', label: t('fltActive') }, { value: 'all', label: t('fltAll') }, { value: 'done', label: t('fltDone') },
    ...B.statuses.map((s) => ({ value: s, label: t('st_' + s) })),
  ], { value: f.show, class: 'inp inp-sm', 'aria-label': t('status') });
  const typeSel = select(B.types.map((x) => ({ value: x.id, label: typeName(x) })), { value: f.type, empty: t('fltAnyType'), class: 'inp inp-sm', 'aria-label': t('type') });
  const locSel = select(B.locations.map((x) => ({ value: x.id, label: x.name })), { value: f.loc, empty: t('fltAnyLoc'), class: 'inp inp-sm', 'aria-label': t('location') });
  const strainSel = select(B.strains.map((x) => ({ value: x.id, label: `${x.abbr} · ${x.name}` })), { value: f.strain, empty: t('fltAnyStrain'), class: 'inp inp-sm', 'aria-label': t('strain') });
  const tagSel = select(B.tags.map((x) => ({ value: x, label: x })), { value: f.tag, empty: t('fltAnyTag'), class: 'inp inp-sm', 'aria-label': t('tags') });
  const sortSel = select(SORTS.map((x) => ({ value: x, label: t('sort_' + x) })), { value: f.sort, class: 'inp inp-sm', 'aria-label': t('sort') });
  const bind = (el, k) => el.addEventListener('change', () => { f[k] = el.value; paint(); });
  bind(showSel, 'show'); bind(typeSel, 'type'); bind(locSel, 'loc'); bind(strainSel, 'strain'); bind(tagSel, 'tag'); bind(sortSel, 'sort');

  // the everyday pair stays in view; type / location / strain / tag fold away (open when one is set)
  const more = h('details', { class: 'flt-more', open: !!(f.type || f.loc || f.strain || f.tag) },
    h('summary', { text: t('moreFilters') }),
    h('div', { class: 'flt-row' }, typeSel, locSel, strainSel, tagSel));
  const root = h('div', { class: 'view' },
    head(t('navShelf'), { acts: [link('/scan', { class: 'btn btn-ghost hide-wide' }, icon('scan', 18), t('navScan'))] }),
    searchBox(t('shelfSearch'), f.q, (v) => { f.q = v; paint(); }),
    h('div', { class: 'flt-row flt-main' }, showSel, sortSel),
    more,
    h('div', { class: 'sec-head' }, countEl),
    listBox,
    fab('/new', t('newItem')));
  paint();
  return root;
}, { title: 'navShelf', nav: 'shelf' });

/* ================================================================ Grow Planner */

route('/planner', async (p, qs) => {
  const B = S.boot;
  const items = (await api('/api/items?scope=active')).items;
  let typeF = qs.get('type') || '';
  const box = h('div', { class: 'stack' });
  const planTypes = B.types.filter((x) => x.in_planner);

  function paint() {
    const shown = items.filter((it) => !typeF || it.type_id === Number(typeF));
    const tiles = h('div', { class: 'type-tiles' }, ...planTypes.map((ty) => {
      const n = items.filter((it) => it.type_id === ty.id).length;
      return link(`/?type=${ty.id}`, { class: `type-tile ${n ? '' : 'zero'}`, title: typeName(ty) },
        typeIcon(ty.icon, 26), h('strong', { text: String(n) }), h('span', { text: typeName(ty) }));
    }));
    const groups = [...B.strains.map((s) => ({ key: s.id, title: s.name, abbr: s.abbr, items: shown.filter((it) => it.strain_id === s.id) })),
      { key: 0, title: t('noStrain'), abbr: '', items: shown.filter((it) => !it.strain_id) }]
      .filter((g) => g.key !== 0 || g.items.length);
    const cards = h('div', { class: 'strain-cards' }, ...groups.map((g) => h('div', { class: 'card strain-card' },
      h('div', { class: 'strain-card-head' },
        g.abbr ? h('span', { class: 'abbr', text: g.abbr }) : null,
        g.key ? link(`/strains/${g.key}`, { class: 'strain-card-title', text: g.title }) : h('span', { class: 'strain-card-title', text: g.title }),
        h('span', { class: 'muted small', text: String(g.items.length) })),
      g.items.length
        ? h('div', { class: 'mini-items' }, ...g.items.sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
          .map((it) => link(`/c/${enc(it.code)}`, { class: 'mini-item', title: t('st_' + it.status) }, typeIcon(it.type_icon, 16), h('strong', { text: it.code }), symEl(it.status))))
        : h('p', { class: 'muted center pad', text: t('noActive') }))));
    box.replaceChildren(h('h2', { class: 'sec-title', text: t('activeByType') }), tiles, cards);
  }

  const typeSel = select(B.types.map((x) => ({ value: x.id, label: typeName(x) })), { value: typeF, empty: t('fltAnyType'), class: 'inp inp-sm planner-filter', 'aria-label': t('type') });
  typeSel.addEventListener('change', () => { typeF = typeSel.value; paint(); });
  paint();
  return h('div', { class: 'view' },
    head(t('navPlanner'), { acts: [link('/new?status=planned&count=3', { class: 'btn btn-ghost' }, icon('plus', 18), t('planMany'))] }),
    typeSel, box, fab('/new', t('newItem')));
}, { title: 'navPlanner', nav: 'planner' });

/* ================================================================ New item(s) */

const START_STATUSES = ['planned', 'empty', 'colonizing', 'colonized', 'stored'];

route('/new', async (p, qs) => {
  const B = S.boot;
  let parent = null;
  if (qs.get('parent')) {
    try { parent = (await api(`/api/items/${enc(qs.get('parent'))}`)).item; } catch (e) { fail(e); }
  }
  let typeId = Number(qs.get('type')) || (parent ? parent.type_id : (B.types[0] || {}).id);
  let count = Math.min(50, Math.max(1, Number(qs.get('count')) || 1));

  const typeChips = chips(B.types.map((x) => ({ value: x.id, label: typeName(x), icon: typeIcon(x.icon, 20) })), {
    value: typeId, cls: 'chips-types', onChange: (v) => { typeId = v || typeId; refreshCode(); refreshRecipes(); },
  });
  const strainSel = select(B.strains.map((x) => ({ value: x.id, label: `${x.abbr} · ${x.name}` })), { value: parent ? parent.strain_id || '' : qs.get('strain') || '', empty: t('noStrainOpt') });
  const parentIn = input({ type: 'text', value: parent ? parent.code : '', maxlength: 12, autocapitalize: 'characters', placeholder: 'C3', class: 'inp code-inp' });
  const genIn = input({ type: 'number', inputmode: 'numeric', min: 0, max: 99, value: parent ? (parent.generation || 0) + 1 : '' });
  const codeIn = input({ type: 'text', maxlength: 12, autocapitalize: 'characters', class: 'inp code-inp' });
  const codePrev = h('span', { class: 'code-preview' });
  const cntVal = h('span', { class: 'step-val', text: String(count) });
  const stDefault = qs.get('status') || (parent || strainSel.value ? 'colonizing' : 'empty');
  const stChips = chips(START_STATUSES.map((s) => ({ value: s, label: t('st_' + s), icon: symEl(s) })), { value: stDefault });
  const locSel = select(B.locations.map((x) => ({ value: x.id, label: x.name })), { value: parent ? parent.location_id || '' : (B.locations[0] || {}).id || '', empty: t('noLocation') });
  const dateIn = input({ type: 'date', value: B.today });
  const recipeSel = select([], {});
  const timesIn = input({ type: 'number', inputmode: 'decimal', min: 0, max: 100, step: 'any', value: '1', class: 'inp inp-num' });
  const timesWrap = field(t('recipeTimes'), h('div', { class: 'row-2 row-center-v' }, timesIn, h('span', { class: 'muted small', text: t('recipeTimesHint') })));
  const tagsIn = input({ type: 'text', maxlength: 300, list: 'dl-tags', placeholder: 'R05, ST' });
  const descIn = textarea({ rows: 3 });
  const parentUsed = toggle(t('parentUsed'), false);
  const amount = amountInput();
  const amountHint = h('small', { class: 'hint' });

  function refreshCode() {
    const ty = typeById(typeId);
    const next = ty ? ty.next_codes.slice(0, count) : [];
    codeIn.hidden = count !== 1;
    if (count === 1) { codeIn.value = codeIn.dataset.touched ? codeIn.value : next[0] || ''; codePrev.textContent = ''; } else codePrev.textContent = codeList(next);
    cntVal.textContent = String(count);
    amountHint.textContent = count > 1 ? t('perItem') : t('sourceAmountHint');
  }
  codeIn.addEventListener('input', () => { codeIn.dataset.touched = '1'; });
  function refreshRecipes() {
    const list = [...B.recipes].sort((a, b) => (b.type_id === typeId) - (a.type_id === typeId) || a.name.localeCompare(b.name));
    const cur = recipeSel.value;
    recipeSel.replaceChildren(h('option', { value: '', text: t('noRecipe') }), ...list.map((r) => h('option', { value: String(r.id), text: r.name + (r.yields ? ` · ${r.yields}` : ''), selected: String(r.id) === cur })));
    timesWrap.hidden = !recipeSel.value;
  }
  recipeSel.addEventListener('change', () => { timesWrap.hidden = !recipeSel.value; });
  // a parent sets strain and generation; typing another parent re-reads it
  parentIn.addEventListener('change', async () => {
    const c = parentIn.value.trim().toUpperCase();
    parentIn.value = c;
    parentUsedWrap.hidden = !c;
    sourceWrap.hidden = !c;
    if (!c) return;
    try {
      const pr = (await api(`/api/items/${enc(c)}`)).item;
      if (pr.strain_id) strainSel.value = String(pr.strain_id);
      genIn.value = String((pr.generation || 0) + 1);
      if (pr.location_id) locSel.value = String(pr.location_id);
      stChips.set('colonizing');
    } catch (e) { fail(e); }
  });
  const parentUsedWrap = h('div', { hidden: !parent }, parentUsed.el);
  const sourceWrap = h('div', { class: 'field', hidden: !parent }, h('span', { text: t('sourceAmount') }), amount.el, amountHint);

  const stepper = h('div', { class: 'stepper' },
    h('button', { type: 'button', class: 'step-btn', 'aria-label': '−', text: '−', onclick: () => { count = Math.max(1, count - 1); refreshCode(); buzz(6); } }),
    cntVal,
    h('button', { type: 'button', class: 'step-btn', 'aria-label': '+', text: '+', onclick: () => { count = Math.min(50, count + 1); refreshCode(); buzz(6); } }));

  const form = h('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    form.classList.add('busy');
    try {
      const body = {
        type_id: typeId, strain_id: strainSel.value || null, parent: parentIn.value.trim() || null,
        generation: genIn.value === '' ? null : Number(genIn.value), count, code: count === 1 ? codeIn.value.trim() : null,
        status: stChips.get(), location_id: locSel.value || null, started_on: dateIn.value, recipe_id: recipeSel.value || null,
        recipe_times: recipeSel.value ? Number(String(timesIn.value).replace(',', '.')) || 0 : 0,
        tags: tagsIn.value, description: descIn.value, parent_used: parentUsed.input.checked, ...amount.get(),
      };
      const r = await post('/api/items', body);
      await loadBoot();
      buzz(20);
      toast(t('made', codeList(r.codes)), {
        action: t('printLabelsBtn'), onAction: () => go(`/labels?codes=${enc(r.codes.join(','))}`),
      });
      go(r.codes.length === 1 ? `/c/${enc(r.codes[0])}` : '/', { replace: true });
    } catch (err) { fail(err); } finally { form.classList.remove('busy'); }
  } },
  field(t('type'), typeChips.el),
  h('div', { class: 'grid-2' }, field(t('parent'), parentIn, t('parentHint')), field(t('generation'), genIn)),
  sourceWrap,
  parentUsedWrap,
  field(t('strain'), strainSel),
  h('div', { class: 'grid-2' },
    field(t('howMany'), stepper),
    h('label', { class: 'field' }, h('span', { text: t('code') }), codeIn, codePrev)),
  field(t('status'), stChips.el),
  h('div', { class: 'grid-2' }, field(t('location'), locSel), field(t('startedOn'), dateIn)),
  field(t('recipe'), recipeSel),
  timesWrap,
  field(t('tags'), tagsIn, t('tagsHint')),
  field(t('description'), descIn),
  h('datalist', { id: 'dl-tags' }, ...B.tags.map((x) => h('option', { value: x }))),
  h('div', { class: 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('create') })));
  refreshCode();
  refreshRecipes();
  return h('div', { class: 'view' }, head(parent ? t('newChildOf', parent.code) : t('newItem'), { backTo: parent ? `/c/${enc(parent.code)}` : '/' }), form);
}, { title: 'newItem', nav: 'shelf' });

/* ================================================================ Scan */

let scanStream = null;
function stopScan() {
  if (scanStream) { scanStream.getTracks().forEach((tr) => tr.stop()); scanStream = null; }
}
window.addEventListener('popstate', stopScan);

// what a QR or a typed text points at: an item code or a location
export function targetFromText(txt) {
  const s = String(txt || '').trim();
  let m = /\/c\/([A-Za-z0-9-]+)\/?$/i.exec(s);
  if (m) return `/c/${enc(decodeURIComponent(m[1]).toUpperCase())}`;
  m = /\/l\/(\d+)\/?$/i.exec(s);
  if (m) return `/l/${m[1]}`;
  if (/^[A-Za-z][A-Za-z0-9-]{0,11}$/.test(s)) return `/c/${enc(s.toUpperCase())}`;
  return null;
}

route('/scan', async () => {
  const root = h('div', { class: 'view' }, head(t('navScan')));
  const status = h('p', { class: 'muted center' });
  const supported = 'BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
  if (supported) {
    const video = h('video', { class: 'scan-video', playsinline: true, muted: true, autoplay: true });
    const torchBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-lg', hidden: true }, icon('torch', 20), t('torch'));
    const box = h('div', { class: 'scan-box' }, video, h('div', { class: 'scan-frame' }));
    root.append(box, h('div', { class: 'row-center' }, torchBtn), status);
    (async () => {
      try {
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        video.srcObject = scanStream;
        await video.play();
        const track = scanStream.getVideoTracks()[0];
        const caps = track.getCapabilities ? track.getCapabilities() : {};
        if (caps.torch) {
          let on = false;
          torchBtn.hidden = false;
          torchBtn.addEventListener('click', async () => { on = !on; try { await track.applyConstraints({ advanced: [{ torch: on }] }); } catch {} torchBtn.classList.toggle('on', on); });
        }
        status.textContent = t('scanAim');
        const tick = async () => {
          if (!scanStream || !document.body.contains(video)) return stopScan();
          try {
            for (const r of await det.detect(video)) {
              const to = targetFromText(r.rawValue);
              if (to) { buzz(40); stopScan(); go(to, { replace: true }); return; }
            }
          } catch {}
          setTimeout(tick, 180);
        };
        tick();
      } catch {
        status.textContent = t('scanNoCamera');
        box.hidden = true;
      }
    })();
  } else {
    root.append(h('div', { class: 'card' }, h('p', { text: t('scanNative') })));
  }

  // typing a code with gloves on: big prefix keys + a number
  const num = input({ type: 'text', inputmode: 'numeric', pattern: '[0-9]*', class: 'inp inp-xl', placeholder: '12', maxlength: 4 });
  const prefixes = S.boot.types.map((x) => x.prefix);
  let prefix = prefixes.includes(store.get('scanPrefix')) ? store.get('scanPrefix') : prefixes[0];
  const pre = chips(prefixes.map((x) => ({ value: x, label: x })), {
    value: prefix, cls: 'chips-keys', onChange: (v) => { prefix = v || prefix; store.set('scanPrefix', prefix); num.focus(); },
  });
  const goCode = (e) => {
    e.preventDefault();
    const v = num.value.trim();
    const to = /^\d+$/.test(v) ? `/c/${enc(prefix + v)}` : targetFromText(v);
    if (!to) return;
    stopScan();
    go(to);
  };
  root.append(h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('typeCode') }),
    h('form', { class: 'stack', onsubmit: goCode }, pre.el,
      h('div', { class: 'row-2' }, num, h('button', { type: 'submit', class: 'btn btn-primary btn-lg', text: t('open') })))));
  const recent = store.json('recent', []);
  if (recent.length) {
    root.append(h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('recent') }),
      h('div', { class: 'chip-links' }, ...recent.map((cc) => link(`/c/${enc(cc)}`, { class: 'chip-link big', onclick: stopScan }, cc)))));
  }
  return root;
}, { title: 'navScan', nav: 'scan' });

/* ================================================================ More (phone) */

route('/more', async () => {
  const row = (href, ico, title, sub) => link(href, { class: 'more-row' }, icon(ico), h('span', { class: 'more-main' }, h('strong', { text: title }), sub ? h('span', { class: 'muted', text: sub }) : null), icon('next', 18));
  const B = S.boot;
  return h('div', { class: 'view' }, head(t('navMore')),
    h('div', { class: 'list' },
      row('/strains', 'strain', t('navStrains'), t('nStrains', B.strains.length)),
      row('/locations', 'location', t('navLocations'), t('nLocations', B.locations.length)),
      row('/analytics', 'analytics', t('navAnalytics'), t('analyticsSub')),
      row('/labels', 'label', t('navLabels'), t('labelsSub')),
      row('/settings', 'gear', t('navSettings'), null)));
}, { title: 'navMore', nav: 'more' });

export { stopScan };
