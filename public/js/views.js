/* Spora - read views: Today, Cultures, Container, Scan, Runs, Lineage, More, Data. */

import {
  h, icon, link, api, route, go, refresh, S, store, saveRound, toast, fail, buzz, sheet, confirmSheet, chips, field, input,
  symEl, stateName, typeName, roleName, lookupLabel, relDays, fmtWhen, fmtDate, fmtDateShort, fmtTime, fmtNum, t, lk,
  capturePhotos, thumbUrl, viewPhotos, nowWhen, byCode,
} from './ui.js';
import { weekday } from './i18n.js';
import {
  coverageSheet, contaminationSheet, actionsSheet, eventSheet, moveSheet, noteSheet, warningText,
  runVerdictSheet, completeRunSheet, editRunSheet,
} from './forms.js';
import { labelPreview } from './labels.js';

/* ================================================================ shared bits */

function speciesLine(c) {
  const parts = [];
  if (c.species_code) parts.push(c.species_code);
  if (c.passage !== null && c.passage !== undefined) parts.push(`P${c.passage}`);
  if (c.parent_code) parts.push(`←${c.parent_code}`);
  return parts.join(' · ');
}

// one container row: symbol, code, species line, state, last check
export function containerRow(c, { onclick, extra, href } = {}) {
  const days = c.days_since_check;
  const stale = c.unchecked || (c.alerts && c.alerts.some((a) => a.code === 'UNCHECKED'));
  const kids = [
    symEl(c),
    h('span', { class: 'crow-code', text: c.code }),
    h('span', { class: 'crow-main' },
      h('span', { class: 'crow-sp', text: speciesLine(c) || typeName(c.type) }),
      h('span', { class: 'crow-state', text: stateName(c.state) + (c.coverage_pct ? ` · ${c.coverage_pct} %` : '') })),
    h('span', { class: `crow-when ${stale ? 'late' : ''}` },
      days !== undefined && days !== null ? relDays(days) : (c.days_since_check === null && c.last_check_at === null ? t('never') : ''),
      c.label_outdated ? h('span', { class: 'mini-badge', title: t('labelOutdated') }, icon('label', 14)) : null),
    extra || null,
  ];
  if (onclick) return h('button', { type: 'button', class: 'crow', onclick }, ...kids);
  return link(href || `/c/${encodeURIComponent(c.code)}`, { class: 'crow' }, ...kids);
}

function section(title, ...kids) {
  return h('section', { class: 'sec' }, title ? h('h2', { class: 'sec-title', text: title }) : null, ...kids);
}

function alertText(a) {
  switch (a.code) {
    case 'PASSAGE': return t('alPassage', a.passage);
    case 'FRIDGE_REFRESH': return t('alFridge', fmtDate(a.due));
    case 'WATER_TEST': return t('alWater', fmtDate(a.due));
    case 'GRAIN_UNUSED': return t('alGrain', a.days);
    case 'NOT_DISCARDED': return t('alNotDiscarded');
    case 'UNCHECKED': return a.days === null ? t('alNeverChecked') : t('alUnchecked', a.days);
    default: return a.code;
  }
}

/* ================================================================ Today */

