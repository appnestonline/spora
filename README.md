# Spora

A private lab notebook for home mushroom growing: every jar, plate, bag and
syringe, its lineage, every check and photo, sterilization runs, and printed
QR labels. Built for a phone in one hand, gloves on, in a cold room with poor
wifi. Single user, on the appnest VPS at `https://spora.appnest.online`.

Built on the appnest recipe (see `APPNEST_TOOLKIT.md`; Klima is the template
for a private app with a login), so it looks and deploys like its siblings.
**Deliberate differences from the public tools:**

- **It has a login** (one password, no accounts) and keeps years of history in
  SQLite. It is a notebook, not an episodic tracker.
- **It is not part of the public family.** No `.more-tools` cross-links, no Ko-fi.
- **Nothing is ever hard-deleted.** Mistakes are voided or retired with a
  reason; the database refuses `DELETE` on history tables.

The design brief is `mycelium-app-handoff.md`. This is **Phase 1** of it.

## Running it

Needs **Node 22.13 or newer** (uses the built-in `node:sqlite`). No `npm install`.

```powershell
node admin.js passwd --ask      # set the password (min. 10 characters)
node admin.js seed              # optional: load the 17.12.2026 lab state into an empty database
node server.js                  # http://127.0.0.1:3010
node test.js                    # static checks + full end-to-end run on a throwaway server
```

`node tools/make-icons.js` redraws the PNG icons. Deploying to the VPS is
step by step in `POSTAVLJANJE.md` (Croatian).

## How it works

```
phone ──HTTPS──► Caddy ─► server.js (node:http, 127.0.0.1:3010)
                              │  domain.js   rules, state machine, labels, runs, alerts
                              │  db.js       node:sqlite + versioned migrations/*.sql
                              ▼
                        data/spora.db  +  data/photos/YYYY/MM/*.jpg
```

- **Server:** zero dependencies (`node:http`, `node:sqlite`, `node:crypto`,
  `node:zlib`). JSON API under `/api`; every other path gets the app shell, so
  a label's QR link (`/c/G4`) opens that container's page directly.
- **Client:** plain ES modules in `public/js`, no build step. DOM built with
  `textContent` only (no `innerHTML`), no inline scripts or styles, strict CSP,
  no third-party anything. Croatian default, English toggle; dark mode.
- **Events are the history.** Every check, transfer, move, photo or discard is
  an append-only event linked to one or more containers (subject / source /
  target), recording state and location before and after. The container row
  is the current state; `recordEvent()` is the only code path that changes it.
  A view (`v_state_drift`) checks that the two never disagree.
