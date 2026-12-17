/**
 * Spora - seed: the lab as it stood on 17 December 2026 (handoff section 10).
 *
 * Strains, locations, supplies (with the equipment), recipes and every item
 * from the handoff, live and finished. The history is replayed through the
 * same functions the app uses, so each item's log reads as if it had been
 * kept in Spora from the start.
 *
 * Sterilization runs became tags (R01-R04) plus a note on each item, so the
 * Analytics page can still compare them.
 *
 * Where the handoff does not say, the guess is listed in ASSUMPTIONS and
 * printed after seeding. Correct anything in the app.
 *
 * Run once on an empty database:  node admin.js seed
 */
'use strict';

const { q, tx } = require('./db');
const D = require('./domain');

const ASSUMPTIONS = [
  'R01 ("~late Nov") dated 24.11.2026; it held C1, C2, C3 and L1.',
  'C3 is the same strain as C1/C2 (Fridrih 2L4707).',
  'L1 (liquid culture) came from C2.',
  'U1-U6 were poured from the R03 agar (the run whose port fell out).',
  'U1-U3 (HE): contamination type unknown, finished 12.12.',
  'C1 went into the fridge on 06.12 (the handoff gives no date).',
  'The six injection-test cups are U7-U12: U7-U9 contaminated 16.12, U10-U12 still clean.',
  'Supplies whose amounts the handoff does not give are "not tracked" - switch tracking on and enter the amount.',
];