route('/', async () => {
  const d = await api('/api/today');
  const root = h('div', { class: 'view' });
  root.append(h('div', { class: 'view-head' },
    h('h1', { text: t('navToday') }),
    h('span', { class: 'muted', text: `${weekday(d.today)}, ${fmtDate(d.today)}` })));

  // overdue / due tasks and runs waiting for a verdict
  const due = [];
  for (const tk of d.tasks) {
    due.push(h('div', { class: `task ${tk.overdue ? 'overdue' : ''}` },
      h('div', { class: 'task-main' },
        h('strong', { text: tk.rule_code === 'RUN_CHECK' ? t('taskRunCheck', tk.run_code || tk.title) : tk.title }),
        h('span', { class: 'muted', text: tk.overdue ? t('overdueSince', fmtDate(tk.due_until)) : t('dueOn', fmtDate(tk.due_from)) })),
      h('div', { class: 'task-acts' },
        tk.run_code ? link(`/r/${tk.run_code}?verdict=1`, { class: 'btn btn-primary' }, t('verdict')) : null,
        h('button', { type: 'button', class: 'btn btn-ghost', text: t('taskMove'), onclick: () => moveTask(tk) }),
        h('button', { type: 'button', class: 'btn btn-ghost', text: t('taskSkip'), onclick: () => setTask(tk, 'SKIPPED') }))));
  }
  const taskRuns = new Set(d.tasks.map((x) => x.run_code));
  for (const r of d.runs.filter((x) => x.due && !taskRuns.has(x.code))) {
    due.push(link(`/r/${r.code}?verdict=1`, { class: `task ${r.overdue ? 'overdue' : ''}` },
      h('div', { class: 'task-main' }, h('strong', { text: t('taskRunCheck', r.code) }), h('span', { class: 'muted', text: t('dueOn', fmtDate(r.check_due)) }))));
  }
  if (due.length) root.append(section(t('secDue'), ...due));

  if (d.alerts.length) {
    root.append(section(t('secAlerts'), h('div', { class: 'list' }, ...d.alerts.map((a) => link(`/c/${encodeURIComponent(a.container)}`, { class: 'alert-row' },
      h('span', { class: 'crow-code', text: a.container }),
      h('span', { class: 'alert-text', text: alertText(a) }),
      icon('next', 18))))));
  }

  if (d.labelQueue) {
    root.append(link('/labels', { class: 'banner banner-link' }, icon('label', 18), h('span', { text: t('labelsWaiting', d.labelQueue) }), icon('next', 18)));
  }

  // the daily round: longest since last check first
  const startRound = (i) => {
    S.round = { codes: d.round.map((c) => c.code), i };
    saveRound();
    go(`/c/${encodeURIComponent(d.round[i].code)}`);
  };
  const roundHead = h('div', { class: 'sec-head' },
    h('h2', { class: 'sec-title', text: t('secRound') }),
    h('span', { class: 'muted', text: d.unchecked ? t('roundStale', d.round.length, d.unchecked, S.boot.settings.uncheckedDays) : t('roundCount', d.round.length) }));
  const roundSec = h('section', { class: 'sec' }, roundHead);
  if (d.round.length) {
    roundSec.append(h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block', onclick: () => startRound(0) }, icon('next', 20), t('roundStart')));
    roundSec.append(h('div', { class: 'list' }, ...d.round.map((c, i) => containerRow(c, { onclick: () => startRound(i) }))));
  } else {
    roundSec.append(h('p', { class: 'muted', text: t('roundEmpty') }));
  }
  root.append(roundSec);

  const states = Object.entries(d.counts).sort((a, b) => b[1] - a[1]);
  if (states.length) {
    root.append(section(t('secCounts'), h('div', { class: 'count-chips' },
      ...states.map(([st, n]) => link(`/cultures?state=${st}`, { class: 'count-chip' },
        symEl({ state: st }), h('span', { text: stateName(st) }), h('strong', { text: String(n) }))))));
  }
  return root;
}, { title: 'navToday', nav: 'today' });

async function setTask(tk, status, extra = {}) {
  try { await api(`/api/tasks/${tk.id}`, { method: 'POST', body: { status, ...extra } }); refresh(); } catch (e) { fail(e); }
}
async function moveTask(tk) {
  const r = await sheet(t('taskMove'), (close) => {
    const a = input({ type: 'date', value: tk.due_from });
    const b = input({ type: 'date', value: tk.due_until });
    return h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); close({ dueFrom: a.value, dueUntil: b.value || a.value }); } },
      field(t('from'), a), field(t('until'), b),
      h('button', { type: 'submit', class: 'btn btn-primary btn-lg btn-block', text: t('save') }));
  });
  if (r) setTask(tk, 'MOVED', r);
}

/* ================================================================ Cultures */

route('/cultures', async (p, qs) => {
  const scope = qs.get('scope') || 'alive';
  const d = await api(`/api/containers?scope=${scope}`);
  const B = S.boot;
  const f = {
    q: qs.get('q') || '', species: qs.get('species') || '', type: qs.get('type') || '', state: qs.get('state') || '',
    location: qs.get('location') || '', role: qs.get('role') || '',
  };
  const list = h('div', { class: 'list' });
  const count = h('span', { class: 'muted' });
  const apply = () => {
    const qq = f.q.trim().toUpperCase();
    const rows = d.containers.filter((c) => (!qq || c.code.toUpperCase().includes(qq) || (c.notes || '').toUpperCase().includes(qq))
      && (!f.species || c.species_code === f.species) && (!f.type || c.type === f.type) && (!f.state || c.state === f.state)
      && (!f.location || c.location_code === f.location) && (!f.role || c.role === f.role));
    list.replaceChildren(...(rows.length ? rows.map((c) => containerRow(c)) : [h('p', { class: 'muted pad', text: t('noMatches') })]));
    count.textContent = t('nShown', rows.length);
    const u = new URLSearchParams();
    if (scope !== 'alive') u.set('scope', scope);
    for (const [k, v] of Object.entries(f)) if (v) u.set(k, v);
    history.replaceState({}, '', '/cultures' + (u.toString() ? '?' + u : ''));
  };
  const sel = (key, opts) => {
    const el = h('select', { class: 'inp inp-sm', onchange: () => { f[key] = el.value; apply(); } },
      h('option', { value: '', text: t('flt_' + key) }), ...opts.map((o) => h('option', { value: o.value, text: o.label, selected: f[key] === o.value })));
    return el;
  };
  const search = input({ type: 'search', placeholder: t('searchCode'), value: f.q, autocapitalize: 'characters', oninput: () => { f.q = search.value; apply(); } });
  const scopeChips = chips([{ value: 'alive', label: t('scopeAlive') }, { value: 'all', label: t('scopeAll') }, { value: 'retired', label: t('scopeRetired') }],
    { value: scope, onChange: (v) => { const u = new URLSearchParams(location.search); u.set('scope', v); go('/cultures?' + u); } });
  const used = (k) => [...new Set(d.containers.map((c) => c[k]).filter(Boolean))];
  const root = h('div', { class: 'view' },
    h('div', { class: 'view-head' }, h('h1', { text: t('navCultures') }),
      h('div', { class: 'head-acts' }, link('/new', { class: 'btn btn-ghost' }, icon('plus', 18), t('newShort')))),
    h('div', { class: 'filters' },
      search, scopeChips.el,
      h('div', { class: 'flt-row' },
        sel('species', B.species.map((s) => ({ value: s.code, label: s.code }))),
        sel('type', used('type').map((x) => ({ value: x, label: typeName(x) }))),
        sel('state', used('state').map((x) => ({ value: x, label: stateName(x) }))),
        sel('location', used('location_code').map((x) => ({ value: x, label: lookupLabel('locations', x) }))),
        sel('role', used('role').map((x) => ({ value: x, label: roleName(x) }))))),
    h('div', { class: 'sec-head' }, count, h('span', { class: 'muted', text: t('sortAttention') })),
    list);
  apply();
  return root;
}, { title: 'navCultures', nav: 'cultures' });

