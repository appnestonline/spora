/**
 * Spora - seed: the lab as it stood on 17 December 2026 (handoff section 10).
 *
 * The history is replayed through the same domain functions the app uses
 * (runs, clones, transfers, contamination), so the event log, lineage,
 * passages and run verdicts are exactly what the app would have produced.
 * All seeded events carry source = 'SEED'.
 *
 * Where the handoff did not say, nothing is made up silently: those spots
 * carry "[seed]" in a note, and the summary printed at the end lists them.
 * The Excel tracker and bukovaca-handoff-2026-12-06.md are authoritative -
 * correct anything here in the app (edits are audited).
 *
 * Run once on an empty database:  node admin.js seed
 */
'use strict';

const { q, tx } = require('./db');
const D = require('./domain');

const ASSUMPTIONS = [
  'R01 date is approximate ("~late Nov") - set to 24.11.2026.',
  'R01 load = C1, C2, C3 (3 small agar jars) + L1 (LC broth 200 ml).',
  'C3 is linked to strain Fridrih 2L4707 like C1/C2.',
  'L1 parent = C2 (the working plate that also fed G1-G3).',
  'U1-U6 agar came from R03 (the run whose port fell out; "downstream cups contaminated").',
  'U1-U3 (HE clones) dated 09.12 with M1; contamination code UNKNOWN, discarded 12.12.',
  'C1 went into the fridge on 06.12 (date unknown) - its label shows no ❄ date until you set "stored" on C1.',
  'The six injection-test cups are U7-U12 (U7-U9 contaminated 16.12, U10-U12 still pending).',
  'Methods/workspaces left empty where the handoff does not name them (stats treat them as unknown).',
];

