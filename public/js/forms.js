/* Spora - write flows: quick sheets, transfer, clone, new containers, edit, runs, contamination. */

import {
  h, icon, link, api, route, go, back, refresh, S, store, toast, fail, buzz, sheet, confirmSheet, promptSheet, chips, field, input,
  select, numVal, whenPicker, isoDate, symEl, stateName, typeName, roleName, lookupLabel, fmtDate, fmtNum, t, lk,
  capturePhotos, thumbUrl, viewPhotos, withConfirm, byCode, loadBoot,
} from './ui.js';

const enc = encodeURIComponent;
const active = (list) => (list || []).filter((x) => x.active !== 0);
const TARGET_STATES = ['PLANNED', 'PREPARED', 'STERILIZED', 'CHECK_PENDING', 'CLEAN'];

/* ================================================================ small widgets */

function textarea(props = {}) { return h('textarea', { class: 'inp', rows: 3, maxlength: 4000, ...props }); }

function check(label, checked = false, onChange) {
  const inp = h('input', { type: 'checkbox', checked, onchange: () => onChange && onChange(inp.checked) });
  return { el: h('label', { class: 'check' }, inp, h('span', { text: label })), get: () => inp.checked, set: (v) => { inp.checked = v; } };
}

function stepper(value, { min = 0, max = 60, onChange } = {}) {
  let v = value;
  const out = h('span', { class: 'step-val', text: String(v) });
  const set = (n) => { v = Math.max(min, Math.min(max, n)); out.textContent = String(v); if (onChange) onChange(v); };
  return {
    el: h('div', { class: 'stepper' },
      h('button', { type: 'button', class: 'step-btn', 'aria-label': '-', onclick: () => set(v - 1) }, '−'),
      out,
      h('button', { type: 'button', class: 'step-btn', 'aria-label': '+', onclick: () => set(v + 1) }, '+')),
    get: () => v,
    set,
  };
}

