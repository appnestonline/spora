/* Spora - Croatian (default) and English. Croatian dates dd.mm.yyyy., decimal comma, 24 h;
   English follows the appnest toolkit (mm/dd/yyyy, 12 h). Labels on jars are always Croatian. */

// Croatian plural: 1 dan, 2 dana, 5 dana (21 dan, 22 dana, 11 dana)
function pl(n, one, few, many) {
  const a = Math.abs(n) % 10; const b = Math.abs(n) % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}

const I18N = {
  hr: {
    // chrome
    loading: 'Učitavam…', offline: 'bez mreže', offlineSince: 'Bez mreže - podaci od {0}',
    loginTitle: 'Prijava', loginLede: 'Dnevnik uzgoja gljiva.', lblUser: 'Korisnik', lblPass: 'Lozinka', btnLogin: 'Prijavi se',
    loginHelp: 'Lozinka se postavlja na serveru: node admin.js passwd', loginBad: 'Pogrešna lozinka.', loginNoPass: 'Lozinka još nije postavljena: node admin.js passwd',
    navToday: 'Danas', navCultures: 'Kulture', navScan: 'Skeniraj', navLabels: 'Naljepnice', navMore: 'Više', photos: 'Fotografije',
    errNet: 'Nema veze sa serverom - ništa nije spremljeno.', errOffline: 'Bez mreže, a ova stranica još nije spremljena za rad bez mreže.', errSession: 'Prijava je istekla. Prijavi se ponovno.', errStatus: 'Greška {0}',
    errNumber: 'Neispravan broj: {0}', errNoTarget: 'Odaberi barem jednu ciljnu posudu.', errRunEmpty: 'Ciklus treba barem jednu posudu.',
    confirmTitle: 'Provjeri prije spremanja', confirmGo: 'Svejedno spremi', retry: 'Pokušaj ponovno', notFound: 'Stranica ne postoji.',
    close: 'Zatvori', cancel: 'Odustani', ok: 'U redu', save: 'Spremi', edit: 'Uredi', add: 'Dodaj', remove: 'Ukloni', create: 'Stvori',
    open: 'Otvori', next: 'Dalje', prev: 'Natrag', never: 'nikad', undo: 'Poništi', saved: 'Spremljeno', noChanges: 'Nema promjena',
    hidden: 'skriveno', from: 'Od', until: 'Do', logout: 'Odjava',
    relToday: 'danas', relYesterday: 'jučer', relDays: 'prije {0} d.',
    photoSending: 'Šaljem fotografiju…', photosSaved: (n) => `Spremljeno: ${n} ${pl(n, 'fotografija', 'fotografije', 'fotografija')}`, photoSaved: 'Fotografija spremljena',

    // today
    secDue: 'Rokovi', taskRunCheck: 'Provjera ciklusa {0}', overdueSince: 'kasni od {0}', dueOn: 'rok {0}', verdict: 'Ocjena',
    taskMove: 'Pomakni', taskSkip: 'Preskoči', secAlerts: 'Upozorenja',
    alPassage: 'Pasaža P{0}', alFridge: 'Osvježiti iz hladnjaka do {0}', alWater: 'Test vijabilnosti od {0}',
    alGrain: 'Kolonizirano prije {0} d., nije iskorišteno', alNotDiscarded: 'Kontaminirano, nije odbačeno',
    alUnchecked: 'Nije pregledano {0} d.', alNeverChecked: 'Nikad pregledano',
    labelsWaiting: (n) => `${n} ${pl(n, 'naljepnica čeka', 'naljepnice čekaju', 'naljepnica čeka')} ispis`,
    secRound: 'Obilazak', roundCount: (n) => `${n} ${pl(n, 'posuda', 'posude', 'posuda')}`,
    roundStale: (n, u, d) => `${n} ${pl(n, 'posuda', 'posude', 'posuda')} · ${u} bez pregleda > ${d} d.`,
    roundStart: 'Kreni u obilazak', roundEmpty: 'Nema aktivnih posuda.', secCounts: 'Po stanju',

    // cultures
    newShort: 'Nove', searchCode: 'Traži kod ili bilješku', scopeAlive: 'Aktivne', scopeAll: 'Sve', scopeRetired: 'Umirovljene',
    flt_species: 'Vrsta', flt_type: 'Tip', flt_state: 'Stanje', flt_location: 'Lokacija', flt_role: 'Uloga',
    noMatches: 'Ništa ne odgovara filtru.', nShown: '{0} prikazano', sortAttention: 'prvo ono što traži pažnju',

    // container
    labelOutdated: 'Naljepnica zastarjela', watching: 'Prati se', passageOverridden: 'Pasaža upisana ručno', retired: 'Umirovljeno',
    ageDays: 'dan {0}', noCulture: 'bez kulture', freshClone: 'svježi klon', lastCheck: 'pregled {0}',
    predicted_AGAR_COLONIZED: 'Očekivano kolonizirano {0}–{1}', predicted_LC_READY: 'Očekivano spremno {0}–{1}',
    predicted_GRAIN_COLONIZED: 'Očekivano kolonizirano {0}–{1}', predicted_SUBSTRATE_COLONIZED: 'Očekivano kolonizirano {0}–{1}',
    qOk: 'Čisto', qWatch: 'Prati', qContam: 'Kontami\u00ADnirano', qPhoto: 'Foto', qPct: 'Pokri\u00ADvenost',
    quickSaved_ok: 'Zapisano: čisto', quickSaved_watch: 'Zapisano: prati', quickSaved_coverage: 'Zapisano: {0} %',
    undoReason: 'poništeno odmah nakon unosa', undone: 'Poništeno',
    aTransfer: 'Prijenos', aNote: 'Bilješka', aMove: 'Premjesti', aMore: 'Više',
    roundPos: '{0} / {1}', roundNext: 'Sljedeća: {0}', roundFinish: 'Završi obilazak', roundDone: 'Obilazak završen', roundStop: 'Prekini obilazak',
    secPhotos: 'Fotografije ({0})', allPhotos: 'Sve fotografije', noPhotos: 'Još nema fotografija.',
    secLineage: 'Loza', parent: 'Roditelj', children: 'Potomci', wholeTree: 'Cijelo stablo', lineageTitle: 'Loza',
    secTimeline: 'Dnevnik', noEvents: 'Još nema događaja.', voided: 'poništeno', showVoided: 'Prikaži poništene ({0})', hideVoided: 'Sakrij poništene',
    secLabel: 'Naljepnica', labelChanged: 'Tekst se promijenio od ispisane v{0}.', labelNever: 'Još nije ispisana.',
    labelCurrent: 'Ispisana v{0} je aktualna ({1}).', printThis: 'Ispiši naljepnicu', labelHistory: 'Povijest ispisa ({0})', markedOnly: 'označeno bez ispisa',
    secDetails: 'Detalji', fType: 'Tip', fRole: 'Uloga', fStrain: 'Soj', fVessel: 'Posuda', fLid: 'Poklopac', fRecipe: 'Recept', fRun: 'Sterilizacija',
    fCloneNote: 'Izvor klona', fLabelExtra: 'Dodatak na naljepnici', fPrepared: 'Pripremljeno', fSterilized: 'Sterilizirano', fInoculated: 'Inokulirano',
    fColonized: 'Kolonizirano', fFruiting: 'Plodonošenje', fStored: 'U hladnjaku od', fNotes: 'Bilješke',
    ingredient: 'Sastojak', planned: 'plan', actual: 'stvarno',

    // scan
    torch: 'Svjetlo', scanAim: 'Usmjeri kameru na QR kod.', scanNoCamera: 'Kamera nije dostupna. Upiši kod ispod.',
    scanNative: 'Ovaj preglednik sam ne čita QR kodove. Skeniraj kamerom telefona (poveznica otvara posudu) ili upiši kod.',
    typeCode: 'Upiši kod', recent: 'Nedavno',

    // runs
    runsTitle: 'Sterilizacije', newRun: 'Novi ciklus', target: 'cilj ≥ {0} min', noRuns: 'Još nema ciklusa.', eqUpper: '≤ {0} min na 121 °C',
    belowTarget: 'Ispod tvog cilja za {0} (≥ {1} min na 121 °C).', eqUnit: 'min ekvivalenta na 121 °C',
    eqNote: 'Gornja granica: gusto ili veliko punjenje dio vremena se tek zagrijava, pa je stvarna vrijednost niža.',
    fDate: 'Datum', fTime: 'Vrijeme', fMinutes: 'Minute pod tlakom', fTemp: 'Temperatura °C', fWater: 'Voda (L)', fCooling: 'Hlađenje',
    fLoad: 'Vrsta punjenja', fControl: 'Kontrolna posuda', noControl: 'bez kontrole', fCompleted: 'Završeno', fCheckDue: 'Provjera',
    fCleanUntil: 'Čisto potvrđeno', runComplete: 'Skinuto s kuhala', duplicateRun: 'Ponovi kao novi', runContents: 'Sadržaj ({0})', downstream: 'kasnije',

    // more / data
    newClone: 'Novi klon', newCloneSub: 'tkivo iz gljive', newContainers: 'Nove posude', newContainersSub: 'podloge, kupljene kulture',
    newRunSub: 'sterilizacija s posudama', allContainers: 'Sve posude', settingsTitle: 'Postavke', settingsSub: 'popisi, naljepnice, pravila',
    dataTitle: 'Podaci i kopija', dataSub: 'izvoz i sigurnosna kopija',
    backupZip: 'Sigurnosna kopija (.zip)', backupZipSub: 'baza i sve fotografije - za obnovu', exportJson: 'Izvoz JSON', exportJsonSub: 'sve tablice u jednoj datoteci',
    exportCsv: 'Izvoz CSV (.zip)', exportCsvSub: 'jedna CSV datoteka po tablici', dataWhere: 'Gdje su podaci',
    dataWhere1: 'Sve je u dvije putanje na serveru: data/spora.db (SQLite) i data/photos/. Kopija tih dviju putanja je potpuna kopija.',
    dataWhere2: 'Na serveru: "node admin.js backup" radi istu .zip kopiju, "node admin.js restore <zip>" je vraća u praznu instancu.',
    dataWhere3: 'Ništa se ne briše: poništeni događaji i posude ostaju u bazi i u izvozu.', dataVersion: 'Stanje na dan {0}.',

    // forms
    labelExtraPh: '1,2 kg bukva', labelExtraHint: 'polje {extra} u predlošku naljepnice', controlLast: 'Zadnja u grupi je kontrola',
    fRecipeAmount: 'Količina baze', recipeAmountHint: 'prazno = kao u receptu',
    targetsExisting: 'Postojeće podloge', noCleanMedia: 'Nema slobodnih podloga.', targetsNew: 'Nove posude', nTargets: 'Ciljeva: {0}',
    coverageTitle: 'Pokrivenost · {0}', contamTitle: 'Kontaminacija · {0}', obsPh: 'Što se vidi, miris, boja…',
    discardNow: 'Odmah odbaci (u otpad)', relRun: 'Isti ciklus', relParent: 'Roditelj', relSiblings: 'Isti roditelj', relChildren: 'Potomci',
    relWorkspace: 'Isto mjesto, isti dan ({0}, {1})', selectAll: 'Sve', selectNone: 'Ništa', relNone: 'Nema povezanih aktivnih posuda.',
    relAsk: 'Označi koje treba pozornije pratiti:', pickContam: 'Odaberi vrstu kontaminacije.', fObservation: 'Opažanje', relTitle: 'Povezane posude',
    markContam: 'Označi kontaminirano', watchBecause: 'prati zbog {0}', contamDiscarded: '{0}: kontaminirano i odbačeno', contamMarked: '{0}: kontaminirano',
    nWatched: 'na praćenju: {0}', discard: 'Odbaci', notePh: 'Bilješka…', addPhotoAfter: 'Zatim dodaj fotografiju',
    moveTitle: 'Premjesti · {0}', obsShortPh: 'napomena (nije obavezno)', pickLocation: 'Odaberi lokaciju.', movingFrom: 'Sada: {0}', movedTo: 'Premješteno: {0}',
    retireWhy: 'Razlog / napomena', retiredMsg: '{0}: {1}', logEvent: 'Zapiši događaj', noChange: 'bez promjene', reactivate: 'Ponovno aktiviraj',
    fAction: 'Radnja', fState: 'Stanje', fLocation: 'Lokacija', fContam: 'Kontaminacija', fCoverage: 'Pokrivenost %', fWorkspace: 'Radno mjesto',
    fMethod: 'Metoda', fAmount: 'Količina', aShake: 'Protresi', shakeCov: 'Pokrivenost u trenutku protresanja (nije obavezno):',
    aColonized: 'Kolonizirano (100 %)', aFruit: 'U plodonošenje', aFridgeOut: 'Iz hladnjaka', aFridgeIn: 'U hladnjak', aInoculate: 'Inokuliraj iz…',
    aCloneInto: 'Kloniraj u ovu podlogu', aGallery: 'Fotografije iz galerije', aState: 'Promijeni stanje', editDetails: 'Uredi detalje',
    aGift: 'Poklonjeno', aUsedUp: 'Potrošeno', aNoGrowth: 'Bez rasta', aVoid: 'Poništi posudu (greška u unosu)', sourceCode: 'Kod izvora',
    voidWhy: 'Zašto?', voidedMsg: '{0} poništena',
    entered: 'uneseno', voidedEvent: 'Poništeno: {0}', removePhoto: 'Ukloni fotografiju', addPhotoHere: 'Dodaj fotografiju ovom događaju',
    saveCorrection: 'Spremi ispravak', auditNote: 'Svaka izmjena ostaje zapisana u povijesti promjena.', voidEvent: 'Poništi događaj', corrected: 'Ispravljeno',
    removePhotoNote: 'Fotografija se skriva; datoteka ostaje na serveru.', photoRemoved: 'Fotografija uklonjena', voidedEv: 'Događaj poništen', voidedRestored: 'Poništeno; vraćeno prethodno stanje: {0}',
    stateNotRolled: 'Stanje nije vraćeno', stateWas: '{0}: događaj je promijenio {1} → {2}. Po potrebi promijeni stanje ručno.',
    amountPh: 'npr. 2 komadića, 1 ml', sourceUsedUp: 'Izvor {0} je sada potrošen', xferDone: '{0} → {1}',
    xferAuto: 'Vrsta, soj, roditelj i pasaža upisuju se sami.', xferTitle: 'Prijenos',
    strainNamePh: 'npr. Konzum 12/2026', newStrain: '+ novi soj', strainName: 'Naziv soja', fOrigin: 'Podrijetlo', fSourceNote: 'Napomena o izvoru',
    strainSourcePh: 'trgovina, datum', cloneNotePh: 'npr. Konzum, 12.12.', pickSpecies: 'Odaberi vrstu.', cloneDone: 'Klonovi: {0}', fSpecies: 'Vrsta',
    newMedia: 'Podloge / prazno', newPurchased: 'Kupljena kultura', codeAuto: 'automatski', passageBuyHint: 'prazno = nepoznato',
    createdCodes: 'Stvoreno: {0}', fFirstCode: 'Kod prve posude', firstCodeHint: 'prazno = sljedeći slobodni',
    newRunHint: 'Posude koje idu u kuhalo stvori iz novog ciklusa sterilizacije.', fPassage: 'Pasaža',
    fCode: 'Kod', codeLocked: 'Kod je na ispisanoj naljepnici i više se ne mijenja.', codeFree: 'Kod se može mijenjati dok naljepnica nije ispisana.',
    speciesFromParent: 'dolazi od roditelja', passageOverHint: 'Upisano ručno; izračunato bi bilo {0}. Prazno = izračunato.',
    passageHint: 'Izračunato: {0}. Upiši drugu vrijednost za ručni unos.', secDates: 'Datumi', secActuals: 'Stvarno izvagano',
    d_prepared_at: 'Pripremljeno', d_sterilized_at: 'Sterilizirano', d_inoculated_at: 'Inokulirano', d_colonized_at: 'Kolonizirano',
    d_fruiting_started_at: 'Plodonošenje od', d_stored_at: 'U hladnjaku od',
    coolingPh: 'prirodno, bez otpuštanja', loadAuto: 'automatski iz sadržaja', runAlreadyDone: 'Već skinuto s kuhala (sadržaj čeka provjeru)',
    newGroup: 'Nove posude', noControlOrGroup: 'kontrola iz grupe ili bez', belowShort: 'ispod cilja', notesPh: 'Bilo što o ciklusu', duplicated: 'Preuzeto iz {0}',
    runCreated: 'Ciklus {0} spremljen', fRunCode: 'Kod ciklusa', minutesHint: 'od postizanja tlaka', tempHint: 'zadano {0} °C', fTimeStart: 'Početak',
    runContentsNew: 'Nove posude u ciklusu', addGroup: 'Dodaj grupu', duplicateLast: 'Kao prošli ciklus', runContentsExisting: 'Postojeće podloge',
    noFreeMedia: 'Nema neinokuliranih podloga izvan ciklusa.', controlHint: 'Neinokulirana posuda koja potvrđuje ciklus.', createRun: 'Spremi ciklus',
    runCompleteNote: (d) => `Sadržaj prelazi u "čeka provjeru"; provjera za ${d} ${pl(d, 'dan', 'dana', 'dana')}.`, runCompleted: '{0}: provjera {1}',
    controlTag: 'KONTROLA', verdictNote: 'Sve je zadano kao čisto; promijeni samo ono što nije.', saveVerdict: 'Spremi ocjenu', verdictSaved: '{0}: {1}',
    fResult: 'Ishod', resultHint: 'Ručna izmjena; ocjena ga postavlja sama.',
    wTargetNotClean: '{0} je "{1}" - još nije potvrđeno čisto.', wSourceTerminal: 'Izvor {0} je "{1}".', wSourceWatched: 'Izvor {0} je na praćenju.',
    wNeedsSterilized: '{0} traži steriliziran supstrat; nova posuda supstrata nije sterilizirana.', wPassageHigh: 'Pasaža će biti P{0}.',

    // labels
    startPos: 'Početna pozicija', printLabels: 'Ispiši', markPrinted: 'Označi kao ispisano', reprint: 'ponovni ispis',
    labelChangedShort: 'promijenjeno od v{0}', labelNeverShort: 'nikad ispisano', queueEmpty: 'Sve naljepnice su aktualne.',
    labelsCount: (n, s, p) => `${n} ${pl(n, 'naljepnica', 'naljepnice', 'naljepnica')} · ${s} ${pl(s, 'arak', 'arka', 'araka')} · od pozicije ${p}`,
    labelsNone: 'Ništa nije odabrano.', printsRecorded: 'Zapisano ispisa: {0}', printedQ: 'Je li ispis uspio?',
    printedQNote: 'Zapisat će se {0} ispisa i oznake "zastarjelo" nestaju.', printedYes: 'Da, zapiši',
    markPrintedNote: 'Zapisuje {0} naljepnica kao ispisane bez ispisa (npr. ispisane drugdje ili rukom).',
    sheetSetup: 'Arak naljepnica', queueTitle: 'Za ispis', reprintAny: 'Ponovi bilo koju', startPosHint: 'Dodirni prvo slobodno mjesto na započetom arku.',
    sheetPreview: 'Pregled arka', printHint: 'U dijalogu ispisa: margine "Ništa", mjerilo 100 %, bez zaglavlja i podnožja.',

    // settings
    setLists: 'Popisi', ls_species: 'Vrste', ls_strain: 'Sojevi', ls_vessel_type: 'Posude', ls_lid_type: 'Poklopci', ls_recipe: 'Recepti',
    ls_location: 'Lokacije', ls_workspace: 'Radna mjesta', ls_method: 'Metode', ls_contamination: 'Kontaminacije', ls_action: 'Radnje',
    nEntries: (n) => `${n} ${pl(n, 'stavka', 'stavke', 'stavki')}`, setLabels: 'Naljepnice', templatesTitle: 'Predlošci naljepnica', templatesSub: 'tekst po vrsti posude',
    setRules: 'Pravila', rulesTitle: 'Pravila i konstante', rulesSub: 'obilazak, sterilizacija, upozorenja, fotografije',
    stagesTitle: 'Trajanje faza', stagesHint: 'Raspon u danima; prikazuje se kao očekivani datum.', daysShort: 'd',
    ingredientsTitle: 'Sastojci', ingredientsHint: 'Količine za osnovnu količinu recepta; postotak se računa sam.', addIngredient: 'Dodaj sastojak',
    notesShort: 'napomena', addEntry: 'Dodaj: {0}', hideNote: 'Ništa se ne briše: isključi "Aktivno" i stavka nestaje iz izbora.',
    tplLine: 'Redak {0}', tplHelp1: 'Dijelovi retka odvajaju se s " · ". Dio s praznim poljem nestaje zajedno sa separatorom. Polja:',
    tplHelp2: 'Datumi su uvijek hrvatski (17.12.2026.); {date:short} daje 17.12.',
    sheetHelp1: 'Mjere su u milimetrima, od gornjeg lijevog ruba papira.',
    sheetHelp2: 'Ispiši testni arak na običan papir, prisloni ga uz arak naljepnica prema svjetlu i podesi margine.',
    presets: 'Gotove mjere', shPage: 'Papir', shLabel: 'Naljepnica', shContent: 'Sadržaj',
    sh_pageW: 'Širina papira', sh_pageH: 'Visina papira', sh_cols: 'Stupci', sh_rows: 'Redovi', sh_labelW: 'Širina naljepnice', sh_labelH: 'Visina naljepnice',
    sh_marginTop: 'Gornja margina', sh_marginLeft: 'Lijeva margina', sh_gapX: 'Razmak vodoravno', sh_gapY: 'Razmak okomito', sh_padding: 'Unutarnji rub',
    sh_qrMm: 'QR (mm)', sh_line1Pt: 'Redak 1 (pt)', sh_line2Pt: 'Ostali redovi (pt)', sh_outline: 'Ispiši obrub (za provjeru)', printTest: 'Ispiši testni arak',
    setRound: 'Obilazak', setSter: 'Sterilizacija', setAlerts: 'Upozorenja', setPhotos: 'Fotografije',
    setTargets: 'Ciljni ekvivalent (min na 121 °C)', setTargetsHint: 'Ispod ove vrijednosti ciklus dobiva upozorenje.', setLabelsRules: 'Naljepnice i QR',
    set_uncheckedDays: 'Bez pregleda nakon (dana)', set_runCheckDays: 'Provjera ciklusa nakon (dana)', set_sterDefaultTempC: 'Zadana temperatura (°C)',
    set_sterRefTempC: 'Referentna temperatura (°C)', set_sterZ: 'z-vrijednost (°C)', set_passageWarn: 'Upozorenje od pasaže',
    set_fridgeRefreshDays: 'Osvježiti iz hladnjaka nakon (dana)', set_fridgeWarnAheadDays: 'Upozori ranije (dana)',
    set_waterCheckMonths: 'Test vode nakon (mjeseci)', set_grainUnusedDays: 'Zrno neiskorišteno nakon (dana)',
    set_photoMaxPx: 'Najveća strana fotografije (px)', set_photoThumbPx: 'Sličica (px)', set_photoQuality: 'JPEG kvaliteta (0,4–1)',
    set_fridgeMarker: 'Oznaka hladnjaka', set_publicUrl: 'Adresa u QR kodu', defaultIs: 'zadano: {0}',
    fridgeMarkerHint: 'Dodaje se naljepnici posude u hladnjaku. Zadano: {0}',
    publicUrlHint: 'Prazno = adresa s koje je aplikacija otvorena. Na serveru: https://spora.appnest.online',

    // enums
    st_PLANNED: 'Planirano', st_PREPARED: 'Pripremljeno', st_STERILIZED: 'Sterilizirano', st_CHECK_PENDING: 'Čeka provjeru', st_CLEAN: 'Čisto',
    st_INOCULATED: 'Inokulirano', st_COLONIZING: 'Kolonizira', st_COLONIZED: 'Kolonizirano', st_FRUITING: 'Plodonosi', st_HARVESTING: 'Berba',
    st_SPENT: 'Iscrpljeno', st_CONTAMINATED: 'Kontaminirano', st_NO_GROWTH: 'Bez rasta', st_STORED: 'U hladnjaku', st_USED_UP: 'Potrošeno', st_GIFTED: 'Poklonjeno',
    ty_AGAR: 'Agar', ty_LIQUID_CULTURE: 'Tekuća kultura', ty_GRAIN: 'Zrno', ty_SUBSTRATE: 'Supstrat', ty_GIFT_JAR: 'Poklon-staklenka',
    ty_WATER_STORAGE: 'Voda (pohrana)', ty_MEDIA: 'Podloga', ty_OTHER: 'Ostalo',
    ro_MASTER: 'Matična', ro_WORKING: 'Radna', ro_BACKUP: 'Rezerva', ro_TEST: 'Test', ro_PRODUCTION: 'Proizvodnja', ro_GIFT: 'Poklon',
    ro_CONTROL: 'Kontrola', ro_EXPERIMENT: 'Pokus',
    rr_USED_UP: 'Potrošeno', rr_CONTAMINATED: 'Kontaminirano', rr_NO_GROWTH: 'Bez rasta', rr_GIFTED: 'Poklonjeno', rr_DISCARDED: 'Odbačeno',
    ld_AGAR: 'Agar, male staklenke', ld_BROTH: 'Tekuća juha', ld_GRAIN: 'Zrno, 720 ml', ld_SUPP_SUBSTRATE: 'Suplementirani supstrat', ld_PASTEURIZED: 'Pasterizirano',
    or_STORE_CLONE: 'Klon iz trgovine', or_PURCHASED_CULTURE: 'Kupljena kultura', or_OWN_HARVEST: 'Vlastita berba', or_WILD: 'Iz prirode',
    rs_PLANNED: 'Planiran', rs_PENDING: 'Čeka provjeru', rs_CLEAN: 'Čist', rs_FAILED: 'Neuspio',
    tk_MEDIA: 'Prazna podloga', tk_CLONE: 'Svježi klon', tk_TRANSFER: 'Prijenos', tk_GRAIN: 'Zrno', tk_SUBSTRATE: 'Supstrat', tk_WATER: 'Voda',
    tk_CONTROL: 'Kontrola', tk_DEFAULT: 'Ostalo',
    sg_AGAR_COLONIZED: 'Agar koloniziran', sg_LC_READY: 'Tekuća kultura spremna', sg_GRAIN_COLONIZED: 'Zrno kolonizirano',
    sg_SUBSTRATE_COLONIZED: 'Supstrat koloniziran', sg_PINS_AFTER_SLITS: 'Primordiji nakon zareza', sg_HARVEST_AFTER_PINS: 'Berba nakon primordija',
    sg_NEXT_FLUSH: 'Sljedeći val',
    sm_PASTEURIZED: 'pasterizirani supstrat', sm_STERILIZED: 'sterilizirani supstrat',
    src_APP: 'aplikacija', src_QUICK: 'brzi unos', src_SEED: 'početni podaci', src_IMPORT: 'uvoz', src_RULE: 'pravilo',
    lr_SUBJECT: '', lr_SOURCE: 'izvor', lr_TARGET: 'cilj',
    lf_code: 'Kod', lf_latin_name: 'Latinski naziv', lf_name_hr: 'Naziv (HR)', lf_name_en: 'Naziv (EN)', lf_substrate_mode: 'Supstrat',
    lf_colonization_temp_min: 'Kolonizacija min °C', lf_colonization_temp_max: 'Kolonizacija max °C', lf_fruiting_temp_min: 'Plodonošenje min °C',
    lf_fruiting_temp_max: 'Plodonošenje max °C', lf_fruiting_rh_min: 'Vlaga min %', lf_fruiting_rh_max: 'Vlaga max %', lf_grain_shake_pct: 'Protresti zrno na %',
    lf_typical_flushes: 'Uobičajeno valova', lf_notes: 'Bilješke', lf_active: 'Aktivno', lf_species_id: 'Vrsta', lf_name: 'Naziv', lf_origin: 'Podrijetlo',
    lf_acquired_at: 'Nabavljeno', lf_source_note: 'Izvor', lf_nominal_volume_ml: 'Volumen (ml)', lf_material: 'Materijal', lf_autoclavable: 'Podnosi kuhalo',
    lf_code_prefix: 'Prefiks koda', lf_has_port: 'Ima ulaz za iglu', lf_has_filter: 'Ima filter', lf_label_name: 'Naziv na naljepnici',
    lf_produces_type: 'Daje tip', lf_sterilization_load: 'Vrsta punjenja', lf_base_amount: 'Osnovna količina', lf_base_unit: 'Jedinica',
    lf_base_name: 'Osnovni sastojak', lf_default_sterilization_minutes: 'Uobičajeno minuta', lf_label_hr: 'Naziv (HR)', lf_label_en: 'Naziv (EN)',
    lf_is_fridge: 'Hladnjak', lf_is_gone: 'Izvan uporabe (otpad, izvan kuće)', lf_sort_order: 'Redoslijed', lf_opens_container: 'Posuda se ovdje otvara',
    lf_description_hr: 'Opis (HR)', lf_description_en: 'Opis (EN)', lf_is_contamination: 'Kontaminacija', lf_counts_as_check: 'Računa se kao pregled',
  },

  en: {
    loading: 'Loading…', offline: 'offline', offlineSince: 'Offline - data from {0}',
    loginTitle: 'Log in', loginLede: 'Mushroom grow log.', lblUser: 'User', lblPass: 'Password', btnLogin: 'Log in',
    loginHelp: 'The password is set on the server: node admin.js passwd', loginBad: 'Wrong password.', loginNoPass: 'No password set yet: node admin.js passwd',
    navToday: 'Today', navCultures: 'Cultures', navScan: 'Scan', navLabels: 'Labels', navMore: 'More', photos: 'Photos',
    errNet: 'No connection to the server - nothing was saved.', errOffline: 'Offline, and this page has not been saved for offline use yet.', errSession: 'Session expired. Please log in again.', errStatus: 'Error {0}',
    errNumber: 'Not a number: {0}', errNoTarget: 'Pick at least one target container.', errRunEmpty: 'A run needs at least one container.',
    confirmTitle: 'Check before saving', confirmGo: 'Save anyway', retry: 'Try again', notFound: 'Page not found.',
    close: 'Close', cancel: 'Cancel', ok: 'OK', save: 'Save', edit: 'Edit', add: 'Add', remove: 'Remove', create: 'Create',
    open: 'Open', next: 'Next', prev: 'Previous', never: 'never', undo: 'Undo', saved: 'Saved', noChanges: 'No changes',
    hidden: 'hidden', from: 'From', until: 'Until', logout: 'Log out',
    relToday: 'today', relYesterday: 'yesterday', relDays: '{0} d ago',
    photoSending: 'Uploading photo…', photosSaved: '{0} photos saved', photoSaved: 'Photo saved',

    secDue: 'Due', taskRunCheck: 'Check run {0}', overdueSince: 'overdue since {0}', dueOn: 'due {0}', verdict: 'Verdict',
    taskMove: 'Move', taskSkip: 'Skip', secAlerts: 'Alerts',
    alPassage: 'Passage P{0}', alFridge: 'Refresh from the fridge by {0}', alWater: 'Viability test due {0}',
    alGrain: 'Colonized {0} d ago, not used', alNotDiscarded: 'Contaminated, not discarded',
    alUnchecked: 'Not checked for {0} d', alNeverChecked: 'Never checked',
    labelsWaiting: (n) => `${n} ${n === 1 ? 'label' : 'labels'} to print`,
    secRound: 'Daily round', roundCount: (n) => `${n} ${n === 1 ? 'container' : 'containers'}`,
    roundStale: (n, u, d) => `${n} ${n === 1 ? 'container' : 'containers'} · ${u} unchecked > ${d} d`,
    roundStart: 'Start the round', roundEmpty: 'No active containers.', secCounts: 'By state',

    newShort: 'New', searchCode: 'Search code or note', scopeAlive: 'Active', scopeAll: 'All', scopeRetired: 'Retired',
    flt_species: 'Species', flt_type: 'Type', flt_state: 'State', flt_location: 'Location', flt_role: 'Role',
    noMatches: 'Nothing matches.', nShown: '{0} shown', sortAttention: 'needs attention first',

    labelOutdated: 'Label out of date', watching: 'Watching', passageOverridden: 'Passage set by hand', retired: 'Retired',
    ageDays: 'day {0}', noCulture: 'no culture', freshClone: 'fresh clone', lastCheck: 'checked {0}',
    predicted_AGAR_COLONIZED: 'Expected colonized {0}–{1}', predicted_LC_READY: 'Expected ready {0}–{1}',
    predicted_GRAIN_COLONIZED: 'Expected colonized {0}–{1}', predicted_SUBSTRATE_COLONIZED: 'Expected colonized {0}–{1}',
    qOk: 'Clean', qWatch: 'Watch', qContam: 'Contami\u00ADnated', qPhoto: 'Photo', qPct: 'Coverage',
    quickSaved_ok: 'Logged: clean', quickSaved_watch: 'Logged: watch', quickSaved_coverage: 'Logged: {0} %',
    undoReason: 'undone right after entry', undone: 'Undone',
    aTransfer: 'Transfer', aNote: 'Note', aMove: 'Move', aMore: 'More',
    roundPos: '{0} / {1}', roundNext: 'Next: {0}', roundFinish: 'Finish round', roundDone: 'Round finished', roundStop: 'Stop the round',
    secPhotos: 'Photos ({0})', allPhotos: 'All photos', noPhotos: 'No photos yet.',
    secLineage: 'Lineage', parent: 'Parent', children: 'Children', wholeTree: 'Whole tree', lineageTitle: 'Lineage',
    secTimeline: 'Log', noEvents: 'No events yet.', voided: 'voided', showVoided: 'Show voided ({0})', hideVoided: 'Hide voided',
    secLabel: 'Label', labelChanged: 'Text changed since printed v{0}.', labelNever: 'Never printed.',
    labelCurrent: 'Printed v{0} is current ({1}).', printThis: 'Print label', labelHistory: 'Print history ({0})', markedOnly: 'marked, not printed',
    secDetails: 'Details', fType: 'Type', fRole: 'Role', fStrain: 'Strain', fVessel: 'Vessel', fLid: 'Lid', fRecipe: 'Recipe', fRun: 'Run',
    fCloneNote: 'Clone source', fLabelExtra: 'Label extra', fPrepared: 'Prepared', fSterilized: 'Sterilized', fInoculated: 'Inoculated',
    fColonized: 'Colonized', fFruiting: 'Fruiting', fStored: 'In the fridge since', fNotes: 'Notes',
    ingredient: 'Ingredient', planned: 'planned', actual: 'actual',

    torch: 'Light', scanAim: 'Point the camera at a QR code.', scanNoCamera: 'Camera not available. Type the code below.',
    scanNative: 'This browser cannot read QR codes itself. Scan with the phone camera (the link opens the container) or type the code.',
    typeCode: 'Type a code', recent: 'Recent',

    runsTitle: 'Sterilization runs', newRun: 'New run', target: 'target ≥ {0} min', noRuns: 'No runs yet.', eqUpper: '≤ {0} min at 121 °C',
    belowTarget: 'Below your target for {0} (≥ {1} min at 121 °C).', eqUnit: 'equivalent min at 121 °C',
    eqNote: 'Upper bound: dense or large loads spend part of the time heating through, so the real figure is lower.',
    fDate: 'Date', fTime: 'Time', fMinutes: 'Minutes at pressure', fTemp: 'Temperature °C', fWater: 'Water (L)', fCooling: 'Cooling',
    fLoad: 'Load type', fControl: 'Control container', noControl: 'no control', fCompleted: 'Completed', fCheckDue: 'Check due',
    fCleanUntil: 'Confirmed clean', runComplete: 'Off the cooker', duplicateRun: 'Repeat as new', runContents: 'Contents ({0})', downstream: 'downstream',

    newClone: 'New clone', newCloneSub: 'tissue from a mushroom', newContainers: 'New containers', newContainersSub: 'media, purchased cultures',
    newRunSub: 'sterilization with containers', allContainers: 'All containers', settingsTitle: 'Settings', settingsSub: 'lists, labels, rules',
    dataTitle: 'Data and backup', dataSub: 'export and backup',
    backupZip: 'Backup (.zip)', backupZipSub: 'database and all photos - for restore', exportJson: 'Export JSON', exportJsonSub: 'every table in one file',
    exportCsv: 'Export CSV (.zip)', exportCsvSub: 'one CSV file per table', dataWhere: 'Where the data is',
    dataWhere1: 'Everything lives in two paths on the server: data/spora.db (SQLite) and data/photos/. A copy of those two paths is a complete backup.',
    dataWhere2: 'On the server, "node admin.js backup" writes the same .zip, and "node admin.js restore <zip>" loads it into an empty instance.',
    dataWhere3: 'Nothing is deleted: voided events and containers stay in the database and in the export.', dataVersion: 'As of {0}.',

    labelExtraPh: '1.2 kg beech', labelExtraHint: 'the {extra} field in the label template', controlLast: 'The last one in this group is the control',
    fRecipeAmount: 'Base amount', recipeAmountHint: 'empty = as in the recipe',
    targetsExisting: 'Existing media', noCleanMedia: 'No free media.', targetsNew: 'New containers', nTargets: 'Targets: {0}',
    coverageTitle: 'Coverage · {0}', contamTitle: 'Contamination · {0}', obsPh: 'What you see, smell, colour…',
    discardNow: 'Discard now (to the bin)', relRun: 'Same run', relParent: 'Parent', relSiblings: 'Same parent', relChildren: 'Children',
    relWorkspace: 'Same workspace, same day ({0}, {1})', selectAll: 'All', selectNone: 'None', relNone: 'No related active containers.',
    relAsk: 'Flag the ones to watch more closely:', pickContam: 'Pick the kind of contamination.', fObservation: 'Observation', relTitle: 'Related containers',
    markContam: 'Mark contaminated', watchBecause: 'watch because of {0}', contamDiscarded: '{0}: contaminated and discarded', contamMarked: '{0}: contaminated',
    nWatched: '{0} on watch', discard: 'Discard', notePh: 'Note…', addPhotoAfter: 'Then add a photo',
    moveTitle: 'Move · {0}', obsShortPh: 'note (optional)', pickLocation: 'Pick a location.', movingFrom: 'Now: {0}', movedTo: 'Moved to {0}',
    retireWhy: 'Reason / note', retiredMsg: '{0}: {1}', logEvent: 'Log an event', noChange: 'no change', reactivate: 'Reactivate',
    fAction: 'Action', fState: 'State', fLocation: 'Location', fContam: 'Contamination', fCoverage: 'Coverage %', fWorkspace: 'Workspace',
    fMethod: 'Method', fAmount: 'Amount', aShake: 'Shake', shakeCov: 'Coverage at the time of shaking (optional):',
    aColonized: 'Colonized (100 %)', aFruit: 'To fruiting', aFridgeOut: 'Out of the fridge', aFridgeIn: 'Into the fridge', aInoculate: 'Inoculate from…',
    aCloneInto: 'Clone into this media', aGallery: 'Photos from the gallery', aState: 'Change state', editDetails: 'Edit details',
    aGift: 'Gifted', aUsedUp: 'Used up', aNoGrowth: 'No growth', aVoid: 'Void container (entered by mistake)', sourceCode: 'Source code',
    voidWhy: 'Why?', voidedMsg: '{0} voided',
    entered: 'entered', voidedEvent: 'Voided: {0}', removePhoto: 'Remove photo', addPhotoHere: 'Add a photo to this event',
    saveCorrection: 'Save correction', auditNote: 'Every change is kept in the audit log.', voidEvent: 'Void event', corrected: 'Corrected',
    removePhotoNote: 'The photo is hidden; the file stays on the server.', photoRemoved: 'Photo removed', voidedEv: 'Event voided', voidedRestored: 'Voided; previous state restored: {0}',
    stateNotRolled: 'State not rolled back', stateWas: '{0}: the event changed {1} → {2}. Change the state by hand if needed.',
    amountPh: 'e.g. 2 pieces, 1 ml', sourceUsedUp: 'Source {0} is now used up', xferDone: '{0} → {1}',
    xferAuto: 'Species, strain, parent and passage are filled in automatically.', xferTitle: 'Transfer',
    strainNamePh: 'e.g. Konzum 12/2026', newStrain: '+ new strain', strainName: 'Strain name', fOrigin: 'Origin', fSourceNote: 'Source note',
    strainSourcePh: 'shop, date', cloneNotePh: 'e.g. Konzum, 12 Dec', pickSpecies: 'Pick the species.', cloneDone: 'Clones: {0}', fSpecies: 'Species',
    newMedia: 'Media / empty', newPurchased: 'Purchased culture', codeAuto: 'automatic', passageBuyHint: 'empty = unknown',
    createdCodes: 'Created: {0}', fFirstCode: 'First code', firstCodeHint: 'empty = next free',
    newRunHint: 'Create containers that go into the cooker from a new sterilization run.', fPassage: 'Passage',
    fCode: 'Code', codeLocked: 'The code is on a printed label and can no longer change.', codeFree: 'The code can change until a label is printed.',
    speciesFromParent: 'comes from the parent', passageOverHint: 'Set by hand; derived would be {0}. Empty = derived.',
    passageHint: 'Derived: {0}. Type another value to override.', secDates: 'Dates', secActuals: 'Actually weighed',
    d_prepared_at: 'Prepared', d_sterilized_at: 'Sterilized', d_inoculated_at: 'Inoculated', d_colonized_at: 'Colonized',
    d_fruiting_started_at: 'Fruiting since', d_stored_at: 'In the fridge since',
    coolingPh: 'natural, no quick release', loadAuto: 'automatic from contents', runAlreadyDone: 'Already off the cooker (contents wait for the check)',
    newGroup: 'New containers', noControlOrGroup: 'control from a group, or none', belowShort: 'below target', notesPh: 'Anything about this run', duplicated: 'Copied from {0}',
    runCreated: 'Run {0} saved', fRunCode: 'Run code', minutesHint: 'from reaching pressure', tempHint: 'default {0} °C', fTimeStart: 'Start time',
    runContentsNew: 'New containers in the run', addGroup: 'Add group', duplicateLast: 'Same as last run', runContentsExisting: 'Existing media',
    noFreeMedia: 'No uninoculated media outside a run.', controlHint: 'An uninoculated container that validates the run.', createRun: 'Save run',
    runCompleteNote: (d) => `Contents move to "check pending"; the check is due in ${d} ${d === 1 ? 'day' : 'days'}.`, runCompleted: '{0}: check {1}',
    controlTag: 'CONTROL', verdictNote: 'Everything defaults to clean; change only what is not.', saveVerdict: 'Save verdict', verdictSaved: '{0}: {1}',
    fResult: 'Result', resultHint: 'Manual override; the verdict sets it automatically.',
    wTargetNotClean: '{0} is "{1}" - not confirmed clean yet.', wSourceTerminal: 'Source {0} is "{1}".', wSourceWatched: 'Source {0} is on watch.',
    wNeedsSterilized: '{0} needs sterilized substrate; the new substrate container is not sterilized.', wPassageHigh: 'Passage will be P{0}.',

    startPos: 'Start position', printLabels: 'Print', markPrinted: 'Mark as printed', reprint: 'reprint',
    labelChangedShort: 'changed since v{0}', labelNeverShort: 'never printed', queueEmpty: 'All labels are current.',
    labelsCount: (n, s, p) => `${n} ${n === 1 ? 'label' : 'labels'} · ${s} ${s === 1 ? 'sheet' : 'sheets'} · from position ${p}`,
    labelsNone: 'Nothing selected.', printsRecorded: '{0} prints recorded', printedQ: 'Did it print correctly?',
    printedQNote: '{0} prints will be recorded and the "out of date" badges clear.', printedYes: 'Yes, record',
    markPrintedNote: 'Records {0} labels as printed without printing (e.g. printed elsewhere or by hand).',
    sheetSetup: 'Label sheet', queueTitle: 'To print', reprintAny: 'Reprint any', startPosHint: 'Tap the first free spot on a part-used sheet.',
    sheetPreview: 'Sheet preview', printHint: 'In the print dialog: margins "None", scale 100 %, no headers or footers.',

    setLists: 'Lists', ls_species: 'Species', ls_strain: 'Strains', ls_vessel_type: 'Vessels', ls_lid_type: 'Lids', ls_recipe: 'Recipes',
    ls_location: 'Locations', ls_workspace: 'Workspaces', ls_method: 'Methods', ls_contamination: 'Contamination codes', ls_action: 'Actions',
    nEntries: (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`, setLabels: 'Labels', templatesTitle: 'Label templates', templatesSub: 'text per kind of container',
    setRules: 'Rules', rulesTitle: 'Rules and constants', rulesSub: 'round, sterilization, alerts, photos',
    stagesTitle: 'Stage durations', stagesHint: 'Range in days; shown as an expected date.', daysShort: 'd',
    ingredientsTitle: 'Ingredients', ingredientsHint: 'Amounts for the recipe\'s base amount; the percentage is computed.', addIngredient: 'Add ingredient',
    notesShort: 'note', addEntry: 'Add: {0}', hideNote: 'Nothing is deleted: untick "Active" to hide an entry from the pickers.',
    tplLine: 'Line {0}', tplHelp1: 'Line parts are separated by " · ". A part with an empty field disappears with its separator. Fields:',
    tplHelp2: 'Dates are always Croatian (17.12.2026.); {date:short} gives 17.12.',
    sheetHelp1: 'Sizes are in millimetres, from the top-left corner of the paper.',
    sheetHelp2: 'Print the test sheet on plain paper, hold it against the label sheet towards the light, and adjust the margins.',
    presets: 'Presets', shPage: 'Paper', shLabel: 'Label', shContent: 'Content',
    sh_pageW: 'Paper width', sh_pageH: 'Paper height', sh_cols: 'Columns', sh_rows: 'Rows', sh_labelW: 'Label width', sh_labelH: 'Label height',
    sh_marginTop: 'Top margin', sh_marginLeft: 'Left margin', sh_gapX: 'Horizontal gap', sh_gapY: 'Vertical gap', sh_padding: 'Inner padding',
    sh_qrMm: 'QR (mm)', sh_line1Pt: 'Line 1 (pt)', sh_line2Pt: 'Other lines (pt)', sh_outline: 'Print outlines (for checking)', printTest: 'Print test sheet',
    setRound: 'Daily round', setSter: 'Sterilization', setAlerts: 'Alerts', setPhotos: 'Photos',
    setTargets: 'Target equivalent (min at 121 °C)', setTargetsHint: 'Runs below this value get a warning.', setLabelsRules: 'Labels and QR',
    set_uncheckedDays: 'Unchecked after (days)', set_runCheckDays: 'Run check after (days)', set_sterDefaultTempC: 'Default temperature (°C)',
    set_sterRefTempC: 'Reference temperature (°C)', set_sterZ: 'z-value (°C)', set_passageWarn: 'Warn from passage',
    set_fridgeRefreshDays: 'Refresh from the fridge after (days)', set_fridgeWarnAheadDays: 'Warn ahead (days)',
    set_waterCheckMonths: 'Water test after (months)', set_grainUnusedDays: 'Grain unused after (days)',
    set_photoMaxPx: 'Longest photo side (px)', set_photoThumbPx: 'Thumbnail (px)', set_photoQuality: 'JPEG quality (0.4–1)',
    set_fridgeMarker: 'Fridge marker', set_publicUrl: 'Address in the QR code', defaultIs: 'default: {0}',
    fridgeMarkerHint: 'Added to the label of a container in the fridge. Default: {0}',
    publicUrlHint: 'Empty = the address the app is opened at. On the server: https://spora.appnest.online',

    st_PLANNED: 'Planned', st_PREPARED: 'Prepared', st_STERILIZED: 'Sterilized', st_CHECK_PENDING: 'Check pending', st_CLEAN: 'Clean',
    st_INOCULATED: 'Inoculated', st_COLONIZING: 'Colonizing', st_COLONIZED: 'Colonized', st_FRUITING: 'Fruiting', st_HARVESTING: 'Harvesting',
    st_SPENT: 'Spent', st_CONTAMINATED: 'Contaminated', st_NO_GROWTH: 'No growth', st_STORED: 'In the fridge', st_USED_UP: 'Used up', st_GIFTED: 'Gifted',
    ty_AGAR: 'Agar', ty_LIQUID_CULTURE: 'Liquid culture', ty_GRAIN: 'Grain', ty_SUBSTRATE: 'Substrate', ty_GIFT_JAR: 'Gift jar',
    ty_WATER_STORAGE: 'Water storage', ty_MEDIA: 'Media', ty_OTHER: 'Other',
    ro_MASTER: 'Master', ro_WORKING: 'Working', ro_BACKUP: 'Backup', ro_TEST: 'Test', ro_PRODUCTION: 'Production', ro_GIFT: 'Gift',
    ro_CONTROL: 'Control', ro_EXPERIMENT: 'Experiment',
    rr_USED_UP: 'Used up', rr_CONTAMINATED: 'Contaminated', rr_NO_GROWTH: 'No growth', rr_GIFTED: 'Gifted', rr_DISCARDED: 'Discarded',
    ld_AGAR: 'Agar, small jars', ld_BROTH: 'Liquid broth', ld_GRAIN: 'Grain, 720 ml', ld_SUPP_SUBSTRATE: 'Supplemented substrate', ld_PASTEURIZED: 'Pasteurized',
    or_STORE_CLONE: 'Store clone', or_PURCHASED_CULTURE: 'Purchased culture', or_OWN_HARVEST: 'Own harvest', or_WILD: 'Wild',
    rs_PLANNED: 'Planned', rs_PENDING: 'Check pending', rs_CLEAN: 'Clean', rs_FAILED: 'Failed',
    tk_MEDIA: 'Empty media', tk_CLONE: 'Fresh clone', tk_TRANSFER: 'Transfer', tk_GRAIN: 'Grain', tk_SUBSTRATE: 'Substrate', tk_WATER: 'Water',
    tk_CONTROL: 'Control', tk_DEFAULT: 'Other',
    sg_AGAR_COLONIZED: 'Agar colonized', sg_LC_READY: 'Liquid culture ready', sg_GRAIN_COLONIZED: 'Grain colonized',
    sg_SUBSTRATE_COLONIZED: 'Substrate colonized', sg_PINS_AFTER_SLITS: 'Pins after slits', sg_HARVEST_AFTER_PINS: 'Harvest after pins',
    sg_NEXT_FLUSH: 'Next flush',
    sm_PASTEURIZED: 'pasteurized substrate', sm_STERILIZED: 'sterilized substrate',
    src_APP: 'app', src_QUICK: 'quick log', src_SEED: 'seed data', src_IMPORT: 'import', src_RULE: 'rule',
    lr_SUBJECT: '', lr_SOURCE: 'source', lr_TARGET: 'target',
    lf_code: 'Code', lf_latin_name: 'Latin name', lf_name_hr: 'Name (HR)', lf_name_en: 'Name (EN)', lf_substrate_mode: 'Substrate',
    lf_colonization_temp_min: 'Colonization min °C', lf_colonization_temp_max: 'Colonization max °C', lf_fruiting_temp_min: 'Fruiting min °C',
    lf_fruiting_temp_max: 'Fruiting max °C', lf_fruiting_rh_min: 'Humidity min %', lf_fruiting_rh_max: 'Humidity max %', lf_grain_shake_pct: 'Shake grain at %',
    lf_typical_flushes: 'Typical flushes', lf_notes: 'Notes', lf_active: 'Active', lf_species_id: 'Species', lf_name: 'Name', lf_origin: 'Origin',
    lf_acquired_at: 'Acquired', lf_source_note: 'Source', lf_nominal_volume_ml: 'Volume (ml)', lf_material: 'Material', lf_autoclavable: 'Survives the cooker',
    lf_code_prefix: 'Code prefix', lf_has_port: 'Has an injection port', lf_has_filter: 'Has a filter', lf_label_name: 'Name on labels',
    lf_produces_type: 'Produces type', lf_sterilization_load: 'Load type', lf_base_amount: 'Base amount', lf_base_unit: 'Unit',
    lf_base_name: 'Base ingredient', lf_default_sterilization_minutes: 'Usual minutes', lf_label_hr: 'Label (HR)', lf_label_en: 'Label (EN)',
    lf_is_fridge: 'Fridge', lf_is_gone: 'Out of use (bin, left the house)', lf_sort_order: 'Sort order', lf_opens_container: 'Containers are opened here',
    lf_description_hr: 'Description (HR)', lf_description_en: 'Description (EN)', lf_is_contamination: 'Contamination', lf_counts_as_check: 'Counts as a check',
  },
};

const WEEKDAYS = {
  hr: [['nedjelja', 'ned'], ['ponedjeljak', 'pon'], ['utorak', 'uto'], ['srijeda', 'sri'], ['četvrtak', 'čet'], ['petak', 'pet'], ['subota', 'sub']],
  en: [['Sunday', 'Sun'], ['Monday', 'Mon'], ['Tuesday', 'Tue'], ['Wednesday', 'Wed'], ['Thursday', 'Thu'], ['Friday', 'Fri'], ['Saturday', 'Sat']],
};

let LANG = (() => { try { const l = localStorage.getItem('spora:lang'); return l === 'en' ? 'en' : 'hr'; } catch { return 'hr'; } })();

export const lang = () => LANG;
export function setLang(l) {
  LANG = l === 'en' ? 'en' : 'hr';
  try { localStorage.setItem('spora:lang', LANG); } catch {}
}

export function t(key, ...args) {
  const v = I18N[LANG][key] ?? I18N.en[key];
  if (v === undefined) return key;
  if (typeof v === 'function') return v(...args);
  return args.length ? v.replace(/\{(\d)\}/g, (m, i) => (args[i] === undefined || args[i] === null ? '' : String(args[i]))) : v;
}

// row.label_hr / row.label_en (or name_*, description_*)
export function lk(row, base = 'label') {
  if (!row) return '';
  return row[`${base}_${LANG}`] || row[`${base}_hr`] || row[`${base}_en`] || (base === 'label' ? row.code || '' : '');
}

function parts(s) {
  if (s instanceof Date) return [s.getFullYear(), s.getMonth() + 1, s.getDate()];
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
const p2 = (n) => String(n).padStart(2, '0');

export function fmtDate(s) {
  const p = parts(s);
  if (!p) return s ? String(s) : '';
  return LANG === 'hr' ? `${p2(p[2])}.${p2(p[1])}.${p[0]}.` : `${p2(p[1])}/${p2(p[2])}/${p[0]}`;
}
export function fmtDateShort(s) {
  const p = parts(s);
  if (!p) return '';
  return LANG === 'hr' ? `${p2(p[2])}.${p2(p[1])}.` : `${p2(p[1])}/${p2(p[2])}`;
}
export function fmtTime(s) {
  let hh; let mm;
  if (s instanceof Date) { hh = s.getHours(); mm = s.getMinutes(); } else {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(s || ''));
    if (!m) return '';
    hh = Number(m[1]); mm = Number(m[2]);
  }
  if (LANG === 'hr') return `${p2(hh)}:${p2(mm)}`;
  return `${((hh + 11) % 12) + 1}:${p2(mm)} ${hh < 12 ? 'AM' : 'PM'}`;
}
export function fmtNum(n, digits = 2) {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '';
  return Number(n).toLocaleString(LANG === 'hr' ? 'hr-HR' : 'en-US', { maximumFractionDigits: digits, useGrouping: false });
}
export function weekday(s, short = false) {
  const p = parts(s);
  if (!p) return '';
  const d = new Date(p[0], p[1] - 1, p[2]);
  return WEEKDAYS[LANG][d.getDay()][short ? 1 : 0];
}

// static text in index.html: data-i18n (text), data-i18n-label (aria-label + title), data-i18n-ph (placeholder)
export function applyStatic(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-label]').forEach((el) => { const v = t(el.dataset.i18nLabel); el.setAttribute('aria-label', v); el.title = v; });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
}

export { I18N };
