# Spora

A private grow log for home mushroom growing: a **shelf** of items (plates,
cups, liquid cultures, grain jars, substrate bags…), each with its strain,
parent, generation, location, status, photos and an activity log; **strains**,
**inventory** (supplies, recipes that subtract from them, harvests),
**locations**, **analytics** and printed **QR labels**. Single user, on the
appnest VPS at `https://spora.appnest.online`.

**Version 2** follows the structure of MycoFile (`mycofile.app`): My Shelf,
Grow Planner, Strains, Inventory, Locations, Analytics, Settings. Only the
structure. The name, look and code are Spora's own, built on the appnest recipe
(`APPNEST_TOOLKIT.md`, with Klima as the template for a private app with a login).
Version 1 (sterilization runs, a container state machine, a label queue, a
quick-log row) was too complex and is in git history (`481ba0f`).

**Deliberate differences from the public appnest tools:**

- **It has a login** (one password, no accounts) and keeps years of history in SQLite.
- **It is not part of the public family.** No `.more-tools` cross-links, no Ko-fi.
- **Nothing is ever hard-deleted.** Items, strains, supplies… go to the trash
  and can always be restored (MycoFile keeps them 30 days; Spora keeps them
  forever). The activity log and stock moves are append-only; the database
  refuses `DELETE` everywhere.

## Running it

Needs **Node 22.13 or newer** (uses the built-in `node:sqlite`). No `npm install`.

```powershell
node admin.js passwd --ask      # set the password (min. 10 characters)
node admin.js seed              # optional: load what the handoff says you have (empty database only)
node server.js                  # http://127.0.0.1:3010
node test.js                    # static checks + full end-to-end run on a throwaway server
```

`node tools/make-icons.js` redraws the PNG icons. Deploying to the VPS (and
upgrading from v1) is step by step in `POSTAVLJANJE.md` (Croatian).

## How it works

```
phone ──HTTPS──► Caddy ─► server.js (node:http, 127.0.0.1:3010)
                              │  domain.js   items, activity, recipes/stock, analytics, settings
                              │  db.js       node:sqlite + versioned migrations/*.sql
                              ▼
                        data/spora.db  +  data/photos/YYYY/MM/*.jpg
```

- **Server:** zero dependencies (`node:http`, `node:sqlite`, `node:crypto`,
  `node:zlib`). JSON API under `/api`; every other path gets the app shell, so
  a label's QR link (`/c/G4`, or `/l/2` for a location) opens that page directly.
- **Client:** plain ES modules in `public/js`, no build step. DOM built with
  `textContent` only, no inline scripts or styles, strict CSP, no third-party
  anything. Croatian default, English toggle, dark mode. Bottom nav on a phone
  (Polica · Planer · Skeniraj · Zalihe · Više), a sidebar from 900 px up.
- **Items.** A code is the type's prefix plus the lowest number that no item
  outside the trash uses (C4, G4, S1…). An item in the trash keeps its code until
  a new item needs it; then it is stored as `G1~5` (id 5). Restored, it gets G1
  back if that is still free, otherwise the next free code (the log says
  `G1 → G7`). Outside the trash a code never changes: it is on the label. A child
  takes its parent's strain and location, with generation = parent + 1. Statuses: planned, empty, colonizing, colonized,
  fruiting, stored, watch (on the shelf) and used, gifted, contaminated, failed
  (finished; contaminated can carry a code: BAC, TRI, RHI, NEU, BLK, YST, ?).
  A location can set a status on arrival (the fridge → stored).
- **Source.** A child records how much of its parent (source) went into it
  (ml, g, pieces or % of a plate) and whether that used the source up (the
  source is then marked *used*). The source's page adds up what was taken from
  it. An empty or planned item has **Inokuliraj** (inoculate) in place of
  *Dijete*: pick the source and the amount; the status becomes colonizing and the
  start date becomes the inoculation day (the preparation day stays in the log).
- **Activity log.** Every item has an append-only log: created, note, photo,
  status, move, harvest (flush, fresh/dry grams), child, edit (which fields),
  trash, restore. Mistakes are corrected with a note or an edit, which is logged.
- **Recipes and stock.** A recipe lists ingredients, optionally linked to
  supplies. Making items with a recipe subtracts `amount × N` from tracked
  supplies, and every change is a row in `stock_move`. A supply can be "not
  tracked" (always have it) or warn below a level.
- **Tags** do what v1's sterilization runs, workspaces and methods did:
  `R05`, `SC`, `ST`, `test`… and Analytics groups by them.
- **Analytics** (period, strain, type, tag): active items, contamination rate of
  the items started in the period (planned excluded), average days to colonize
  (start date → first *colonized*), average and total harvest, and the same
  split by type, strain and tag. Every figure shows its `n`.