function seed(db) {
  const n = q(db, 'SELECT COUNT(*) n FROM item').get().n;
  if (n > 0) throw new Error(`The database already has ${n} items - seed only runs on an empty database.`);

  return tx(db, () => {
    const E = (kind, body) => D.createEntity(db, kind, body).id;
    const type = Object.fromEntries(q(db, 'SELECT prefix, id FROM item_type').all().map((r) => [r.prefix, r.id]));

    /* ---------------- strains */
    const PO = E('strain', {
      name: 'Bukovača · Fridrih 2L4707', abbr: 'PO', species: 'Pleurotus ostreatus', tags: 'pasterizirano',
      description: 'Klon iz trgovine Fridrih, lot 2L4707, kupljeno 24.11.2026. Unutarnji dio drške.',
    });
    const PE = E('strain', { name: 'Kraljevska bukovača', abbr: 'PE', species: 'Pleurotus eryngii', tags: 'sterilizirano', description: 'Klon, 09.12.2026.' });
    const HE = E('strain', { name: 'Lavlja griva', abbr: 'HE', species: 'Hericium erinaceus', tags: 'sterilizirano', description: 'Klon, 09.12.2026.' });

    /* ---------------- locations */
    const INC = E('location', { name: 'Inkubacija', code: 'INC', description: 'Mrak, 20–24 °C.', sort: 10 });
    const FR = E('location', { name: 'Hladnjak', code: 'FR', description: '2–6 °C.', arrival_status: 'stored', sort: 20 });
    E('location', { name: 'Kuhinjska polica', code: 'KIT', sort: 30 });
    E('location', { name: 'Shotgun komora', code: 'SGFC', sort: 40 });
    E('location', { name: 'Šator za vlagu', code: 'TENT', sort: 50 });

    /* ---------------- supplies and equipment */
    const sup = (name, unit, extra = {}) => E('supply', { name, unit, unlimited: 1, ...extra });
    const agarAgar = sup('Agar-agar', 'g');
    const med = sup('Med', 'g');
    const kvasac = sup('Suhi pekarski kvasac', 'g');
    const kokice = sup('Kokice (zrno)', 'g');
    const bukva = sup('Bukovi peleti', 'g');
    const tvrdo = sup('Peleti tvrdog drva', 'g');
    const mekinje = sup('Pšenične mekinje', 'g');
    E('supply', { name: 'PTFE filter 0,22 µm, 25 mm', unit: 'kom', quantity: 10, low_level: 3, low_warn: 1, tags: 'LC',
      notes: 'Za poklopce tekuće kulture kao trajni odušak.' });
    sup('Igla 18G', 'kom');
    sup('Igla 21G', 'kom');
    E('supply', { name: 'Igla 14G', unit: 'kom', quantity: 0, notes: 'Naručeno.' });
    E('supply', { name: 'Butilni čep', unit: 'kom', quantity: 0, notes: 'Naručeno, još nije stiglo.' });
    sup('Metalni poklopac (twist-off)', 'kom');
    sup('Metalni poklopac, rupa 8 mm + mikropor', 'kom');
    sup('Staklenka 370 ml', 'kom');
    sup('Staklenka 720 ml', 'kom');
    sup('PP čašica 120 ml', 'kom', { notes: 'Nije za autoklav.' });
    sup('Ziploc vrećica 5 L', 'kom');
    sup('Šprica 2 ml', 'kom');
    sup('Krioepruveta 1,8 ml', 'kom');
    sup('Ekspres lonac Tefal Secure Chrono P2594401, 8 L', 'kom', { tags: 'oprema',
      notes: '80 kPa ≈ 117 °C na programu za meso. Nikad brzo ispuštanje pare.' });

    /* ---------------- recipes */
    const agar = E('recipe', { name: 'Agar 2 %', type_id: type.A, yields: '250 ml', instructions: 'Sterilizacija 60 min.',
      ingredients: [{ name: 'voda', amount: 250, unit: 'ml' }, { supply_id: agarAgar, amount: 5 }, { supply_id: med, amount: 5 }] });
    const lc = E('recipe', { name: 'LC juha 4 % med', type_id: type.L, yields: '250 ml',
      instructions: 'Kvasac se dodaje prije sterilizacije. 60–90 min.',
      ingredients: [{ name: 'voda', amount: 250, unit: 'ml' }, { supply_id: med, amount: 10 }, { supply_id: kvasac, amount: 0.5 }] });
    const pop = E('recipe', { name: 'Kokice (zrno)', type_id: type.G, yields: '1 staklenka 720 ml',
      instructions: 'Namakati 24 h u hladnoj vodi, prokuhati, osušiti, napuniti ¾. Sterilizacija 90 min (testirano).',
      ingredients: [{ supply_id: kokice, amount: 278 }] });
    E('recipe', { name: 'Pasterizirani bukovi peleti', type_id: type.S, yields: '1 kg suhog supstrata',
      instructions: 'Preliti kipućom vodom. 16 % micelija. Bez suplementa.',
      ingredients: [{ supply_id: bukva, amount: 1000 }, { name: 'kipuća voda', amount: 1400, unit: 'ml' }] });
    E('recipe', { name: 'Sterilizirani supstrat + 15 % mekinja', type_id: type.S, yields: '1 kg suhog supstrata',
      instructions: 'Za PE i HE. Sterilizacija 2,5 h.',
      ingredients: [{ supply_id: tvrdo, amount: 1000 }, { supply_id: mekinje, amount: 150 }] });

    /* ---------------- helpers: replay history through the app's own functions */
    const make = (b) => D.createItems(db, { location_id: INC, ...b }).codes;
    const status = (code, day, st, extra = {}) => D.changeStatus(db, code, { day, time: null, status: st, ...extra });
    const note = (code, day, text) => D.addNote(db, code, { day, time: null, text });
    const R = {
      R01: 'Sterilizacija R01 · ~24.11.2026. · 30 min na 117 °C · LC juha 200 ml + 3 male staklenke agara · čisto.',
      R02: 'Sterilizacija R02 · 02.12.2026. · 90 min na 117 °C · 3 × 720 ml kokice, 278 g suho · čisto (kontrola G3 čista 5–6 dana).',
      R03: 'Sterilizacija R03 · 07.12.2026. · 60 min na 117 °C · 250 ml agara, test žutog plastičnog poklopca · djelomično neuspjelo: silikonski port ispao, čašice dalje u lancu kontaminirane.',
      R04: 'Sterilizacija R04 · 08.12.2026. · 60 min na 117 °C · hitni agar za M1, M2 · čisto.',
    };

    // 25.11. clones C1 (master) and C2
    make({ code: 'C1', type_id: type.C, strain_id: PO, started_on: '2026-11-25', recipe_id: agar, tags: 'master, R01',
      description: 'Master, nikad otvaran. Osvježiti do ~ožujka 2027.', note: R.R01 });
    make({ code: 'C2', type_id: type.C, strain_id: PO, started_on: '2026-11-25', recipe_id: agar, tags: 'R01', note: R.R01 });
    // 28.11. C3
    make({ code: 'C3', type_id: type.C, strain_id: PO, started_on: '2026-11-28', recipe_id: agar, tags: 'R01', note: R.R01,
      description: 'Jedini agar bukovače izvan hladnjaka.' });
    // 04.12. C2 -> G1, C2 -> L1
    make({ code: 'G1', type_id: type.G, parent: 'C2', started_on: '2026-12-04', recipe_id: pop, tags: 'R02', note: R.R02,
      description: '278 g suhih kokica, staklenka 720 ml.' });
    make({ code: 'L1', type_id: type.L, parent: 'C2', started_on: '2026-12-04', recipe_id: lc, tags: 'R01', note: `${R.R01} 200 ml.` });
    // 06.12. C2 -> G2; C1 colonized, into the fridge
    make({ code: 'G2', type_id: type.G, parent: 'C2', started_on: '2026-12-06', recipe_id: pop, tags: 'R02', note: R.R02 });
    status('C1', '2026-12-06', 'colonized');
    D.moveItem(db, 'C1', { day: '2026-12-06', time: null, location_id: FR, note: 'Datum ulaska u hladnjak nije zabilježen.' });
    // 08.12. whole C2 plate -> G3 (C2 used up); L1 contaminated
    make({ code: 'G3', type_id: type.G, parent: 'C2', started_on: '2026-12-08', recipe_id: pop, tags: 'R02', parent_used: true,
      note: `${R.R02} Cijela ploča C2 kao inokulum.`, description: 'Cijela ploča C2 kao inokulum. Bila kontrola za R02.' });
    status('L1', '2026-12-08', 'contaminated', { contam: 'BAC', note: 'Bačeno.' });
    // 09.12. clones: M1 (HE), M2 (PE) syringe-tip core; cups U1-U3 (HE), U4 (PE scalpel), U5-U6 (PE)
    make({ code: 'M1', type_id: type.C, strain_id: HE, started_on: '2026-12-09', recipe_id: agar, tags: 'ST, R04', note: R.R04,
      description: 'Metoda vrha šprice (core).' });
    make({ code: 'M2', type_id: type.C, strain_id: PE, started_on: '2026-12-09', recipe_id: agar, tags: 'ST, R04', note: R.R04,
      description: 'Metoda vrha šprice (core).' });
    for (const c of ['U1', 'U2', 'U3']) make({ code: c, type_id: type.U, strain_id: HE, started_on: '2026-12-09', recipe_id: agar, tags: 'R03', note: R.R03 });
    make({ code: 'U4', type_id: type.U, strain_id: PE, started_on: '2026-12-09', recipe_id: agar, tags: 'SC, R03', note: R.R03,
      description: 'Klon skalpelom u PP čašici 120 ml.' });
    for (const c of ['U5', 'U6']) make({ code: c, type_id: type.U, strain_id: PE, started_on: '2026-12-09', recipe_id: agar, tags: 'R03', note: R.R03 });
    // 12.12. cups lost
    status('U5', '2026-12-12', 'contaminated', { contam: 'BAC' });
    status('U6', '2026-12-12', 'contaminated', { contam: 'BAC' });
    for (const c of ['U1', 'U2', 'U3']) status(c, '2026-12-12', 'contaminated', { contam: 'UNKNOWN', note: 'Kontaminirano ili bačeno 12.–14.12.' });
    // 13.12. six injection-test cups (empty agar)
    for (const c of ['U7', 'U8', 'U9', 'U10', 'U11', 'U12']) {
      make({ code: c, type_id: type.U, started_on: '2026-12-13', recipe_id: agar, status: 'empty', tags: 'test',
        description: 'Test ubrizgavanja. Samo za radnu upotrebu.' });
    }
    // 14.12. shakes
    note('G2', '2026-12-14', 'Protreseno.');
    note('G3', '2026-12-14', 'Protreseno.');
    // 16.12. the round before the snapshot
    for (const c of ['U7', 'U8', 'U9']) status(c, '2026-12-16', 'contaminated', { contam: 'BAC', note: 'Sjaj na rubu.' });
    for (const c of ['U10', 'U11', 'U12']) note(c, '2026-12-16', 'Čisto, dan 3.');
    note('C3', '2026-12-16', '~50 %+, čisto.');
    note('G1', '2026-12-16', '~80 % prorastao, još nije konsolidirano.');
    note('G2', '2026-12-16', 'Čisto.');
    note('G3', '2026-12-16', 'Čisto.');
    note('M1', '2026-12-16', 'Prve dlačice na dan 7.');
    note('M2', '2026-12-16', 'Raste dobro.');
    note('U4', '2026-12-16', 'Snažno, u komadima.');

    return {
      items: q(db, 'SELECT COUNT(*) n FROM item').get().n,
      active: q(db, "SELECT COUNT(*) n FROM item WHERE status NOT IN ('used', 'gifted', 'contaminated', 'failed')").get().n,
      activity: q(db, 'SELECT COUNT(*) n FROM activity').get().n,
      strains: q(db, 'SELECT COUNT(*) n FROM strain').get().n,
      supplies: q(db, 'SELECT COUNT(*) n FROM supply').get().n,
      recipes: q(db, 'SELECT COUNT(*) n FROM recipe').get().n,
      assumptions: ASSUMPTIONS,
    };
  });
}

module.exports = { seed, ASSUMPTIONS };