// several of many: toggle chips over a Set of values
function multiChips(options, selected, onChange) {
  const el = h('div', { class: 'chips chips-multi' });
  const paint = () => el.querySelectorAll('button').forEach((b) => {
    const on = selected.has(b.dataset.v);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  for (const o of options) {
    el.append(h('button', {
      type: 'button', class: 'chip', dataset: { v: o.value }, title: o.title || null,
      onclick: () => { if (selected.has(o.value)) selected.delete(o.value); else selected.add(o.value); paint(); buzz(6); if (onChange) onChange(); },
    }, o.sym || null, h('span', { text: o.label }), o.sub ? h('small', { text: o.sub }) : null));
  }
  paint();
  return { el, paint };
}

function wsChips() {
  return chips(active(S.boot.workspaces).map((w) => ({ value: w.code, label: lk(w) })), {
    value: S.lastWorkspace || null, allowNone: true,
    onChange: (v) => { S.lastWorkspace = v || ''; store.set('workspace', S.lastWorkspace); },
  });
}

function methodChips(value = null) {
  return chips(active(S.boot.methods).map((m) => ({ value: m.code, label: `${m.code} · ${lk(m)}` })), { value, allowNone: true, cls: 'chips-wrap' });
}

const vesselOpts = () => active(S.boot.vessels).map((v) => ({ value: v.id, label: v.name }));
const lidOpts = () => active(S.boot.lids).map((v) => ({ value: v.id, label: v.name }));
const recipeOpts = () => active(S.boot.recipes).map((r) => ({ value: r.id, label: r.name }));
const speciesOpts = () => active(S.boot.species).map((s) => ({ value: s.id, label: `${s.code} · ${lk(s, 'name') || s.latin_name}` }));
const locationChips = (value, { exclude } = {}) => chips(active(S.boot.locations).filter((l) => !l.is_gone && l.code !== exclude)
  .map((l) => ({ value: l.code, label: lk(l), sym: l.is_fridge ? '❄︎' : null })), { value });

export function warningText(w) {
  switch (w.code) {
    case 'TARGET_NOT_CLEAN': return t('wTargetNotClean', w.container, stateName(w.state));
    case 'SOURCE_TERMINAL': return t('wSourceTerminal', w.container, stateName(w.state));
    case 'SOURCE_WATCHED': return t('wSourceWatched', w.container);
    case 'NEEDS_STERILIZED': return t('wNeedsSterilized', w.species);
    case 'PASSAGE_HIGH': return t('wPassageHigh', w.passage);
    default: return w.code;
  }
}

function submitBtn(label, cls = 'btn-primary') {
  return h('button', { type: 'submit', class: `btn ${cls} btn-lg btn-block`, text: label });
}

// a form that cannot be double-submitted with a wet glove
function busyForm(onSubmit, ...kids) {
  let busy = false;
  const form = h('form', {
    class: 'stack', novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      form.classList.add('busy');
      try { await onSubmit(e); } catch (err) { fail(err); } finally { busy = false; form.classList.remove('busy'); }
    },
  }, ...kids);
  return form;
}

function pageHead(backHref, backLabel, title) {
  return h('div', { class: 'view-head' }, backHref ? link(backHref, { class: 'back-link' }, icon('back', 20), backLabel) : null, h('h1', { text: title }));
}

/* ---------------------------------------------------------------- next-code preview */

function codeSeries(prefix, start, n) {
  if (n <= 0) return '';
  const base = S.boot.codes[prefix === 'C' ? 'CLONE' : `PREFIX_${prefix}`] || Object.entries(S.boot.enums.TYPE_PREFIX)
    .filter(([, p]) => p === prefix).map(([type]) => S.boot.codes[type])[0] || `${prefix}1`;
  const first = Number(/\d+$/.exec(base)[0]) + start;
  return n === 1 ? `${prefix}${first}` : `${prefix}${first}–${prefix}${first + n - 1}`;
}

/* ---------------------------------------------------------------- new-container group */

function groupEditor({ types, type, count = 1, minCount = 0, freshClone = false, control = false, onChange } = {}) {
  const B = S.boot;
  const st = { type, count };
  const preview = h('span', { class: 'code-preview' });
  const typeChips = chips(types.map((x) => ({ value: x, label: typeName(x) })), {
    value: type, onChange: (v) => { st.type = v || st.type; autoRecipe(); changed(); },
  });
  const cnt = stepper(count, { min: minCount, max: 60, onChange: (v) => { st.count = v; changed(); } });
  const vessel = select(vesselOpts(), { empty: '—', onchange: () => changed() });
  const lid = select(lidOpts(), { empty: '—' });
  const recipe = select(recipeOpts(), { empty: '—', onchange: () => { amount.placeholder = recipeAmountHint(); } });
  const amount = input({ type: 'text', inputmode: 'decimal', placeholder: '' });
  const extra = input({ type: 'text', maxlength: 40, placeholder: t('labelExtraPh') });
  const extraField = field(t('fLabelExtra'), extra, t('labelExtraHint'));
  const ctl = check(t('controlLast'), false);
  function recipeAmountHint() {
    const r = B.recipes.find((x) => String(x.id) === recipe.value);
    return r ? `${fmtNum(r.base_amount)} ${r.base_unit}${r.base_name ? ' ' + r.base_name : ''}` : '';
  }
  function autoRecipe() {
    const cur = B.recipes.find((x) => String(x.id) === recipe.value);
    if (cur && (cur.produces_type === st.type || st.type === 'MEDIA')) return;
    const r = active(B.recipes).find((x) => x.produces_type === st.type);
    recipe.value = r ? String(r.id) : '';
    amount.placeholder = recipeAmountHint();
  }
  const prefix = () => {
    const v = B.vessels.find((x) => String(x.id) === vessel.value);
    if (v && v.code_prefix) return v.code_prefix.toUpperCase();
    return freshClone ? 'C' : B.enums.TYPE_PREFIX[st.type] || 'X';
  };
  const setPreview = (offset = 0) => {
    preview.textContent = st.count ? `→ ${codeSeries(prefix(), offset, st.count)}` : '';
    extraField.hidden = st.type !== 'SUBSTRATE' && st.type !== 'GIFT_JAR';
  };
  function changed() { setPreview(0); if (onChange) onChange(); }
  autoRecipe();
  const el = h('div', { class: 'group' },
    typeChips.el,
    h('div', { class: 'row-2 row-center-v' }, cnt.el, preview),
    h('div', { class: 'grid-2' }, field(t('fVessel'), vessel), field(t('fLid'), lid)),
    h('div', { class: 'grid-2' }, field(t('fRecipe'), recipe), field(t('fRecipeAmount'), amount, t('recipeAmountHint'))),
    extraField,
    control ? ctl.el : null);
  setPreview(0);
  return {
    el, prefix, setPreview,
    count: () => st.count,
    load: (g) => {
      if (g.type) { st.type = g.type; typeChips.set(g.type); }
      if (g.count !== undefined) cnt.set(g.count);
      vessel.value = g.vessel_type_id ? String(g.vessel_type_id) : '';
      lid.value = g.lid_type_id ? String(g.lid_type_id) : '';
      recipe.value = g.recipe_id ? String(g.recipe_id) : '';
      amount.value = g.recipe_base_amount ? String(g.recipe_base_amount).replace('.', ',') : '';
      amount.placeholder = recipeAmountHint();
      if (g.control) ctl.set(true);
      changed();
    },
    get: () => {
      const a = numVal(amount);
      if (Number.isNaN(a)) throw new Error(t('errNumber', t('fRecipeAmount')));
      return {
        type: st.type, count: st.count,
        vessel_type_id: vessel.value || null, lid_type_id: lid.value || null, recipe_id: recipe.value || null,
        recipe_base_amount: a, label_extra: extra.value.trim() || null, control: control ? ctl.get() : false,
      };
    },
  };
}

/* ---------------------------------------------------------------- target picker (transfer / clone) */

async function targetPicker({ preselect = [], newType = 'AGAR', freshClone = false, exclude = null } = {}) {
  const list = (await api('/api/containers?scope=alive')).containers
    .filter((c) => !c.species_id && TARGET_STATES.includes(c.state) && c.code !== exclude)
    .sort((a, b) => (a.state === 'CLEAN' ? 0 : 1) - (b.state === 'CLEAN' ? 0 : 1) || a.code.localeCompare(b.code, 'en', { numeric: true }));
  const selected = new Set(preselect.filter((cc) => list.some((c) => c.code === cc)));
  const summary = h('p', { class: 'muted small' });
  const ge = groupEditor({
    types: ['AGAR', 'LIQUID_CULTURE', 'GRAIN', 'SUBSTRATE', 'WATER_STORAGE', 'GIFT_JAR', 'OTHER'],
    type: store.get(freshClone ? 'cloneType' : 'xferType') || newType, count: selected.size ? 0 : 1, minCount: 0, freshClone,
    onChange: () => upd(),
  });
  function upd() {
    const n = selected.size + ge.count();
    summary.textContent = t('nTargets', n);
  }
  const mc = list.length ? multiChips(list.map((c) => ({
    value: c.code, label: c.code, sym: symEl(c),
    sub: [c.recipe_label || c.recipe_name || typeName(c.type), c.state === 'CLEAN' ? null : stateName(c.state)].filter(Boolean).join(' · '),
  })), selected, upd) : null;
  upd();
  return {
    el: h('div', { class: 'stack' },
      h('h3', { class: 'sub-title', text: t('targetsExisting') }),
      mc ? mc.el : h('p', { class: 'muted small', text: t('noCleanMedia') }),
      h('h3', { class: 'sub-title', text: t('targetsNew') }),
      ge.el,
      summary),
    get: () => {
      const g = ge.get();
      store.set(freshClone ? 'cloneType' : 'xferType', g.type);
      const out = [...selected].map((code) => ({ code }));
      if (g.count > 0) out.push({ new: g });
      if (!out.length) throw new Error(t('errNoTarget'));
      return out;
    },
  };
}

/* ================================================================ quick sheets on the container page */

export function coverageSheet(c, onPick) {
  return sheet(t('coverageTitle', c.code), (close) => {
    const grid = h('div', { class: 'pct-grid' });
    for (let v = 0; v <= 100; v += 10) {
      grid.append(h('button', { type: 'button', class: `pct ${c.coverage_pct === v ? 'on' : ''}`, text: `${v}`, onclick: () => { close(v); onPick(v); } }));
    }
    const own = input({ type: 'text', inputmode: 'numeric', maxlength: 3, placeholder: '35' });
    return h('div', { class: 'stack' }, grid,
      h('form', { class: 'row-2', onsubmit: (e) => { e.preventDefault(); const n = numVal(own); if (n === null || Number.isNaN(n) || n < 0 || n > 100) { own.focus(); return; } close(n); onPick(Math.round(n)); } },
        own, h('button', { type: 'submit', class: 'btn btn-ghost btn-lg', text: t('ok') })));
  });
}

export async function contaminationSheet(c) {
  const relatedP = api(`/api/containers/${enc(c.code)}/related`).catch(() => null);
  const res = await sheet(t('contamTitle', c.code), (close) => {
    const codes = active(S.boot.contamination).filter((x) => x.code !== 'OK');
    const cc = chips(codes.map((x) => ({ value: x.code, label: lk(x), title: lk(x, 'description') || null })), { value: null, cls: 'chips-big' });
    const desc = h('p', { class: 'muted small' });
    cc.el.addEventListener('click', () => { const x = byCode(codes, cc.get()); desc.textContent = x ? lk(x, 'description') || '' : ''; });
    const obs = textarea({ placeholder: t('obsPh') });
    const discard = check(t('discardNow'), false);
    const watch = new Set();
    const relBox = h('div', { class: 'stack' }, h('p', { class: 'muted small', text: t('loading') }));
    relatedP.then((r) => {
      relBox.replaceChildren();
      if (!r) return;
      const groups = [
        ['run', t('relRun')], ['parent', t('relParent')], ['siblings', t('relSiblings')], ['children', t('relChildren')],
        ['workspace', r.workspaceDay ? t('relWorkspace', lookupLabel('workspaces', r.workspaceDay.workspace), fmtDate(r.workspaceDay.date)) : ''],
      ];
      const all = [];
      for (const [key, title] of groups) {
        const items = (r[key] || []).filter((x) => !x.retired);
        if (!items.length) continue;
        const m = multiChips(items.map((x) => ({ value: x.code, label: x.code, sym: symEl(x), sub: [x.species_code, stateName(x.state)].filter(Boolean).join(' · ') })),
          watch, () => all.forEach((g) => g.paint()));
        all.push(m);
        relBox.append(h('div', { class: 'rel-group' },
          h('div', { class: 'sec-head' }, h('strong', { text: title }),
            h('button', { type: 'button', class: 'linkish', text: t('selectAll'), onclick: () => { items.forEach((x) => watch.add(x.code)); all.forEach((g) => g.paint()); } })),
          m.el));
      }
      if (!all.length) relBox.append(h('p', { class: 'muted small', text: t('relNone') }));
      else relBox.prepend(h('p', { class: 'small', text: t('relAsk') }));
    });
    return busyForm(async () => {
      if (!cc.get()) { toast(t('pickContam')); return; }
      close({ contamination: cc.get(), observation: obs.value.trim(), watch: [...watch], discard: discard.get() });
    }, cc.el, desc, field(t('fObservation'), obs), h('h3', { class: 'sub-title', text: t('relTitle') }), relBox, discard.el,
    submitBtn(t('markContam'), 'btn-danger'));
  });
  if (!res) return;
  try {
    const r = await api('/api/contaminate', { method: 'POST', body: { code: c.code, ...res, watchObservation: t('watchBecause', c.code) } });
    buzz(30);
    if (res.discard) toast(t('contamDiscarded', c.code));
    else {
      toast(t('contamMarked', c.code) + (res.watch.length ? ' · ' + t('nWatched', res.watch.length) : ''), {
        action: t('discard'), onAction: () => retire(c, 'DISCARD', 'CONTAMINATED'),
      });
    }
    void r;
    refresh();
  } catch (e) { fail(e); }
}

async function postEvent(body, msg) {
  try {
    const r = await api('/api/events', { method: 'POST', body });
    buzz(15);
    if (msg) toast(msg);
    refresh();
    return r;
  } catch (e) { fail(e); return null; }
}

export async function noteSheet(c) {
  const r = await sheet(t('aNote'), (close) => {
    const obs = textarea({ rows: 5, placeholder: t('notePh') });
    const when = whenPicker();
    const photo = check(t('addPhotoAfter'), false);
    setTimeout(() => obs.focus(), 60);
    return busyForm(() => {
      if (!obs.value.trim()) { obs.focus(); return; }
      close({ observation: obs.value.trim(), ...when.get(), photo: photo.get() });
    }, obs, when.el, photo.el, submitBtn(t('save')));
  });
  if (!r) return;
  const ev = await postEvent({ code: c.code, action: 'NOTE', observation: r.observation, date: r.date, time: r.time }, t('saved'));
  if (ev && r.photo) { const p = await capturePhotos(c.code, { eventId: ev.eventId, when: { date: r.date, time: r.time } }); if (p.length) refresh(); }
}

export async function moveSheet(c) {
  const r = await sheet(t('moveTitle', c.code), (close) => {
    const loc = locationChips(null, { exclude: c.location_code });
    const when = whenPicker();
    const obs = input({ type: 'text', maxlength: 200, placeholder: t('obsShortPh') });
    return busyForm(() => {
      if (!loc.get()) { toast(t('pickLocation')); return; }
      close({ location: loc.get(), observation: obs.value.trim(), ...when.get() });
    }, h('p', { class: 'muted small', text: t('movingFrom', lookupLabel('locations', c.location_code)) }), loc.el, obs, when.el, submitBtn(t('aMove')));
  });
  if (!r) return;
  const fr = (code) => !!(byCode(S.boot.locations, code) || {}).is_fridge;
  const action = fr(r.location) || fr(c.location_code) ? 'FRIDGE' : 'NOTE';
  postEvent({ code: c.code, action, location: r.location, observation: r.observation || null, date: r.date, time: r.time },
    t('movedTo', lookupLabel('locations', r.location)));
}

async function retire(c, action, reason, { ask = true } = {}) {
  let obs = null;
  if (ask) {
    obs = await promptSheet(t('rr_' + reason) + ' · ' + c.code, { label: t('retireWhy'), required: reason !== 'USED_UP', okText: t('confirmGo'), multiline: true });
    if (obs === undefined) return;
  }
  postEvent({ code: c.code, action, retireReason: reason, observation: obs || null }, t('retiredMsg', c.code, t('rr_' + reason)));
}

// generic: any action, optional state/location/contamination - the escape hatch for everything else
export async function logEventSheet(c, preset = {}) {
  const B = S.boot;
  const r = await sheet(preset.title || t('logEvent'), (close) => {
    const action = select(active(B.actions).filter((a) => a.code !== 'LABEL').map((a) => ({ value: a.code, label: lk(a) })), { value: preset.action || 'NOTE' });
    const state = select(B.enums.STATES.map((s) => ({ value: s, label: stateName(s) })), { value: preset.state || '', empty: t('noChange') });
    const loc = select(active(B.locations).map((l) => ({ value: l.code, label: lk(l) })), { value: preset.location || '', empty: t('noChange') });
    const contam = select(active(B.contamination).map((x) => ({ value: x.code, label: `${x.code} · ${lk(x)}` })), { value: preset.contamination || '', empty: '—' });
    const cov = input({ type: 'text', inputmode: 'numeric', maxlength: 3, value: preset.coverage ?? '' });
    const ws = select(active(B.workspaces).map((w) => ({ value: w.code, label: lk(w) })), { value: '', empty: '—' });
    const method = select(active(B.methods).map((m) => ({ value: m.code, label: `${m.code} · ${lk(m)}` })), { value: '', empty: '—' });
    const amount = input({ type: 'text', maxlength: 60 });
    const obs = textarea({ placeholder: t('obsPh') });
    const when = whenPicker();
    const reactivate = c.retired_at ? check(t('reactivate'), !!preset.reactivate) : null;
    return busyForm(() => {
      const n = numVal(cov);
      if (Number.isNaN(n) || (n !== null && (n < 0 || n > 100))) { cov.focus(); return; }
      close({
        action: action.value, state: state.value || null, location: loc.value || null, contamination: contam.value || null,
        coverage: n === null ? null : Math.round(n), workspace: ws.value || null, method: method.value || null,
        amount: amount.value.trim() || null, observation: obs.value.trim() || null, reactivate: reactivate ? reactivate.get() : false, ...when.get(),
      });
    }, field(t('fAction'), action), h('div', { class: 'grid-2' }, field(t('fState'), state), field(t('fLocation'), loc)),
    h('div', { class: 'grid-2' }, field(t('fContam'), contam), field(t('fCoverage'), cov)),
    h('div', { class: 'grid-2' }, field(t('fWorkspace'), ws), field(t('fMethod'), method)),
    field(t('fAmount'), amount), field(t('fObservation'), obs), when.el, reactivate ? reactivate.el : null, submitBtn(t('save')));
  });
  if (!r) return;
  postEvent({ code: c.code, ...r }, t('saved'));
}

async function shakeSheet(c) {
  const r = await sheet(t('aShake') + ' · ' + c.code, (close) => {
    const grid = h('div', { class: 'pct-grid' });
    let pick = null;
    for (let v = 10; v <= 100; v += 10) {
      const b = h('button', { type: 'button', class: 'pct', text: `${v}`, onclick: () => { pick = pick === v ? null : v; grid.querySelectorAll('.pct').forEach((x) => x.classList.toggle('on', x === b && pick !== null)); } });
      grid.append(b);
    }
    return busyForm(() => close({ coverage: pick }), h('p', { class: 'muted small', text: t('shakeCov') }), grid, submitBtn(t('aShake')));
  });
  if (!r) return;
  postEvent({ code: c.code, action: 'SHAKE', coverage: r.coverage }, t('saved'));
}

export async function actionsSheet(c, d) {
  const retired = !!c.retired_at;
  const media = !c.species_id && TARGET_STATES.includes(c.state) && !retired;
  const isFridge = !!(byCode(S.boot.locations, c.location_code) || {}).is_fridge;
  const items = [
    !retired && c.type === 'GRAIN' && ['shake', 'shake', t('aShake')],
    !retired && ['INOCULATED', 'COLONIZING'].includes(c.state) && ['colonized', 'check', t('aColonized')],
    !retired && c.species_id && !['FRUITING', 'HARVESTING'].includes(c.state) && ['fruit', 'fruit', t('aFruit')],
    !retired && c.species_id && (isFridge ? ['fridgeOut', 'fridge', t('aFridgeOut')] : ['fridgeIn', 'fridge', t('aFridgeIn')]),
    media && ['inoculate', 'xfer', t('aInoculate')],
    media && ['cloneInto', 'clone', t('aCloneInto')],
    ['photos', 'photo', t('aGallery')],
    ['event', 'note', t('logEvent')],
    !retired && ['state', 'state', t('aState')],
    ['label', 'print', t('printThis')],
    ['edit', 'edit', t('editDetails')],
    (c.parent_container_id || c.child_count) && ['lineage', 'tree', t('wholeTree')],
    !retired && c.species_id && ['gift', 'next', t('aGift')],
    !retired && ['usedUp', 'check', t('aUsedUp')],
    !retired && c.species_id && ['noGrowth', 'contam', t('aNoGrowth')],
    !retired && ['discard', 'bin', t('discard')],
    retired && ['reactivate', 'undo', t('reactivate')],
    ['void', 'bin', t('aVoid')],
  ].filter(Boolean);
  const pick = await sheet(c.code, (close) => h('div', { class: 'menu' }, ...items.map(([key, ic, label]) => h('button', {
    type: 'button', class: `menu-row ${key === 'void' || key === 'discard' ? 'menu-danger' : ''}`, onclick: () => close(key),
  }, icon(ic, 20), h('span', { text: label })))));
  switch (pick) {
    case 'shake': return shakeSheet(c);
    case 'colonized': return postEvent({ code: c.code, action: 'CHECK', state: 'COLONIZED', coverage: 100, contamination: 'OK' }, t('saved'));
    case 'fruit': return logEventSheet(c, { title: t('aFruit'), action: 'FRUIT', state: 'FRUITING', location: 'SGFC' });
    case 'fridgeIn': return postEvent({ code: c.code, action: 'FRIDGE', location: (active(S.boot.locations).find((l) => l.is_fridge) || {}).code || 'FR' }, t('movedTo', lookupLabel('locations', 'FR')));
    case 'fridgeOut': return moveSheet(c);
    case 'inoculate': {
      const src = await promptSheet(t('aInoculate'), { label: t('sourceCode'), placeholder: 'C3', okText: t('next') });
      if (src) go(`/c/${enc(src.trim().toUpperCase())}/transfer?target=${enc(c.code)}`);
      return;
    }
    case 'cloneInto': return go(`/clone?target=${enc(c.code)}`);
    case 'photos': { const p = await capturePhotos(c.code, { capture: false, multiple: true }); if (p.length) refresh(); return; }
    case 'event': return logEventSheet(c);
    case 'state': return logEventSheet(c, { title: t('aState'), action: 'NOTE' });
    case 'label': return go(`/labels?add=${enc(c.code)}`);
    case 'edit': return go(`/c/${enc(c.code)}/edit`);
    case 'lineage': return go(`/lineage/${enc(c.code)}`);
    case 'gift': return retire(c, 'GIFT', 'GIFTED');
    case 'usedUp': return retire(c, 'NOTE', 'USED_UP');
    case 'noGrowth': return retire(c, 'DISCARD', 'NO_GROWTH');
    case 'discard': return retire(c, 'DISCARD', c.state === 'CONTAMINATED' ? 'CONTAMINATED' : 'DISCARDED');
    case 'reactivate': return logEventSheet(c, { title: t('reactivate'), action: 'NOTE', reactivate: true });
    case 'void': {
      const why = await promptSheet(t('aVoid') + ' · ' + c.code, { label: t('voidWhy'), okText: t('aVoid') });
      if (!why) return;
      try { await api(`/api/containers/${enc(c.code)}/void`, { method: 'POST', body: { reason: why } }); toast(t('voidedMsg', c.code)); await loadBoot(); go('/cultures', { replace: true }); } catch (e) { fail(e); }
      return;
    }
    default:
  }
  void d;
}

/* ---------------------------------------------------------------- one event: details, correct, void */

export async function eventSheet(e, d) {
  const B = S.boot;
  const action = byCode(B.actions, e.action_code);
  const title = `${action ? lk(action) : e.action_code} · ${fmtDate(e.occurred_date)}`;
  const res = await sheet(title, (close) => {
    const links = h('div', { class: 'lin-kids' }, ...e.links.map((l) => link(`/c/${enc(l.code)}`, { class: 'lin-chip', onclick: () => close() },
      l.code, l.role !== 'SUBJECT' ? h('small', { text: ` ${t('lr_' + l.role)}` }) : null)));
    const meta = h('p', { class: 'muted small', text: [t('src_' + e.source), e.created_at ? `${t('entered')} ${fmtDate(e.created_at.slice(0, 10))}` : null].filter(Boolean).join(' · ') });
    if (e.voided_at) {
      return h('div', { class: 'stack' }, links, h('p', { class: 'banner', text: t('voidedEvent', e.void_reason || '') }), e.observation ? h('p', { class: 'pre', text: e.observation }) : null, meta);
    }
    const date = input({ type: 'date', value: e.occurred_date });
    const time = input({ type: 'time', value: e.occurred_time || '' });
    const obs = textarea({ value: e.observation || '' });
    const contam = select(active(B.contamination).map((x) => ({ value: x.code, label: `${x.code} · ${lk(x)}` })), { value: e.contamination_code || '', empty: '—' });
    const cov = input({ type: 'text', inputmode: 'numeric', maxlength: 3, value: e.coverage_pct ?? '' });
    const ws = select(active(B.workspaces).map((w) => ({ value: w.code, label: lk(w) })), { value: e.workspace_code || '', empty: '—' });
    const method = select(active(B.methods).map((m) => ({ value: m.code, label: `${m.code} · ${lk(m)}` })), { value: e.method_code || '', empty: '—' });
    const amount = input({ type: 'text', maxlength: 60, value: e.amount || '' });
    const photos = h('div', { class: 'ev-photos big' }, ...e.photos.map((p) => h('div', { class: 'ph-edit' },
      h('img', { src: thumbUrl(p), alt: '', onclick: () => viewPhotos(e.photos, e.photos.indexOf(p)) }),
      h('button', { type: 'button', class: 'linkish danger', text: t('removePhoto'), onclick: () => close({ voidPhoto: p.uid }) }))));
    const form = busyForm(() => {
      const n = numVal(cov);
      if (Number.isNaN(n) || (n !== null && (n < 0 || n > 100))) { cov.focus(); return; }
      const patch = {};
      if (date.value !== e.occurred_date) patch.date = date.value;
      if ((time.value || null) !== (e.occurred_time || null)) patch.time = time.value || null;
      if (obs.value.trim() !== (e.observation || '')) patch.observation = obs.value.trim() || null;
      if ((contam.value || null) !== (e.contamination_code || null)) patch.contamination = contam.value || null;
      if ((n === null ? null : Math.round(n)) !== e.coverage_pct) patch.coverage = n === null ? null : Math.round(n);
      if ((ws.value || null) !== (e.workspace_code || null)) patch.workspace = ws.value || null;
      if ((method.value || null) !== (e.method_code || null)) patch.method = method.value || null;
      if ((amount.value.trim() || null) !== (e.amount || null)) patch.amount = amount.value.trim() || null;
      close({ patch });
    }, links, h('div', { class: 'grid-2' }, field(t('fDate'), date), field(t('fTime'), time)),
    field(t('fObservation'), obs),
    h('div', { class: 'grid-2' }, field(t('fContam'), contam), field(t('fCoverage'), cov)),
    h('div', { class: 'grid-2' }, field(t('fWorkspace'), ws), field(t('fMethod'), method)),
    field(t('fAmount'), amount),
    e.photos.length ? photos : null,
    h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => close({ addPhoto: true }) }, icon('camera', 18), t('addPhotoHere')),
    submitBtn(t('saveCorrection')),
    h('p', { class: 'muted small', text: t('auditNote') }),
    h('button', { type: 'button', class: 'btn btn-ghost danger btn-block', text: t('voidEvent'), onclick: () => close({ void: true }) }),
    meta);
    return form;
  });
  if (!res) return;
  const code = d.container.code;
  try {
    if (res.patch) {
      if (!Object.keys(res.patch).length) return;
      await api(`/api/events/${e.id}`, { method: 'PATCH', body: res.patch });
      toast(t('corrected'));
    } else if (res.addPhoto) {
      const p = await capturePhotos(code, { eventId: e.id, when: { date: e.occurred_date, time: e.occurred_time } });
      if (!p.length) return;
    } else if (res.voidPhoto) {
      if (!(await confirmSheet(t('removePhoto'), [t('removePhotoNote')], t('removePhoto'), { danger: true }))) return;
      await api(`/api/photos/${res.voidPhoto}/void`, { method: 'POST', body: {} });
      toast(t('photoRemoved'));
    } else if (res.void) {
      const why = await promptSheet(t('voidEvent'), { label: t('voidWhy'), okText: t('voidEvent') });
      if (!why) return;
      const r = await api(`/api/events/${e.id}/void`, { method: 'POST', body: { reason: why, restore: true } });
      toast(r.restored && r.restored.length ? t('voidedRestored', r.restored.join(', ')) : t('voidedEv'));
      if (r.changed && r.changed.length) {
        await confirmSheet(t('stateNotRolled'), r.changed.map((x) => t('stateWas', x.code, stateName(x.state_before || ''), stateName(x.state_after))), t('ok'));
      }
    }
    refresh();
  } catch (err) { fail(err); }
}