/* ================================================================ Container */

function remember(code) {
  const r = store.json('recent', []).filter((x) => x !== code);
  r.unshift(code);
  store.set('recent', JSON.stringify(r.slice(0, 10)));
}

async function quick(code, kind, extra = {}) {
  try {
    const r = await api('/api/quick', { method: 'POST', body: { code, kind, ...nowWhen(), ...extra } });
    buzz(20);
    toast(t('quickSaved_' + kind, extra.coverage), {
      action: t('undo'),
      onAction: async () => {
        try { await api(`/api/events/${r.eventId}/void`, { method: 'POST', body: { reason: t('undoReason'), restore: true } }); toast(t('undone')); refresh(); } catch (e) { fail(e); }
      },
    });
    refresh();
    return r;
  } catch (e) { fail(e); return null; }
}

function eventLine(e, selfCode) {
  const B = S.boot;
  const bits = [];
  const action = byCode(B.actions, e.action_code);
  const head = h('div', { class: 'ev-head' },
    h('span', { class: 'ev-time', text: e.occurred_time ? fmtTime(e.occurred_time) : '' }),
    h('strong', { text: action ? lk(action) : e.action_code }));
  if (e.contamination_code) {
    head.append(h('span', { class: `cc cc-${e.contamination_code === 'OK' ? 'ok' : 'bad'}`, text: e.contamination_code }));
  }
  if (e.coverage_pct !== null) head.append(h('span', { class: 'cov-pill', text: `${e.coverage_pct} %` }));
  if (e.voided_at) head.append(h('span', { class: 'cc cc-void', text: t('voided') }));
  const others = e.links.filter((l) => l.code !== selfCode);
  const me = e.links.find((l) => l.code === selfCode);
  if (others.length) {
    const arrow = me && me.role === 'TARGET' ? '←' : '→';
    bits.push(h('span', { class: 'ev-links' }, arrow + ' ', ...others.slice(0, 12).flatMap((l, i) => [i ? ', ' : '', link(`/c/${encodeURIComponent(l.code)}`, { class: 'code-link' }, l.code)]),
      others.length > 12 ? ` +${others.length - 12}` : ''));
  }
  if (me && me.state_after) bits.push(h('span', { class: 'ev-state', text: `${stateName(me.state_before || '') || '—'} → ${stateName(me.state_after)}` }));
  if (me && me.location_after) bits.push(h('span', { class: 'ev-state', text: `${lookupLabel('locations', me.location_before)} → ${lookupLabel('locations', me.location_after)}` }));
  const meta = [e.workspace_code && lookupLabel('workspaces', e.workspace_code), e.method_code && lookupLabel('methods', e.method_code), e.amount]
    .filter(Boolean).join(' · ');
  return { head, bits, meta };
}

