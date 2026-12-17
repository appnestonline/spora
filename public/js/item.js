/* Spora - one item: header, actions (photo, note, status, move, child or inoculate, harvest, label, edit), photos, the log. */

import {
  h, icon, typeIcon, link, api, post, patch, route, go, back, refresh, S, store, toast, fail, buzz, sheet, confirmSheet,
  chips, field, input, textarea, select, whenPicker, head, symEl, statusChip, itemTypeName, typeName,
  locationById, isFinished, tagList, fmtDate, fmtDateShort, fmtTime, fmtNum, t, enc, loadBoot,
  capturePhotos, thumbUrl, viewPhotos, numVal, toggle, shownCode, isReleased, fmtAmount, amountInput,
} from './ui.js';

const ACTIVE = ['planned', 'empty', 'colonizing', 'colonized', 'fruiting', 'stored', 'watch'];
const DONE = ['used', 'gifted', 'contaminated', 'failed'];

function remember(code) {
  const r = store.json('recent', []).filter((c) => c !== code);
  r.unshift(code);
  store.set('recent', JSON.stringify(r.slice(0, 8)));
}

/* ================================================================ sheets */

function statusSheet(it) {
  return sheet(t('changeStatus'), (close) => {
    let st = it.status;
    let cc = it.contam || null;
    const contamBox = h('div', { class: 'stack', hidden: st !== 'contaminated' });
    const ccChips = chips(S.boot.contam.map((c) => ({ value: c, label: c === 'UNKNOWN' ? '?' : c, title: t('cc_' + c) })), { value: cc, allowNone: true, cls: 'chips-keys', onChange: (v) => { cc = v; ccName.textContent = v ? t('cc_' + v) : ''; } });
    const ccName = h('p', { class: 'muted small', text: cc ? t('cc_' + cc) : '' });
    contamBox.append(h('span', { class: 'field-label', text: t('contamType') }), ccChips.el, ccName);
    const mk = (list) => chips(list.map((s) => ({ value: s, label: t('st_' + s), icon: symEl(s), cls: `chip-st-${s}` })), {
      value: st, cls: 'chips-big', onChange: (v) => { st = v || st; a.set(ACTIVE.includes(st) ? st : null); b.set(DONE.includes(st) ? st : null); contamBox.hidden = st !== 'contaminated'; },
    });
    const a = mk(ACTIVE);
    const b = mk(DONE);
    const note = textarea({ rows: 2, placeholder: t('notePh') });
    const when = whenPicker();
    return h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        await post(`/api/items/${enc(it.code)}/status`, { status: st, contam: st === 'contaminated' ? cc : null, note: note.value, ...when.get() });
        buzz(20);
        close(true);
      } catch (err) { fail(err); }
    } },
    h('span', { class: 'field-label', text: t('onShelf') }), a.el,
    h('span', { class: 'field-label', text: t('offShelf') }), b.el,
    contamBox,
    field(t('note'), note), field(t('when'), when.el),
    h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') }));
  });
}

function moveSheet(it) {
  return sheet(t('moveTo'), (close) => {
    let to = it.location_id || 0;
    const hint = h('p', { class: 'muted small' });
    const paintHint = () => {
      const loc = locationById(to);
      hint.textContent = loc && loc.arrival_status && loc.arrival_status !== it.status && !isFinished(it.status) ? t('arrivalHint', t('st_' + loc.arrival_status)) : '';
    };
    const c = chips([...S.boot.locations.map((l) => ({ value: l.id, label: l.name })), { value: 0, label: t('noLocation') }], {
      value: to, cls: 'chips-big', onChange: (v) => { to = v ?? to; paintHint(); },
    });
    const note = textarea({ rows: 2, placeholder: t('notePh') });
    const when = whenPicker();
    paintHint();
    return h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const r = await post(`/api/items/${enc(it.code)}/move`, { location_id: to || null, note: note.value, ...when.get() });
        buzz(20);
        if (r.status !== it.status) toast(t('movedStatus', t('st_' + r.status)));
        close(true);
      } catch (err) { fail(err); }
    } }, c.el, hint, field(t('note'), note), field(t('when'), when.el),
    h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('move') }));
  });
}