/* ================================================================ transfer */

route('/c/:code/transfer', async ({ code }, qs) => {
  const d = await api(`/api/containers/${enc(code.toUpperCase())}`);
  const src = d.container;
  const pre = qs.get('target') ? [qs.get('target').toUpperCase()] : [];
  const tp = await targetPicker({ preselect: pre, newType: 'AGAR', exclude: src.code });
  const method = methodChips();
  const ws = wsChips();
  const amount = input({ type: 'text', maxlength: 60, placeholder: t('amountPh') });
  const obs = textarea({ placeholder: t('obsPh') });
  const when = whenPicker();
  const usedUp = check(t('sourceUsedUp', src.code), false);
  const form = busyForm(async () => {
    const body = {
      source: src.code, targets: tp.get(), method: method.get(), workspace: ws.get(), amount: amount.value.trim() || null,
      observation: obs.value.trim() || null, usedUp: usedUp.get(), ...when.get(),
    };
    const r = await withConfirm((confirm) => api('/api/transfer', { method: 'POST', body: { ...body, confirm } }), warningText);
    if (!r) return;
    buzz(30);
    await loadBoot();
    toast(t('xferDone', src.code, r.targets.join(', ')), { action: t('navLabels'), onAction: () => go('/labels') });
    back(`/c/${enc(src.code)}`);
  },
  h('div', { class: 'card src-card' }, symEl(src), h('strong', { text: src.code }),
    h('span', { text: [src.species_code, src.strain_name, src.passage !== null ? `P${src.passage}` : null, stateName(src.state)].filter(Boolean).join(' · ') })),
  tp.el,
  h('h3', { class: 'sub-title', text: t('fMethod') }), method.el,
  h('h3', { class: 'sub-title', text: t('fWorkspace') }), ws.el,
  field(t('fAmount'), amount), field(t('fObservation'), obs), when.el, usedUp.el,
  h('p', { class: 'muted small', text: t('xferAuto') }),
  submitBtn(t('aTransfer')));
  return h('div', { class: 'view' }, pageHead(`/c/${enc(src.code)}`, src.code, t('xferTitle')), form);
}, { title: 'xferTitle', nav: 'cultures' });