function timeline(d) {
  const wrap = h('div', { class: 'timeline' });
  let lastDate = null;
  let group = null;
  const showVoided = store.get('showVoided') === '1';
  for (const e of d.events) {
    if (e.voided_at && !showVoided) continue;
    if (e.occurred_date !== lastDate) {
      lastDate = e.occurred_date;
      group = h('div', { class: 'tl-day' }, h('div', { class: 'tl-date', text: `${weekday(e.occurred_date, true)} ${fmtDate(e.occurred_date)}` }));
      wrap.append(group);
    }
    const { head, bits, meta } = eventLine(e, d.container.code);
    const item = h('button', { type: 'button', class: `tl-ev ${e.voided_at ? 'voided' : ''} ev-${e.action_code}${e.contamination_code && e.contamination_code !== 'OK' ? ' ev-bad' : ''}`, onclick: () => eventSheet(e, d) },
      head,
      bits.length ? h('div', { class: 'ev-bits' }, ...bits) : null,
      meta ? h('div', { class: 'ev-meta', text: meta }) : null,
      e.observation ? h('div', { class: 'ev-obs', text: e.observation }) : null);
    if (e.photos.length) {
      const strip = h('div', { class: 'ev-photos' });
      e.photos.forEach((p) => strip.append(h('img', {
        src: thumbUrl(p), alt: '', loading: 'lazy',
        onclick: (ev) => { ev.stopPropagation(); viewPhotos(d.photos, Math.max(0, d.photos.findIndex((x) => x.uid === p.uid))); },
      })));
      item.append(strip);
    }
    group.append(item);
  }
  if (!wrap.childNodes.length) wrap.append(h('p', { class: 'muted', text: t('noEvents') }));
  const voidedCount = d.events.filter((e) => e.voided_at).length;
  if (voidedCount) {
    wrap.append(h('button', { type: 'button', class: 'linkish', text: showVoided ? t('hideVoided') : t('showVoided', voidedCount),
      onclick: () => { store.set('showVoided', showVoided ? '0' : '1'); refresh(); } }));
  }
  return wrap;
}

function detailRows(rows) {
  return h('dl', { class: 'dl' }, ...rows.filter((r) => r[1] !== null && r[1] !== undefined && r[1] !== '').flatMap(([k, v]) => [h('dt', { text: k }), h('dd', {}, v)]));
}

