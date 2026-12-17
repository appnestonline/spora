-- Spora v2 schema. One table per thing you see in the app:
--
--   item_type   Klon, Agar, Čašica, Tekuća kultura, Zrno, Supstrat ... (the letter in front of the code)
--   strain      what is growing: name, label abbreviation, species, tags
--   location    where things stand: incubation, fridge, fruiting chamber ...
--   item        every physical thing on the shelf: a plate, a jar, a bag. Code = type prefix + number (G4).
--   activity    the item's log: created, note, status, move, harvest, child, edit. Append-only.
--   photo       files on disk, attached to an activity
--   vendor, supply, stock_move, recipe     the Inventory tab
--
-- Nothing is ever hard-deleted: rows go to the trash (deleted_at) and come back from it.
-- Dates are local calendar dates 'YYYY-MM-DD' (TZ=Europe/Zagreb on the server), times 'HH:MM'.

CREATE TABLE auth (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  password_hash  TEXT NOT NULL,
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE session (
  token_hash  TEXT PRIMARY KEY,           -- sha256 of the cookie value; the token itself is never stored
  created_ms  INTEGER NOT NULL,
  seen_ms     INTEGER NOT NULL,
  user_agent  TEXT
);

CREATE TABLE setting (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,              -- JSON
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

/* ------------------------------------------------------------------ reference data */

CREATE TABLE item_type (
  id             INTEGER PRIMARY KEY,
  prefix         TEXT NOT NULL UNIQUE CHECK (prefix GLOB '[A-Z]*' AND length(prefix) <= 3),
  name_hr        TEXT NOT NULL,
  name_en        TEXT NOT NULL,
  icon           TEXT NOT NULL DEFAULT 'jar',
  colonize_days  INTEGER CHECK (colonize_days IS NULL OR colonize_days BETWEEN 1 AND 365),  -- default estimate
  in_planner     INTEGER NOT NULL DEFAULT 1 CHECK (in_planner IN (0, 1)),
  sort           INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at     TEXT
);

CREATE TABLE strain (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL,
  abbr           TEXT NOT NULL,           -- on labels: PO
  species        TEXT,                    -- Pleurotus ostreatus
  description    TEXT,
  tags           TEXT,                    -- comma separated
  colonize_days  TEXT,                    -- JSON {"<item_type.id>": days}, overrides item_type.colonize_days
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at     TEXT
);

CREATE TABLE location (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL,
  code            TEXT UNIQUE,            -- short, optional: INC, FR
  description     TEXT,
  arrival_status  TEXT,                   -- an item moved here gets this status (fridge -> stored); NULL = keep
  sort            INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at      TEXT
);

/* ------------------------------------------------------------------ inventory */

CREATE TABLE vendor (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  url         TEXT,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at  TEXT
);

CREATE TABLE supply (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL,
  unit           TEXT NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'kom')),
  unlimited      INTEGER NOT NULL DEFAULT 0 CHECK (unlimited IN (0, 1)),   -- 1 = quantity not tracked
  quantity       REAL NOT NULL DEFAULT 0,                                  -- kept in step with stock_move
  low_level      REAL,
  low_warn       INTEGER NOT NULL DEFAULT 0 CHECK (low_warn IN (0, 1)),
  location_id    INTEGER REFERENCES location (id),
  vendor_id      INTEGER REFERENCES vendor (id),
  reorder_url    TEXT,
  cost_per_unit  REAL,
  tags           TEXT,
  notes          TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at     TEXT
);

CREATE TABLE recipe (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  type_id       INTEGER REFERENCES item_type (id),   -- offered first when making this kind of item
  yields        TEXT,                                -- "250 ml, ~3 staklenke"
  ingredients   TEXT NOT NULL DEFAULT '[]',          -- JSON [{"supply_id": 3, "name": "agar-agar", "amount": 5, "unit": "g"}]
  instructions  TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at    TEXT
);

/* ------------------------------------------------------------------ the shelf */