/* ================================================================ clone */

route('/clone', async (p, qs) => {
  const B = S.boot;
  const pre = qs.get('target') ? [qs.get('target').toUpperCase()] : [];
  const tp = await targetPicker({ preselect: pre, newType: 'AGAR', freshClone: true });
  const sp = chips(active(B.species).map((s) => ({ value: s.id, label: s.code, title: s.latin_name })), {
    value: Number(store.get('cloneSpecies')) || (active(B.species)[0] || {}).id, cls: 'chips-big', onChange: () => fillStrains(),
  });
  const strain = select([], { empty: '—', onchange: () => { newBox.hidden = strain.value !== 'new'; } });
  const newName = input({ type: 'text', maxlength: 80, placeholder: t('strainNamePh') });
  const origin = select(B.enums.ORIGINS.map((o) => ({ value: o, label: t('or_' + o) })), { value: 'STORE_CLONE' });
  const srcNote = input({ type: 'text', maxlength: 300, placeholder: t('strainSourcePh') });
  const newBox = h('div', { class: 'stack sub-box', hidden: true }, field(t('strainName'), newName), field(t('fOrigin'), origin), field(t('fSourceNote'), srcNote));
  function fillStrains() {
    const sid = sp.get();
    strain.replaceChildren(h('option', { value: '', text: '—' }),
      ...active(B.strains).filter((s) => s.species_id === sid).map((s) => h('option', { value: String(s.id), text: s.name })),
      h('option', { value: 'new', text: t('newStrain') }));
    newBox.hidden = true;
  }
  fillStrains();
  const note = input({ type: 'text', maxlength: 300, placeholder: t('cloneNotePh') });
  const method = methodChips();
  const ws = wsChips();
  const obs = textarea({ placeholder: t('obsPh') });
  const when = whenPicker();
  const form = busyForm(async () => {
    if (!sp.get()) { toast(t('pickSpecies')); return; }
    const body = {
      species_id: sp.get(), strain_id: strain.value && strain.value !== 'new' ? strain.value : null,
      newStrain: strain.value === 'new' ? { name: newName.value.trim(), origin: origin.value, source_note: srcNote.value.trim() || null } : null,
      clone_source_note: note.value.trim() || null, targets: tp.get(), method: method.get(), workspace: ws.get(),
      observation: obs.value.trim() || null, ...when.get(),
    };
    if (body.newStrain && !body.newStrain.name) { newName.focus(); return; }
    store.set('cloneSpecies', String(sp.get()));
    const r = await withConfirm((confirm) => api('/api/clone', { method: 'POST', body: { ...body, confirm } }), warningText);
    if (!r) return;
    buzz(30);
    await loadBoot();
    toast(t('cloneDone', r.targets.join(', ')), { action: t('navLabels'), onAction: () => go('/labels') });
    go(r.targets.length === 1 ? `/c/${enc(r.targets[0])}` : '/cultures', { replace: true });
  },
  h('h3', { class: 'sub-title', text: t('fSpecies') }), sp.el,
  h('div', { class: 'grid-2' }, field(t('fStrain'), strain), field(t('fCloneNote'), note)), newBox,
  tp.el,
  h('h3', { class: 'sub-title', text: t('fMethod') }), method.el,
  h('h3', { class: 'sub-title', text: t('fWorkspace') }), ws.el,
  field(t('fObservation'), obs), when.el,
  submitBtn(t('newClone')));
  return h('div', { class: 'view' }, pageHead('/more', t('navMore'), t('newClone')), form);
}, { title: 'newClone', nav: 'more' });