route('/c/:code', async ({ code }) => {
  const d = await api(`/api/containers/${encodeURIComponent(code.toUpperCase())}`);
  const c = d.container;
  remember(c.code);
  const B = S.boot;
  const retired = !!c.retired_at;
  const root = h('div', { class: 'view view-container' });

  // round navigation
  const round = S.round && S.round.codes.includes(c.code) ? S.round : null;
  if (round) round.i = round.codes.indexOf(c.code);

  /* header */
  const badges = h('div', { class: 'badges' });
  if (c.label_outdated) badges.append(link('/labels', { class: 'badge badge-warn' }, icon('label', 15), t('labelOutdated')));
  if (c.watch) badges.append(h('span', { class: 'badge badge-warn', text: '⚠︎ ' + t('watching') }));
  for (const a of c.alerts) badges.append(h('span', { class: `badge ${a.code === 'NOT_DISCARDED' ? 'badge-bad' : 'badge-warn'}`, text: alertText(a) }));
  if (c.passage_overridden) badges.append(h('span', { class: 'badge', text: t('passageOverridden') }));
  if (retired) badges.append(h('span', { class: 'badge badge-bad', text: `${t('retired')} ${fmtDate(c.retired_at)} · ${t('rr_' + c.retired_reason)}` }));

  const sp = d.species;
  const age = c.age_days !== null ? t('ageDays', c.age_days) : null;
  root.append(h('div', { class: 'card c-head' },
    h('div', { class: 'c-top' },
      symEl(c),
      h('span', { class: 'c-code', text: c.code }),
      h('span', { class: `state-chip st-${c.state}`, text: stateName(c.state) })),
    h('div', { class: 'c-line' },
      sp ? h('strong', { text: `${sp.code} ${lk(sp, 'name')}` }) : h('span', { class: 'muted', text: t('noCulture') }),
      c.passage !== null ? h('span', { text: ` · P${c.passage}` }) : null,
      d.parent ? h('span', {}, ' · ←', link(`/c/${encodeURIComponent(d.parent.code)}`, { class: 'code-link' }, d.parent.code)) : null,
      c.is_fresh_clone ? h('span', { class: 'muted', text: ` · ${t('freshClone')}` }) : null),
    h('div', { class: 'c-meta' },
      [typeName(c.type), lookupLabel('locations', c.location_code), age, c.days_since_check !== null ? t('lastCheck', relDays(c.days_since_check)) : null]
        .filter(Boolean).join(' · ')),
    c.coverage_pct !== null ? h('div', { class: 'cov' }, h('div', { class: 'cov-bar' }, h('div', { class: 'cov-fill', style: { width: `${c.coverage_pct}%` } })), h('span', { text: `${c.coverage_pct} %` })) : null,
    d.predicted ? h('div', { class: 'muted small', text: t('predicted_' + d.predicted.stage, fmtDateShort(d.predicted.from), fmtDateShort(d.predicted.to)) }) : null,
    badges.childNodes.length ? badges : null));

  /* quick-log row - the most used thing in the app */
  if (!retired) {
    root.append(h('div', { class: 'quick' },
      h('button', { type: 'button', class: 'q q-ok', onclick: () => quick(c.code, 'ok') }, icon('check', 28), h('span', { text: t('qOk') })),
      h('button', { type: 'button', class: 'q q-watch', onclick: () => quick(c.code, 'watch') }, icon('watch', 28), h('span', { text: t('qWatch') })),
      h('button', { type: 'button', class: 'q q-bad', onclick: () => contaminationSheet(c) }, icon('contam', 28), h('span', { text: t('qContam') })),
      h('button', { type: 'button', class: 'q q-photo', onclick: async () => { const r = await capturePhotos(c.code); if (r.length) refresh(); } }, icon('camera', 28), h('span', { text: t('qPhoto') })),
      h('button', { type: 'button', class: 'q q-pct', onclick: () => coverageSheet(c, (v) => quick(c.code, 'coverage', { coverage: v })) }, icon('pct', 28), h('span', { text: t('qPct') }))));
  }

  /* main actions */
  const acts = h('div', { class: 'acts' });
  const act = (ic, label, fn, cls = '') => acts.append(h('button', { type: 'button', class: `act ${cls}`, onclick: fn }, icon(ic, 20), h('span', { text: label })));
  if (c.species_id && !retired) act('xfer', t('aTransfer'), () => go(`/c/${encodeURIComponent(c.code)}/transfer`));
  act('note', t('aNote'), () => noteSheet(c));
  if (!retired) act('move', t('aMove'), () => moveSheet(c));
  act('more', t('aMore'), () => actionsSheet(c, d));
  root.append(acts);

  /* round bar */
  if (round) {
    const prev = round.i > 0 ? round.codes[round.i - 1] : null;
    const next = round.i < round.codes.length - 1 ? round.codes[round.i + 1] : null;
    root.append(h('div', { class: 'round-bar' },
      h('button', { type: 'button', class: 'btn btn-ghost', disabled: !prev, onclick: () => go(`/c/${encodeURIComponent(prev)}`, { replace: true }) }, icon('back', 20)),
      h('span', { class: 'round-pos', text: t('roundPos', round.i + 1, round.codes.length) }),
      next
        ? h('button', { type: 'button', class: 'btn btn-primary btn-lg round-next', onclick: () => go(`/c/${encodeURIComponent(next)}`, { replace: true }) }, t('roundNext', next), icon('next', 20))
        : h('button', { type: 'button', class: 'btn btn-primary btn-lg round-next', onclick: () => { S.round = null; saveRound(); toast(t('roundDone')); go('/', { replace: true }); } }, t('roundFinish')),
      h('button', { type: 'button', class: 'btn btn-ghost', title: t('roundStop'), 'aria-label': t('roundStop'), onclick: () => { S.round = null; saveRound(); refresh(); } }, '✕')));
  }

  /* photos */
  if (d.photos.length) {
    const strip = h('div', { class: 'photo-strip' });
    [...d.photos].reverse().slice(0, 12).forEach((p) => {
      const idx = d.photos.indexOf(p);
      strip.append(h('button', { type: 'button', class: 'ph', onclick: () => viewPhotos(d.photos, idx) },
        h('img', { src: thumbUrl(p), alt: '', loading: 'lazy' }), h('span', { text: fmtDateShort(p.taken_date) })));
    });
    root.append(section(t('secPhotos', d.photos.length), strip,
      d.photos.length > 4 ? link(`/c/${encodeURIComponent(c.code)}/photos`, { class: 'linkish' }, t('allPhotos')) : null));
  }

  /* lineage */
  if (d.parent || d.children.length) {
    const chip = (x) => link(`/c/${encodeURIComponent(x.code)}`, { class: `lin-chip ${x.retired_at ? 'gone' : ''}` }, symEl(x), x.code);
    root.append(section(t('secLineage'),
      h('div', { class: 'lin' },
        d.parent ? h('div', { class: 'lin-row' }, h('span', { class: 'muted', text: t('parent') }), chip(d.parent)) : null,
        d.children.length ? h('div', { class: 'lin-row' }, h('span', { class: 'muted', text: t('children') }), h('div', { class: 'lin-kids' }, ...d.children.map(chip))) : null),
      link(`/lineage/${encodeURIComponent(c.code)}`, { class: 'linkish' }, t('wholeTree'))));
  }

  /* timeline */
  root.append(section(t('secTimeline'), timeline(d)));

  /* label */
  if (d.label || d.prints.length) {
    const lab = h('div', { class: 'card label-card' });
    if (d.label) {
      lab.append(labelPreview(c.code, d.label.lines));
      lab.append(h('p', { class: d.label.outdated ? 'warn-text' : 'muted', text: d.label.outdated ? (d.prints.length ? t('labelChanged', d.prints[0].label_version) : t('labelNever')) : t('labelCurrent', d.prints[0].label_version, fmtDate(d.prints[0].printed_at.slice(0, 10))) }));
      lab.append(link(`/labels?add=${encodeURIComponent(c.code)}`, { class: 'btn btn-ghost' }, icon('print', 18), t('printThis')));
    }
    if (d.prints.length) {
      lab.append(h('details', { class: 'prints' }, h('summary', { text: t('labelHistory', d.prints.length) }),
        ...d.prints.map((p) => h('div', { class: 'print-row' },
          h('span', { class: 'muted', text: `v${p.label_version} · ${fmtDate(p.printed_at.slice(0, 10))}${p.marked_only ? ' · ' + t('markedOnly') : ''}` }),
          h('pre', { class: 'print-text', text: p.rendered_text })))));
    }
    root.append(section(t('secLabel'), lab));
  }

  /* details */
  const recipe = (B.recipes || []).find((r) => r.id === c.recipe_id);
  const strain = (B.strains || []).find((s) => s.id === c.strain_id);
  const det = detailRows([
    [t('fType'), typeName(c.type)],
    [t('fRole'), roleName(c.role)],
    [t('fStrain'), strain ? strain.name : null],
    [t('fVessel'), c.vessel_name],
    [t('fLid'), c.lid_name],
    [t('fRecipe'), recipe ? `${recipe.name}${c.recipe_base_amount ? ` · ${fmtNum(c.recipe_base_amount)} ${recipe.base_unit}` : ''}` : null],
    [t('fRun'), d.run ? link(`/r/${d.run.code}`, { class: 'code-link' }, `${d.run.code} · ${t('rs_' + d.run.result)}`) : null],
    [t('fCloneNote'), c.clone_source_note],
    [t('fLabelExtra'), c.label_extra],
    [t('fPrepared'), c.prepared_at && fmtDate(c.prepared_at)],
    [t('fSterilized'), c.sterilized_at && fmtDate(c.sterilized_at)],
    [t('fInoculated'), c.inoculated_at && fmtDate(c.inoculated_at)],
    [t('fColonized'), c.colonized_at && fmtDate(c.colonized_at)],
    [t('fFruiting'), c.fruiting_started_at && fmtDate(c.fruiting_started_at)],
    [t('fStored'), c.stored_at && fmtDate(c.stored_at)],
    [t('fNotes'), c.notes ? h('span', { class: 'pre', text: c.notes }) : null],
  ]);
  const actualRows = d.actuals.length ? h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, h('th', { text: t('ingredient') }), h('th', { text: t('planned') }), h('th', { text: t('actual') }))),
    h('tbody', {}, ...d.actuals.map((a) => h('tr', {},
      h('td', { text: a.ingredient_name }),
      h('td', { text: a.planned_amount !== null ? `${fmtNum(a.planned_amount)} ${a.unit || ''}` : '' }),
      h('td', { class: a.actual_amount !== null && a.planned_amount !== null && Math.abs(a.actual_amount - a.planned_amount) > 0.001 ? 'diff' : '',
        text: a.actual_amount !== null ? `${fmtNum(a.actual_amount)} ${a.unit || ''}` : '—' }))))) : null;
  root.append(section(t('secDetails'), h('div', { class: 'card' }, det, actualRows,
    link(`/c/${encodeURIComponent(c.code)}/edit`, { class: 'btn btn-ghost' }, icon('edit', 18), t('edit')))));
  return root;
}, { title: (p) => p.code.toUpperCase(), nav: 'cultures' });

