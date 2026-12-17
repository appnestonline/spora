# Handoff: grow-tracking web app for a home mushroom lab

**For:** a Claude Code instance building this from scratch.
**From:** a long planning conversation with the user (Dec 2026). This file is the single source of truth for scope, domain model and priorities.
**Status:** specification only. No code has been written yet.

---

## 0. How to use this document

Read all of it before writing anything. Then:

1. Confirm the tech stack with the user (section 9) — it is a recommendation, not a decision.
2. Build Phase 1 only (section 11). Do not build Phase 2 features speculatively.
3. Seed the database with the real data in section 10 so the app is usable on day one.
4. The user will test on a phone, standing in a cold room, often wearing gloves. Judge every UI decision against that.

Ask the user before inventing domain rules. He has strong, tested opinions about the biology and will tell you exactly what he wants. He does not need the biology explained to him.

---

## 1. Who the user is, and how to build for him

- **Professional developer:** PL/SQL, Oracle APEX, Oracle Forms and Reports. Also the sysadmin and DBA for a 10-person company. He reads schemas fluently and will judge the data model first. Do not hide the model from him.
- **He self-hosts.** He is comfortable with Docker, databases, backups and reverse proxies. Do not pick a SaaS-dependent stack or a managed-cloud-only deployment.
- **He works on a phone**, one-handed, often with nitrile gloves on, in an unheated room or an attic with poor wifi. Mobile-first is not a nice-to-have; the desktop view is secondary.
- **He is an experimenter.** He runs controls, changes one variable at a time (when reminded), and wants to know *why* something failed. The app must capture enough structured data to answer "which of my methods actually works".
- **Photos are his primary diagnostic tool.** He takes several photos a day and compares them over time. Photo capture must be one tap from a container, and photos must be browsable as a timeline per container.
- **He values history.** He keeps lineages, passage numbers, version histories and audit trails by instinct. The event log is append-only. Nothing is ever hard-deleted.
- **He writes in Croatian and English, mixed.** Labels are physical objects in his house and should be in Croatian. The UI should have a language toggle.
- **He already has** an Excel tracker and a markdown handoff covering his current state. Support importing both (section 10).

**Tone of the app:** terse, factual, no gamification, no motivational copy, no emoji in the UI chrome. Status symbols in data are fine (he already uses a symbol set — section 14).

---

## 2. What the app is for

Replace a hand-maintained Excel tracker with a mobile web app that tracks every physical container in a home mushroom lab from sterilization to harvest, records what was done and seen (with photos), prints and reprints labels whose content changes as a container changes state, and aggregates the results so the user can see which of his methods are actually working.

---

## 3. Domain model

### 3.1 The one central idea

**Everything physical is a `container`.** An agar jar, a plastic cup, a liquid-culture jar, a grain jar, a substrate bag, a gift jar, a water-storage syringe, a jar of sterile water, a jar of broth that has not been inoculated yet — all the same entity, differing by `type` and `state`.

This matters because of the label-upgrade requirement: a jar is created as empty sterile media, later receives a culture, later becomes spawn, and the label changes each time *without the container's identity changing*.

**The second central idea: lineage.** Every container except a fresh clone has a parent container. Passage number is derived from the chain. The user thinks in these terms constantly.

**The third: the event log.** An append-only list of things done and seen. The container's current state is derived from, or at least always consistent with, its events.

### 3.2 Entities

Field lists below are the minimum. Add surrogate keys, timestamps and soft-delete flags as you see fit.