/* ================================================================ new containers (media, purchased culture) */

route('/new', async () => {
  const B = S.boot;
  let mode = 'media';
  const modeChips = chips([{ value: 'media', label: t('newMedia') }, { value: 'buy', label: t('newPurchased') }], {
    value: mode, onChange: (v) => { mode = v || 'media'; paint(); },
  });
  const ge = groupEditor({ types: ['MEDIA', 'AGAR', 'LIQUID_CULTURE', 'GRAIN', 'SUBSTRATE', 'WATER_STORAGE', 'GIFT_JAR', 'OTHER'], type: 'MEDIA', count: 1, minCount: 1 });
  const role = select(B.enums.ROLES.map((r) => ({ value: r, label: roleName(r) })), { value: 'WORKING' });
  const state = select(B.enums.STATES.filter((s) => !['CONTAMINATED', 'NO_GROWTH', 'USED_UP', 'GIFTED', 'SPENT'].includes(s)).map((s) => ({ value: s, label: stateName(s) })), { value: 'PREPARED' });
  const loc = locationChips('INC');
  const code = input({ type: 'text', maxlength: 12, autocapitalize: 'characters', placeholder: t('codeAuto') });
  const species = select(speciesOpts(), { empty: '—', onchange: () => fillStrains() });
  const strain = select([], { empty: '—' });
  const passage = input({ type: 'text', inputmode: 'numeric', maxlength: 2, placeholder: '1' });
  const notes = textarea({ placeholder: t('notesPh') });
  const when = whenPicker();
  function fillStrains() {
    strain.replaceChildren(h('option', { value: '', text: '—' }),
      ...active(B.strains).filter((s) => String(s.species_id) === species.value).map((s) => h('option', { value: String(s.id), text: s.name })));
  }
  const cultureBox = h('div', { class: 'stack sub-box' },
    h('div', { class: 'grid-2' }, field(t('fSpecies'), species), field(t('fStrain'), strain)),
    field(t('fPassage'), passage, t('passageBuyHint')));
  function paint() {
    cultureBox.hidden = mode !== 'buy';
    if (mode === 'buy' && state.value === 'PREPARED') state.value = 'COLONIZED';
    if (mode === 'media' && state.value === 'COLONIZED') state.value = 'PREPARED';
  }
  paint();
  const form = busyForm(async () => {
    const g = ge.get();
    const p = numVal(passage);
    if (Number.isNaN(p)) { passage.focus(); return; }
    if (mode === 'buy' && !species.value) { toast(t('pickSpecies')); return; }
    const body = {
      ...g, role: role.value, state: state.value, location_code: loc.get() || 'INC', code: code.value.trim() || null,
      notes: notes.value.trim() || null, action: mode === 'buy' ? 'BUY' : 'PREP', ...when.get(),
      ...(mode === 'buy' ? { species_id: species.value, strain_id: strain.value || null, passage: p } : {}),
    };
    const r = await api('/api/containers', { method: 'POST', body });
    buzz(30);
    await loadBoot();
    toast(t('createdCodes', r.codes.join(', ')), { action: t('navLabels'), onAction: () => go('/labels') });
    go(r.codes.length === 1 ? `/c/${enc(r.codes[0])}` : '/cultures', { replace: true });
  },
  modeChips.el, ge.el, cultureBox,
  h('div', { class: 'grid-2' }, field(t('fRole'), role), field(t('fState'), state)),
  h('h3', { class: 'sub-title', text: t('fLocation') }), loc.el,
  field(t('fFirstCode'), code, t('firstCodeHint')),
  field(t('fNotes'), notes), when.el,
  h('p', { class: 'muted small', text: t('newRunHint') }),
  submitBtn(t('create')));
  return h('div', { class: 'view' }, pageHead('/more', t('navMore'), t('newContainers')), form);
}, { title: 'newContainers', nav: 'more' });