CREATE TABLE item (
  id            INTEGER PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE COLLATE NOCASE,  -- printed in the QR: /c/G4. Never changes, never reused.
  type_id       INTEGER NOT NULL REFERENCES item_type (id),
  strain_id     INTEGER REFERENCES strain (id),       -- NULL for empty media
  parent_id     INTEGER REFERENCES item (id),
  generation    INTEGER CHECK (generation IS NULL OR generation BETWEEN 0 AND 99),  -- P1 = clone; child = parent + 1
  status        TEXT NOT NULL CHECK (status IN ('planned', 'empty', 'colonizing', 'colonized', 'fruiting', 'stored', 'watch',
                                                'used', 'gifted', 'contaminated', 'failed')),
  contam        TEXT CHECK (contam IS NULL OR contam IN ('BAC', 'TRI', 'RHI', 'NEU', 'BLK', 'YST', 'UNKNOWN')),
  location_id   INTEGER REFERENCES location (id),
  recipe_id     INTEGER REFERENCES recipe (id),
  started_on    TEXT NOT NULL,           -- inoculated / made
  colonized_on  TEXT,                    -- first time it was marked colonized
  finished_on   TEXT,                    -- used up, gifted, contaminated, failed
  description   TEXT,
  tags          TEXT,                    -- comma separated: master, ST, R02 ...
  labelled_at   TEXT,                    -- last time its label was marked as printed
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at    TEXT,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX item_parent ON item (parent_id);
CREATE INDEX item_strain ON item (strain_id);
CREATE INDEX item_location ON item (location_id);

CREATE TABLE activity (
  id               INTEGER PRIMARY KEY,
  item_id          INTEGER NOT NULL REFERENCES item (id),
  day              TEXT NOT NULL,
  time             TEXT,
  kind             TEXT NOT NULL CHECK (kind IN ('created', 'note', 'photo', 'status', 'move', 'harvest', 'child', 'edit', 'trash', 'restore')),
  status_from      TEXT,
  status_to        TEXT,
  contam           TEXT,
  location_from    INTEGER REFERENCES location (id),
  location_to      INTEGER REFERENCES location (id),
  related_item_id  INTEGER REFERENCES item (id),   -- created: the parent; child: the new item
  flush            INTEGER,                        -- harvest
  weight_g         REAL,                           -- harvest, fresh
  dry_g            REAL,                           -- harvest, dry
  text             TEXT,                           -- note; for 'edit' the names of the changed fields
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX activity_item ON activity (item_id, day, id);

CREATE TABLE photo (
  id           INTEGER PRIMARY KEY,
  uid          TEXT NOT NULL UNIQUE,     -- file name and URL: /photos/<uid>.jpg
  item_id      INTEGER NOT NULL REFERENCES item (id),
  activity_id  INTEGER NOT NULL REFERENCES activity (id),
  file_path    TEXT NOT NULL,            -- relative to DATA_DIR
  thumb_path   TEXT NOT NULL,
  width        INTEGER,
  height       INTEGER,
  bytes        INTEGER,
  day          TEXT NOT NULL,
  time         TEXT,
  caption      TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  hidden_at    TEXT                      -- hidden from the item page; the file stays
);
CREATE INDEX photo_item ON photo (item_id);

CREATE TABLE stock_move (
  id              INTEGER PRIMARY KEY,
  supply_id       INTEGER NOT NULL REFERENCES supply (id),
  day             TEXT NOT NULL,
  delta           REAL NOT NULL,
  quantity_after  REAL NOT NULL,
  reason          TEXT NOT NULL CHECK (reason IN ('start', 'adjust', 'recipe')),
  item_id         INTEGER REFERENCES item (id),  -- recipe: the first item made
  note            TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX stock_move_supply ON stock_move (supply_id, id);

/* ------------------------------------------------------------------ views */

-- the shelf row: item + names of what it points at + when something last happened to it
CREATE VIEW v_item AS
SELECT i.*,
       t.prefix   AS type_prefix,
       t.name_hr  AS type_name_hr,
       t.name_en  AS type_name_en,
       t.icon     AS type_icon,
       COALESCE(json_extract(s.colonize_days, '$."' || i.type_id || '"'), t.colonize_days) AS colonize_days,
       s.name     AS strain_name,
       s.abbr     AS strain_abbr,
       s.species  AS strain_species,
       l.name     AS location_name,
       p.code     AS parent_code,
       (SELECT MAX(a.day || 'T' || COALESCE(a.time, '00:00')) FROM activity a WHERE a.item_id = i.id) AS last_activity,
       (SELECT COUNT(*) FROM photo ph WHERE ph.item_id = i.id AND ph.hidden_at IS NULL) AS photo_count
  FROM item i
  JOIN item_type t ON t.id = i.type_id
  LEFT JOIN strain s ON s.id = i.strain_id
  LEFT JOIN location l ON l.id = i.location_id
  LEFT JOIN item p ON p.id = i.parent_id;

-- every harvest, for the Inventory "Berba" tab and the averages
CREATE VIEW v_harvest AS
SELECT a.id, a.day, a.time, a.flush, a.weight_g, a.dry_g, a.text,
       i.id AS item_id, i.code, i.strain_id, s.name AS strain_name, s.abbr AS strain_abbr
  FROM activity a
  JOIN item i ON i.id = a.item_id
  LEFT JOIN strain s ON s.id = i.strain_id
 WHERE a.kind = 'harvest' AND i.deleted_at IS NULL;

/* ------------------------------------------------------------------ history is never lost */

CREATE TRIGGER activity_no_update BEFORE UPDATE ON activity
BEGIN SELECT RAISE(ABORT, 'activity is append-only: add a note instead'); END;
CREATE TRIGGER activity_no_delete BEFORE DELETE ON activity
BEGIN SELECT RAISE(ABORT, 'activity is append-only'); END;
CREATE TRIGGER stock_move_no_update BEFORE UPDATE ON stock_move
BEGIN SELECT RAISE(ABORT, 'stock_move is append-only'); END;
CREATE TRIGGER stock_move_no_delete BEFORE DELETE ON stock_move
BEGIN SELECT RAISE(ABORT, 'stock_move is append-only'); END;
CREATE TRIGGER item_no_delete BEFORE DELETE ON item
BEGIN SELECT RAISE(ABORT, 'items are never deleted: move them to the trash'); END;
CREATE TRIGGER item_code_immutable BEFORE UPDATE OF code ON item WHEN NEW.code <> OLD.code
BEGIN SELECT RAISE(ABORT, 'an item code never changes (it is printed in the QR)'); END;
CREATE TRIGGER photo_no_delete BEFORE DELETE ON photo
BEGIN SELECT RAISE(ABORT, 'photos are never deleted: hide them instead'); END;
CREATE TRIGGER strain_no_delete BEFORE DELETE ON strain
BEGIN SELECT RAISE(ABORT, 'strains are never deleted: move them to the trash'); END;
CREATE TRIGGER location_no_delete BEFORE DELETE ON location
BEGIN SELECT RAISE(ABORT, 'locations are never deleted: move them to the trash'); END;
CREATE TRIGGER supply_no_delete BEFORE DELETE ON supply
BEGIN SELECT RAISE(ABORT, 'supplies are never deleted: move them to the trash'); END;
CREATE TRIGGER recipe_no_delete BEFORE DELETE ON recipe
BEGIN SELECT RAISE(ABORT, 'recipes are never deleted: move them to the trash'); END;
CREATE TRIGGER vendor_no_delete BEFORE DELETE ON vendor
BEGIN SELECT RAISE(ABORT, 'vendors are never deleted: move them to the trash'); END;
CREATE TRIGGER item_type_no_delete BEFORE DELETE ON item_type
BEGIN SELECT RAISE(ABORT, 'item types are never deleted: move them to the trash'); END;

/* ------------------------------------------------------------------ starting item types (editable in Settings) */

INSERT INTO item_type (prefix, name_hr, name_en, icon, colonize_days, in_planner, sort) VALUES
  ('C', 'Klon (agar)',      'Clone (agar)',     'clone',  14,   1, 10),
  ('A', 'Agar',             'Agar',             'plate',  14,   1, 20),
  ('U', 'Čašica (agar)',    'Cup (agar)',       'cup',    14,   1, 30),
  ('L', 'Tekuća kultura',   'Liquid culture',   'flask',  14,   1, 40),
  ('G', 'Zrno',             'Grain spawn',      'jar',    21,   1, 50),
  ('S', 'Supstrat',         'Substrate',        'bag',    21,   1, 60),
  ('J', 'Poklon staklenka', 'Gift jar',         'gift',   21,   1, 70),
  ('W', 'Vodena pohrana',   'Water storage',    'vial',   NULL, 1, 80),
  ('M', 'Podloga (prazna)', 'Media (empty)',    'media',  NULL, 1, 90);