function noteSheet(it) {
  return sheet(t('addNote'), (close) => {
    const txt = textarea({ rows: 5, placeholder: t('notePh') });
    const when = whenPicker();
    setTimeout(() => txt.focus(), 60);
    const save = async (withPhoto) => {
      if (!txt.value.trim()) { txt.focus(); return; }
      try {
        const r = await post(`/api/items/${enc(it.code)}/note`, { text: txt.value, ...when.get() });
        close(true);
        if (withPhoto) { await capturePhotos(it.code, { activityId: r.activity_id }); refresh(); }
      } catch (err) { fail(err); }
    };
    return h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); save(false); } },
      txt, field(t('when'), when.el),
      h('div', { class: 'row-2' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-lg', onclick: () => save(true) }, icon('camera', 20), t('saveAndPhoto')),
        h('button', { type: 'submit', class: 'btn btn-primary btn-lg', text: t('save') })));
  });
}

// an empty or planned item gets its mycelium: from which source, how much of it, is the source used up
function inoculateSheet(it) {
  return sheet(t('inoculateX', it.code), (close) => {
    const B = S.boot;
    const parentIn = input({ type: 'text', value: shownCode(it.parent_code), maxlength: 12, autocapitalize: 'characters', placeholder: 'L1', class: 'inp code-inp' });
    const strainSel = select(B.strains.map((x) => ({ value: x.id, label: `${x.abbr} · ${x.name}` })), { value: it.strain_id || '', empty: t('noStrainOpt') });
    const amount = amountInput({ amount: it.source_amount, unit: it.source_unit });
    const used = toggle(t('parentUsed'), false);
    const srcBox = h('div', { class: 'stack', hidden: !it.parent_code },
      h('div', { class: 'field' }, h('span', { text: t('sourceAmount') }), amount.el, h('small', { class: 'hint', text: t('sourceAmountHint') })), used.el);
    const note = textarea({ rows: 2, placeholder: t('notePh') });
    const when = whenPicker();
    parentIn.addEventListener('change', async () => {
      const c = parentIn.value.trim().toUpperCase();
      parentIn.value = c;
      srcBox.hidden = !c;
      if (!c) return;
      try { const pr = (await api(`/api/items/${enc(c)}`)).item; if (pr.strain_id) strainSel.value = String(pr.strain_id); } catch (e) { fail(e); }
    });
    return h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const src = parentIn.value.trim();
        await post(`/api/items/${enc(it.code)}/inoculate`, {
          parent: src || null, strain_id: strainSel.value || null, parent_used: !!src && used.input.checked,
          ...(src ? amount.get() : {}), note: note.value, ...when.get(),
        });
        buzz(20);
        toast(t('inoculatedToast', it.code));
        close(true);
      } catch (err) { fail(err); }
    } },
    h('p', { class: 'muted small', text: t('inoculateHint') }),
    field(t('source'), parentIn, t('sourceHint')),
    srcBox,
    field(t('strain'), strainSel),
    field(t('note'), note), field(t('when'), when.el),
    h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('actInoculate') }));
  });
}