/* ================================================================ edit container */

route('/c/:code/edit', async ({ code }) => {
  const d = await api(`/api/containers/${enc(code.toUpperCase())}`);
  const c = d.container;
  const B = S.boot;
  const printed = d.prints.length > 0;
  const codeIn = input({ type: 'text', value: c.code, maxlength: 12, autocapitalize: 'characters', disabled: printed });
  const type = select(B.enums.TYPES.map((x) => ({ value: x, label: typeName(x) })), { value: c.type });
  const role = select(B.enums.ROLES.map((x) => ({ value: x, label: roleName(x) })), { value: c.role });
  const vessel = select(vesselOpts(), { value: c.vessel_type_id || '', empty: '—' });
  const lid = select(lidOpts(), { value: c.lid_type_id || '', empty: '—' });
  const recipe = select(recipeOpts(), { value: c.recipe_id || '', empty: '—' });
  const amount = input({ type: 'text', inputmode: 'decimal', value: c.recipe_base_amount ?? '' });
  const species = select(speciesOpts(), { value: c.species_id || '', empty: '—', disabled: !!c.parent_container_id });
  const strain = select(active(B.strains).filter((s) => !c.species_id || s.species_id === c.species_id).map((s) => ({ value: s.id, label: s.name })), { value: c.strain_id || '', empty: '—' });
  const passage = input({ type: 'text', inputmode: 'numeric', maxlength: 2, value: c.passage ?? '' });
  const notes = textarea({ rows: 4, value: c.notes || '' });
  const cnote = input({ type: 'text', maxlength: 300, value: c.clone_source_note || '' });
  const extra = input({ type: 'text', maxlength: 40, value: c.label_extra || '' });
  const dates = ['prepared_at', 'sterilized_at', 'inoculated_at', 'colonized_at', 'fruiting_started_at', 'stored_at']
    .map((k) => [k, input({ type: 'date', value: c[k] || '' })]);
  const actualIns = d.actuals.map((a) => ({ a, inp: input({ type: 'text', inputmode: 'decimal', value: a.actual_amount ?? '', placeholder: a.planned_amount !== null ? fmtNum(a.planned_amount) : '' }) }));
  const newIng = input({ type: 'text', maxlength: 60, placeholder: t('ingredient') });
  const newIngAmt = input({ type: 'text', inputmode: 'decimal', placeholder: t('actual') });
  const newIngUnit = input({ type: 'text', maxlength: 10, placeholder: 'g', value: 'g' });
  const form = busyForm(async () => {
    const body = {};
    const set = (k, v, cur) => { if (String(v ?? '') !== String(cur ?? '')) body[k] = v; };
    if (!printed) set('code', codeIn.value.trim().toUpperCase(), c.code);
    set('type', type.value, c.type);
    set('role', role.value, c.role);
    set('vessel_type_id', vessel.value || null, c.vessel_type_id);
    set('lid_type_id', lid.value || null, c.lid_type_id);
    set('recipe_id', recipe.value || null, c.recipe_id);
    const am = numVal(amount); if (Number.isNaN(am)) { amount.focus(); return; }
    set('recipe_base_amount', am, c.recipe_base_amount);
    if (!c.parent_container_id) set('species_id', species.value || null, c.species_id);
    set('strain_id', strain.value || null, c.strain_id);
    const p = numVal(passage); if (Number.isNaN(p)) { passage.focus(); return; }
    set('passage', p, c.passage);
    set('notes', notes.value.trim() || null, c.notes);
    set('clone_source_note', cnote.value.trim() || null, c.clone_source_note);
    set('label_extra', extra.value.trim() || null, c.label_extra);
    for (const [k, inp] of dates) set(k, inp.value || null, c[k]);
    const actuals = [];
    for (const { a, inp } of actualIns) {
      const v = numVal(inp); if (Number.isNaN(v)) { inp.focus(); return; }
      if (v !== a.actual_amount) actuals.push({ name: a.ingredient_name, actual: v, planned: a.planned_amount, unit: a.unit, sort_order: a.sort_order });
    }
    if (newIng.value.trim()) {
      const v = numVal(newIngAmt); if (Number.isNaN(v)) { newIngAmt.focus(); return; }
      actuals.push({ name: newIng.value.trim(), actual: v, unit: newIngUnit.value.trim() || null, sort_order: 100 + actuals.length });
    }
    if (actuals.length) body.actuals = actuals;
    if (!Object.keys(body).length) { back(`/c/${enc(c.code)}`); return; }
    const r = await api(`/api/containers/${enc(c.code)}`, { method: 'PATCH', body });
    toast(t('saved'));
    if (r.code !== c.code) { await loadBoot(); go(`/c/${enc(r.code)}`, { replace: true }); } else back(`/c/${enc(c.code)}`);
  },
  field(t('fCode'), codeIn, printed ? t('codeLocked') : t('codeFree')),
  h('div', { class: 'grid-2' }, field(t('fType'), type), field(t('fRole'), role)),
  h('div', { class: 'grid-2' }, field(t('fSpecies'), species, c.parent_container_id ? t('speciesFromParent') : null), field(t('fStrain'), strain)),
  field(t('fPassage'), passage, c.passage_overridden ? t('passageOverHint', d.derivedPassage ?? '—') : t('passageHint', d.derivedPassage ?? '—')),
  h('div', { class: 'grid-2' }, field(t('fVessel'), vessel), field(t('fLid'), lid)),
  h('div', { class: 'grid-2' }, field(t('fRecipe'), recipe), field(t('fRecipeAmount'), amount)),
  field(t('fLabelExtra'), extra, t('labelExtraHint')),
  field(t('fCloneNote'), cnote),
  field(t('fNotes'), notes),
  h('h3', { class: 'sub-title', text: t('secDates') }),
  h('div', { class: 'grid-2' }, ...dates.map(([k, inp]) => field(t('d_' + k), inp))),
  h('h3', { class: 'sub-title', text: t('secActuals') }),
  actualIns.length ? h('div', { class: 'stack' }, ...actualIns.map(({ a, inp }) => field(`${a.ingredient_name}${a.planned_amount !== null ? ` · ${t('planned')} ${fmtNum(a.planned_amount)} ${a.unit || ''}` : ''}`, inp))) : null,
  h('div', { class: 'grid-3' }, newIng, newIngAmt, newIngUnit),
  h('p', { class: 'muted small', text: t('auditNote') }),
  submitBtn(t('save')));
  return h('div', { class: 'view' }, pageHead(`/c/${enc(c.code)}`, c.code, t('editDetails')), form);
}, { title: 'editDetails', nav: 'cultures' });

