/**
 * Fidélité de src/data/interactions/ au thésaurus de l'ANSM (édition du 15 septembre 2023).
 *
 * TIRAGE : 66 couples tirés au hasard parmi les lignes « + » du PDF, puis lus un par un
 * dans le PDF (fragments bruts avec leurs coordonnées, sans passer par l'extraction).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as thesaurus from '../../src/data/interactions/thesaurus.js';
import * as noms from '../../src/data/interactions/noms.js';
import { createInteractionBase, norm } from '../../src/components/prescriptions/interactionBase.js';

const { INTERACTIONS, PROTAGONISTES, SUBSTANCES, TEXTES } = thesaurus;
const base = createInteractionBase({ thesaurus, noms });

const CI = 'Contre-indication';
const ASDEC = 'Association déconseillée';
const PE = "Précaution d'emploi";
const APEC = 'À prendre en compte';
const ACIDE_VALPROIQUE = 'valproïque (acide) et, par extrapolation, valpromide';

// [page du PDF, protagoniste A, protagoniste B, niveau lu, début du risque lu, médicament A, médicament B]
const TIRAGE = [
  [3, 'acetazolamide', ACIDE_VALPROIQUE, PE, "Augmentation de l'hyperammoniémie", 'Diamox', 'Depakine'],
  [14, 'amiodarone', 'orlistat', PE, 'Risque de diminution des concentrations plasmatiques de l\'amiodarone', 'Cordarone', 'Xenical'],
  [14, 'amiodarone', 'simvastatine', PE, "Risque majoré d'effets indésirables (concentration-dépendants) à type de rhabdomyolyse", 'Cordarone', 'Zocor'],
  [19, 'antiagrégants plaquettaires', 'anagrelide', ASDEC, 'Majoration des événements hémorragiques.', 'Plavix', 'Xagrid'],
  [37, 'atorvastatine', 'posaconazole', CI, "Risque majoré d'effets indésirables (concentration-dépendants) à type de rhabdomyolyse", 'Lipitor', 'Noxafil'],
  [38, 'barbituriques', 'benzodiazépines et apparentés', APEC, 'Risque majoré de sédation et de dépression respiratoire', 'phénobarbital', 'Xanax'],
  [43, 'bosentan', 'progestatifs contraceptifs', PE, "Risque de diminution de l'efficacité du contraceptif hormonal", 'Tracleer', 'Cerazette'],
  [46, 'buspirone', 'millepertuis', CI, 'Risque de diminution des concentrations plasmatiques de la buspirone', 'buspirone', 'millepertuis'],
  [50, 'carbamazepine', 'millepertuis', ASDEC, "Risque de diminution des concentrations plasmatiques et de l'efficacité de la carbamazepine", 'Tegretol', 'Hyperiplant'],
  [53, 'ciclosporine', 'atorvastatine', PE, "Risque majoré d'effets indésirables (concentration-dépendants) à type de rhabdomyolyse", 'Neoral', 'Lipitor'],
  [57, 'cimetidine', 'carvedilol', CI, 'Avec la cimétidine utilisée à des doses supérieures ou égales à 800 mg/j', 'cimétidine', 'Kredex'],
  [60, 'clarithromycine', 'théophylline (et, par extrapolation, aminophylline)', APEC, "Risque d'augmentation de la théophyllinémie, particulièrement chez l'enfant.", 'Biclar', 'Xanthium'],
  [62, 'cobicistat', 'quinidine', CI, 'Risque de majoration des effets indésirables de la quinidine', 'Tybost', 'quinidine'],
  [64, 'codeine', 'terbinafine', ASDEC, "Risque d’inefficacité de l’opiacé par inhibition de son métabolisme par l’inhibiteur.", 'Bronchodine', 'Lamisil'],
  [79, 'diltiazem', 'dronedarone', PE, 'Risque de bradycardie ou de bloc auriculo-ventriculaire', 'Tildiem', 'Multaq'],
  [81, 'disopyramide', 'ombitasvir + paritaprévir', CI, 'Risque d’augmentation des concentrations plasmatiques de disopyramide', 'Rythmodan', 'ombitasvir/paritaprévir'],
  [83, 'diurétiques épargneurs de potassium (seuls ou associés)', "inhibiteurs de l'enzyme de conversion", `${ASDEC} ou précaution d'emploi selon le cas`, "Risque d'hyperkaliémie (potentiellement létale)", 'Aldactone', 'Tritace'],
  [83, 'diurétiques hypokaliémiants', "antagonistes des récepteurs de l'angiotensine II", PE, "Risque d'hypotension artérielle brutale et/ou d'insuffisance rénale aiguë", 'Lasix', 'Cozaar'],
  [87, 'duloxetine', 'tramadol', ASDEC, 'Risque d’inefficacité de l’opiacé', 'Cymbalta', 'Contramal'],
  [96, 'felbamate', 'carbamazepine', PE, 'Augmentation des concentrations plasmatiques du métabolite actif de la carbamazépine.', 'Taloxa', 'Tegretol'],
  [97, 'fer', 'fluoroquinolones', PE, "Diminution de l'absorption digestive des fluoroquinolones.", 'Losferron', 'Ciproxine'],
  [101, 'fluconazole', 'simvastatine', PE, "Risque majoré d'effets indésirables concentration-dépendants à type de rhabdomyolyse", 'Diflucan', 'Zocor'],
  [102, 'fluoroquinolones', 'mycophenolate mofetil', APEC, 'Diminution des concentrations de l’acide mycophénolique d’environ un tiers', 'Avelox', 'Cellcept'],
  [109, 'gliptines', "inhibiteurs de l'HMG-CoA réductase (statines)", PE, 'Possibilité de survenue d’effets indésirables musculaires', 'Januvia', 'Crestor'],
  [116, 'hyponatrémiants', 'autres médicaments hyponatrémiants', APEC, 'Majoration du risque d’hyponatrémie.', 'hydrochlorothiazide', 'Sipralexa'],
  [116, 'ibrutinib', 'imatinib', ASDEC, 'Risque d’augmentation des concentrations plasmatiques d’ibrutinib', 'Imbruvica', 'Glivec'],
  [117, 'IMAO irréversibles', 'alcool (boisson ou excipient)', ASDEC, 'Majoration des effets hypertenseurs et/ou hyperthermiques de la tyramine', 'phénelzine', 'alcool'],
  [118, 'IMAO irréversibles', 'tramadol', CI, "Risque d'apparition d'un syndrome sérotoninergique", 'phénelzine', 'Tradonal'],
  [120, 'immunosuppresseurs', 'dronedarone', ASDEC, "Augmentation importante des concentrations sanguines de l’immunosuppresseur", 'Prograft', 'Multaq'],
  [121, 'immunosuppresseurs', 'létermovir', PE, "Augmentation, éventuellement très importante, des concentrations sanguines de l'immunosuppresseur", 'Neoral', 'Prevymis'],
  [122, 'immunosuppresseurs', 'vaccins vivants atténués', CI, 'Risque de maladie vaccinale généralisée éventuellement mortelle.', 'Certican', 'Priorix'],
  [139, 'inhibiteurs puissants du CYP3A4', 'cabazitaxel', PE, 'Risque de majoration des effets indésirables dose-dépendants du cabazitaxel', 'Sporanox', 'Jevtana'],
  [140, 'inhibiteurs puissants du CYP3A4', 'dronedarone', CI, 'Augmentation importante des concentrations de dronédarone', 'Biclar', 'Multaq'],
  [144, 'inhibiteurs sélectifs de la recapture de la sérotonine', 'tramadol', APEC, "Risque d'apparition de convulsions et/ou d'un syndrome sérotoninergique.", 'Serlain', 'Contramal'],
  [148, 'ivabradine', 'azithromycine', PE, 'Risque majoré de troubles du rythme ventriculaires', 'Procoralan', 'Zitromax'],
  [148, 'ivabradine', 'inhibiteurs puissants du CYP3A4', CI, 'Augmentation des concentrations plasmatiques de l’ivabradine', 'Procoralan', 'kétoconazole'],
  [149, 'josamycine', 'ciclosporine', PE, "Risque d'augmentation des concentrations sanguines de ciclosporine et de la créatininémie.", 'josamycine', 'Neoral'],
  [152, 'lamotrigine', ACIDE_VALPROIQUE, ASDEC, 'Risque majoré de réactions cutanées graves (syndrome de Lyell).', 'Lamictal', 'Depakine'],
  [152, 'lédipasvir', 'rifabutine', CI, 'Diminution des concentrations plasmatiques de lédipasvir', 'Harvoni', 'Mycobutin'],
  [153, 'lercanidipine', 'pamplemousse (jus et fruit)', APEC, "Risque majoré d'effets indésirables, notamment d'oedèmes", 'Zanidip', 'jus de pamplemousse'],
  [156, 'lithium', 'diurétiques thiazidiques et apparentés', ASDEC, 'Augmentation de la lithémie avec signes de surdosage en lithium', 'Camcolit', 'Hygroton'],
  [157, 'lithium', 'orlistat', APEC, "Risque d'échec thérapeutique en cas de traitement concomitant par orlistat.", 'Camcolit', 'Alli'],
  [167, 'metoprolol', 'cinacalcet', PE, 'Augmentation des concentrations plasmatiques de métroprolol', 'Selozok', 'cinacalcet'],
  [168, 'metronidazole', 'rifampicine', PE, 'Diminution des concentrations plasmatiques du métronidazole', 'Flagyl', 'Rifadine'],
  [175, 'millepertuis', 'théophylline (et, par extrapolation, aminophylline)', CI, 'Diminution des concentrations plasmatiques de la théophylline', 'Sint-Janskruid', 'Xanthium'],
  [177, 'morphiniques', 'oxybate de sodium', CI, 'Risque majoré de dépression respiratoire, pouvant être fatale en cas de surdosage.', 'MS Contin', 'oxybate de sodium'],
  [185, 'omeprazole', 'escitalopram', PE, 'Risque majoré de troubles du rythme ventriculaire, notamment de torsades de pointes.', 'Losec', 'Sipralexa'],
  [188, 'ozanimod', 'bradycardisants', ASDEC, 'Potentialisation des effets bradycardisants pouvant avoir des conséquences fatales.', 'Zeposia', 'Tenormin'],
  [199, 'ponatinib', 'dabigatran', PE, 'Risque d’augmentation des concentrations plasmatiques du dabigatran', 'Iclusig', 'Pradaxa'],
  [200, 'potassium', "antagonistes des récepteurs de l'angiotensine II", ASDEC, 'Pour une quantité de potassium > à 1 mmol/prise, hyperkaliémie potentiellement létale', 'Ultra-K', 'Aprovel'],
  [205, 'propafenone', 'rolapitant', PE, 'Augmentation des concentrations plasmatiques de propafénone', 'Rytmonorm', 'rolapitant'],
  [207, 'quinine', 'inhibiteurs puissants du CYP3A4', PE, 'Risque de majoration des effets indésirables de la quinine', 'quinine', 'Sporanox'],
  [207, 'quinine', 'inhibiteurs puissants du CYP3A4', ASDEC, 'Risque de majoration des effets indésirables de la quinine', 'quinine', 'Norvir'],
  [215, 'rifampicine', 'rivaroxaban', ASDEC, 'Diminution des concentrations plasmatiques de rivaroxaban', 'Rifadine', 'Xarelto'],
  [217, 'rifampicine', 'zidovudine', ASDEC, 'Diminution de moitié des concentrations de la zidovudine', 'Rifadine', 'Retrovir'],
  [223, 'simvastatine', 'ciclosporine', CI, "Risque majoré d'effets indésirables (concentration-dépendants) à type de rhabdomyolyse", 'Zocor', 'Neoral'],
  [225, 'sofosbuvir', 'millepertuis', CI, 'Risque de diminution des concentrations plasmatiques de sofosbuvir', 'Sovaldi', 'millepertuis'],
  [226, 'spiramycine', 'levodopa', PE, "En cas d'association avec la carbidopa : inhibition de l'absorption", 'Rovamycine', 'Prolopa'],
  [230, 'substances susceptibles de donner des torsades de pointes', 'methadone', CI, 'Risque majoré de troubles du rythme ventriculaire', 'Motilium', 'Mephenon'],
  [230, 'substances susceptibles de donner des torsades de pointes', 'methadone', ASDEC, 'Risque majoré de troubles du rythme ventriculaire', 'Haldol', 'Mephenon'],
  [235, 'tacrolimus', 'amiodarone', PE, 'Augmentation des concentrations sanguines de tacrolimus', 'Advagraf', 'Cordarone'],
  [236, 'tacrolimus', 'grazoprevir + elbasvir', PE, 'Augmentation des concentrations plasmatiques de tacrolimus', 'Prograft', 'Zepatier'],
  [242, 'theophylline', 'givosiran', PE, 'Risque d’augmentation de la théophyllinémie', 'Xanthium', 'Givlaari'],
  [248, 'tramadol', 'fluoxetine', ASDEC, 'Diminution de l’efficacité de l’opiacé', 'Tradonal', 'Prozac'],
  [254, 'vancomycine', 'pipéracilline/tazobactam', ASDEC, 'Majoration de la néphrotoxicité par comparaison à la vancomycine seule.', 'vancomycine', 'Tazocin'],
  [258, 'verapamil', 'nintédanib', PE, 'Augmentation des concentrations plasmatiques du nintédanib', 'Isoptine', 'Ofev'],
  [261, 'voriconazole', 'létermovir', ASDEC, 'Diminution de plus de la moitié de l’exposition du voriconazole.', 'Vfend', 'Prevymis'],
  [263, 'zonisamide', ACIDE_VALPROIQUE, PE, "Augmentation de l'hyperammoniémie", 'Zonegran', 'Depakine'],
];

test('66 couples tirés au hasard dans le PDF : niveau et texte identiques', async (t) => {
  assert.ok(new Set(TIRAGE.map(([page, a, b]) => `${page}|${a}|${b}`)).size >= 66);
  for (const [page, a, b, level, risk, drugA, drugB] of TIRAGE) {
    await t.test(`p. ${page} ${drugA} + ${drugB}`, () => {
      const pair = [norm(a), norm(b)].sort().join(' + ');
      const found = base.findBetween(base.identify(drugA), base.identify(drugB))
        .find((i) => i.official.split(/ \+ (?!parita|elbas)/).map(norm).sort().join(' + ') === pair);
      assert.ok(found, `${a} + ${b} non trouvé : ${base.findBetween(base.identify(drugA), base.identify(drugB)).map((i) => i.official).join(' ; ') || 'rien'}`);
      assert.equal(found.levelLabel, level);
      assert.equal(found.desc.slice(0, risk.length), risk);
      // Le couple est imprimé sous A et sous B : la page gardée est la première des deux.
      assert.ok(found.page <= page);
    });
  }
});

test('comptes : 1623 couples uniques, soit les 3216 lignes « + » moins 1593 seconds passages', () => {
  assert.equal(INTERACTIONS.length, 1623);
  assert.equal(new Set(INTERACTIONS.map(([a, b]) => [a, b].sort((x, y) => x - y).join('|'))).size, 1623);
});

test('références valides', () => {
  for (const [a, b, page, level, risk, action, rules] of INTERACTIONS) {
    assert.ok(PROTAGONISTES[a] && PROTAGONISTES[b]);
    assert.ok(page >= 3 && page <= 263);
    assert.match(level, /^[0-3]+$/);
    assert.ok(TEXTES[risk], `risque vide p. ${page}`);
    assert.equal(typeof TEXTES[action], 'string');
    for (const [left, right] of rules || []) [...left, ...(right || [])].forEach((id) => assert.ok(SUBSTANCES[id]));
  }
  for (const [name, ids, mode] of PROTAGONISTES) {
    assert.ok(ids.length > 0 || mode === 'ouvert', name);
    ids.forEach((id) => assert.ok(SUBSTANCES[id], name));
  }
});

test('textes : ni caractères cassés, ni colonnes mélangées, ni mots coupés', () => {
  for (const text of TEXTES) {
    assert.doesNotMatch(text, /[\uFFFD\u0000-\u0009\u000B-\u001F\uE000-\uF8FF]|Ã|â€/, text);
    assert.doesNotMatch(text, / {2}|\p{L}- \p{Ll}|\p{Ll}\p{Lu}\p{Ll}(?<!CoA)/u, text);
    assert.doesNotMatch(text, /CONTRE-INDICATION|DECONSEILLEE|ASDEC|APEC|Page \d+ sur/, text);
  }
  // La conduite à tenir commence par une formule ; la trouver dans la colonne du risque trahirait un mélange.
  // Une seule exception, écrite ainsi par l'ANSM (digoxine).
  const mixed = [...new Set(INTERACTIONS.map((row) => row[4]))].map((id) => TEXTES[id])
    .filter((text) => /Surveillance clinique|Association déconseillée|Précaution d'emploi|A prendre en compte|Ne pas dépasser/.test(text));
  assert.equal(mixed.length, 1);
  assert.match(mixed[0], /digoxinémie/);
});

test('seuls trois risques sont tronqués, et ils le sont dans le PDF', () => {
  const cut = INTERACTIONS.filter((row) => /(\bde| la| le| du| par)$/.test(TEXTES[row[4]])).map((row) => row[2]);
  assert.deepEqual(cut, [43, 61, 197]);
});