function harvestSheet(it, nextFlush) {
  return sheet(t('logHarvest'), (close) => {
    const flush = input({ type: 'number', inputmode: 'numeric', min: 1, max: 99, value: String(nextFlush) });
    const fresh = input({ type: 'text', inputmode: 'decimal', placeholder: '0' });
    const dry = input({ type: 'text', inputmode: 'decimal', placeholder: '0' });
    const note = textarea({ rows: 2, placeholder: t('notePh') });
    const when = whenPicker();
    setTimeout(() => fresh.focus(), 60);
    return h('form', { class: 'stack', onsubmit: async (e) => {
      e.preventDefault();
      try {
        const w = numVal(fresh); const d = numVal(dry);
        if (Number.isNaN(w) || Number.isNaN(d)) throw new Error(t('errNumber', t('weight')));
        await post(`/api/items/${enc(it.code)}/harvest`, { flush: Number(flush.value) || null, weight_g: w, dry_g: d, note: note.value, ...when.get() });
        buzz(20);
        close(true);
      } catch (err) { fail(err); }
    } },
    h('div', { class: 'grid-3' }, field(t('flush'), flush), field(t('freshG'), fresh), field(t('dryG'), dry)),
    field(t('note'), note), field(t('when'), when.el),
    h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') }));
  });
}

/* ================================================================ log entry */

function logLine(a, it) {
  const st = (s) => h('span', { class: 'log-st' }, symEl(s), t('st_' + s));
  const codeLink = (c) => (c ? link(`/c/${enc(c)}`, { class: 'code-link', text: shownCode(c) }) : null);
  const amt = (n, u) => (n ? h('span', { class: 'pill', text: fmtAmount(n, u) }) : null);
  const fromSrc = a.related_code ? h('span', {}, ` ${t('fromParent')} `, codeLink(a.related_code)) : null;
  switch (a.kind) {
    case 'created': return [h('strong', { text: t('log_created') }), fromSrc, a.related_code ? amt(it.source_amount, it.source_unit) : null,
      a.status_to ? st(a.status_to) : null, a.location_to_name ? h('span', { class: 'muted', text: a.location_to_name }) : null];
    case 'status': return [st(a.status_from), h('span', { class: 'muted', text: '→' }), st(a.status_to), a.contam ? h('span', { class: 'cc cc-bad', text: a.contam === 'UNKNOWN' ? '?' : a.contam, title: t('cc_' + a.contam) }) : null,
      fromSrc, a.related_code ? amt(it.source_amount, it.source_unit) : null];
    case 'move': return [h('strong', { text: t('log_move') }), h('span', { text: `${a.location_from_name || t('noLocation')} → ${a.location_to_name || t('noLocation')}` })];
    case 'harvest': return [h('strong', { text: t('log_harvest', a.flush) }),
      a.weight_g ? h('span', { class: 'pill', text: `${fmtNum(a.weight_g, 1)} g ${t('fresh')}` }) : null,
      a.dry_g ? h('span', { class: 'pill', text: `${fmtNum(a.dry_g, 1)} g ${t('dry')}` }) : null];
    case 'child': return [h('strong', { text: t('log_child') }), codeLink(a.related_code), amt(a.related_amount, a.related_unit)];
    case 'edit': return [h('strong', { text: t('log_edit') }), h('span', { class: 'muted', text: String(a.text || '').split(',').map((k) => t('fld_' + k)).join(', ') })];
    case 'photo': return [h('strong', { text: t('log_photo') })];
    case 'trash': return [h('strong', { class: 'danger', text: t('log_trash') })];
    case 'restore': return [h('strong', { text: t('log_restore') })];
    default: return [];
  }
}

function timeline(d, photosAll) {
  const days = new Map();
  for (const a of d.activity) { if (!days.has(a.day)) days.set(a.day, []); days.get(a.day).push(a); }
  return h('div', { class: 'timeline' }, ...[...days.entries()].map(([day, list]) => h('div', { class: 'tl-day' },
    h('div', { class: 'tl-date', text: fmtDate(day) }),
    ...list.map((a) => h('div', { class: `tl-ev ev-${a.kind} ${a.kind === 'status' ? 'ev-st-' + a.status_to : ''}` },
      h('div', { class: 'ev-head' }, h('span', { class: 'ev-time', text: a.time ? fmtTime(a.time) : '' }), ...logLine(a, d.item)),
      a.kind !== 'edit' && a.text ? h('div', { class: 'ev-text', text: a.text }) : null,
      a.photos.length ? h('div', { class: 'ev-photos' }, ...a.photos.map((p) => h('button', {
        type: 'button', class: 'ph-btn', 'aria-label': t('photo'), onclick: () => viewPhotos(photosAll, photosAll.findIndex((x) => x.uid === p.uid)),
      }, h('img', { src: thumbUrl(p), alt: '', loading: 'lazy' })))) : null)))));
}

/* ================================================================ the item page */

route('/c/:code', async ({ code }) => {
  const d = await api(`/api/items/${enc(code)}`);
  const it = d.item;
  remember(it.code);
  const after = (p) => p.then((ok) => { if (ok) { loadBoot().catch(() => {}); refresh(); } });

  const act = (ico, label, fn, cls = '') => h('button', { type: 'button', class: `act ${cls}`, onclick: fn }, icon(ico, 26), h('span', { text: label }));
  const actions = h('div', { class: 'acts' },
    act('camera', t('actPhoto'), async () => { const r = await capturePhotos(it.code); if (r.length) refresh(); }, 'act-main'),
    act('note', t('actNote'), () => after(noteSheet(it))),
    act('status', t('actStatus'), () => after(statusSheet(it))),
    act('move', t('actMove'), () => after(moveSheet(it))),
    ['planned', 'empty'].includes(it.status)
      ? act('inoc', t('actInoculate'), () => after(inoculateSheet(it)))
      : act('child', t('actChild'), () => go(`/new?parent=${enc(it.code)}`)),
    act('harvest', t('actHarvest'), () => after(harvestSheet(it, d.next_flush))),
    act('label', t('actLabel'), () => go(`/labels?codes=${enc(it.code)}`)),
    act('edit', t('actEdit'), () => go(`/c/${enc(it.code)}/edit`)));

  const facts = [
    it.strain_name ? h('span', {}, it.strain_abbr ? h('span', { class: 'abbr', text: it.strain_abbr }) : null, ' ', link(`/strains/${it.strain_id}`, { class: 'plain-link', text: it.strain_name })) : h('span', { class: 'muted', text: t('noStrain') }),
    it.generation !== null ? h('span', { class: 'fact', text: `P${it.generation}` }) : null,
    h('span', { class: 'fact', text: itemTypeName(it) }),
  ];
  const loc = locationById(it.location_id);
  const header = h('div', { class: 'i-head card' },
    h('div', { class: 'i-top' },
      h('span', { class: 'i-ico' }, typeIcon(it.type_icon, 34)),
      h('div', { class: 'i-title' }, h('h1', { class: 'i-code', text: shownCode(it.code) }), h('div', { class: 'i-facts' }, ...facts)),
      h('button', { type: 'button', class: 'st-btn', onclick: () => after(statusSheet(it)), 'aria-label': t('changeStatus') }, statusChip(it.status))),
    h('dl', { class: 'i-dl' },
      h('dt', { text: t('startedOn') }), h('dd', { text: `${fmtDate(it.started_on)} · ${t('dayN', d.age_days)}` }),
      h('dt', { text: t('location') }), h('dd', {}, loc ? link(`/l/${loc.id}`, { class: 'plain-link', text: loc.name }) : h('span', { class: 'muted', text: it.location_name || t('noLocation') })),
      d.estimate ? h('dt', { text: t('estimate') }) : null, d.estimate ? h('dd', { text: `~${fmtDate(d.estimate)} (${it.colonize_days} ${t('daysShort')})` }) : null,
      it.colonized_on ? h('dt', { text: t('colonizedOn') }) : null, it.colonized_on ? h('dd', { text: fmtDate(it.colonized_on) }) : null,
      it.finished_on ? h('dt', { text: t('finishedOn') }) : null, it.finished_on ? h('dd', { text: fmtDate(it.finished_on) + (it.contam ? ` · ${it.contam === 'UNKNOWN' ? '?' : it.contam} (${t('cc_' + it.contam)})` : '') }) : null,
      it.parent_code ? h('dt', { text: t('parent') }) : null,
      it.parent_code ? h('dd', { class: 'chip-links' }, link(`/c/${enc(it.parent_code)}`, { class: 'chip-link', text: `←${shownCode(it.parent_code)}` }),
        it.source_amount ? h('span', { class: 'muted', text: fmtAmount(it.source_amount, it.source_unit) }) : null) : null,
      d.children.length ? h('dt', { text: t('children') }) : null,
      d.children.length ? h('dd', { class: 'chip-links' }, ...d.children.map((c) => link(`/c/${enc(c.code)}`, { class: `chip-link ${isFinished(c.status) || c.deleted_at ? 'gone' : ''}` }, symEl(c.status), shownCode(c.code)))) : null,
      d.taken.length ? h('dt', { text: t('takenFrom') }) : null,
      d.taken.length ? h('dd', { text: d.taken.map((x) => `${fmtAmount(x.total, x.unit)} (${x.n}×)`).join(' · ') }) : null),
    tagList(it.tags).length ? h('div', { class: 'tags' }, ...tagList(it.tags).map((x) => link(`/?tag=${enc(x)}&show=all`, { class: 'tag', text: x }))) : null);

  const root = h('div', { class: 'view' },
    head('', { backTo: '/', backLabel: t('navShelf') }),
    it.deleted_at ? h('div', { class: 'banner banner-bad' }, h('span', { text: isReleased(it.code) ? `${t('inTrash')} ${t('codeReleased', shownCode(it.code))}` : t('inTrash') }),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: async () => {
        try {
          const r = await post(`/api/items/${enc(it.code)}/restore`);
          await loadBoot();
          toast(r.code !== shownCode(it.code) ? t('restoredAs', r.code) : t('restored', r.code));
          go(`/c/${enc(r.code)}`, { replace: true });
        } catch (e) { fail(e); }
      } }, icon('restore', 18), t('restore'))) : null,
    header,
    it.deleted_at ? null : actions,
    it.description ? h('div', { class: 'card desc', text: it.description }) : null);

  if (d.photos.length) {
    root.append(h('section', { class: 'sec' },
      h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title', text: `${t('photos')} · ${d.photos.length}` }), link(`/c/${enc(it.code)}/photos`, { class: 'linkish', text: t('allPhotos') })),
      h('div', { class: 'photo-strip' }, ...d.photos.slice(0, 12).map((p, i) => h('button', { type: 'button', class: 'ph', onclick: () => viewPhotos(d.photos, i) },
        h('img', { src: thumbUrl(p), alt: '', loading: 'lazy' }), h('span', { text: fmtDateShort(p.day) }))))));
  }
  root.append(h('section', { class: 'sec' }, h('h2', { class: 'sec-title', text: t('log') }), timeline(d, d.photos)));
  return root;
}, { title: (p) => p.code.toUpperCase(), nav: 'shelf' });