/* ================================================================ sterilization runs */

function eqCalc(minutes, temp) {
  const s = S.boot.settings;
  if (minutes === null || temp === null || Number.isNaN(minutes) || Number.isNaN(temp)) return null;
  return Math.round(minutes * Math.pow(10, (temp - s.sterRefTempC) / s.sterZ) * 10) / 10;
}

function loadFor(groups) {
  const s = S.boot.settings;
  let best = null;
  for (const g of groups) {
    let load = null;
    const r = g.recipe_id ? S.boot.recipes.find((x) => String(x.id) === String(g.recipe_id)) : null;
    if (r) load = r.sterilization_load;
    if (!load) load = { GRAIN: 'GRAIN', LIQUID_CULTURE: 'BROTH', AGAR: 'AGAR', SUBSTRATE: 'SUPP_SUBSTRATE' }[g.type] || null;
    if (load && (!best || (s.sterTargets[load] || 0) > (s.sterTargets[best] || 0))) best = load;
  }
  return best;
}

route('/runs/new', async (p, qs) => {
  const B = S.boot;
  const s = B.settings;
  const media = (await api('/api/containers?scope=alive')).containers
    .filter((c) => !c.species_id && TARGET_STATES.includes(c.state) && !c.run_id);
  const codeIn = input({ type: 'text', value: B.codes.RUN, maxlength: 6, autocapitalize: 'characters' });
  const date = input({ type: 'date', value: isoDate() });
  const time = input({ type: 'time', value: '' });
  const minutes = input({ type: 'text', inputmode: 'decimal', maxlength: 5, placeholder: '60' });
  const temp = input({ type: 'text', inputmode: 'decimal', maxlength: 5, value: String(s.sterDefaultTempC).replace('.', ',') });
  const water = input({ type: 'text', inputmode: 'decimal', maxlength: 5, placeholder: '1,5' });
  const cooling = input({ type: 'text', maxlength: 100, placeholder: t('coolingPh') });
  const loadSel = select(B.enums.LOADS.map((l) => ({ value: l, label: `${t('ld_' + l)} · ≥ ${s.sterTargets[l]} min` })), { empty: t('loadAuto'), onchange: () => upd() });
  const notes = textarea({ placeholder: t('notesPh') });
  const done = check(t('runAlreadyDone'), false);
  const eqBox = h('div', { class: 'eq-live' });
  const selected = new Set();
  let control = '';
  const ctlSel = select([], { empty: t('noControl'), onchange: () => { control = ctlSel.value; } });
  const groups = [];
  const groupsBox = h('div', { class: 'stack' });
  const addGroup = (g) => {
    const ge = groupEditor({ types: ['MEDIA', 'GRAIN', 'SUBSTRATE', 'LIQUID_CULTURE', 'AGAR', 'OTHER'], type: 'MEDIA', count: 3, minCount: 1, control: true, onChange: () => upd() });
    const card = h('div', { class: 'card group-card' },
      h('div', { class: 'sec-head' }, h('strong', { text: t('newGroup') }),
        h('button', { type: 'button', class: 'linkish danger', text: t('remove'), onclick: () => { groups.splice(groups.indexOf(ge), 1); card.remove(); upd(); } })),
      ge.el);
    groups.push(ge);
    groupsBox.append(card);
    if (g) ge.load(g);
    upd();
  };
  const mc = media.length ? multiChips(media.map((c) => ({ value: c.code, label: c.code, sym: symEl(c), sub: c.recipe_label || typeName(c.type) })), selected, () => upd()) : null;
  function upd() {
    // previews continue numbering across groups with the same prefix
    const used = {};
    for (const g of groups) { const pf = g.prefix(); g.setPreview(used[pf] || 0); used[pf] = (used[pf] || 0) + g.count(); }
    const gs = groups.map((g) => { try { return g.get(); } catch { return null; } }).filter(Boolean);
    const sel = media.filter((c) => selected.has(c.code)).map((c) => ({ type: c.type, recipe_id: c.recipe_id }));
    const load = loadSel.value || loadFor([...gs, ...sel]);
    const eq = eqCalc(numVal(minutes), numVal(temp));
    const target = load ? s.sterTargets[load] : null;
    eqBox.replaceChildren(...[
      h('div', { class: 'eq-big' }, h('span', { class: 'eq-num', text: eq === null ? '—' : `≤ ${fmtNum(eq, 1)}` }), h('span', { class: 'eq-unit', text: t('eqUnit') })),
      h('p', { class: 'muted small', text: t('eqNote') }),
      load ? h('p', { class: eq !== null && target && eq < target ? 'banner' : 'muted small', text: `${t('ld_' + load)} · ${t('target', target)}${eq !== null && target && eq < target ? ' · ' + t('belowShort') : ''}` }) : null].filter(Boolean));
    // control candidates: picked existing media
    const cur = ctlSel.value;
    ctlSel.replaceChildren(h('option', { value: '', text: t('noControlOrGroup') }), ...[...selected].map((cc) => h('option', { value: cc, text: cc, selected: cc === cur })));
  }
  [minutes, temp].forEach((x) => x.addEventListener('input', upd));
  // "duplicate last": same jar groups and cooker settings as a previous run
  const dup = async (likeCode) => {
    try {
      const runs = likeCode ? null : (await api('/api/runs')).runs;
      const code = likeCode || (runs[0] && runs[0].code);
      if (!code) { toast(t('noRuns')); return; }
      const d = await api(`/api/runs/${enc(code)}`);
      const r = d.run;
      if (r.minutes_at_pressure !== null) minutes.value = String(r.minutes_at_pressure).replace('.', ',');
      if (r.temp_c !== null) temp.value = String(r.temp_c).replace('.', ',');
      if (r.water_litres !== null) water.value = String(r.water_litres).replace('.', ',');
      cooling.value = r.cooling || '';
      loadSel.value = r.load_type || '';
      const key = (c) => {
        const rec = B.recipes.find((x) => x.id === c.recipe_id);
        const type = c.species_id && rec && ['AGAR', 'LIQUID_CULTURE'].includes(c.type) && rec.produces_type === c.type ? 'MEDIA' : c.type;
        return JSON.stringify([type, c.vessel_type_id, c.lid_type_id, c.recipe_id]);
      };
      const m = new Map();
      for (const c of d.contents.filter((x) => x.in_load)) {
        const k = key(c);
        if (!m.has(k)) m.set(k, { n: 0, ctl: false, amount: c.recipe_base_amount });
        const g = m.get(k); g.n++; if (c.role === 'CONTROL' || (d.control && d.control.code === c.code)) g.ctl = true;
      }
      groups.splice(0).forEach(() => {});
      groupsBox.replaceChildren();
      for (const [k, g] of m) {
        const [type, vessel, lid, recipe] = JSON.parse(k);
        addGroup({ type, count: g.n, vessel_type_id: vessel, lid_type_id: lid, recipe_id: recipe, recipe_base_amount: g.amount, control: g.ctl });
      }
      toast(t('duplicated', code));
      upd();
    } catch (e) { fail(e); }
  };
  const form = busyForm(async () => {
    const m = numVal(minutes); const tc = numVal(temp); const wl = numVal(water);
    if (Number.isNaN(m)) { minutes.focus(); return; }
    if (Number.isNaN(tc) || tc === null) { temp.focus(); return; }
    if (Number.isNaN(wl)) { water.focus(); return; }
    const gs = groups.map((g) => g.get());
    if (!gs.length && !selected.size) { toast(t('errRunEmpty')); return; }
    const body = {
      code: codeIn.value.trim().toUpperCase() || null, date: date.value, time: time.value || null, minutes: m, temp: tc, water: wl,
      cooling: cooling.value.trim() || null, loadType: loadSel.value || null, notes: notes.value.trim() || null,
      containers: [...selected], newContainers: gs, control: control || null, complete: done.get(),
    };
    const r = await api('/api/runs', { method: 'POST', body });
    buzz(30);
    await loadBoot();
    toast(t('runCreated', r.code));
    go(`/r/${enc(r.code)}`, { replace: true });
  },
  h('div', { class: 'grid-2' }, field(t('fRunCode'), codeIn), field(t('fDate'), date)),
  h('div', { class: 'grid-2' }, field(t('fMinutes'), minutes, t('minutesHint')), field(t('fTemp'), temp, t('tempHint', fmtNum(s.sterDefaultTempC)))),
  eqBox,
  h('div', { class: 'grid-2' }, field(t('fWater'), water), field(t('fTimeStart'), time)),
  field(t('fCooling'), cooling),
  field(t('fLoad'), loadSel),
  h('h3', { class: 'sub-title', text: t('runContentsNew') }),
  h('div', { class: 'row-wrap' },
    h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => addGroup() }, icon('plus', 18), t('addGroup')),
    h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => dup(null) }, t('duplicateLast'))),
  groupsBox,
  h('h3', { class: 'sub-title', text: t('runContentsExisting') }),
  mc ? mc.el : h('p', { class: 'muted small', text: t('noFreeMedia') }),
  field(t('fControl'), ctlSel, t('controlHint')),
  field(t('fNotes'), notes),
  done.el,
  submitBtn(t('createRun')));
  if (qs.get('like')) dup(qs.get('like').toUpperCase()); else addGroup();
  return h('div', { class: 'view' }, pageHead('/runs', t('runsTitle'), t('newRun')), form);
}, { title: 'newRun', nav: 'more' });