route('/c/:code/photos', async ({ code }) => {
  const d = await api(`/api/containers/${encodeURIComponent(code.toUpperCase())}`);
  const grid = h('div', { class: 'photo-grid' });
  let last = null;
  d.photos.forEach((p, i) => {
    if (p.taken_date !== last) { last = p.taken_date; grid.append(h('div', { class: 'pg-date', text: fmtDate(p.taken_date) })); }
    grid.append(h('button', { type: 'button', class: 'ph', onclick: () => viewPhotos(d.photos, i) },
      h('img', { src: thumbUrl(p), alt: '', loading: 'lazy' }), h('span', { text: p.taken_time ? fmtTime(p.taken_time) : '' })));
  });
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' }, link(`/c/${encodeURIComponent(d.container.code)}`, { class: 'back-link' }, icon('back', 20), d.container.code), h('h1', { text: t('secPhotos', d.photos.length) })),
    d.photos.length ? grid : h('p', { class: 'muted', text: t('noPhotos') }),
    h('button', { type: 'button', class: 'btn btn-primary btn-lg btn-block', onclick: async () => { if ((await capturePhotos(d.container.code)).length) refresh(); } }, icon('camera', 20), t('qPhoto')));
}, { title: 'photos', nav: 'cultures' });

/* ================================================================ Lineage */

route('/lineage/:code', async ({ code }) => {
  const d = await api(`/api/lineage/${encodeURIComponent(code.toUpperCase())}`);
  const node = (n) => h('li', { class: n.code === d.focus ? 'focus' : '' },
    link(`/c/${encodeURIComponent(n.code)}`, { class: `tree-node ${n.retired ? 'gone' : ''}` },
      symEl({ state: n.state, role: n.role, species_code: n.species_code }),
      h('strong', { text: n.code }),
      h('span', { class: 'muted', text: [n.species_code, n.passage !== null ? `P${n.passage}` : null, typeName(n.type), stateName(n.state)].filter(Boolean).join(' · ') })),
    n.children.length ? h('ul', {}, ...n.children.map(node)) : null);
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' }, link(`/c/${encodeURIComponent(d.focus)}`, { class: 'back-link' }, icon('back', 20), d.focus), h('h1', { text: t('lineageTitle') })),
    h('div', { class: 'card tree' }, h('ul', {}, node(d.root))));
}, { title: 'lineageTitle', nav: 'cultures' });