- **Undo** (the quick-log toast's *Poništi*, or voiding an event) marks the
  event voided and puts back what it changed (state, coverage, watch flag…),
  but only while it is still the latest event for that container. Otherwise
  the app says what it had changed and leaves the correction to you.
- **Photos** are resized in the browser (JPEG, which also strips EXIF/GPS)
  and sent with their thumbnail in one request. Stored on disk, never in the DB.
- **Offline:** the service worker serves the app shell, the last-seen API
  answers and photos when there is no signal, so you can still read the
  container page in the cold room. Writes need a connection and say so
  clearly; the offline write queue is Phase 2 in the brief.

### Schema in one breath

Lookups you edit in Settings: `species` (+ `species_stage` durations),
`strain`, `vessel_type` (with its code prefix), `lid_type`, `recipe` (+
ingredients), `location` (fridge / gone flags), `workspace`, `method`,
`contamination`, `action`. The lab: `container` (code, type, state, location,
parent, passage, run, role…), `sterilization_run` + `run_container`, `event`
+ `event_container`, `photo`, `task` + `task_container`, `label_template`,
`label_print`. Plumbing: `setting`, `audit_log` (every UPDATE, by trigger),
`auth`, `session`, `schema_migrations` (with checksums). Migrations are plain
SQL in `migrations/`, applied in order at start-up, each recorded with a
checksum. `node admin.js sql "SELECT ..."` runs read-only queries.

## Decisions taken in place of the brief's open questions

| Question (handoff §15) | Decision |
|---|---|
| SQLite or Postgres | SQLite through `node:sqlite`. One file, `VACUUM INTO` snapshots, no extra service on the VPS. The SQL is plain enough to move. |
| Where it runs | The Contabo VPS like the siblings: systemd + Caddy instead of the brief's Docker Compose, same as every other appnest app. |
| Stack | Zero-dependency Node + vanilla JS instead of the brief's SvelteKit/TypeScript/Tailwind, because "the same rules apply for all". |
| Label sheets | Default A4 24 per sheet, 70 × 37 mm, with presets for 70 × 36, 70 × 42.4 and 63.5 × 38.1. Every measurement is editable (Labels → Arak naljepnica), with a numbered test sheet to calibrate your printer. |
| UI language | Croatian by default, English one tap away. Labels on jars are always Croatian. |
| Excel import | Phase 2. Send the file when you want it. |
| Gift-jar page | Stays private: a gift jar's QR opens the normal (logged-in) container page. |

Other calls made without asking, all changeable in Settings → Pravila i konstante:
"unchecked" after 3 days; the 121 °C equivalent uses z = 10 °C and is shown
as an **upper bound** (a dense load is still heating up for part of the
time); a completed run gets a check task 5 days out; per-load target minutes
are your own numbers, the app only compares against them.

## Backup and restore

Everything lives in two paths: `data/spora.db` and `data/photos/`.

- **Automatic:** `deploy/spora-backup.timer` writes a consistent zip every
  night at 03:30 into `~/apps/spora/backups`, keeping the newest 30.
- **By hand:** `node admin.js backup [dir] [--keep=N]`, or *Više → Podaci i
  kopija → Sigurnosna kopija* in the app (downloads the same zip).
- **Restore** into a fresh or stopped instance:
  `node admin.js restore spora-backup-....zip` (empty data folder), or add
  `--force` to keep the current one aside as `data.before-restore-…`.
  Or by hand: stop the service, put `spora.db` and `photos/` into `DATA_DIR`,
  start it.
- **Export** (for spreadsheets, not for restoring): every table as JSON, or as
  a zip of CSV files (UTF-8 with BOM, comma-separated, decimal point; in a
  Croatian-locale Excel use Data → From Text/CSV and pick the comma).

Copy the backup zips off the VPS now and then (`scp`), or let the VPS
snapshot cover them.

## Seed data assumptions (check these)

`node admin.js seed` loads the brief's 17.12.2026 lab state. Where the brief
was vague I chose the following; fix any of them in the app:

- R01 date is approximate ("~late Nov"), set to 24.11.2026.
- R01 load = C1, C2, C3 (3 small agar jars) + L1 (LC broth 200 ml).
- C3 is linked to strain Fridrih 2L4707 like C1/C2.
- L1's parent is C2 (the working plate that also fed G1–G3).
- U1–U6 agar came from R03 (the run whose port fell out).
- U1–U3 (HE clones) dated 09.12 with M1; contamination UNKNOWN, discarded 12.12.
- C1 went into the fridge on 06.12 (exact date unknown).
- The six injection-test cups are U7–U12 (U7–U9 contaminated 16.12, U10–U12 pending).
- Methods and workspaces are left empty where the brief does not name them.

## Files

| Path | What |
|---|---|
| `server.js` | HTTP server, auth, static files, API routes, photo upload, backup/export |
| `domain.js` | all lab rules: containers, events, state machine, lineage, labels, runs, alerts, settings |
| `db.js`, `migrations/` | SQLite open + migrations |
| `admin.js` | password, logout everywhere, seed, status, backup, restore, read-only SQL |
| `seed.js` | the 17.12.2026 starting state |
| `zip.js` | tiny zip writer/reader for backups and CSV export |
| `public/` | the app (no build step); `public/js/qr.js` is the QR encoder |
| `deploy/` | systemd units (app + nightly backup timer) and the Caddy block |
| `test.js` | `node test.js`: static checks, QR round-trip, migrations, end-to-end API run, backup → restore |
