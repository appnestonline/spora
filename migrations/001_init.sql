-- =====================================================================
-- Spora - schema v1
--
-- Conventions
--   * Surrogate INTEGER PRIMARY KEY everywhere; human codes (C1, R04) are
--     UNIQUE columns, never keys.
--   * Dates the user thinks in are local calendar dates, TEXT 'YYYY-MM-DD'.
--     An optional local time sits next to them as TEXT 'HH:MM'.
--   * Machine timestamps (created_at, ...) are UTC ISO-8601 TEXT.
--   * Fixed enumerations the code branches on are CHECK constraints.
--     Lists the user may extend (locations, methods, ...) are lookup tables.
--   * Nothing is hard-deleted: DELETE is refused by triggers on every
--     history table. Mistakes are voided (deleted_at / voided_at).
--   * Every UPDATE of container, event, sterilization_run and
--     label_template leaves its before- and after-image in audit_log.
-- =====================================================================

-- ---------------------------------------------------------------- lookups

CREATE TABLE species (
  id                     INTEGER PRIMARY KEY,
  code                   TEXT    NOT NULL UNIQUE COLLATE NOCASE,   -- PO, PE, HE (printed on labels)
  latin_name             TEXT    NOT NULL,
  name_hr                TEXT,
  name_en                TEXT,
  substrate_mode         TEXT    NOT NULL CHECK (substrate_mode IN ('PASTEURIZED', 'STERILIZED')),
  colonization_temp_min  REAL,
  colonization_temp_max  REAL,
  fruiting_temp_min      REAL,
  fruiting_temp_max      REAL,
  fruiting_rh_min        REAL,
  fruiting_rh_max        REAL,
  grain_shake_pct        INTEGER CHECK (grain_shake_pct BETWEEN 0 AND 100),
  typical_flushes        INTEGER,
  notes                  TEXT,
  active                 INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- typical duration of each stage, per species: a range, not a single number
CREATE TABLE species_stage (
  species_id  INTEGER NOT NULL REFERENCES species (id),
  stage       TEXT    NOT NULL CHECK (stage IN (
                'AGAR_COLONIZED', 'LC_READY', 'GRAIN_COLONIZED', 'SUBSTRATE_COLONIZED',
                'PINS_AFTER_SLITS', 'HARVEST_AFTER_PINS', 'NEXT_FLUSH')),
  days_min    INTEGER NOT NULL,
  days_max    INTEGER NOT NULL,
  PRIMARY KEY (species_id, stage),
  CHECK (days_min <= days_max)
);

CREATE TABLE strain (
  id           INTEGER PRIMARY KEY,
  species_id   INTEGER NOT NULL REFERENCES species (id),
  name         TEXT    NOT NULL,                   -- "Fridrih 2L4707", "Black Pearl"
  origin       TEXT    NOT NULL CHECK (origin IN ('STORE_CLONE', 'PURCHASED_CULTURE', 'OWN_HARVEST', 'WILD')),
  acquired_at  TEXT,
  source_note  TEXT,
  active       INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (species_id, name)
);

CREATE TABLE vessel_type (
  id                 INTEGER PRIMARY KEY,
  name               TEXT    NOT NULL UNIQUE,      -- "720 ml glass jar"
  nominal_volume_ml  REAL,
  material           TEXT,                         -- GLASS, PP, PE, ...
  autoclavable       INTEGER NOT NULL DEFAULT 1 CHECK (autoclavable IN (0, 1)),
  code_prefix        TEXT,                         -- overrides the type prefix (cups are U)
  notes              TEXT,
  active             INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE lid_type (
  id            INTEGER PRIMARY KEY,
  name          TEXT    NOT NULL UNIQUE,
  has_port      INTEGER NOT NULL DEFAULT 0 CHECK (has_port IN (0, 1)),
  has_filter    INTEGER NOT NULL DEFAULT 0 CHECK (has_filter IN (0, 1)),
  autoclavable  INTEGER NOT NULL DEFAULT 1 CHECK (autoclavable IN (0, 1)),
  notes         TEXT,
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE location (
  code        TEXT    PRIMARY KEY,                 -- INC, FR, KIT, SGFC, TENT, OUT, BIN
  label_hr    TEXT    NOT NULL,
  label_en    TEXT    NOT NULL,
  is_fridge   INTEGER NOT NULL DEFAULT 0 CHECK (is_fridge IN (0, 1)),   -- entering it = STORED
  is_gone     INTEGER NOT NULL DEFAULT 0 CHECK (is_gone IN (0, 1)),     -- left the house / binned
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE workspace (
  code             TEXT    PRIMARY KEY,            -- SAB, OA_ROOM, OA_DESK, NONE
  label_hr         TEXT    NOT NULL,
  label_en         TEXT    NOT NULL,
  opens_container  INTEGER NOT NULL DEFAULT 1 CHECK (opens_container IN (0, 1)),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  active           INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE method (
  code        TEXT    PRIMARY KEY,                 -- NT, SC, ST, ...
  label_hr    TEXT    NOT NULL,
  label_en    TEXT    NOT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE contamination (
  code              TEXT    PRIMARY KEY,           -- OK, BAC, TRI, ...
  label_hr          TEXT    NOT NULL,
  label_en          TEXT    NOT NULL,
  description_hr    TEXT,
  description_en    TEXT,
  is_contamination  INTEGER NOT NULL DEFAULT 1 CHECK (is_contamination IN (0, 1)),   -- OK = 0
  sort_order        INTEGER NOT NULL DEFAULT 0,
  active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE TABLE action (
  code        TEXT    PRIMARY KEY,                 -- STER, XFER, CHECK, ...
  label_hr    TEXT    NOT NULL,
  label_en    TEXT    NOT NULL,
  counts_as_check INTEGER NOT NULL DEFAULT 1 CHECK (counts_as_check IN (0, 1)),   -- LABEL, BUY = 0
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

-- ---------------------------------------------------------------- recipes

CREATE TABLE recipe (
  id                             INTEGER PRIMARY KEY,
  name                           TEXT    NOT NULL UNIQUE,  -- "Agar 2 %"
  label_name                     TEXT,                     -- short text for labels: "AGAR 2 %"
  produces_type                  TEXT    CHECK (produces_type IN (
                                   'AGAR', 'LIQUID_CULTURE', 'GRAIN', 'SUBSTRATE', 'GIFT_JAR', 'WATER_STORAGE', 'OTHER')),
  sterilization_load             TEXT    CHECK (sterilization_load IN ('AGAR', 'BROTH', 'GRAIN', 'SUPP_SUBSTRATE', 'PASTEURIZED')),
  base_amount                    REAL    NOT NULL,         -- the ingredient the recipe scales by
  base_unit                      TEXT    NOT NULL,         -- 'ml', 'g'
  base_name                      TEXT    NOT NULL DEFAULT 'water',
  default_sterilization_minutes  INTEGER,
  notes                          TEXT,
  active                         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at                     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE recipe_ingredient (
  id               INTEGER PRIMARY KEY,
  recipe_id        INTEGER NOT NULL REFERENCES recipe (id),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  name             TEXT    NOT NULL,
  amount           REAL    NOT NULL,               -- at the recipe's base_amount
  unit             TEXT    NOT NULL,
  percent_of_base  REAL,                           -- kept so the recipe scales
  notes            TEXT
);
CREATE INDEX recipe_ingredient_by_recipe ON recipe_ingredient (recipe_id, sort_order);

-- ---------------------------------------------------------------- sterilization runs

CREATE TABLE sterilization_run (
  id                    INTEGER PRIMARY KEY,
  code                  TEXT    NOT NULL UNIQUE COLLATE NOCASE,   -- R01, R02, ...
  run_date              TEXT    NOT NULL,
  start_time            TEXT,
  minutes_at_pressure   REAL,
  temp_c                REAL    NOT NULL DEFAULT 117,
  water_litres          REAL,
  cooling               TEXT    DEFAULT 'natural',
  load_type             TEXT    CHECK (load_type IN ('AGAR', 'BROTH', 'GRAIN', 'SUPP_SUBSTRATE', 'PASTEURIZED')),
  control_container_id  INTEGER REFERENCES container (id),
  result                TEXT    NOT NULL DEFAULT 'PLANNED' CHECK (result IN ('PLANNED', 'PENDING', 'CLEAN', 'FAILED')),
  completed_at          TEXT,                       -- local date the cooker came off
  check_due             TEXT,                       -- local date of the clean check
  clean_until           TEXT,                       -- last date the contents were seen clean
  verdict_at            TEXT,
  notes                 TEXT,
  created_at            TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  deleted_at            TEXT
);

-- ---------------------------------------------------------------- containers

CREATE TABLE container (
  id                   INTEGER PRIMARY KEY,
  code                 TEXT    NOT NULL UNIQUE COLLATE NOCASE,   -- C1, G2, M1 ... (QR is bound to this)
  type                 TEXT    NOT NULL CHECK (type IN (
                         'AGAR', 'LIQUID_CULTURE', 'GRAIN', 'SUBSTRATE', 'GIFT_JAR', 'WATER_STORAGE', 'MEDIA', 'OTHER')),
  vessel_type_id       INTEGER REFERENCES vessel_type (id),
  lid_type_id          INTEGER REFERENCES lid_type (id),
  species_id           INTEGER REFERENCES species (id),
  strain_id            INTEGER REFERENCES strain (id),
  parent_container_id  INTEGER REFERENCES container (id),
  is_fresh_clone       INTEGER NOT NULL DEFAULT 0 CHECK (is_fresh_clone IN (0, 1)),
  clone_source_note    TEXT,
  passage              INTEGER CHECK (passage >= 0),
  passage_overridden   INTEGER NOT NULL DEFAULT 0 CHECK (passage_overridden IN (0, 1)),
  run_id               INTEGER REFERENCES sterilization_run (id),
  recipe_id            INTEGER REFERENCES recipe (id),
  recipe_base_amount   REAL,                       -- how much of the base this container got (scales the recipe)
  role                 TEXT    NOT NULL DEFAULT 'WORKING' CHECK (role IN (
                         'MASTER', 'WORKING', 'BACKUP', 'TEST', 'PRODUCTION', 'GIFT', 'CONTROL', 'EXPERIMENT')),
  state                TEXT    NOT NULL DEFAULT 'PLANNED' CHECK (state IN (
                         'PLANNED', 'PREPARED', 'STERILIZED', 'CHECK_PENDING', 'CLEAN', 'INOCULATED',
                         'COLONIZING', 'COLONIZED', 'FRUITING', 'HARVESTING', 'SPENT',
                         'CONTAMINATED', 'NO_GROWTH', 'STORED', 'USED_UP', 'GIFTED')),
  location_code        TEXT    NOT NULL DEFAULT 'INC' REFERENCES location (code),
  coverage_pct         INTEGER CHECK (coverage_pct BETWEEN 0 AND 100),
  watch                INTEGER NOT NULL DEFAULT 0 CHECK (watch IN (0, 1)),   -- the "⚠ prati" flag
  label_extra          TEXT,                       -- free text for the label ("1,2 kg bukva")
  notes                TEXT,
  prepared_at          TEXT,
  sterilized_at        TEXT,
  inoculated_at        TEXT,
  colonized_at         TEXT,
  fruiting_started_at  TEXT,
  stored_at            TEXT,                       -- last move into the fridge (the ❄ date)
  retired_at           TEXT,
  retired_reason       TEXT    CHECK (retired_reason IN ('USED_UP', 'CONTAMINATED', 'NO_GROWTH', 'GIFTED', 'DISCARDED')),
  created_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at           TEXT,
  deleted_at           TEXT,                       -- voided: created by mistake. The code stays taken.
  delete_reason        TEXT,
  CHECK (parent_container_id IS NULL OR parent_container_id <> id)
);
CREATE INDEX container_by_parent ON container (parent_container_id);
CREATE INDEX container_by_run    ON container (run_id);
CREATE INDEX container_by_state  ON container (state) WHERE retired_at IS NULL AND deleted_at IS NULL;

-- recipe actuals: what was really weighed, kept apart from the recipe
CREATE TABLE container_recipe_actual (
  id               INTEGER PRIMARY KEY,
  container_id     INTEGER NOT NULL REFERENCES container (id),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  ingredient_name  TEXT    NOT NULL,
  planned_amount   REAL,
  actual_amount    REAL,
  unit             TEXT,
  UNIQUE (container_id, ingredient_name)
);

-- which containers went through which run (container.run_id is the run its
-- contents came from; this is the cooker load, incl. re-sterilizations)
CREATE TABLE run_container (
  run_id        INTEGER NOT NULL REFERENCES sterilization_run (id),
  container_id  INTEGER NOT NULL REFERENCES container (id),
  PRIMARY KEY (run_id, container_id)
);

-- ---------------------------------------------------------------- events (append-only)

CREATE TABLE event (
  id                  INTEGER PRIMARY KEY,
  occurred_date       TEXT    NOT NULL,            -- local date
  occurred_time       TEXT,                        -- local HH:MM, optional
  action_code         TEXT    NOT NULL REFERENCES action (code),
  observation         TEXT,
  contamination_code  TEXT    REFERENCES contamination (code),
  coverage_pct        INTEGER CHECK (coverage_pct BETWEEN 0 AND 100),
  workspace_code      TEXT    REFERENCES workspace (code),
  method_code         TEXT    REFERENCES method (code),
  amount              TEXT,                        -- transfer amount, free text: "2 ml", "¼ ploče"
  run_id              INTEGER REFERENCES sterilization_run (id),
  source              TEXT    NOT NULL DEFAULT 'APP' CHECK (source IN ('APP', 'QUICK', 'SEED', 'IMPORT', 'RULE')),
  corrects_event_id   INTEGER REFERENCES event (id),
  voided_at           TEXT,
  void_reason         TEXT,
  created_at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX event_by_date ON event (occurred_date, occurred_time);

-- an event touches one or more containers; a transfer has a SOURCE and TARGETs.
-- state/location before and after = what this event did to that container.
CREATE TABLE event_container (
  event_id         INTEGER NOT NULL REFERENCES event (id),
  container_id     INTEGER NOT NULL REFERENCES container (id),
  role             TEXT    NOT NULL DEFAULT 'SUBJECT' CHECK (role IN ('SUBJECT', 'SOURCE', 'TARGET')),
  state_before     TEXT,
  state_after      TEXT,
  location_before  TEXT,
  location_after   TEXT,
  PRIMARY KEY (event_id, container_id)
);
CREATE INDEX event_container_by_container ON event_container (container_id, event_id);

-- ---------------------------------------------------------------- photos

CREATE TABLE photo (
  id            INTEGER PRIMARY KEY,
  uid           TEXT    NOT NULL UNIQUE,           -- random; the file name on disk
  file_path     TEXT    NOT NULL,                  -- relative to DATA_DIR
  thumb_path    TEXT    NOT NULL,
  taken_date    TEXT    NOT NULL,
  taken_time    TEXT,
  container_id  INTEGER REFERENCES container (id),
  event_id      INTEGER REFERENCES event (id),
  caption       TEXT,
  width         INTEGER,
  height        INTEGER,
  bytes         INTEGER,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  voided_at     TEXT
);
CREATE INDEX photo_by_container ON photo (container_id, taken_date);
CREATE INDEX photo_by_event     ON photo (event_id);

-- ---------------------------------------------------------------- tasks

CREATE TABLE task (
  id                INTEGER PRIMARY KEY,
  title             TEXT    NOT NULL,
  detail            TEXT,
  due_from          TEXT    NOT NULL,              -- a window, not a single date
  due_until         TEXT    NOT NULL,
  priority          TEXT    NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('HIGH', 'NORMAL', 'LOW')),
  status            TEXT    NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'DONE', 'SKIPPED', 'MOVED')),
  run_id            INTEGER REFERENCES sterilization_run (id),
  source            TEXT    NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'RULE')),
  rule_code         TEXT,                          -- RUN_CHECK, ...
  moved_to_task_id  INTEGER REFERENCES task (id),
  done_at           TEXT,
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  CHECK (due_from <= due_until)
);
CREATE INDEX task_open ON task (due_from) WHERE status = 'PLANNED';

CREATE TABLE task_container (
  task_id       INTEGER NOT NULL REFERENCES task (id),
  container_id  INTEGER NOT NULL REFERENCES container (id),
  PRIMARY KEY (task_id, container_id)
);

-- ---------------------------------------------------------------- harvests (UI in phase 2)

CREATE TABLE harvest (
  id              INTEGER PRIMARY KEY,
  container_id    INTEGER NOT NULL REFERENCES container (id),
  flush_number    INTEGER NOT NULL CHECK (flush_number >= 1),
  harvested_date  TEXT    NOT NULL,
  fresh_weight_g  REAL    CHECK (fresh_weight_g >= 0),
  notes           TEXT,
  event_id        INTEGER REFERENCES event (id),
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  voided_at       TEXT
);

-- ---------------------------------------------------------------- labels

CREATE TABLE label_template (
  id          INTEGER PRIMARY KEY,
  kind        TEXT    NOT NULL UNIQUE CHECK (kind IN (
                'MEDIA', 'CLONE', 'TRANSFER', 'GRAIN', 'SUBSTRATE', 'WATER', 'CONTROL', 'DEFAULT')),
  line1       TEXT    NOT NULL,
  line2       TEXT,
  line3       TEXT,
  updated_at  TEXT
);

-- what each physical label said, forever
CREATE TABLE label_print (
  id              INTEGER PRIMARY KEY,
  container_id    INTEGER NOT NULL REFERENCES container (id),
  printed_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  template_id     INTEGER REFERENCES label_template (id),
  rendered_text   TEXT    NOT NULL,                -- lines joined by LF, without the QR
  qr_payload      TEXT    NOT NULL,
  label_version   INTEGER NOT NULL,
  sheet_position  INTEGER,
  batch_id        TEXT,
  marked_only     INTEGER NOT NULL DEFAULT 0 CHECK (marked_only IN (0, 1)),   -- "mark printed" without printing
  UNIQUE (container_id, label_version)
);
CREATE INDEX label_print_by_container ON label_print (container_id, label_version);

-- ---------------------------------------------------------------- settings, audit, auth

-- only overrides live here; defaults are in domain.js (DEFAULT_SETTINGS)
CREATE TABLE setting (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,                       -- JSON
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  at          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  table_name  TEXT    NOT NULL,
  row_id      INTEGER NOT NULL,
  op          TEXT    NOT NULL CHECK (op IN ('U')),
  old_row     TEXT,                                -- JSON before-image
  new_row     TEXT                                 -- JSON after-image
);
CREATE INDEX audit_by_row ON audit_log (table_name, row_id);

-- single user: one password, sessions by token hash
CREATE TABLE auth (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  password_hash  TEXT NOT NULL,
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE session (
  token_hash  TEXT    PRIMARY KEY,                 -- sha256 of the cookie value
  created_ms  INTEGER NOT NULL,
  seen_ms     INTEGER NOT NULL,
  user_agent  TEXT
);

-- ---------------------------------------------------------------- history is never deleted

CREATE TRIGGER container_no_delete      BEFORE DELETE ON container         BEGIN SELECT RAISE(ABORT, 'container rows are never deleted - set deleted_at'); END;
CREATE TRIGGER event_no_delete          BEFORE DELETE ON event             BEGIN SELECT RAISE(ABORT, 'events are append-only - set voided_at'); END;
CREATE TRIGGER event_container_no_del   BEFORE DELETE ON event_container   BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER run_no_delete            BEFORE DELETE ON sterilization_run BEGIN SELECT RAISE(ABORT, 'runs are never deleted - set deleted_at'); END;
CREATE TRIGGER run_container_no_delete  BEFORE DELETE ON run_container     BEGIN SELECT RAISE(ABORT, 'run loads are never deleted'); END;
CREATE TRIGGER label_print_no_delete    BEFORE DELETE ON label_print       BEGIN SELECT RAISE(ABORT, 'label history is never deleted'); END;
CREATE TRIGGER photo_no_delete          BEFORE DELETE ON photo             BEGIN SELECT RAISE(ABORT, 'photos are never deleted - set voided_at'); END;
CREATE TRIGGER task_no_delete           BEFORE DELETE ON task              BEGIN SELECT RAISE(ABORT, 'tasks are never deleted'); END;
CREATE TRIGGER harvest_no_delete        BEFORE DELETE ON harvest           BEGIN SELECT RAISE(ABORT, 'harvests are never deleted - set voided_at'); END;
CREATE TRIGGER audit_no_delete          BEFORE DELETE ON audit_log         BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_no_update          BEFORE UPDATE ON audit_log         BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER label_print_no_update    BEFORE UPDATE ON label_print       BEGIN SELECT RAISE(ABORT, 'label history is immutable'); END;
CREATE TRIGGER event_container_no_upd   BEFORE UPDATE ON event_container   BEGIN SELECT RAISE(ABORT, 'event links are immutable'); END;

CREATE TRIGGER event_identity_immutable BEFORE UPDATE OF id, created_at ON event
BEGIN SELECT RAISE(ABORT, 'event id and created_at are immutable'); END;

-- the QR is bound to the code: once a label carries it, it can never change
CREATE TRIGGER container_code_locked BEFORE UPDATE OF code ON container
WHEN OLD.code <> NEW.code AND EXISTS (SELECT 1 FROM label_print WHERE container_id = OLD.id)
BEGIN SELECT RAISE(ABORT, 'container code is on a printed label and can no longer change'); END;

-- ---------------------------------------------------------------- audit trail

CREATE TRIGGER container_audit AFTER UPDATE ON container
BEGIN
  INSERT INTO audit_log (table_name, row_id, op, old_row, new_row) VALUES ('container', OLD.id, 'U',
    json_object('code', OLD.code, 'type', OLD.type, 'vessel_type_id', OLD.vessel_type_id, 'lid_type_id', OLD.lid_type_id,
      'species_id', OLD.species_id, 'strain_id', OLD.strain_id, 'parent_container_id', OLD.parent_container_id,
      'is_fresh_clone', OLD.is_fresh_clone, 'clone_source_note', OLD.clone_source_note, 'passage', OLD.passage,
      'passage_overridden', OLD.passage_overridden, 'run_id', OLD.run_id, 'recipe_id', OLD.recipe_id,
      'recipe_base_amount', OLD.recipe_base_amount, 'role', OLD.role, 'state', OLD.state,
      'location_code', OLD.location_code, 'coverage_pct', OLD.coverage_pct, 'watch', OLD.watch,
      'label_extra', OLD.label_extra, 'notes', OLD.notes, 'prepared_at', OLD.prepared_at,
      'sterilized_at', OLD.sterilized_at, 'inoculated_at', OLD.inoculated_at, 'colonized_at', OLD.colonized_at,
      'fruiting_started_at', OLD.fruiting_started_at, 'stored_at', OLD.stored_at, 'retired_at', OLD.retired_at,
      'retired_reason', OLD.retired_reason, 'deleted_at', OLD.deleted_at, 'delete_reason', OLD.delete_reason),
    json_object('code', NEW.code, 'type', NEW.type, 'vessel_type_id', NEW.vessel_type_id, 'lid_type_id', NEW.lid_type_id,
      'species_id', NEW.species_id, 'strain_id', NEW.strain_id, 'parent_container_id', NEW.parent_container_id,
      'is_fresh_clone', NEW.is_fresh_clone, 'clone_source_note', NEW.clone_source_note, 'passage', NEW.passage,
      'passage_overridden', NEW.passage_overridden, 'run_id', NEW.run_id, 'recipe_id', NEW.recipe_id,
      'recipe_base_amount', NEW.recipe_base_amount, 'role', NEW.role, 'state', NEW.state,
      'location_code', NEW.location_code, 'coverage_pct', NEW.coverage_pct, 'watch', NEW.watch,
      'label_extra', NEW.label_extra, 'notes', NEW.notes, 'prepared_at', NEW.prepared_at,
      'sterilized_at', NEW.sterilized_at, 'inoculated_at', NEW.inoculated_at, 'colonized_at', NEW.colonized_at,
      'fruiting_started_at', NEW.fruiting_started_at, 'stored_at', NEW.stored_at, 'retired_at', NEW.retired_at,
      'retired_reason', NEW.retired_reason, 'deleted_at', NEW.deleted_at, 'delete_reason', NEW.delete_reason));
END;

CREATE TRIGGER event_audit AFTER UPDATE ON event
BEGIN
  INSERT INTO audit_log (table_name, row_id, op, old_row, new_row) VALUES ('event', OLD.id, 'U',
    json_object('occurred_date', OLD.occurred_date, 'occurred_time', OLD.occurred_time, 'action_code', OLD.action_code,
      'observation', OLD.observation, 'contamination_code', OLD.contamination_code, 'coverage_pct', OLD.coverage_pct,
      'workspace_code', OLD.workspace_code, 'method_code', OLD.method_code, 'amount', OLD.amount, 'run_id', OLD.run_id,
      'voided_at', OLD.voided_at, 'void_reason', OLD.void_reason),
    json_object('occurred_date', NEW.occurred_date, 'occurred_time', NEW.occurred_time, 'action_code', NEW.action_code,
      'observation', NEW.observation, 'contamination_code', NEW.contamination_code, 'coverage_pct', NEW.coverage_pct,
      'workspace_code', NEW.workspace_code, 'method_code', NEW.method_code, 'amount', NEW.amount, 'run_id', NEW.run_id,
      'voided_at', NEW.voided_at, 'void_reason', NEW.void_reason));
END;

CREATE TRIGGER run_audit AFTER UPDATE ON sterilization_run
BEGIN
  INSERT INTO audit_log (table_name, row_id, op, old_row, new_row) VALUES ('sterilization_run', OLD.id, 'U',
    json_object('code', OLD.code, 'run_date', OLD.run_date, 'start_time', OLD.start_time,
      'minutes_at_pressure', OLD.minutes_at_pressure, 'temp_c', OLD.temp_c, 'water_litres', OLD.water_litres,
      'cooling', OLD.cooling, 'load_type', OLD.load_type, 'control_container_id', OLD.control_container_id,
      'result', OLD.result, 'completed_at', OLD.completed_at, 'check_due', OLD.check_due,
      'clean_until', OLD.clean_until, 'verdict_at', OLD.verdict_at, 'notes', OLD.notes, 'deleted_at', OLD.deleted_at),
    json_object('code', NEW.code, 'run_date', NEW.run_date, 'start_time', NEW.start_time,
      'minutes_at_pressure', NEW.minutes_at_pressure, 'temp_c', NEW.temp_c, 'water_litres', NEW.water_litres,
      'cooling', NEW.cooling, 'load_type', NEW.load_type, 'control_container_id', NEW.control_container_id,
      'result', NEW.result, 'completed_at', NEW.completed_at, 'check_due', NEW.check_due,
      'clean_until', NEW.clean_until, 'verdict_at', NEW.verdict_at, 'notes', NEW.notes, 'deleted_at', NEW.deleted_at));
END;

CREATE TRIGGER label_template_audit AFTER UPDATE ON label_template
BEGIN
  INSERT INTO audit_log (table_name, row_id, op, old_row, new_row) VALUES ('label_template', OLD.id, 'U',
    json_object('kind', OLD.kind, 'line1', OLD.line1, 'line2', OLD.line2, 'line3', OLD.line3),
    json_object('kind', NEW.kind, 'line1', NEW.line1, 'line2', NEW.line2, 'line3', NEW.line3));
END;

-- ---------------------------------------------------------------- views (for you, and for the app)

-- last time anything was looked at / done to each container (labels and purchases don't count)
CREATE VIEW v_container_last_check AS
SELECT ec.container_id,
       MAX(e.occurred_date || ' ' || COALESCE(e.occurred_time, '00:00')) AS last_check_at,
       MAX(e.occurred_date) AS last_check_date
FROM event_container ec
JOIN event  e ON e.id = ec.event_id
JOIN action a ON a.code = e.action_code
WHERE e.voided_at IS NULL AND a.counts_as_check = 1
GROUP BY ec.container_id;

-- runs with the 121 °C equivalent: minutes x 10^((T - 121) / z). An UPPER bound -
-- dense or large loads spend part of the time heating through.
CREATE VIEW v_sterilization_run AS
SELECT r.*,
       ROUND(r.minutes_at_pressure * pow(10, (r.temp_c - 121.0) /
             COALESCE((SELECT CAST(value AS REAL) FROM setting WHERE key = 'sterZ'), 10.0)), 1) AS equivalent_minutes_121c,
       (SELECT COUNT(*) FROM run_container rc WHERE rc.run_id = r.id) AS container_count
FROM sterilization_run r
WHERE r.deleted_at IS NULL;

CREATE VIEW v_container AS
SELECT c.*,
       s.code            AS species_code,
       st.name           AS strain_name,
       p.code            AS parent_code,
       r.code            AS run_code,
       v.name            AS vessel_name,
       v.material        AS vessel_material,
       l.name            AS lid_name,
       rc.name           AS recipe_name,
       rc.label_name     AS recipe_label,
       lc.last_check_at,
       lc.last_check_date,
       (SELECT MAX(lp.label_version) FROM label_print lp WHERE lp.container_id = c.id) AS label_version,
       (SELECT COUNT(*) FROM container ch WHERE ch.parent_container_id = c.id AND ch.deleted_at IS NULL) AS child_count
FROM container c
LEFT JOIN species     s  ON s.id  = c.species_id
LEFT JOIN strain      st ON st.id = c.strain_id
LEFT JOIN container   p  ON p.id  = c.parent_container_id
LEFT JOIN sterilization_run r ON r.id = c.run_id
LEFT JOIN vessel_type v  ON v.id  = c.vessel_type_id
LEFT JOIN lid_type    l  ON l.id  = c.lid_type_id
LEFT JOIN recipe      rc ON rc.id = c.recipe_id
LEFT JOIN v_container_last_check lc ON lc.container_id = c.id
WHERE c.deleted_at IS NULL;

-- drift check: the container's state must equal what its latest state-changing event left it in
CREATE VIEW v_state_drift AS
SELECT c.code, c.state AS container_state, x.state_after AS last_event_state, x.event_id
FROM container c
JOIN (
  SELECT ec.container_id, ec.state_after, ec.event_id,
         ROW_NUMBER() OVER (PARTITION BY ec.container_id ORDER BY e.id DESC) AS rn   -- app applies events in entry order
  FROM event_container ec JOIN event e ON e.id = ec.event_id
  WHERE e.voided_at IS NULL AND ec.state_after IS NOT NULL
) x ON x.container_id = c.id AND x.rn = 1
WHERE c.deleted_at IS NULL AND c.state <> x.state_after;