- **Labels:** pick items (unlabelled ones are preselected), pick the first free
  spot on a part-used A4 sheet, print, confirm → marked labelled. The text is
  always Croatian: `G4 · PO · P3 · ←G2` / `20.12.2026. · Zrno` (❄ when stored).
  Sheet size, margins and fonts are in Settings, with a numbered test sheet.
- **Photos** are resized in the browser (JPEG, which also strips EXIF/GPS) and
  sent with their thumbnail in one request. Stored on disk, never in the DB.
- **Offline:** the service worker serves the app shell, the last-seen API
  answers and photos, so pages you have opened can be read without signal.
  Writes need a connection and say so.

### Schema in one breath

`item_type` (prefix, names, icon, default colonization days, shown in planner),
`strain` (name, abbreviation, species, colonization days per type),
`location` (with arrival status), `vendor`, `supply`, `recipe` (ingredients as
JSON), `item` (with `source_amount` + `source_unit`), `activity`, `photo`, `stock_move`. Plumbing: `setting`, `auth`,
`session`, `schema_migrations` (with checksums). Views `v_item` and `v_harvest`.
`node admin.js sql "SELECT ..."` runs read-only queries.

## Decisions

| Question | Decision |
|---|---|
| How close to MycoFile | Its sections and flows (shelf, planner, strains with per-type colonization days, supplies/recipes/stock, locations with QR, analytics with n, labels, trash). Not its name, look or wording. |
| Sterilization runs | Dropped as a feature. The handoff's R01–R04 are tags plus the run details in each item's first log note. |
| Trash | Kept forever, not 30 days: nothing is ever deleted. A code in the trash is free for new items. |
| Strain photos, strain lineage, cloud sync, teams | Not built. One person, one server. |
| SQLite or Postgres | SQLite through `node:sqlite`: one file, `VACUUM INTO` snapshots, no extra service. |
| Where it runs | The Contabo VPS like the siblings: systemd + Caddy. |
| Stack | Zero-dependency Node + vanilla JS, because "the same rules apply for all". |
| Label sheets | Default A4 24 per sheet, 70 × 37 mm, presets for 70 × 36, 70 × 42.4 and 63.5 × 38.1. |
| UI language | Croatian by default, English one tap away. Labels on jars are always Croatian. |
| v1 data | Not migrated. v2 starts from a new database (re-seeded from the handoff). A v1 data folder makes the server stop with instructions instead of guessing. |

## Backup and restore

Everything lives in two paths: `data/spora.db` and `data/photos/`.

- **Automatic:** `deploy/spora-backup.timer` writes a consistent zip every
  night at 03:30 into `~/apps/spora/backups`, keeping the newest 30.
- **By hand:** `node admin.js backup [dir] [--keep=N]`, or *Postavke → Izvoz i
  sigurnosna kopija* in the app (downloads the same zip).
- **Restore** into a fresh or stopped instance:
  `node admin.js restore spora-backup-....zip` (empty data folder), or add
  `--force` to keep the current one aside as `data.before-restore-…`.
- **Export** (for spreadsheets, not for restoring): every table as JSON, or as
  a zip of CSV files (UTF-8 with BOM, comma-separated, decimal point).

## Seed data (check these)

`node admin.js seed` loads what the handoff (`mycelium-app-handoff.md`) says you
have on 17.12.2026: 3 strains (PO Fridrih 2L4707, PE, HE), 5 locations,
21 supplies (needles, filters, lids, jars, cups, the pressure cooker…),
5 recipes, and 21 items (11 still on the shelf) with their history replayed as
log entries. Where the handoff was vague:

- R01 is dated 24.11.2026 (the handoff says "late November").
- C3 is the same strain as C1/C2; L1 came from C2.
- U1–U6 were poured from the R03 agar.
- U1–U3 (HE): contamination type unknown, finished 12.12.
- C1 went into the fridge on 06.12 (no date in the handoff).
- The six injection-test cups are U7–U12: U7–U9 contaminated 16.12, U10–U12 still clean.
- Supplies whose amounts the handoff does not give are "not tracked". Switch
  tracking on and enter the amount when you count them.

## Files

| Path | What |
|---|---|
| `server.js` | HTTP server, auth, static files, API routes, photo upload, backup/export |
| `domain.js` | items, activity, codes, recipes and stock, analytics, trash, settings |
| `db.js`, `migrations/` | SQLite open + migrations (refuses a v1 database) |
| `admin.js` | password, logout everywhere, seed, status, backup, restore, read-only SQL |
| `seed.js` | the handoff's starting state |
| `zip.js` | tiny zip writer/reader for backups and CSV export |
| `public/` | the app (no build step): `shelf.js` (shelf, planner, new item, scan), `item.js` (item page), `catalog.js` (strains, locations, analytics), `inventory.js`, `labels.js`, `settings.js`; `qr.js` is the QR encoder |
| `deploy/` | systemd units (app + nightly backup timer) and the Caddy block |
| `test.js` | `node test.js`: static checks, QR round-trip, migrations, end-to-end API run, backup → restore |
