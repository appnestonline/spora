-- =====================================================================
-- Spora - reference data: code lists and default label templates.
-- Everything here is editable later (Settings); this is only the start.
-- =====================================================================

INSERT INTO action (code, label_hr, label_en, counts_as_check, sort_order) VALUES
  ('CHECK',   'Pregled',              'Check',               1,  10),
  ('PHOTO',   'Fotografija',          'Photo',               1,  20),
  ('SHAKE',   'Protresanje',          'Shake',               1,  30),
  ('XFER',    'Prijenos',             'Transfer',            1,  40),
  ('CLONE',   'Kloniranje',           'Clone from tissue',   1,  50),
  ('INOC',    'Inokulacija supstrata','Inoculate substrate', 1,  60),
  ('STER',    'Sterilizacija',        'Sterilize',           1,  70),
  ('PREP',    'Priprema',             'Prepare',             1,  80),
  ('TEST',    'Test',                 'Test',                1,  90),
  ('WASH',    'Ispiranje',            'Rinse / wash',        1, 100),
  ('FRIDGE',  'Hladnjak',             'Fridge',              1, 110),
  ('FRUIT',   'Plodonošenje',         'To fruiting',         1, 120),
  ('HARVEST', 'Berba',                'Harvest',             1, 130),
  ('GIFT',    'Poklon',               'Gift',                1, 140),
  ('DISCARD', 'Odbačeno',             'Discard',             1, 150),
  ('NOTE',    'Bilješka',             'Note',                1, 160),
  ('BUY',     'Kupnja',               'Purchase',            0, 170),
  ('LABEL',   'Naljepnica',           'Label printed',       0, 180);

INSERT INTO method (code, label_hr, label_en, sort_order) VALUES
  ('NT',  'Rez vrhom igle',          'Needle-tip cut',       10),
  ('SC',  'Skalpel',                 'Scalpel',              20),
  ('ST',  'Vrh šprice (core)',       'Syringe-tip core',     30),
  ('BX',  'Biopsija iglom',          'Needle biopsy',        40),
  ('FZ',  'Paperje s drške',         'Stem fuzz',            50),
  ('AP',  'Komadići agara',          'Agar pieces',          60),
  ('LD',  'Kapi tekuće kulture',     'Liquid culture drops', 70),
  ('RI',  'Isprani inokulum',        'Rinse inoculant',      80),
  ('G2G', 'Zrno na zrno',            'Grain to grain',       90),
  ('SP',  'Micelij na supstrat',     'Spawn to substrate',  100),
  ('CB',  'Juha u čaši',             'Cup broth',           110);

INSERT INTO contamination (code, label_hr, label_en, description_hr, description_en, is_contamination, sort_order) VALUES
  ('OK',      'Čisto',            'Clean',          NULL, NULL, 0, 10),
  ('BAC',     'Bakterije',        'Bacteria',       'mokro, sjajno, sluzavo, mliječno, uljni sjaj, kiselo', 'wet, shiny, slimy, milky, oily sheen, sour', 1, 20),
  ('TRI',     'Trichoderma',      'Trichoderma',    'zelena', 'green', 1, 30),
  ('RHI',     'Rhizopus/Mucor',   'Rhizopus/Mucor', 'brzo sivo paperje', 'fast grey fluff', 1, 40),
  ('NEU',     'Neurospora',       'Neurospora',     'ružičasta / narančasta', 'pink / orange', 1, 50),
  ('BLK',     'Crna / obojena plijesan', 'Black / coloured mould', NULL, NULL, 1, 60),
  ('YST',     'Kvasac',           'Yeast',          'pjena, mjehurići, miris alkohola', 'foam, bubbles, alcohol smell', 1, 70),
  ('UNKNOWN', 'Nepoznato',        'Unsure',         NULL, NULL, 1, 80);

INSERT INTO location (code, label_hr, label_en, is_fridge, is_gone, sort_order) VALUES
  ('INC',  'Inkubacija',     'Incubation',      0, 0, 10),
  ('FR',   'Hladnjak',       'Fridge',          1, 0, 20),
  ('KIT',  'Kuhinja',        'Kitchen shelf',   0, 0, 30),
  ('SGFC', 'Komora (SGFC)',  'Fruiting chamber',0, 0, 40),
  ('TENT', 'Šator',          'Humidity tent',   0, 0, 50),
  ('OUT',  'Izvan kuće',     'Left the house',  0, 1, 60),
  ('BIN',  'Otpad',          'Discarded',       0, 1, 70);

INSERT INTO workspace (code, label_hr, label_en, opens_container, sort_order) VALUES
  ('SAB',     'Kutija (SAB)',      'Still air box',       1, 10),
  ('OA_ROOM', 'Soba, otvoreno',    'Open air, spare room',1, 20),
  ('OA_DESK', 'Stol, otvoreno',    'Open air, desk',      1, 30),
  ('NONE',    'Ništa otvoreno',    'Nothing opened',      0, 40);

-- Label templates. Lines are segments joined by " · ". A segment whose
-- placeholder is empty is dropped together with its separator, so
-- "P{p}" disappears when there is no passage and "←{parent}" when there is no parent.
-- Placeholders: {code} {sp} {strain} {p} {parent} {recipe} {run} {date} {inoc} {ster}
-- {prep} {check} {until} {extra} {role}; dates take :short for "22.12."
INSERT INTO label_template (kind, line1, line2, line3) VALUES
  ('MEDIA',     '{code} · {recipe}',                     '{run} · {date}',            NULL),
  ('CLONE',     '{code} · {sp} · P{p}',                  'klon · {date}',             NULL),
  ('TRANSFER',  '{code} · {sp} · P{p} · ←{parent}',      '{date}',                    NULL),
  ('GRAIN',     '{code} · {sp} · P{p} · ←{parent}',      '{date} · {run}',            NULL),
  ('SUBSTRATE', '{code} · {sp} · P{p} · ←{parent}',      '{date} · {extra}',          NULL),
  ('WATER',     '{code} · {sp} · ←{parent}',             '{date} · provjeri {check}', NULL),
  ('CONTROL',   '{code} · KONTROLA · {run}',             '{date} · do {until:short}', NULL),
  ('DEFAULT',   '{code} · {sp} · P{p}',                  '{date}',                    NULL);