function seed(db) {
  const n = q(db, 'SELECT COUNT(*) n FROM container').get().n;
  if (n > 0) throw new Error(`The database already has ${n} containers - seed only runs on an empty database.`);

  return D.withSource(db, 'SEED', () => tx(db, () => {
    const L = (name, body) => D.createLookup(db, name, body);

    /* ---------------- species */
    const PO = L('species', {
      code: 'PO', latin_name: 'Pleurotus ostreatus', name_hr: 'bukovača', name_en: 'oyster mushroom', substrate_mode: 'PASTEURIZED',
      grain_shake_pct: 30,
      stages: {
        AGAR_COLONIZED: [7, 14], GRAIN_COLONIZED: [14, 21], SUBSTRATE_COLONIZED: [14, 21],
        PINS_AFTER_SLITS: [5, 10], HARVEST_AFTER_PINS: [3, 5], NEXT_FLUSH: [10, 14],
      },
    });
    const PE = L('species', { code: 'PE', latin_name: 'Pleurotus eryngii', name_hr: 'kraljevska bukovača', name_en: 'king oyster', substrate_mode: 'STERILIZED' });
    const HE = L('species', { code: 'HE', latin_name: 'Hericium erinaceus', name_hr: 'lavlja griva', name_en: "lion's mane", substrate_mode: 'STERILIZED' });

    /* ---------------- vessels, lids */
    const jar370 = L('vessel_type', { name: 'staklenka 370 ml', nominal_volume_ml: 370, material: 'GLASS', autoclavable: 1 });
    const jar720 = L('vessel_type', { name: 'staklenka 720 ml', nominal_volume_ml: 720, material: 'GLASS', autoclavable: 1 });
    const cup = L('vessel_type', { name: 'PP čaša 120 ml', nominal_volume_ml: 120, material: 'PP', autoclavable: 0, code_prefix: 'U' });
    L('vessel_type', { name: 'Ziploc vrećica 5 L', nominal_volume_ml: 5000, material: 'PE', autoclavable: 0 });
    L('vessel_type', { name: 'šprica 2 ml', nominal_volume_ml: 2, material: 'PP', autoclavable: 0 });
    L('vessel_type', { name: 'krioepruveta 1,8 ml', nominal_volume_ml: 1.8, material: 'PP', autoclavable: 1 });

    L('lid_type', { name: 'metalni, obični', has_port: 0, has_filter: 0, autoclavable: 1 });
    const lidMicro = L('lid_type', { name: 'metalni + mikropor 8 mm', has_port: 0, has_filter: 1, autoclavable: 1 });
    const lidPort = L('lid_type', { name: 'metalni + butilni port + PTFE filter', has_port: 1, has_filter: 1, autoclavable: 1,
      notes: 'butilni čepovi naručeni, još nisu stigli' });
    const lidYellow = L('lid_type', { name: 'plastični žuti + port + odušak', has_port: 1, has_filter: 1, autoclavable: 1,
      notes: 'R03: silikonski port ispao usred rada' });
    L('lid_type', { name: 'bez poklopca', has_port: 0, has_filter: 0, autoclavable: 0 });

    /* ---------------- recipes */
    const agar = L('recipe', {
      name: 'Agar 2 %', label_name: 'AGAR 2 %', produces_type: 'AGAR', sterilization_load: 'AGAR',
      base_amount: 250, base_unit: 'ml', base_name: 'voda', default_sterilization_minutes: 60,
      ingredients: [{ name: 'agar-agar', amount: 5, unit: 'g' }, { name: 'med', amount: 5, unit: 'g' }],
    });
    const broth = L('recipe', {
      name: 'LC juha 4 % med', label_name: 'LC 4 %', produces_type: 'LIQUID_CULTURE', sterilization_load: 'BROTH',
      base_amount: 250, base_unit: 'ml', base_name: 'voda', default_sterilization_minutes: 60,
      notes: '60-90 min. Kvasac se dodaje prije sterilizacije.',
      ingredients: [{ name: 'med', amount: 10, unit: 'g' }, { name: 'suhi pekarski kvasac', amount: 0.5, unit: 'g', notes: 'prije sterilizacije' }],
    });
    const popcorn = L('recipe', {
      name: 'Kokice (zrno)', label_name: 'KOKICE', produces_type: 'GRAIN', sterilization_load: 'GRAIN',
      base_amount: 278, base_unit: 'g', base_name: 'kokice, suho', default_sterilization_minutes: 90,
      notes: 'Po staklenki od 720 ml. Namakati 24 h hladno, prokuhati, osušiti, napuniti ¾. 90 min (testirano).',
      ingredients: [],
    });
    L('recipe', {
      name: 'Pasterizirani peleti', label_name: 'BUKVA', produces_type: 'SUBSTRATE', sterilization_load: 'PASTEURIZED',
      base_amount: 1000, base_unit: 'g', base_name: 'bukovi peleti, suho',
      notes: '1 kg suhih bukovih peleta + 1,4 L kipuće vode, 16 % micelija. Bez suplementa.',
      ingredients: [{ name: 'kipuća voda', amount: 1400, unit: 'ml' }],
    });
    L('recipe', {
      name: 'Suplementirani sterilizirani supstrat', label_name: 'SUPL. 15 %', produces_type: 'SUBSTRATE', sterilization_load: 'SUPP_SUBSTRATE',
      base_amount: 1000, base_unit: 'g', base_name: 'peleti tvrdog drva, suho', default_sterilization_minutes: 150,
      notes: 'Za PE i HE. Peleti tvrdog drva + 15 % pšeničnih mekinja, 2,5 h.',
      ingredients: [{ name: 'pšenične mekinje', amount: 150, unit: 'g' }],
    });

    const agarJar = { type: 'AGAR', vessel_type_id: jar370.id, lid_type_id: lidMicro.id, recipe_id: agar.id };
    const S = (body) => ({ time: null, confirm: true, ...body });

    /* ---------------- R01 (~late Nov): 3 small agar jars + LC broth */
    D.createRun(db, S({
      date: '2026-11-24', minutes: 30, temp: 117, cooling: 'prirodno', loadType: 'BROTH', complete: true,
      notes: '[seed] datum približan (kraj studenog). LC juha 200 ml + 3 male staklenke agara.',
      newContainers: [
        { ...agarJar, code: 'C1', count: 1 }, { ...agarJar, code: 'C2', count: 1 }, { ...agarJar, code: 'C3', count: 1 },
        { type: 'LIQUID_CULTURE', code: 'L1', count: 1, vessel_type_id: jar370.id, lid_type_id: lidPort.id, recipe_id: broth.id, recipe_base_amount: 200 },
      ],
    }));

    /* ---------------- 25.11 clones C1 (master), C2 */
    const cl = D.clone(db, S({
      date: '2026-11-25', species_id: PO.id,
      newStrain: { name: 'Fridrih 2L4707', origin: 'STORE_CLONE', acquired_at: '2026-11-24', source_note: 'trgovina Fridrih, lot 2L4707, kupljeno 24.11.' },
      clone_source_note: 'unutarnji dio drške, Fridrih lot 2L4707, kupljeno 24.11.',
      targets: [{ code: 'C1' }, { code: 'C2' }],
    }));
    void cl;
    const fridrih = q(db, "SELECT id FROM strain WHERE name = 'Fridrih 2L4707'").get();
    D.editContainer(db, 'C1', { role: 'MASTER', notes: 'Master, nikad otvaran. Osvježiti do ~ožujka 2027.' });

    D.clone(db, S({
      date: '2026-11-28', species_id: PO.id, strain_id: fridrih.id,
      clone_source_note: 'Fridrih lot 2L4707 [seed: soj pretpostavljen]',
      targets: [{ code: 'C3' }],
    }));
    D.runVerdict(db, 'R01', S({ date: '2026-11-29', results: [] }));

    /* ---------------- R02 (02.12): 3 x 720 ml popcorn, control G3 */
    const grainJar = { type: 'GRAIN', count: 1, vessel_type_id: jar720.id, lid_type_id: lidMicro.id, recipe_id: popcorn.id, recipe_base_amount: 278 };
    D.createRun(db, S({
      date: '2026-12-02', minutes: 90, temp: 117, cooling: 'prirodno', loadType: 'GRAIN', complete: true,
      notes: '3 × 720 ml kokice, 278 g suho po staklenki. Kontrola G3 čista 5-6 dana.',
      newContainers: [{ ...grainJar, code: 'G1' }, { ...grainJar, code: 'G2' }, { ...grainJar, code: 'G3', control: true }],
    }));

    /* ---------------- 04.12 C2 -> G1, C2 -> L1 */
    D.transfer(db, S({ date: '2026-12-04', source: 'C2', targets: [{ code: 'G1' }] }));
    D.transfer(db, S({ date: '2026-12-04', source: 'C2', targets: [{ code: 'L1' }], observation: '[seed] roditelj pretpostavljen (C2)' }));
    /* ---------------- 06.12 C2 -> G2; C1 into the fridge */
    D.transfer(db, S({ date: '2026-12-06', source: 'C2', targets: [{ code: 'G2' }] }));
    D.addEvent(db, S({ date: '2026-12-06', code: 'C1', action: 'CHECK', state: 'COLONIZED', observation: '[seed] kolonizirano prije hladnjaka - datum pretpostavljen' }));
    D.addEvent(db, S({ date: '2026-12-06', code: 'C1', action: 'FRIDGE', location: 'FR', observation: '[seed] datum ulaska u hladnjak nepoznat - ispravi "stored" na C1' }));

    /* ---------------- R03 (07.12): 250 ml agar, yellow lid test - port fell out */
    q(db, `INSERT INTO sterilization_run (code, run_date, minutes_at_pressure, temp_c, cooling, load_type, result, completed_at, verdict_at, notes)
           VALUES ('R03', '2026-12-07', 60, 117, 'prirodno', 'AGAR', 'FAILED', '2026-12-07', '2026-12-12', ?)`)
      .run('250 ml agar, test žutog plastičnog poklopca. Djelomično neuspjelo: silikonski port ispao usred rada; čaše dalje u lancu kontaminirane. [seed] agar razliven u U1-U6.');
    const r03 = q(db, "SELECT id FROM sterilization_run WHERE code = 'R03'").get().id;
    void lidYellow;

    /* ---------------- R04 (08.12): emergency agar M1, M2 */
    const mediaJar = { type: 'MEDIA', count: 1, vessel_type_id: jar370.id, lid_type_id: lidMicro.id, recipe_id: agar.id };
    D.createRun(db, S({
      date: '2026-12-08', minutes: 60, temp: 117, cooling: 'prirodno', loadType: 'AGAR', complete: true,
      notes: 'Hitni agar za M1, M2.', newContainers: [{ ...mediaJar, code: 'M1' }, { ...mediaJar, code: 'M2' }],
    }));

    /* ---------------- 08.12 R02 verdict, C2 -> G3 (whole plate, used up), L1 contaminated */
    D.runVerdict(db, 'R02', S({ date: '2026-12-08', results: [], observation: 'kontrola G3 čista 6 dana' }));
    D.transfer(db, S({ date: '2026-12-08', source: 'C2', targets: [{ code: 'G3' }], amount: 'cijela ploča', usedUp: true }));
    D.contaminate(db, S({ date: '2026-12-08', code: 'L1', contamination: 'BAC', discard: true }));

    /* ---------------- 09.12 clones: M1 (HE), M2 (PE) syringe-tip core; cups U1-U3 (HE), U4-U6 (PE) */
    D.clone(db, S({ date: '2026-12-09', species_id: HE.id, method: 'ST', targets: [{ code: 'M1' }] }));
    D.clone(db, S({ date: '2026-12-09', species_id: PE.id, method: 'ST', targets: [{ code: 'M2' }] }));
    const cupNew = { type: 'AGAR', vessel_type_id: cup.id, recipe_id: agar.id, run_id: r03 };
    D.clone(db, S({ date: '2026-12-09', species_id: HE.id, observation: '[seed] datum pretpostavljen', targets: [{ new: { ...cupNew, count: 3 } }] }));
    D.clone(db, S({ date: '2026-12-09', species_id: PE.id, method: 'SC', targets: [{ new: { ...cupNew, count: 1 } }] }));
    D.clone(db, S({ date: '2026-12-09', species_id: PE.id, targets: [{ new: { ...cupNew, count: 2 } }] }));

    /* ---------------- 12.12 cups lost */
    D.contaminate(db, S({ date: '2026-12-12', code: 'U5', contamination: 'BAC', discard: true }));
    D.contaminate(db, S({ date: '2026-12-12', code: 'U6', contamination: 'BAC', discard: true }));
    for (const c of ['U1', 'U2', 'U3']) {
      D.contaminate(db, S({ date: '2026-12-12', code: c, contamination: 'UNKNOWN', discard: true,
        observation: '[seed] kontaminirano ili odbačeno 12.-14.12. - detalji u trackeru' }));
    }

    /* ---------------- 13.12 R04 verdict; six injection-test cups */
    D.runVerdict(db, 'R04', S({ date: '2026-12-13', results: [] }));
    D.createContainers(db, S({
      date: '2026-12-13', type: 'MEDIA', count: 6, vessel_type_id: cup.id, recipe_id: agar.id, role: 'TEST', state: 'CHECK_PENDING',
      notes: 'Test ubrizgavanja. Samo za radnu upotrebu.', observation: 'čaše za test ubrizgavanja',
    }));

    /* ---------------- 14.12 shakes */
    D.addEvent(db, S({ date: '2026-12-14', codes: ['G2', 'G3'], action: 'SHAKE' }));

    /* ---------------- 16.12 the round before the snapshot */
    D.contaminate(db, S({ date: '2026-12-16', code: 'U7', contamination: 'BAC', observation: 'sjaj na rubu', discard: true }));
    D.contaminate(db, S({ date: '2026-12-16', code: 'U8', contamination: 'BAC', observation: 'sjaj na rubu', discard: true }));
    D.contaminate(db, S({ date: '2026-12-16', code: 'U9', contamination: 'BAC', observation: 'sjaj na rubu', discard: true }));
    D.addEvent(db, S({ date: '2026-12-16', codes: ['U10', 'U11', 'U12'], action: 'CHECK', contamination: 'OK', observation: 'čisto, dan 3' }));
    D.addEvent(db, S({ date: '2026-12-16', code: 'C3', action: 'CHECK', contamination: 'OK', coverage: 50, state: 'COLONIZING',
      observation: '~50 %+, čisto. Jedini agar bukovače izvan hladnjaka.' }));
    D.addEvent(db, S({ date: '2026-12-16', code: 'G1', action: 'CHECK', contamination: 'OK', coverage: 80, state: 'COLONIZING',
      observation: '~80 % prorastao, još nije konsolidirano.' }));
    D.addEvent(db, S({ date: '2026-12-16', codes: ['G2', 'G3'], action: 'CHECK', contamination: 'OK', state: 'COLONIZING' }));
    D.addEvent(db, S({ date: '2026-12-16', code: 'M1', action: 'CHECK', contamination: 'OK', state: 'COLONIZING', observation: 'prve dlačice na dan 7' }));
    D.addEvent(db, S({ date: '2026-12-16', code: 'M2', action: 'CHECK', contamination: 'OK', state: 'COLONIZING', observation: 'raste dobro' }));
    D.addEvent(db, S({ date: '2026-12-16', code: 'U4', action: 'CHECK', contamination: 'OK', state: 'COLONIZING', observation: 'snažno, u komadima' }));

    /* ---------------- notes from the snapshot */
    D.editContainer(db, 'G1', { notes: '278 g suhih kokica, staklenka 720 ml.' });
    D.editContainer(db, 'G3', { notes: 'Cijela ploča C2 kao inokulum.' });
    D.editContainer(db, 'M1', { notes: 'Metoda vrha šprice (core). Prve dlačice na dan 7.' });
    D.editContainer(db, 'M2', { notes: 'Metoda vrha šprice (core).' });
    D.editContainer(db, 'U4', { notes: 'Klon skalpelom u PP čaši 120 ml.' });
    // unknown fridge date: keep it off the label until it is set
    D.editContainer(db, 'C1', { stored_at: null });

    return {
      containers: q(db, 'SELECT COUNT(*) n FROM container').get().n,
      alive: q(db, 'SELECT COUNT(*) n FROM container WHERE retired_at IS NULL').get().n,
      events: q(db, 'SELECT COUNT(*) n FROM event').get().n,
      runs: q(db, 'SELECT COUNT(*) n FROM sterilization_run').get().n,
      assumptions: ASSUMPTIONS,
    };
  }));
}

module.exports = { seed, ASSUMPTIONS };
