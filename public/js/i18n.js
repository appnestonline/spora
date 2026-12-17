/* Spora - Croatian (default) and English. Croatian dates dd.mm.yyyy., decimal comma, 24 h;
   English follows the appnest toolkit (mm/dd/yyyy, 12 h). Labels on jars are always Croatian. */

// Croatian plural: 1 dan, 2 dana, 5 dana (21 dan, 22 dana, 11 dana)
function pl(n, one, few, many) {
  const a = Math.abs(n) % 10; const b = Math.abs(n) % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}
const en = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const I18N = {
  hr: {
    // chrome
    offline: 'bez mreže', offlineSince: 'Bez mreže - podaci od {0}',
    loginTitle: 'Prijava', loginLede: 'Dnevnik uzgoja gljiva.', lblPass: 'Lozinka', btnLogin: 'Prijavi se',
    loginHelp: 'Lozinka se postavlja na serveru: node admin.js passwd', loginBad: 'Pogrešna lozinka.', loginNoPass: 'Lozinka još nije postavljena: node admin.js passwd',
    navShelf: 'Moja polica', navShelfShort: 'Polica', navPlanner: 'Planer', navStrains: 'Sojevi', navInventory: 'Zalihe', navLocations: 'Lokacije',
    navAnalytics: 'Analitika', navLabels: 'Naljepnice', navScan: 'Skeniraj', navSettings: 'Postavke', navMore: 'Više',
    errNet: 'Nema veze sa serverom - ništa nije spremljeno.', errOffline: 'Bez mreže, a ova stranica još nije spremljena za rad bez mreže.',
    errSession: 'Prijava je istekla. Prijavi se ponovno.', errStatus: 'Greška {0}', errNumber: 'Neispravan broj: {0}',
    retry: 'Pokušaj ponovno', notFound: 'Stranica ne postoji.',
    close: 'Zatvori', cancel: 'Odustani', ok: 'U redu', save: 'Spremi', add: 'Dodaj', remove: 'Oduzmi', create: 'Stvori', open: 'Otvori',
    back: 'Natrag', next: 'Sljedeća', prev: 'Prethodna', never: 'nikad', saved: 'Spremljeno', noChanges: 'Nema promjena', logout: 'Odjava',
    relToday: 'danas', relYesterday: 'jučer', relDays: 'prije {0} d.', daysShort: 'd.', now: 'Sada', total: 'ukupno',
    photoSending: 'Šaljem fotografiju…', photosSaved: (n) => `Spremljeno: ${n} ${pl(n, 'fotografija', 'fotografije', 'fotografija')}`, photoSaved: 'Fotografija spremljena',
    noMatch: 'Ništa ne odgovara filtru.', noData: 'Nema podataka.', details: 'Podaci', name: 'Naziv', description: 'Opis', notes: 'Bilješke',
    tags: 'Oznake', tagsHint: 'Odvojene zarezom, npr. R05, ST', sortOrder: 'Redoslijed', icon: 'Ikona',

    // shelf
    shelfSearch: 'Traži šifru, soj, oznaku…', shelfEmpty: 'Polica je prazna. Dodaj prvu stavku gumbom +.', shelfNoMatch: 'Nijedna stavka ne odgovara filtru.',
    nItems: (n) => `${n} ${pl(n, 'stavka', 'stavke', 'stavki')}`, dayN: 'dan {0}', lastLog: 'zadnji zapis {0}',
    moreFilters: 'Filtri: tip, lokacija, soj, oznaka', fltActive: 'Na polici', fltAll: 'Sve', fltDone: 'Završene', fltAnyType: 'Svi tipovi', fltAnyLoc: 'Sve lokacije', fltAnyStrain: 'Svi sojevi', fltAnyTag: 'Sve oznake',
    sort: 'Poredak', sort_new: 'Najnovije', sort_old: 'Najstarije', sort_code: 'Po šifri', sort_quiet: 'Najdulje bez zapisa',
    type: 'Tip', status: 'Status', strain: 'Soj', location: 'Lokacija', parent: 'Roditelj', children: 'Djeca', generation: 'Generacija (P)',
    noStrain: 'Bez soja', noStrainOpt: '- bez soja -', noLocation: 'Bez lokacije', noActive: 'Ništa aktivno.',

    // planner
    activeByType: 'Aktivno po tipu', planMany: 'Planiraj više',

    // new item
    newItem: 'Nova stavka', newChildOf: 'Nova iz {0}', parentHint: 'Šifra izvora, npr. C3', parentUsed: 'Izvor je potrošen do kraja (označi ga kao iskorišten)',
    source: 'Izvor', sourceHint: 'Šifra stavke iz koje je micelij, npr. L1. Prazno ako izvor nije u aplikaciji.',
    sourceAmount: 'Uzeto iz izvora', sourceAmountHint: 'Koliko je izvora otišlo u ovu stavku. Može ostati prazno.', perItem: 'Količina po stavci.',
    takenFrom: 'Potrošeno', actInoculate: 'Inokuliraj', inoculateX: 'Inokulacija {0}', inoculatedToast: 'Inokulirano: {0}',
    inoculateHint: 'Status postaje Kolonizira, a datum početka postaje dan inokulacije.',
    codeReleased: 'Šifru {0} sada ima nova stavka - vraćena dobiva sljedeću slobodnu.', restoredAs: 'Vraćeno kao {0}', codeTakenShort: 'šifra zauzeta',
    howMany: 'Koliko', code: 'Šifra', startedOn: 'Datum početka', recipe: 'Recept', noRecipe: '- bez recepta -',
    recipeTimes: 'Oduzmi sa zaliha', recipeTimesHint: '× recept (0 = ništa ne oduzimaj)', made: 'Stvoreno: {0}', printLabelsBtn: 'Naljepnice',

    // item page
    actPhoto: 'Foto', actNote: 'Bilješka', actStatus: 'Status', actMove: 'Premjesti', actChild: 'Dijete', actHarvest: 'Berba', actLabel: 'Naljepnica', actEdit: 'Uredi',
    changeStatus: 'Promijeni status', onShelf: 'Na polici', offShelf: 'Završeno', contamType: 'Vrsta kontaminacije (neobavezno)',
    note: 'Bilješka', notePh: 'Što se vidi, što je napravljeno…', when: 'Kada', moveTo: 'Premjesti na', move: 'Premjesti',
    arrivalHint: 'Na ovoj lokaciji status postaje: {0}', movedStatus: 'Status je sada: {0}',
    addNote: 'Nova bilješka', saveAndPhoto: 'Spremi + foto', logHarvest: 'Berba', flush: 'Val', freshG: 'Svježe (g)', dryG: 'Suho (g)', weight: 'težina',
    fresh: 'svježe', dry: 'suho', freshCap: 'Svježe', dryCap: 'Suho',
    estimate: 'Procjena kolonizacije', colonizedOn: 'Kolonizirano', finishedOn: 'Završeno', inTrash: 'Ova stavka je u smeću.', restore: 'Vrati',
    photos: 'Fotografije', photo: 'Fotografija', allPhotos: 'Sve', log: 'Dnevnik', fromParent: 'iz', fromGallery: 'Dodaj iz galerije', noPhotos: 'Još nema fotografija.',
    hide: 'Sakrij', hidePhotoQ: 'Sakriti fotografiju?', hidePhotoNote: 'Datoteka ostaje na serveru i u sigurnosnoj kopiji; samo se više ne prikazuje.',
    log_created: 'Stvoreno', log_move: 'Premješteno', log_harvest: 'Berba #{0}', log_child: 'Nova stavka iz ove:', log_edit: 'Uređeno:', log_photo: 'Fotografija',
    log_trash: 'Premješteno u smeće', log_restore: 'Vraćeno iz smeća',
    editX: 'Uredi {0}', codeFixed: 'Šifra se ne mijenja - već je na naljepnici.', toTrash: 'U smeće',
    trashQ: '{0} u smeće?', trashNote: 'Ništa se ne briše: sve se može vratiti iz Postavke → Smeće. Šifru u međuvremenu može dobiti nova stavka.', trashed: '{0} je u smeću', restored: 'Vraćeno: {0}',
    fld_type_id: 'tip', fld_strain_id: 'soj', fld_parent: 'roditelj', fld_generation: 'generacija', fld_recipe_id: 'recept', fld_started_on: 'datum početka',
    fld_colonized_on: 'kolonizirano', fld_finished_on: 'završeno', fld_description: 'opis', fld_tags: 'oznake',
    fld_source_amount: 'uzeto iz izvora', fld_source_unit: 'jedinica izvora', fld_code: 'šifra dana novoj stavci',

    // statuses and contamination
    st_planned: 'Planirano', st_empty: 'Prazno', st_colonizing: 'Kolonizira', st_colonized: 'Kolonizirano', st_fruiting: 'Plodi', st_stored: 'U pohrani',
    st_watch: 'Pod nadzorom', st_used: 'Iskorišteno', st_gifted: 'Poklonjeno', st_contaminated: 'Kontaminirano', st_failed: 'Neuspjelo',
    cc_BAC: 'Bakterije', cc_TRI: 'Trichoderma', cc_RHI: 'Rhizopus/Mucor', cc_NEU: 'Neurospora', cc_BLK: 'Crna / obojena plijesan', cc_YST: 'Kvasac', cc_UNKNOWN: 'Nepoznato',

    // scan
    scanAim: 'Usmjeri kameru na QR naljepnicu.', scanNoCamera: 'Kamera nije dostupna. Upiši šifru ispod.', torch: 'Svjetlo',
    scanNative: 'Ovaj preglednik ne čita QR kodove. Skeniraj kamerom telefona (otvara poveznicu) ili upiši šifru ispod.',
    typeCode: 'Upiši šifru', recent: 'Nedavno otvoreno',

    // more
    nStrains: (n) => `${n} ${pl(n, 'soj', 'soja', 'sojeva')}`, nLocations: (n) => `${n} ${pl(n, 'lokacija', 'lokacije', 'lokacija')}`,
    analyticsSub: 'Kontaminacija, kolonizacija, berbe', labelsSub: 'Odaberi stavke i ispiši A4 arak',

    // strains
    strainSearch: 'Traži soj…', noStrains: 'Još nema sojeva.', newStrain: 'Novi soj', abbr: 'Kratica', abbrHint: 'Na naljepnici, npr. PO',
    species: 'Vrsta (latinski)', strainItemSettings: 'Trajanje kolonizacije po tipu',
    strainDaysHint: 'Prazno = vrijedi trajanje zadano za tip (sivo). Koristi se samo za procjenu datuma.',
    activeItems: 'Aktivne stavke', allOfStrain: (n, d) => `sve (${n}, završenih ${d})`,

    // locations
    noLocations: 'Još nema lokacija.', newLocation: 'Nova lokacija', shortCode: 'Kratka oznaka', arrivalStatus: 'Status po dolasku',
    arrivalKeep: '- ne mijenjaj status -', arrivalHelp: 'Kad se stavka premjesti ovamo, dobije ovaj status (npr. Hladnjak → U pohrani).',
    arrivalShort: 'po dolasku: {0}', locationsHint: 'Svaka lokacija može imati svoju QR naljepnicu - skeniraj je da vidiš što je tamo.',
    locationLabel: 'Naljepnica lokacije', itemsHere: 'Ovdje je', nothingHere: 'Ovdje trenutačno nema ničega.',

    // inventory
    tabSupplies: 'Zalihe', tabRecipes: 'Recepti', tabHarvests: 'Berbe', vendors: 'Dobavljači', filterName: 'Filtriraj po nazivu',
    lowFirst: 'Prvo ono čega ponestaje', lowStock: 'ponestaje', untracked: 'ne prati se', suppliesEmpty: 'Još nema zaliha.', newSupply: 'Nova zaliha',
    baseUnit: 'Jedinica', vendor: 'Dobavljač', noVendor: '- bez dobavljača -', stockSettings: 'Praćenje količine', unlimited: 'Ne prati količinu (uvijek ima)',
    startQty: 'Početna količina', lowLevel: 'Upozori ispod', lowWarn: 'Upozorenje uključeno', reorderLink: 'Poveznica za narudžbu', costPerUnit: 'Cijena po jedinici (€)',
    adjustQty: 'Promijeni količinu', adjustNotePh: 'npr. kupljeno, potrošeno, prebrojano', setTo: 'Postavi na', reorder: 'Naruči', stockHistory: 'Povijest količine',
    mv_start: 'početno stanje', mv_adjust: 'ručno', mv_recipe: 'recept',
    unit_g: 'g', unit_kg: 'kg', unit_ml: 'ml', unit_l: 'l', unit_kom: 'kom', unit_pct: '%',
    noVendors: 'Još nema dobavljača.', vendorName: 'Naziv dobavljača', website: 'Web stranica',
    noRecipes: 'Još nema recepata.', newRecipe: 'Novi recept', recipesHint: 'Sastojci povezani sa zalihama oduzimaju se kad stvoriš stavku s tim receptom.',
    anyType: '- bilo koji tip -', forType: 'Za tip', yields: 'Daje', ingredients: 'Sastojci', addIngredient: 'Dodaj sastojak', notInStock: '- nije na zalihama -',
    ingredientName: 'Naziv sastojka', instructions: 'Postupak', noHarvests: 'Još nema berbi.',

    // analytics
    period_7: 'Zadnjih 7 dana', period_30: 'Zadnjih 30 dana', period_90: 'Zadnjih 90 dana', period_365: 'Zadnjih godinu dana', period_all: 'Sve vrijeme',
    overview: 'Pregled', allTime: 'Sve vrijeme', contamRate: 'Stopa kontaminacije', avgDaysColonize: 'Prosj. dana do kolonizacije', avgHarvest: 'Prosječna berba',
    contamSummary: 'Kontaminacija', contamInWindow: 'Kontaminirano u razdoblju', contamInWindowSub: 'Stavke označene kao kontaminirane u ovom razdoblju',
    cohortLoss: 'Gubitak skupine', cohortLossSub: (c, n) => `${c} od ${n} stavki započetih u razdoblju`,
    byType: 'Po tipu', byStrain: 'Po soju', byTag: 'Po oznaci', contaminatedShort: 'kont.',
    analyticsNote: 'Stopa se računa na stavkama započetima u razdoblju (bez planiranih). Kolonizacija: od datuma početka do prvog statusa Kolonizirano.',

    // labels
    printLabels: 'Ispiši naljepnice', pickItems: 'Odaberi stavke', selectUnlabelled: 'Bez naljepnice', selectNone: 'Ništa', filterCode: 'Filtriraj',
    labelledOn: 'naljepnica {0}', neverLabelled: 'nikad ispisana',
    startPos: 'Početno mjesto na arku', startPosHint: 'Na djelomično iskorištenom arku odaberi prvo slobodno mjesto.',
    labelsCount: (n, s, st) => `${n} ${pl(n, 'naljepnica', 'naljepnice', 'naljepnica')} na ${s} ${pl(s, 'arku', 'arka', 'arkova')}, od mjesta ${st}`,
    labelsNone: 'Ništa nije odabrano.', sheetPreview: 'Pregled arka', printHint: 'U dijalogu za ispis: veličina A4, bez margina, mjerilo 100 %.',
    printedQ: 'Jesu li se ispisale?', printedQNote: (n) => `Označi ${n} ${pl(n, 'naljepnicu', 'naljepnice', 'naljepnica')} kao ispisane.`, printedYes: 'Da, ispisane su',
    printsRecorded: (n) => `Zabilježeno: ${n} ${pl(n, 'naljepnica', 'naljepnice', 'naljepnica')}`,

    // settings
    setLabels: 'Ispis naljepnica', setItems: 'Stavke', setData: 'Podaci', setAbout: 'O aplikaciji', sheetSetup: 'Postavke arka',
    itemTypes: 'Tipovi stavki', nTypes: (n) => `${n} ${pl(n, 'tip', 'tipa', 'tipova')}`, setPhotos: 'Fotografije',
    trash: 'Smeće', trashSub: 'Vrati ono što je obrisano', dataBackup: 'Izvoz i sigurnosna kopija', dataSub: 'ZIP, CSV, JSON',
    aboutText: 'Osobni dnevnik uzgoja. Svi podaci su na tvom serveru; ništa se ne šalje van.',
    typesHint: 'Prefiks daje šifru stavke (C1, G4…). Šifre se nikad ne ponavljaju.', inPlanner: 'u planeru', newType: 'Novi tip',
    codePrefix: 'Prefiks šifre', prefixHint: '1-3 slova, npr. B', prefixFixed: 'Prefiks se ne mijenja jer već ima stavki.',
    colonizeDays: 'Dana kolonizacije', colonizeDaysHint: 'Za procjenu datuma', nameHr: 'Naziv (HR)', nameEn: 'Naziv (EN)', showInPlanner: 'Prikaži u planeru',
    trashTypeNote: 'Moguće samo kad tip više ne koristi nijedna stavka (osim onih u smeću).',
    photosHint: 'Fotografije se smanjuju u pregledniku prije slanja (EXIF i GPS se uklanjaju).',
    photoMaxPx: 'Najveća strana (px)', photoThumbPx: 'Sličica (px)', photoQuality: 'JPEG kvaliteta',
    trashHint: 'Ništa se ne briše trajno. Sve što je ovdje može se vratiti. Šifru stavke iz smeća može dobiti nova stavka; vraćena tada dobiva sljedeću slobodnu.', trashEmpty: 'Smeće je prazno.', trashedOn: 'u smeću od {0}', items: 'Stavke',
    backupZip: 'Sigurnosna kopija (ZIP)', backupSub: 'Baza + sve fotografije', exportCsv: 'Izvoz CSV', exportCsvSub: 'Jedna datoteka po tablici, za Excel',
    exportJson: 'Izvoz JSON', exportJsonSub: 'Sve tablice u jednoj datoteci',
    backupHelp1: 'Sigurnosna kopija sadrži cijelu bazu i fotografije. Vraća se na serveru: node admin.js restore <zip>.',
    backupHelp2: 'Server svake noći radi i svoju kopiju (vidi POSTAVLJANJE.md).',
    presets: 'Gotove veličine', shPage: 'Stranica', shLabel: 'Naljepnica', shContent: 'Sadržaj',
    sh_pageW: 'Širina stranice (mm)', sh_pageH: 'Visina stranice (mm)', sh_cols: 'Stupaca', sh_rows: 'Redaka', sh_labelW: 'Širina (mm)', sh_labelH: 'Visina (mm)',
    sh_marginTop: 'Gornja margina (mm)', sh_marginLeft: 'Lijeva margina (mm)', sh_gapX: 'Razmak vodoravno (mm)', sh_gapY: 'Razmak okomito (mm)',
    sh_padding: 'Unutarnji rub (mm)', sh_qrMm: 'QR (mm)', sh_line1Pt: 'Redak 1 (pt)', sh_line2Pt: 'Redak 2 (pt)', sh_outline: 'Ispiši obrub naljepnice (za probu)',
    sheetHelp1: 'Mjere su s pakiranja naljepnica. Probni arak ispisuje brojeve i ravnalo od 50 mm - izmjeri ga da provjeriš mjerilo.',
    sheetHelp2: 'Ako je sve pomaknuto za isti iznos, ispravi gornju ili lijevu marginu.', printTest: 'Ispiši probni arak',
    set_publicUrl: 'Adresa u QR kodu', publicUrlHint: 'npr. https://spora.appnest.online - prazno = adresa s koje je stranica otvorena',
  },

  en: {
    offline: 'offline', offlineSince: 'Offline - data from {0}',
    loginTitle: 'Sign in', loginLede: 'Mushroom grow log.', lblPass: 'Password', btnLogin: 'Sign in',
    loginHelp: 'The password is set on the server: node admin.js passwd', loginBad: 'Wrong password.', loginNoPass: 'No password set yet: node admin.js passwd',
    navShelf: 'My Shelf', navShelfShort: 'Shelf', navPlanner: 'Planner', navStrains: 'Strains', navInventory: 'Inventory', navLocations: 'Locations',
    navAnalytics: 'Analytics', navLabels: 'Labels', navScan: 'Scan', navSettings: 'Settings', navMore: 'More',
    errNet: 'Cannot reach the server - nothing was saved.', errOffline: 'Offline, and this page has not been saved for offline use yet.',
    errSession: 'Your session expired. Sign in again.', errStatus: 'Error {0}', errNumber: 'Not a valid number: {0}',
    retry: 'Try again', notFound: 'Page not found.',
    close: 'Close', cancel: 'Cancel', ok: 'OK', save: 'Save', add: 'Add', remove: 'Remove', create: 'Create', open: 'Open',
    back: 'Back', next: 'Next', prev: 'Previous', never: 'never', saved: 'Saved', noChanges: 'No changes', logout: 'Sign out',
    relToday: 'today', relYesterday: 'yesterday', relDays: '{0} d ago', daysShort: 'd', now: 'Now', total: 'total',
    photoSending: 'Sending photo…', photosSaved: (n) => `Saved ${en(n, 'photo')}`, photoSaved: 'Photo saved',
    noMatch: 'Nothing matches the filter.', noData: 'No data.', details: 'Details', name: 'Name', description: 'Description', notes: 'Notes',
    tags: 'Tags', tagsHint: 'Comma separated, e.g. R05, ST', sortOrder: 'Sort order', icon: 'Icon',

    shelfSearch: 'Search code, strain, tag…', shelfEmpty: 'The shelf is empty. Add the first item with +.', shelfNoMatch: 'No items match the filter.',
    nItems: (n) => en(n, 'item'), dayN: 'day {0}', lastLog: 'last log {0}',
    moreFilters: 'Filters: type, location, strain, tag', fltActive: 'On the shelf', fltAll: 'All', fltDone: 'Finished', fltAnyType: 'All types', fltAnyLoc: 'All locations', fltAnyStrain: 'All strains', fltAnyTag: 'All tags',
    sort: 'Sort', sort_new: 'Newest', sort_old: 'Oldest', sort_code: 'By code', sort_quiet: 'Longest without a log',
    type: 'Type', status: 'Status', strain: 'Strain', location: 'Location', parent: 'Parent', children: 'Children', generation: 'Generation (P)',
    noStrain: 'No strain', noStrainOpt: '- no strain -', noLocation: 'No location', noActive: 'Nothing active.',

    activeByType: 'Active by type', planMany: 'Plan several',

    newItem: 'New item', newChildOf: 'New from {0}', parentHint: 'Source code, e.g. C3', parentUsed: 'The source is used up completely (mark it used)',
    source: 'Source', sourceHint: 'Code of the item the mycelium came from, e.g. L1. Leave empty if the source is not in the app.',
    sourceAmount: 'Taken from the source', sourceAmountHint: 'How much of the source went into this item. Can stay empty.', perItem: 'Amount per item.',
    takenFrom: 'Taken so far', actInoculate: 'Inoculate', inoculateX: 'Inoculate {0}', inoculatedToast: 'Inoculated {0}',
    inoculateHint: 'The status becomes Colonizing and the start date becomes the inoculation day.',
    codeReleased: 'A new item now has its code {0} - restored, it gets the next free one.', restoredAs: 'Restored as {0}', codeTakenShort: 'code taken',
    howMany: 'How many', code: 'Code', startedOn: 'Start date', recipe: 'Recipe', noRecipe: '- no recipe -',
    recipeTimes: 'Subtract from stock', recipeTimesHint: '× recipe (0 = subtract nothing)', made: 'Created {0}', printLabelsBtn: 'Labels',

    actPhoto: 'Photo', actNote: 'Note', actStatus: 'Status', actMove: 'Move', actChild: 'Child', actHarvest: 'Harvest', actLabel: 'Label', actEdit: 'Edit',
    changeStatus: 'Change status', onShelf: 'On the shelf', offShelf: 'Finished', contamType: 'Contamination type (optional)',
    note: 'Note', notePh: 'What you see, what you did…', when: 'When', moveTo: 'Move to', move: 'Move',
    arrivalHint: 'At this location the status becomes: {0}', movedStatus: 'Status is now: {0}',
    addNote: 'New note', saveAndPhoto: 'Save + photo', logHarvest: 'Harvest', flush: 'Flush', freshG: 'Fresh (g)', dryG: 'Dry (g)', weight: 'weight',
    fresh: 'fresh', dry: 'dry', freshCap: 'Fresh', dryCap: 'Dry',
    estimate: 'Estimated colonization', colonizedOn: 'Colonized', finishedOn: 'Finished', inTrash: 'This item is in the trash.', restore: 'Restore',
    photos: 'Photos', photo: 'Photo', allPhotos: 'All', log: 'Log', fromParent: 'from', fromGallery: 'Add from gallery', noPhotos: 'No photos yet.',
    hide: 'Hide', hidePhotoQ: 'Hide this photo?', hidePhotoNote: 'The file stays on the server and in backups; it is just no longer shown.',
    log_created: 'Created', log_move: 'Moved', log_harvest: 'Harvest #{0}', log_child: 'New item from this one:', log_edit: 'Edited:', log_photo: 'Photo',
    log_trash: 'Moved to trash', log_restore: 'Restored from trash',
    editX: 'Edit {0}', codeFixed: 'The code never changes - it is already on the label.', toTrash: 'Move to trash',
    trashQ: 'Move {0} to the trash?', trashNote: 'Nothing is deleted: everything can be restored from Settings → Trash. Meanwhile a new item may take its code.', trashed: '{0} moved to trash', restored: 'Restored {0}',
    fld_type_id: 'type', fld_strain_id: 'strain', fld_parent: 'parent', fld_generation: 'generation', fld_recipe_id: 'recipe', fld_started_on: 'start date',
    fld_colonized_on: 'colonized', fld_finished_on: 'finished', fld_description: 'description', fld_tags: 'tags',
    fld_source_amount: 'taken from source', fld_source_unit: 'source unit', fld_code: 'code given to a new item',

    st_planned: 'Planned', st_empty: 'Empty', st_colonizing: 'Colonizing', st_colonized: 'Colonized', st_fruiting: 'Fruiting', st_stored: 'Stored',
    st_watch: 'Watch', st_used: 'Used', st_gifted: 'Gifted', st_contaminated: 'Contaminated', st_failed: 'Failed',
    cc_BAC: 'Bacteria', cc_TRI: 'Trichoderma', cc_RHI: 'Rhizopus/Mucor', cc_NEU: 'Neurospora', cc_BLK: 'Black / coloured mould', cc_YST: 'Yeast', cc_UNKNOWN: 'Unsure',

    scanAim: 'Point the camera at a QR label.', scanNoCamera: 'No camera available. Type the code below.', torch: 'Light',
    scanNative: 'This browser cannot read QR codes. Scan with the phone camera (it opens the link) or type the code below.',
    typeCode: 'Type a code', recent: 'Recently opened',

    nStrains: (n) => en(n, 'strain'), nLocations: (n) => en(n, 'location'),
    analyticsSub: 'Contamination, colonization, harvests', labelsSub: 'Pick items and print an A4 sheet',

    strainSearch: 'Search strains…', noStrains: 'No strains yet.', newStrain: 'New strain', abbr: 'Abbreviation', abbrHint: 'On labels, e.g. PO',
    species: 'Species (Latin)', strainItemSettings: 'Colonization time per type',
    strainDaysHint: 'Empty = the type default (grey). Only used to estimate dates.',
    activeItems: 'Active items', allOfStrain: (n, d) => `all (${n}, ${d} finished)`,

    noLocations: 'No locations yet.', newLocation: 'New location', shortCode: 'Short code', arrivalStatus: 'Status on arrival',
    arrivalKeep: '- keep the status -', arrivalHelp: 'When an item is moved here it gets this status (e.g. Fridge → Stored).',
    arrivalShort: 'on arrival: {0}', locationsHint: 'Each location can have its own QR label - scan it to see what is there.',
    locationLabel: 'Location label', itemsHere: 'Here now', nothingHere: 'Nothing here right now.',

    tabSupplies: 'Supplies', tabRecipes: 'Recipes', tabHarvests: 'Harvests', vendors: 'Vendors', filterName: 'Filter by name',
    lowFirst: 'Low stock first', lowStock: 'low', untracked: 'not tracked', suppliesEmpty: 'No supplies yet.', newSupply: 'New supply',
    baseUnit: 'Unit', vendor: 'Vendor', noVendor: '- no vendor -', stockSettings: 'Stock tracking', unlimited: 'Do not track quantity (always have it)',
    startQty: 'Starting quantity', lowLevel: 'Warn below', lowWarn: 'Warning on', reorderLink: 'Reorder link', costPerUnit: 'Cost per unit (€)',
    adjustQty: 'Adjust quantity', adjustNotePh: 'e.g. bought, used, counted', setTo: 'Set to', reorder: 'Reorder', stockHistory: 'Stock history',
    mv_start: 'starting stock', mv_adjust: 'manual', mv_recipe: 'recipe',
    unit_g: 'g', unit_kg: 'kg', unit_ml: 'ml', unit_l: 'l', unit_kom: 'pcs', unit_pct: '%',
    noVendors: 'No vendors yet.', vendorName: 'Vendor name', website: 'Website',
    noRecipes: 'No recipes yet.', newRecipe: 'New recipe', recipesHint: 'Ingredients linked to supplies are subtracted when you create an item with the recipe.',
    anyType: '- any type -', forType: 'For type', yields: 'Yields', ingredients: 'Ingredients', addIngredient: 'Add ingredient', notInStock: '- not in supplies -',
    ingredientName: 'Ingredient name', instructions: 'Instructions', noHarvests: 'No harvests yet.',

    period_7: 'Last 7 days', period_30: 'Last 30 days', period_90: 'Last 90 days', period_365: 'Last year', period_all: 'All time',
    overview: 'Overview', allTime: 'All time', contamRate: 'Contamination rate', avgDaysColonize: 'Avg days to colonize', avgHarvest: 'Average harvest',
    contamSummary: 'Contamination', contamInWindow: 'Contaminated in period', contamInWindowSub: 'Items marked contaminated during this period',
    cohortLoss: 'Cohort loss', cohortLossSub: (c, n) => `${c} of ${n} items started in the period`,
    byType: 'By type', byStrain: 'By strain', byTag: 'By tag', contaminatedShort: 'cont.',
    analyticsNote: 'Rates use items started in the period (planned ones excluded). Colonization: from the start date to the first Colonized status.',

    printLabels: 'Print labels', pickItems: 'Pick items', selectUnlabelled: 'Unlabelled', selectNone: 'None', filterCode: 'Filter',
    labelledOn: 'label {0}', neverLabelled: 'never printed',
    startPos: 'Start position on the sheet', startPosHint: 'On a part-used sheet pick the first free spot.',
    labelsCount: (n, s, st) => `${en(n, 'label')} on ${en(s, 'sheet')}, from spot ${st}`,
    labelsNone: 'Nothing selected.', sheetPreview: 'Sheet preview', printHint: 'In the print dialog: A4, no margins, scale 100 %.',
    printedQ: 'Did they print?', printedQNote: (n) => `Mark ${en(n, 'label')} as printed.`, printedYes: 'Yes, printed',
    printsRecorded: (n) => `Recorded ${en(n, 'label')}`,

    setLabels: 'Label printing', setItems: 'Items', setData: 'Data', setAbout: 'About', sheetSetup: 'Sheet setup',
    itemTypes: 'Item types', nTypes: (n) => en(n, 'type'), setPhotos: 'Photos',
    trash: 'Trash', trashSub: 'Restore what was removed', dataBackup: 'Export and backup', dataSub: 'ZIP, CSV, JSON',
    aboutText: 'A personal grow log. All data lives on your server; nothing is sent anywhere.',
    typesHint: 'The prefix makes the item code (C1, G4…). Codes are never reused.', inPlanner: 'in planner', newType: 'New type',
    codePrefix: 'Code prefix', prefixHint: '1-3 letters, e.g. B', prefixFixed: 'The prefix is fixed because items already use it.',
    colonizeDays: 'Days to colonize', colonizeDaysHint: 'For date estimates', nameHr: 'Name (HR)', nameEn: 'Name (EN)', showInPlanner: 'Show in planner',
    trashTypeNote: 'Only possible once no item (outside the trash) uses this type.',
    photosHint: 'Photos are resized in the browser before upload (EXIF and GPS are dropped).',
    photoMaxPx: 'Longest side (px)', photoThumbPx: 'Thumbnail (px)', photoQuality: 'JPEG quality',
    trashHint: 'Nothing is ever deleted for good. Everything here can be restored. A new item may take the code of an item in the trash; restored, that one gets the next free code.', trashEmpty: 'The trash is empty.', trashedOn: 'in trash since {0}', items: 'Items',
    backupZip: 'Backup (ZIP)', backupSub: 'Database + all photos', exportCsv: 'Export CSV', exportCsvSub: 'One file per table, for Excel',
    exportJson: 'Export JSON', exportJsonSub: 'All tables in one file',
    backupHelp1: 'The backup holds the whole database and the photos. Restore it on the server: node admin.js restore <zip>.',
    backupHelp2: 'The server also makes its own copy every night (see POSTAVLJANJE.md).',
    presets: 'Presets', shPage: 'Page', shLabel: 'Label', shContent: 'Content',
    sh_pageW: 'Page width (mm)', sh_pageH: 'Page height (mm)', sh_cols: 'Columns', sh_rows: 'Rows', sh_labelW: 'Width (mm)', sh_labelH: 'Height (mm)',
    sh_marginTop: 'Top margin (mm)', sh_marginLeft: 'Left margin (mm)', sh_gapX: 'Horizontal gap (mm)', sh_gapY: 'Vertical gap (mm)',
    sh_padding: 'Inner padding (mm)', sh_qrMm: 'QR (mm)', sh_line1Pt: 'Line 1 (pt)', sh_line2Pt: 'Line 2 (pt)', sh_outline: 'Print label outlines (for testing)',
    sheetHelp1: 'Measurements come from the label pack. The test sheet prints numbers and a 50 mm ruler - measure it to check the scale.',
    sheetHelp2: 'If everything is shifted by the same amount, fix the top or left margin.', printTest: 'Print a test sheet',
    set_publicUrl: 'Address in the QR code', publicUrlHint: 'e.g. https://spora.appnest.online - empty = the address the page was opened from',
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