**species**
- `code` (PO, PE, HE — short, user-editable, used on labels)
- `latin_name`, `name_hr`, `name_en`
- `substrate_mode` — `PASTEURIZED` or `STERILIZED` (drives warnings; oyster is pasteurized, king oyster and lion's mane are sterilized)
- default parameters: colonization temp range, fruiting temp range, fruiting humidity range, typical days for each stage, typical flushes
- `notes`

**strain**
- belongs to `species`
- `name` (e.g. "Fridrih 2L4707", "Black Pearl")
- `origin` — `STORE_CLONE`, `PURCHASED_CULTURE`, `OWN_HARVEST`, `WILD`
- `acquired_at`, `source_note`

**vessel_type** (lookup, user-editable)
- `name` (370 ml glass jar, 720 ml glass jar, 120 ml PP cup, 5 L Ziploc bag, 2 ml syringe, 1.8 ml cryovial)
- `nominal_volume_ml`, `material`, `autoclavable` (bool), `notes`

**lid_type** (lookup, user-editable)
- `name` (plain metal, metal + 8 mm micropore, metal + butyl port + PTFE filter, plastic yellow + port + vent, none)
- `has_port`, `has_filter`, `autoclavable`, `notes`

**recipe**
- `name` (Agar 2 %, LC broth 4 % honey, Popcorn spawn, Pasteurized pellet substrate, Supplemented sterilized substrate)
- `base_amount` + unit (e.g. 250 ml water)
- `ingredients[]`: name, amount, unit, percent_of_base (so the recipe scales)
- `default_sterilization_minutes`
- `notes`

**container** — the core table
- `code` — human ID, unique, immutable (C1, G2, M1, S1, W1). Generated by the ID scheme in 3.4, editable at creation only.
- `type` — `AGAR`, `LIQUID_CULTURE`, `GRAIN`, `SUBSTRATE`, `GIFT_JAR`, `WATER_STORAGE`, `MEDIA`, `OTHER`
- `vessel_type_id`, `lid_type_id`
- `species_id`, `strain_id` — both nullable (uninoculated media has neither)
- `parent_container_id` — nullable
- `is_fresh_clone` (bool) — true when the source was mushroom tissue, not another container
- `clone_source_note` — e.g. "inner stem, Fridrih lot 2L4707, bought 24.11"
- `passage` — integer, **derived** as parent.passage + 1, or 1 for a fresh clone; allow manual override with a visible "overridden" flag
- `run_id` — the sterilization run this container's contents came from
- `recipe_id` + `recipe_actuals` (free JSON or child rows: what he actually weighed)
- `role` — `MASTER`, `WORKING`, `BACKUP`, `TEST`, `PRODUCTION`, `GIFT`, `CONTROL`, `EXPERIMENT`
- `state` — see 3.3
- `location` — `INC` (incubation), `FR` (fridge), `KIT` (kitchen), `SGFC` (fruiting chamber), `TENT`, `OUT` (left the house), `BIN`
- `coverage_pct` — 0–100, latest known
- `notes`
- dates: `prepared_at`, `sterilized_at`, `inoculated_at`, `colonized_at`, `fruiting_started_at`, `retired_at`
- `retired_reason` — `USED_UP`, `CONTAMINATED`, `NO_GROWTH`, `GIFTED`, `DISCARDED`

**event** — append-only
- `container_ids[]` — usually one; a transfer references source and target with a role on each link
- `occurred_at` (date + time; time optional but encouraged — he records times like 19:00)
- `action` — see code list in 14
- `observation` — free text, what he saw
- `contamination_code` — `OK`, `BAC`, `TRI`, `RHI`, `NEU`, `BLK`, `YST`, `UNKNOWN`, or null
- `coverage_pct` — optional
- `workspace` — `SAB` (still air box), `OA_ROOM` (open air, spare room), `OA_DESK` (open air, desk), `NONE` (nothing opened). **This field matters: it is how contamination gets traced to a working method.**
- `method_code` — optional, see 14 (NT, SC, ST, AP, LD, RI, G2G, SP, CB)
- `photos[]`
- `created_at` — immutable

**sterilization_run**
- `code` (R01, R02, …)
- `date`, `minutes_at_pressure`, `temp_c` (default 117 for his cooker), `water_litres`, `cooling` (free text, usually "natural")
- `equivalent_minutes_121c` — **computed**, see 7.2
- `containers[]` — what was in the run
- `control_container_id` — nullable
- `result` — `PLANNED`, `PENDING`, `CLEAN`, `FAILED`
- `clean_until` — last date the contents were checked and still clean
- `notes`

**task**
- `title`, `detail`
- `due_from`, `due_until` (a window, not a single date — he works in windows)
- `priority` — `HIGH`, `NORMAL`, `LOW`
- `status` — `PLANNED`, `DONE`, `SKIPPED`, `MOVED`
- `container_ids[]`, `run_id` — optional links
- `source` — `MANUAL` or `RULE` (+ which rule generated it)
- `done_at`

**harvest**
- `container_id`, `flush_number`, `harvested_at`, `fresh_weight_g`, `notes`, `photos[]`

**label_print**
- `container_id`, `printed_at`, `template_id`, `rendered_text` (snapshot of what was on that label), `label_version`
- Keeps the history of what each physical label said.

**photo**
- `file_path`, `thumb_path`, `taken_at`, `container_id`, `event_id`, `caption`

### 3.3 Container state machine

States, with the transitions that matter. Not every container type uses every state.

```
PLANNED
  → PREPARED            (recipe mixed, filled, not yet sterilized)
  → STERILIZED          (run completed)
  → CHECK_PENDING       (5-day clean check running)
  → CLEAN               (passed the check; usable sterile media)
  → INOCULATED
  → COLONIZING
  → COLONIZED           (100 % + consolidated)
  → FRUITING            (substrate / gift jars only)
  → HARVESTING          (between flushes)
  → SPENT
```

Terminal / side states, reachable from most points:
- `CONTAMINATED`
- `NO_GROWTH`
- `STORED` (in the fridge; a paused state, returns to its previous state)
- `USED_UP` (consumed into children)
- `GIFTED`

Rules:
- A container may only be inoculated from `CLEAN` (warn, don't block, if the user tries from `CHECK_PENDING` — he does this deliberately sometimes and accepts the risk).
- Entering `CONTAMINATED` prompts for a contamination code and, if other containers share the same run or the same parent, shows them as "related, check these".
- `USED_UP` is set automatically when the user records a transfer that consumes the whole container.

### 3.4 ID scheme

Prefix + sequence, per type. These prefixes are already in use and must not change:

| Prefix | Type |
|---|---|
| `C` | clone on agar (tissue straight from a mushroom) |
| `A` | agar jar/plate (backups, transfers, tests) |
| `L` | liquid culture |
| `G` | grain jar (spawn) |
| `S` | substrate (bag, log, column) |
| `J` | gift jar |
| `U` | cup (plastic container) |
| `W` | water storage (Castellani) |
| `M` | media, not yet inoculated |
| `R` | sterilization run |

The app suggests the next free code; the user can override. Codes are never reused.

---

## 4. The label system

This is the feature the user asked for by name, and the one most likely to be judged. Build it properly.

### 4.1 Principle

**The QR code is bound to the container's immutable `code`, not to its current state.** The printed human-readable text changes as the container's state changes. When it changes, the user prints a new label and sticks it over the old one. The app keeps the history of what was printed.

QR payload: a URL to the container's page, e.g. `https://<host>/c/C1`. Scanning with any phone camera must open that page.

### 4.2 Label text by state

Labels are in Croatian, compact, two or three lines, meant to be read on a jar from 30 cm away. Templates must be editable in settings; these are the defaults.

**Empty sterile media (type MEDIA, state CLEAN or CHECK_PENDING)**
```
M3 · AGAR 2 %
R09 · 17.12.2026.
[QR]
```

**Fresh clone (type AGAR, is_fresh_clone)**
```
C4 · PO · P1
klon · 17.12.2026.
[QR]
```

**Transfer from another container**
```
A2 · PE · P2 · ←M2
17.12.2026.
[QR]
```

**Grain**
```
G4 · PO · P3 · ←G2
20.12.2026. · R10
[QR]
```

**Substrate bag**
```
S1 · PO · P4 · ←G1
24.12.2026. · 1,2 kg bukva
[QR]
```

**Water storage**
```
W1 · PO · ←C3
15.12.2026. · provjeri 15.06.2027.
[QR]
```

**Control (uninoculated, kept to validate a run)**
```
M4 · KONTROLA · R09
17.12.2026. · do 22.12.
[QR]
```

Additional markers appended where relevant: `❄` plus the date when a container goes into the fridge.

### 4.3 Label upgrade flow

When a container's state or identity changes (media → inoculated, species assigned, parent assigned, passage changes, goes to fridge):

1. The app marks the container as **"label out of date"** and shows a badge on its page and in the list.
2. A **"Print labels"** queue collects every out-of-date container.
3. The user prints the queue as one sheet, then taps "printed" to clear the badges.
4. Each print is recorded in `label_print` with the exact rendered text and an incrementing `label_version`.

### 4.4 Printing

- **Primary target: A4 label sheets.** Make the grid configurable (columns, rows, margins, label size in mm). Default to a common layout such as 70 × 37 mm, 24 per sheet, and let the user calibrate with a test sheet.
- Print via a **print-ready HTML page** with exact mm sizing, opened in the browser's print dialog. Do not build a driver integration.
- **Partial sheets:** let the user say "start at position 7" so a half-used sheet isn't wasted. This matters to him.
- Nice to have, not Phase 1: a thermal label printer profile (62 mm continuous).
- Always include the QR. Minimum QR module size must survive a cheap inkjet; test at the chosen label size.

### 4.5 Scanning

- A **Scan** button in the app's bottom bar opens the camera, reads the QR, and goes to the container page.
- On the container page, the top of the screen is a **quick-log row**: `Čisto` / `Prati` / `Kontaminirano` / `Foto` / `% pokrivenosti`. One tap writes an event with today's date. This is the single most-used interaction in the app.
- Scanning must work with gloves on and in poor light. Big targets, high contrast.

---

## 5. Workflows the app must make fast

Build these as first-class flows, not as "fill in a generic form".

**W1 — Daily round (the most frequent).**
Open app → Today screen lists active containers, sorted by "longest since last check" → for each: scan or tap → quick-log a status, optionally a photo and a coverage % → next. Target: under 15 seconds per container, one-handed.

**W2 — Sterilization run.**
Create run → pick/create the containers going in (multi-select, with "duplicate last" for repeated jar sets) → record minutes, temp, water → app computes the 121 °C equivalent and warns if it's below the recommended value for the load type → mark one container as the control → on completion, all contents move to `CHECK_PENDING` and a check task is created for 5 days later.

**W3 — Transfer (the lineage event).**
From a source container: "Transfer" → choose target (existing CLEAN container, or create one on the spot) → method code, workspace, amount, notes → app sets the target's species, strain, parent and passage automatically, writes one event linked to both, offers "source is now used up", and flags the target's label as out of date.

**W4 — Clone from a mushroom.**
"New clone" → species + strain (or create strain) → number of target containers → method → workspace → creates N containers with `is_fresh_clone`, passage 1, and a shared clone_source_note.

**W5 — Substrate batch.**
Enter dry substrate weight → app computes water (1.4 L/kg default, editable), resulting wet weight, spawn needed at the chosen rate, and how many bags and jars that fills → user picks which spawn containers are consumed → creates the substrate containers, marks the spawn used up, queues labels.

**W6 — Harvest.**
From a fruiting container: flush number (auto-increments), weight in grams, photos → records harvest → sets the container to resting with a suggested next-flush date.

**W7 — Contamination.**
Mark contaminated → contamination code → the app shows **related containers** (same run, same parent, same workspace on the same day) and asks whether to flag them for closer watching. Then offers a discard event.

---

## 6. Screens

Mobile-first. Bottom navigation: **Today · Cultures · Scan · Labels · More**.

1. **Today** — overdue and due-now tasks; containers not checked in more than 3 days; runs awaiting their check verdict; counts by state. This is the home screen.
2. **Scan** — camera, straight to container.
3. **Container detail** — header (code, species, passage, state, location, age), quick-log row, event timeline with inline photo thumbnails, lineage (parent and children as tappable chips), recipe actuals, label status and print button, action menu.
4. **Cultures list** — filter by species, type, state, location, role. Default sort: needs attention first.
5. **Runs** — list and detail, with the computed equivalent minutes and the control's verdict.
6. **Labels** — the out-of-date queue, sheet preview, position offset, print.
7. **Recipes & calculators** — scalable recipes; the substrate calculator; the sterilization equivalence calculator.
8. **Lineage** — a tree or graph from any root container. Read-only is fine.
9. **Stats** — section 8.
10. **Settings** — species and their parameters, codes, label templates, label sheet geometry, language, backup/export.

---

## 7. Rules, formulas and calculators

All constants must be editable in settings. Do not hard-code them in logic.

### 7.1 Passage
`passage = parent.passage + 1`; fresh clone = 1. Show a warning badge at passage ≥ 6 ("consider restarting from the master"). Water storage does **not** increment the passage; reviving from water onto agar does.

### 7.2 Sterilization equivalence
`equivalent_minutes_at_121C = minutes × 10 ^ ((temp_c − 121) / 10)`, with z = 10 °C.

Present it as an **upper bound** and say so in the UI: dense or large loads spend part of the time heating through, so the real figure is lower.

Default temp: **117 °C** (his cooker at 80 kPa). Reference targets to warn against:

| Load | Target equivalent minutes at 121 °C |
|---|---|
| Agar, small jars | ≥ 20 |
| Liquid broth 100–300 ml | ≥ 20–25 |
| Grain, 720 ml jars | ≥ 60 |
| Supplemented sterilized substrate | ≥ 90 |

### 7.3 Substrate calculator
Inputs: dry substrate weight, water ratio (default **1.4 L per kg**), spawn rate (default **16 %**, range 10–20), spawn container(s) with their weights.
Outputs: water to add, wet substrate weight, spawn needed, total batch weight, how many of each vessel it fills (using vessel volume × packing density, default **0.6 g/ml**), and estimated yield range (default biological efficiency **40–70 %** of dry substrate weight).

Mark every estimate clearly as an estimate. Replace defaults with the user's own measured averages once he has three or more harvests (Phase 2).

### 7.4 Recipe scaling
Recipes scale by the base ingredient (usually water). Percentages are preserved. The user enters what he actually weighed, which is stored separately from the recipe — he compares planned against actual.

### 7.5 Predicted dates
Per species and stage, from the species defaults, with a visible range not a single date. Examples of defaults to seed (oyster): agar colonized 7–14 days; grain colonized 14–21 days; grain shake point at 30 % coverage; substrate colonized 14–21 days; pins 5–10 days after slits; harvest 3–5 days after pins; next flush 10–14 days.

### 7.6 Alerts
- Active container not checked for more than 3 days.
- Run in `PENDING` past its check date.
- Fridge-stored master older than 3–4 months (refresh reminder).
- Water storage vial older than 6 months (viability test reminder).
- Grain container colonized more than 14 days ago and not yet used.
- Passage ≥ 6.

---

## 8. Statistics

This section is why the app beats the spreadsheet. Keep it simple but real.

- **Contamination rate by workspace** (SAB vs open-air room vs desk) — the user is currently working without a still air box and wants evidence about whether to build one.
- **Contamination rate by container type and by vessel material** (his plastic cups failed badly; his glass jars did not).
- **Contamination rate by sterilization run and by equivalent minutes** — he deliberately tests shorter times (30 min broth, 90 min grain) with control jars.
- **Contamination rate by method code** (scalpel vs syringe-tip core vs agar pieces).
- **Average days per stage, per species**, computed from his own events, shown next to the defaults.
- **Yield per batch**: grams harvested per kg of dry substrate, per flush and in total.
- **Survival of a species line**: how many containers currently alive, by species.

Each statistic shows the sample size. With n = 3 it must say n = 3. He will draw conclusions from small numbers if you let him; make the uncertainty visible.

---

## 9. Tech stack and constraints

**Recommend, then confirm with the user before building.**

- **Framework:** SvelteKit or Next.js, TypeScript, Tailwind. Server-rendered pages with a small API; this is a data-entry app, not an SPA showcase.
- **Database:** SQLite (single file, trivial backup) as the default, with the data access layer kept thin enough that Postgres is a swap, not a rewrite. The user is a DBA; he may well prefer Postgres. Ask.
- **Migrations:** explicit, versioned, checked into the repo. He will read them.
- **Photos:** stored on disk, not in the database. Generate thumbnails on upload. Expect hundreds of photos a year, a few MB each.
- **PWA:** installable, works offline for reading, and **queues events written while offline** and syncs when the connection returns. The attic has poor wifi; this is a real requirement, not a checkbox.
- **Auth:** single user. A PIN or basic auth behind his reverse proxy. Do not build user management, roles or sign-up.
- **Deployment:** Docker Compose, one service plus a volume for the database and photos. Document the backup as "copy these two paths".
- **i18n:** Croatian and English from the start. Labels default to Croatian. Date format `dd.mm.yyyy.`, decimal comma in Croatian.
- **No cloud dependencies.** No external auth provider, no hosted analytics, no third-party image service.
- **Export:** CSV and JSON export of every table, plus a full backup endpoint. He will want his data out.
- **Import:** a one-off importer for his existing Excel tracker (section 10) is worth half a day. Ask him for the file.

---

## 10. Seed data: his real state on 17 December 2026

Seed this so the app is immediately useful. Ask the user for two files he already has: an Excel tracker (`Bukovaca grow tracker.xlsx`) and a markdown handoff (`bukovaca-handoff-2026-12-06.md`). They contain the full event history. The summary below is the current snapshot — treat the files as authoritative where they conflict.

**Species**
| Code | Latin | HR | Substrate mode |
|---|---|---|---|
| PO | Pleurotus ostreatus | bukovača | PASTEURIZED |
| PE | Pleurotus eryngii | kraljevska bukovača | STERILIZED |
| HE | Hericium erinaceus | lavlja griva | STERILIZED |

**Live containers**

| Code | Type | Species | P | Parent | Started | State | Notes |
|---|---|---|---|---|---|---|---|
| C1 | AGAR | PO | 1 | clone | 25.11.2026 | STORED (fridge) | Master, never opened. Refresh by ~March 2027. |
| C3 | AGAR | PO | 1 | clone | 28.11.2026 | COLONIZING | ~50 %+, clean. Only oyster agar outside the fridge. |
| G1 | GRAIN | PO | 2 | C2 | 04.12.2026 | COLONIZING | ~80 % run, not yet consolidated. 278 g dry popcorn, 720 ml jar. |
| G2 | GRAIN | PO | 2 | C2 | 06.12.2026 | COLONIZING | Shaken 14.12. |
| G3 | GRAIN | PO | 2 | C2 | 08.12.2026 | COLONIZING | Whole C2 plate as inoculum. Shaken 14.12. |
| M1 | AGAR | HE | 1 | clone | 09.12.2026 | COLONIZING | Syringe-tip core method. First hairs at day 7. |
| M2 | AGAR | PE | 1 | clone | 09.12.2026 | COLONIZING | Syringe-tip core. Growing well. |
| U4 | AGAR (cup) | PE | 1 | clone | 09.12.2026 | COLONIZING | Scalpel clone in a 120 ml PP cup. Vigorous, in pieces. |
| (3 cups) | MEDIA/AGAR (cup) | — | — | — | 13.12.2026 | CHECK_PENDING | Injection-test cups, clean at day 3. Working use only. |

**Retired containers (keep in history)**
- `C2` — PO P1, cloned 25.11, used up 08.12 into G3.
- `L1` — PO P2 liquid culture, 04.12, contaminated (BAC), discarded 08.12.
- `U1, U2, U3` — HE clones, contaminated or discarded 12–14.12.
- `U5, U6` — PE clones, contaminated (BAC) 12.12.
- Three injection-test cups — contaminated (BAC, edge sheen) 16.12.

**Sterilization runs**

| Code | Date | Load | Minutes | Result |
|---|---|---|---|---|
| R01 | ~late Nov | LC broth 200 ml + 3 small agar jars | 30 | CLEAN |
| R02 | 02.12.2026 | 3 × 720 ml popcorn jars, 278 g dry each | 90 | CLEAN (control G3 clean 5–6 days) |
| R03 | 07.12.2026 | 250 ml agar, yellow plastic lid test | 60 | FAILED in part — silicone port fell out mid-session; downstream cups contaminated |
| R04 | 08.12.2026 | M1, M2 emergency agar | 60 | CLEAN |

**Equipment**
- Pressure cooker: Tefal Secure Chrono P2594401, 8 L, 80 kPa ≈ 117 °C on the meat setting. Never quick-release.
- Needles: 18G and 21G on hand; 14G ordered.
- PTFE syringe filters 0.22 µm, 25 mm, 10 pcs (for liquid-culture lids as permanent vents).
- Butyl stoppers ordered, not yet arrived.
- Lids: metal twist-off, some with 8 mm hole + micropore.
- No still air box yet. All open-container work is done in a draft-free spare room or at a desk.

**Default recipes to seed**
- Agar 2 %: 250 ml water + 5 g agar-agar + 5 g honey. 60 min.
- LC broth: 250 ml water + 10 g honey (4 %) + 0.5 g dry baker's yeast added before sterilization. 60–90 min.
- Popcorn spawn: 278 g dry per 720 ml jar; soak 24 h cold, simmer, dry, fill ¾. 90 min (tested).
- Pasteurized substrate: 1 kg dry beech pellets + 1.4 L boiling water, 16 % spawn. No supplement.
- Sterilized supplemented substrate (PE, HE): hardwood pellets + 15 % wheat bran, 2.5 h.

---

## 11. Phasing

**Phase 1 — build this first, nothing else.**
1. Data model and migrations.
2. Container CRUD, state machine, lineage, passage derivation.
3. Event log with photos, quick-log row, workspace field.
4. Scan → container page.
5. Label templates, out-of-date queue, A4 sheet printing with position offset, print history.
6. Sterilization runs with the equivalence calculation and control-jar verdict.
7. Today screen with the alert rules from 7.6.
8. Seed data from section 10.
9. Export (CSV/JSON) and a documented backup.

**Phase 2 — only after Phase 1 is in daily use.**
- Statistics (section 8).
- Substrate and recipe calculators in the UI.
- Tasks and scheduling beyond the automatic alerts.
- Harvest tracking and yield statistics.
- Offline write queue.
- Excel importer.
- Learned stage durations replacing defaults.

**Phase 3 — speculative, do not start unprompted.**
- Thermal printer support.
- Multi-user or sharing.
- Environmental sensor ingestion (temperature and humidity logging).
- A public page for a gifted jar (scan the QR on a gift and see care instructions).

---

## 12. Acceptance criteria for Phase 1

The build is done when the user can, on his phone:

1. Walk past eight jars, scan each, and log a status with a photo in under two minutes total.
2. Create a sterilization run with six jars, see its 121 °C equivalent, and get an automatic check task five days out.
3. Record a transfer from C3 into a new agar jar and have the new jar's species, parent and passage filled in without typing them.
4. Print a sheet of labels starting at position 5 of a part-used A4 sheet, and scan one of those labels to reach the right container.
5. Mark a container contaminated, see which other containers share its run, and discard it with a reason.
6. See, on opening the app, exactly what is overdue and what he has not looked at for three days.
7. Export everything and restore it into a fresh instance.

---

## 13. Things not to build

- User accounts, roles, invitations, sharing.
- A mobile native app. The PWA is enough.
- Dashboards with vanity metrics.
- Anything that silently deletes or rewrites history. Corrections are new events, or edits with an audit trail.
- Advice, tips or biology guidance generated by the app. He has that in his notes and does not want an app second-guessing him.
- A substrate or recipe wizard that hides the numbers. He wants to see and override every value.
- Notifications by email or push in Phase 1.

---

## 14. Code lists to seed

**Actions (event.action)**
`STER` sterilize · `PREP` prepare · `CLONE` clone from tissue · `XFER` transfer · `INOC` inoculate substrate · `SHAKE` shake · `CHECK` look at it · `PHOTO` photo only · `TEST` test (agar test, lid test, equipment test) · `WASH` rinse/wash for liquid inoculant · `FRIDGE` into or out of the fridge · `FRUIT` move to fruiting · `HARVEST` pick · `GIFT` given away · `BUY` purchase · `DISCARD` thrown out · `LABEL` label printed · `NOTE` anything else

**Methods (event.method_code)**
`NT` needle-tip cut · `SC` scalpel · `ST` syringe-tip core (2 ml syringe without needle pushed into torn flesh) · `BX` needle biopsy · `FZ` stem fuzz · `AP` agar pieces · `LD` liquid culture drops · `RI` rinse inoculant · `G2G` grain to grain · `SP` spawn to substrate · `CB` cup broth

**Contamination codes**
`OK` clean · `BAC` bacteria (wet, shiny, slimy, milky, oily sheen, sour) · `TRI` Trichoderma (green) · `RHI` Rhizopus/Mucor (fast grey fluff) · `NEU` Neurospora (pink/orange) · `BLK` black or other coloured mould · `YST` yeast (foam, bubbles, alcohol smell) · `UNKNOWN` unsure

**Locations**
`INC` incubation (dark, 20–24 °C) · `FR` fridge (2–6 °C) · `KIT` kitchen shelf · `SGFC` shotgun fruiting chamber · `TENT` humidity tent · `OUT` left the house · `BIN` discarded

**Status symbols he already uses** (keep them in list views)
`○` planned · `□` control · `⏳` incubating · `⚠` watch · `✓` ready · `◆` fruiting · `❄` stored · `●` used up · `✗` contaminated · `⊘` no growth

---

## 15. Open questions for the user

Ask these before starting. Do not guess.

1. SQLite or Postgres?
2. Where will it run — home server, NAS, VPS, or a Raspberry Pi?
3. Which label sheets does he actually have (dimensions, labels per sheet)?
4. UI language default: Croatian or English?
5. Does he want to import the existing Excel tracker, and can he provide the file?
6. Does he want the gift-jar QR to resolve to a public care-instructions page (Phase 3), or stay private?