/* ================================================================ Scan */

let scanStream = null;
function stopScan() {
  if (scanStream) { scanStream.getTracks().forEach((tr) => tr.stop()); scanStream = null; }
}
window.addEventListener('popstate', stopScan);

function codeFromText(txt) {
  const s = String(txt || '').trim();
  const m = /\/c\/([A-Za-z0-9-]+)\/?$/i.exec(s);
  if (m) return decodeURIComponent(m[1]).toUpperCase();
  if (/^[A-Za-z][A-Za-z0-9-]{0,11}$/.test(s)) return s.toUpperCase();
  return null;
}

route('/scan', async () => {
  const root = h('div', { class: 'view' }, h('div', { class: 'view-head' }, h('h1', { text: t('navScan') })));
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
            const codes = await det.detect(video);
            for (const r of codes) {
              const cc = codeFromText(r.rawValue);
              if (cc) { buzz(40); stopScan(); go(`/c/${encodeURIComponent(cc)}`, { replace: true }); return; }
            }
          } catch {}
          setTimeout(tick, 180);
        };
        tick();
      } catch (e) {
        status.textContent = t('scanNoCamera');
        box.hidden = true;
      }
    })();
  } else {
    root.append(h('div', { class: 'card' }, h('p', { text: t('scanNative') })));
  }

  // typing a code with gloves on: big prefix keys + number
  const num = input({ type: 'text', inputmode: 'numeric', pattern: '[0-9]*', class: 'inp inp-xl', placeholder: '12', maxlength: 4 });
  let prefix = store.get('scanPrefix') || 'G';
  const pre = chips(['C', 'A', 'L', 'G', 'S', 'U', 'W', 'M', 'J'].map((x) => ({ value: x, label: x })), {
    value: prefix, cls: 'chips-keys', onChange: (v) => { prefix = v || prefix; store.set('scanPrefix', prefix); num.focus(); },
  });
  const goCode = (e) => {
    e.preventDefault();
    const v = num.value.trim();
    const cc = /^\d+$/.test(v) ? prefix + v : codeFromText(v);
    if (!cc) return;
    stopScan();
    go(`/c/${encodeURIComponent(cc)}`);
  };
  root.append(section(t('typeCode'), h('form', { class: 'stack', onsubmit: goCode }, pre.el,
    h('div', { class: 'row-2' }, num, h('button', { type: 'submit', class: 'btn btn-primary btn-lg', text: t('open') })))));
  const recent = store.json('recent', []);
  if (recent.length) {
    root.append(section(t('recent'), h('div', { class: 'lin-kids' }, ...recent.map((cc) => link(`/c/${encodeURIComponent(cc)}`, { class: 'lin-chip big', onclick: stopScan }, cc)))));
  }
  return root;
}, { title: 'navScan', nav: 'scan' });

/* ================================================================ Runs */

function eqText(r) {
  if (r.equivalent_minutes_121c === null) return '—';
  return t('eqUpper', fmtNum(r.equivalent_minutes_121c, 1));
}

route('/runs', async () => {
  const d = await api('/api/runs');
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' }, h('h1', { text: t('runsTitle') }),
      h('div', { class: 'head-acts' }, link('/runs/new', { class: 'btn btn-primary' }, icon('plus', 18), t('newRun')))),
    h('div', { class: 'list' }, ...(d.runs.length ? d.runs.map((r) => link(`/r/${r.code}`, { class: 'run-row' },
      h('span', { class: 'crow-code', text: r.code }),
      h('span', { class: 'crow-main' },
        h('span', { text: `${fmtDate(r.run_date)} · ${r.minutes_at_pressure !== null ? fmtNum(r.minutes_at_pressure) + ' min' : '—'} @ ${fmtNum(r.temp_c)} °C` }),
        h('span', { class: `muted ${r.below_target ? 'warn-text' : ''}`, text: `${eqText(r)}${r.target_minutes ? ' · ' + t('target', r.target_minutes) : ''}` })),
      h('span', { class: `state-chip rs-${r.result}`, text: t('rs_' + r.result) }))) : [h('p', { class: 'muted pad', text: t('noRuns') })])));
}, { title: 'runsTitle', nav: 'more' });