/* ================================================================ all photos of one item */

route('/c/:code/photos', async ({ code }) => {
  const d = await api(`/api/items/${enc(code)}`);
  const days = new Map();
  d.photos.forEach((p, i) => { if (!days.has(p.day)) days.set(p.day, []); days.get(p.day).push([p, i]); });
  const grid = h('div', { class: 'photo-grid' });
  for (const [day, list] of days) {
    grid.append(h('div', { class: 'pg-date', text: fmtDate(day) }));
    for (const [p, i] of list) {
      grid.append(h('div', { class: 'ph-cell' },
        h('button', { type: 'button', class: 'ph', onclick: () => viewPhotos(d.photos, i) }, h('img', { src: thumbUrl(p), alt: '', loading: 'lazy' }), p.time ? h('span', { text: fmtTime(p.time) }) : null),
        h('button', { type: 'button', class: 'linkish small', text: t('hide'), onclick: async () => {
          if (!(await confirmSheet(t('hidePhotoQ'), [t('hidePhotoNote')], t('hide')))) return;
          try { await post(`/api/photos/${p.uid}/hide`); refresh(); } catch (e) { fail(e); }
        } })));
    }
  }
  return h('div', { class: 'view' }, head(`${d.item.code} · ${t('photos')}`, { backTo: `/c/${enc(d.item.code)}`, backLabel: d.item.code }),
    d.photos.length ? grid : h('p', { class: 'muted', text: t('noPhotos') }),
    h('button', { type: 'button', class: 'btn btn-ghost btn-lg btn-block', onclick: async () => { const r = await capturePhotos(d.item.code, { capture: false, multiple: true }); if (r.length) refresh(); } }, icon('camera', 20), t('fromGallery')));
}, { title: 'photos', nav: 'shelf' });