export async function completeRunSheet(d) {
  const r = d.run;
  const res = await sheet(t('runComplete') + ' · ' + r.code, (close) => {
    const date = input({ type: 'date', value: isoDate() < r.run_date ? r.run_date : isoDate(), min: r.run_date });
    const minutes = input({ type: 'text', inputmode: 'decimal', value: r.minutes_at_pressure ?? '' });
    const temp = input({ type: 'text', inputmode: 'decimal', value: r.temp_c ?? '' });
    const water = input({ type: 'text', inputmode: 'decimal', value: r.water_litres ?? '' });
    const cooling = input({ type: 'text', maxlength: 100, value: r.cooling || '', placeholder: t('coolingPh') });
    return busyForm(() => {
      const m = numVal(minutes); const tc = numVal(temp); const wl = numVal(water);
      if ([m, tc, wl].some(Number.isNaN)) { toast(t('errNumber', '')); return; }
      close({ date: date.value, minutes: m, temp: tc ?? S.boot.settings.sterDefaultTempC, water: wl, cooling: cooling.value.trim() || null });
    }, h('p', { class: 'muted small', text: t('runCompleteNote', S.boot.settings.runCheckDays) }),
    h('div', { class: 'grid-2' }, field(t('fCompleted'), date), field(t('fMinutes'), minutes)),
    h('div', { class: 'grid-2' }, field(t('fTemp'), temp), field(t('fWater'), water)),
    field(t('fCooling'), cooling), submitBtn(t('runComplete')));
  });
  if (!res) return;
  try {
    const x = await api(`/api/runs/${enc(r.code)}/complete`, { method: 'POST', body: res });
    toast(t('runCompleted', r.code, fmtDate(x.checkDue)));
    refresh();
  } catch (e) { fail(e); }
}

export async function runVerdictSheet(d) {
  const r = d.run;
  const B = S.boot;
  const rows = d.contents.filter((c) => c.in_load && !c.retired_at)
    .sort((a, b) => (d.control && a.code === d.control.code ? -1 : 0) - (d.control && b.code === d.control.code ? -1 : 0));
  const res = await sheet(t('verdict') + ' · ' + r.code, (close) => {
    const opts = active(B.contamination).map((x) => ({ value: x.code, label: x.code === 'OK' ? `✓ ${lk(x)}` : `${x.code} · ${lk(x)}` }));
    const sels = rows.map((c) => ({ c, sel: select(opts, { value: 'OK', class: 'inp verdict-sel', onchange: (e) => e.target.classList.toggle('bad', e.target.value !== 'OK') }) }));
    const obs = textarea({ placeholder: t('obsPh') });
    const when = whenPicker();
    return busyForm(() => close({
      results: sels.map(({ c, sel }) => ({ code: c.code, contamination: sel.value })),
      observation: obs.value.trim() || null, ...when.get(),
    }),
    h('p', { class: 'muted small', text: t('verdictNote') }),
    h('div', { class: 'verdict-list' }, ...sels.map(({ c, sel }) => h('div', { class: 'verdict-row' },
      symEl(c), h('strong', { text: c.code }),
      h('span', { class: 'muted small', text: [d.control && c.code === d.control.code ? t('controlTag') : null, stateName(c.state)].filter(Boolean).join(' · ') }),
      sel))),
    field(t('fObservation'), obs), when.el, submitBtn(t('saveVerdict')));
  });
  if (!res) return;
  try {
    const x = await api(`/api/runs/${enc(r.code)}/verdict`, { method: 'POST', body: res });
    toast(t('verdictSaved', r.code, t('rs_' + x.result)));
    go(`/r/${enc(r.code)}`, { replace: true });
  } catch (e) { fail(e); }
}

export async function editRunSheet(d) {
  const r = d.run;
  const B = S.boot;
  const res = await sheet(t('edit') + ' · ' + r.code, (close) => {
    const date = input({ type: 'date', value: r.run_date });
    const time = input({ type: 'time', value: r.start_time || '' });
    const minutes = input({ type: 'text', inputmode: 'decimal', value: r.minutes_at_pressure ?? '' });
    const temp = input({ type: 'text', inputmode: 'decimal', value: r.temp_c ?? '' });
    const water = input({ type: 'text', inputmode: 'decimal', value: r.water_litres ?? '' });
    const cooling = input({ type: 'text', maxlength: 100, value: r.cooling || '' });
    const loadSel = select(B.enums.LOADS.map((l) => ({ value: l, label: t('ld_' + l) })), { value: r.load_type || '', empty: '—' });
    const ctl = select(d.contents.filter((c) => c.in_load).map((c) => ({ value: c.code, label: c.code })), { value: d.control ? d.control.code : '', empty: t('noControl') });
    const result = select(B.enums.RUN_RESULTS.map((x) => ({ value: x, label: t('rs_' + x) })), { value: r.result });
    const notes = textarea({ value: r.notes || '' });
    return busyForm(() => {
      const m = numVal(minutes); const tc = numVal(temp); const wl = numVal(water);
      if ([m, tc, wl].some(Number.isNaN)) { toast(t('errNumber', '')); return; }
      const body = { date: date.value, time: time.value || null, minutes: m, temp: tc, water: wl, cooling: cooling.value.trim() || null,
        loadType: loadSel.value || null, notes: notes.value.trim() || null };
      if (ctl.value !== (d.control ? d.control.code : '')) body.control = ctl.value || null;
      if (result.value !== r.result) body.result = result.value;
      close(body);
    }, h('div', { class: 'grid-2' }, field(t('fDate'), date), field(t('fTimeStart'), time)),
    h('div', { class: 'grid-2' }, field(t('fMinutes'), minutes), field(t('fTemp'), temp)),
    h('div', { class: 'grid-2' }, field(t('fWater'), water), field(t('fLoad'), loadSel)),
    field(t('fCooling'), cooling), field(t('fControl'), ctl), field(t('fResult'), result, t('resultHint')), field(t('fNotes'), notes),
    h('p', { class: 'muted small', text: t('auditNote') }), submitBtn(t('save')));
  });
  if (!res) return;
  try { await api(`/api/runs/${enc(r.code)}`, { method: 'PATCH', body: res }); toast(t('saved')); refresh(); } catch (e) { fail(e); }
}