route('/r/:code', async ({ code }, qs) => {
  const d = await api(`/api/runs/${encodeURIComponent(code.toUpperCase())}`);
  const r = d.run;
  const root = h('div', { class: 'view' });
  root.append(h('div', { class: 'view-head' }, link('/runs', { class: 'back-link' }, icon('back', 20), t('runsTitle')),
    h('h1', {}, r.code, ' ', h('span', { class: `state-chip rs-${r.result}`, text: t('rs_' + r.result) }))));
  const warn = r.below_target ? h('p', { class: 'banner', text: t('belowTarget', t('ld_' + r.load_type), r.target_minutes) }) : null;
  root.append(h('div', { class: 'card' },
    h('div', { class: 'eq-big' }, h('span', { class: 'eq-num', text: r.equivalent_minutes_121c !== null ? `≤ ${fmtNum(r.equivalent_minutes_121c, 1)}` : '—' }), h('span', { class: 'eq-unit', text: t('eqUnit') })),
    h('p', { class: 'muted small', text: t('eqNote') }),
    warn,
    detailRows([
      [t('fDate'), fmtWhen(r.run_date, r.start_time)],
      [t('fMinutes'), r.minutes_at_pressure !== null ? `${fmtNum(r.minutes_at_pressure)} min` : null],
      [t('fTemp'), `${fmtNum(r.temp_c)} °C`],
      [t('fWater'), r.water_litres !== null ? `${fmtNum(r.water_litres)} L` : null],
      [t('fCooling'), r.cooling],
      [t('fLoad'), r.load_type ? `${t('ld_' + r.load_type)}${r.target_minutes ? ' · ' + t('target', r.target_minutes) : ''}` : null],
      [t('fControl'), d.control ? h('span', {}, link(`/c/${d.control.code}`, { class: 'code-link' }, d.control.code), ` · ${stateName(d.control.state)}${d.control.last_contamination ? ` · ${d.control.last_contamination} (${fmtDateShort(d.control.last_seen)})` : ''}`) : t('noControl')],
      [t('fCompleted'), r.completed_at && fmtDate(r.completed_at)],
      [t('fCheckDue'), r.check_due && fmtDate(r.check_due)],
      [t('fCleanUntil'), r.clean_until && fmtDate(r.clean_until)],
      [t('fNotes'), r.notes ? h('span', { class: 'pre', text: r.notes }) : null],
    ]),
    h('div', { class: 'row-wrap' },
      r.result === 'PLANNED' ? h('button', { type: 'button', class: 'btn btn-primary btn-lg', text: t('runComplete'), onclick: () => completeRunSheet(d) }) : null,
      r.result === 'PENDING' ? h('button', { type: 'button', class: 'btn btn-primary btn-lg', text: t('verdict'), onclick: () => runVerdictSheet(d) }) : null,
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => editRunSheet(d) }, icon('edit', 18), t('edit')),
      link(`/runs/new?like=${r.code}`, { class: 'btn btn-ghost' }, t('duplicateRun')))));
  root.append(section(t('runContents', d.contents.length), h('div', { class: 'list' },
    ...d.contents.map((c) => containerRow(c, { extra: c.in_load ? null : h('span', { class: 'mini-tag', text: t('downstream') }) })))));
  if (qs.get('verdict') === '1' && r.result === 'PENDING') setTimeout(() => runVerdictSheet(d), 50);
  return root;
}, { title: (p) => p.code.toUpperCase(), nav: 'more' });

/* ================================================================ More */

route('/more', async () => {
  const row = (href, ic, label, sub) => link(href, { class: 'more-row' }, icon(ic, 22), h('span', { class: 'more-main' }, h('strong', { text: label }), sub ? h('span', { class: 'muted', text: sub }) : null), icon('next', 18));
  const { logout } = await import('./app.js');
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' }, h('h1', { text: t('navMore') })),
    h('div', { class: 'list' },
      row('/clone', 'clone', t('newClone'), t('newCloneSub')),
      row('/new', 'plus', t('newContainers'), t('newContainersSub')),
      row('/runs/new', 'run', t('newRun'), t('newRunSub')),
      row('/runs', 'run', t('runsTitle'), null),
      row('/cultures?scope=all', 'tree', t('allContainers'), null),
      row('/settings', 'gear', t('settingsTitle'), t('settingsSub')),
      row('/data', 'data', t('dataTitle'), t('dataSub'))),
    h('button', { type: 'button', class: 'btn btn-ghost btn-lg btn-block', onclick: logout }, icon('logout', 20), t('logout')));
}, { title: 'navMore', nav: 'more' });

/* ================================================================ Data */

route('/data', async () => {
  const B = S.boot;
  const dl = (href, label, sub) => h('a', { href, class: 'more-row', download: '' }, icon('data', 22),
    h('span', { class: 'more-main' }, h('strong', { text: label }), h('span', { class: 'muted', text: sub })), icon('next', 18));
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' }, link('/more', { class: 'back-link' }, icon('back', 20), t('navMore')), h('h1', { text: t('dataTitle') })),
    h('div', { class: 'list' },
      dl('/api/backup', t('backupZip'), t('backupZipSub')),
      dl('/api/export/json', t('exportJson'), t('exportJsonSub')),
      dl('/api/export/csv', t('exportCsv'), t('exportCsvSub'))),
    h('div', { class: 'card prose' },
      h('h2', { text: t('dataWhere') }),
      h('p', { text: t('dataWhere1') }),
      h('p', { text: t('dataWhere2') }),
      h('p', { text: t('dataWhere3') }),
      h('p', { class: 'muted small', text: t('dataVersion', fmtDate(B.today)) })));
}, { title: 'dataTitle', nav: 'more' });

export { alertText, warningText, speciesLine };