/* ================================================================ edit an item */

route('/c/:code/edit', async ({ code }) => {
  const B = S.boot;
  const it = (await api(`/api/items/${enc(code)}`)).item;
  const typeSel = select(B.types.map((x) => ({ value: x.id, label: `${x.prefix} · ${typeName(x)}` })), { value: it.type_id });
  const strainSel = select(B.strains.map((x) => ({ value: x.id, label: `${x.abbr} · ${x.name}` })), { value: it.strain_id || '', empty: t('noStrainOpt') });
  const parentIn = input({ type: 'text', value: it.parent_code || '', maxlength: 12, autocapitalize: 'characters', class: 'inp code-inp' });
  const genIn = input({ type: 'number', inputmode: 'numeric', min: 0, max: 99, value: it.generation ?? '' });
  const amount = amountInput({ amount: it.source_amount, unit: it.source_unit });
  const recipeSel = select(B.recipes.map((r) => ({ value: r.id, label: r.name })), { value: it.recipe_id || '', empty: t('noRecipe') });
  const started = input({ type: 'date', value: it.started_on });
  const colonized = input({ type: 'date', value: it.colonized_on || '' });
  const finished = input({ type: 'date', value: it.finished_on || '' });
  const tagsIn = input({ type: 'text', value: it.tags || '', maxlength: 300, list: 'dl-tags' });
  const desc = textarea({ rows: 5, value: it.description || '' });

  const save = async (e) => {
    e.preventDefault();
    try {
      const r = await patch(`/api/items/${enc(it.code)}`, {
        type_id: Number(typeSel.value), strain_id: strainSel.value || null, parent: parentIn.value.trim() || null,
        generation: genIn.value === '' ? null : Number(genIn.value), recipe_id: recipeSel.value || null, ...amount.get(),
        started_on: started.value, colonized_on: colonized.value || null, finished_on: isFinished(it.status) ? finished.value || null : it.finished_on,
        tags: tagsIn.value, description: desc.value,
      });
      await loadBoot();
      toast(r.changed.length ? t('saved') : t('noChanges'));
      back(`/c/${enc(it.code)}`);
    } catch (err) { fail(err); }
  };
  const trash = async () => {
    if (!(await confirmSheet(t('trashQ', it.code), [t('trashNote')], t('toTrash'), { danger: true }))) return;
    try { await post(`/api/items/${enc(it.code)}/trash`); await loadBoot(); toast(t('trashed', it.code)); go('/', { replace: true }); } catch (err) { fail(err); }
  };
  return h('div', { class: 'view' },
    head(t('editX', it.code), { backTo: `/c/${enc(it.code)}`, backLabel: it.code }),
    h('form', { class: 'stack', onsubmit: save },
      h('p', { class: 'muted small', text: t('codeFixed') }),
      field(t('type'), typeSel),
      field(t('strain'), strainSel),
      h('div', { class: 'grid-2' }, field(t('parent'), parentIn), field(t('generation'), genIn)),
      h('div', { class: 'field' }, h('span', { text: t('sourceAmount') }), amount.el),
      field(t('recipe'), recipeSel),
      h('div', { class: 'grid-2' }, field(t('startedOn'), started), field(t('colonizedOn'), colonized)),
      isFinished(it.status) ? field(t('finishedOn'), finished) : null,
      field(t('tags'), tagsIn, t('tagsHint')),
      field(t('description'), desc),
      h('datalist', { id: 'dl-tags' }, ...B.tags.map((x) => h('option', { value: x }))),
      h('div', { class: 'sticky-actions' }, h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') }))),
    h('button', { type: 'button', class: 'btn btn-ghost btn-block danger-btn', onclick: trash }, icon('bin', 18), t('toTrash')));
}, { title: 'actEdit', nav: 'shelf' });

