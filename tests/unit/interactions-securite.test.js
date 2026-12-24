/**
 * Contrôle d'une prescription : règles de secours, thésaurus, noms belges, médicaments
 * non reconnus. L'ordre compte : la base n'est chargée qu'au quatrième test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkPrescriptionSafety, confirmPrescriptionSafety, DRUG_INTERACTIONS, FALLBACK_NOTICE, findInteractions, LIMITED_LIST_NOTICE,
} from '../../src/components/prescriptions/drugSafety.js';
import { getInteractionBase, getInteractionBaseStatus, loadInteractionBase } from '../../src/components/prescriptions/interactionBase.js';
import { SOURCE } from '../../src/data/interactions/thesaurus.js';

const RANK = { critical: 0, high: 1, medium: 2, low: 3 };

// Les 25 règles telles qu'elles étaient avant le thésaurus, recopiées pour ne pas dépendre du code testé.
const ORIGINAL_RULES = [
  ['warfarine', 'aspirine', 'high'], ['warfarine', 'ains', 'high'], ['warfarine', 'paracetamol', 'low'],
  ['anticoagulant_direct', 'ains', 'high'], ['anticoagulant_direct', 'aspirine', 'high'], ['digoxine', 'amiodarone', 'high'],
  ['betabloquant', 'verapamil', 'critical'], ['iec', 'potassium', 'medium'], ['iec', 'ains', 'medium'],
  ['statine', 'fibrate', 'medium'], ['simvastatine', 'amiodarone', 'high'], ['macrolide', 'statine', 'medium'],
  ['clarithromycine', 'simvastatine', 'high'], ['isrs', 'imao', 'critical'], ['isrs', 'tramadol', 'medium'],
  ['benzodiazepine', 'opioide', 'high'], ['lithium', 'ains', 'high'], ['lithium', 'diuretique', 'high'],
  ['fluoroquinolone', 'corticoide', 'medium'], ['metronidazole', 'alcool', 'high'], ['metformine', 'iode', 'high'],
  ['sulfamide', 'fluconazole', 'medium'], ['allopurinol', 'azathioprine', 'critical'], ['methotrexate', 'ains', 'high'],
  ['isrs', 'ains', 'medium'],
];
const MEMBERS = {
  ains: ['ibuprofène', 'acéclofénac', 'dexkétoprofène', 'diclofénac', 'naproxène', 'kétoprofène', 'piroxicam', 'méloxicam', 'indométacine', 'kétorolac', 'célécoxib', 'étoricoxib'],
  warfarine: ['warfarine', 'acénocoumarol', 'phenprocoumone'],
  anticoagulant_direct: ['rivaroxaban', 'apixaban', 'dabigatran', 'édoxaban'],
  iec: ['lisinopril', 'ramipril', 'énalapril', 'périndopril', 'captopril', 'losartan', 'valsartan', 'candésartan', 'irbésartan', 'olmésartan', 'telmisartan'],
  betabloquant: ['bisoprolol', 'métoprolol', 'aténolol', 'propranolol', 'nébivolol', 'carvédilol', 'sotalol', 'céliprolol'],
  statine: ['atorvastatine', 'simvastatine', 'rosuvastatine', 'pravastatine', 'fluvastatine'],
  fibrate: ['fénofibrate', 'gemfibrozil', 'ciprofibrate', 'bézafibrate'],
  sulfamide: ['glibenclamide', 'gliclazide', 'glimépiride', 'glipizide', 'gliquidone'],
  isrs: ['fluoxétine', 'sertraline', 'paroxétine', 'escitalopram', 'citalopram', 'fluvoxamine', 'venlafaxine', 'duloxétine'],
  imao: ['moclobémide', 'phénelzine', 'tranylcypromine', 'sélégiline', 'rasagiline'],
  benzodiazepine: ['diazépam', 'alprazolam', 'lorazépam', 'bromazépam', 'clonazépam', 'oxazépam', 'lormétazépam', 'prazépam', 'clorazépate', 'midazolam', 'nitrazépam', 'clobazam'],
  opioide: ['tramadol', 'morphine', 'codéine', 'oxycodone', 'fentanyl', 'hydromorphone', 'buprénorphine', 'méthadone', 'tilidine', 'tapentadol'],
  fluoroquinolone: ['ciprofloxacine', 'lévofloxacine', 'moxifloxacine', 'ofloxacine', 'norfloxacine'],
  macrolide: ['clarithromycine', 'érythromycine', 'azithromycine', 'roxithromycine'],
  corticoide: ['prednisone', 'prednisolone', 'méthylprednisolone', 'dexaméthasone', 'bétaméthasone'],
  diuretique: ['furosémide', 'bumétanide', 'torasémide', 'hydrochlorothiazide', 'chlortalidone', 'indapamide', 'spironolactone'],
};
const membersOf = (cls) => MEMBERS[cls] || [cls];

const checkOriginalRules = () => {
  let count = 0;
  for (const [left, right, severity] of ORIGINAL_RULES) {
    for (const a of membersOf(left)) {
      for (const b of membersOf(right)) {
        const alert = findInteractions([a], [b]).find((i) => i.drug1Name === a && i.drug2Name === b);
        assert.ok(alert, `alerte disparue : ${a} + ${b}`);
        assert.ok(RANK[alert.severity] <= RANK[severity], `alerte moins grave : ${a} + ${b} (${alert.severity}, avant ${severity})`);
        assert.ok(alert.desc && alert.isNewVsCurrent);
        count++;
      }
    }
  }
  return count;
};
const pairOf = (a, b) => findInteractions([a, b]).find((i) => [a, b].includes(i.drug1Name) && [a, b].includes(i.drug2Name));

test('sans la base : les 25 règles de secours servent seules, et le contrôle le dit', () => {
  assert.equal(getInteractionBaseStatus(), 'idle');
  assert.equal(DRUG_INTERACTIONS.length, 25);
  assert.equal(checkOriginalRules(), 616);
  const safety = checkPrescriptionSafety({ prescribed: ['Marcoumar', 'Nurofen 400'] });
  assert.equal(safety.interactions[0].source, 'app');
  assert.notEqual(safety.baseStatus, 'ready');
  assert.match(FALLBACK_NOTICE, /n'est pas chargée.*25/);
});

test('chargement en échec : état « error », règles de secours, confirmation demandée', async (t) => {
  t.mock.method(console, 'error', () => {});
  assert.equal(await loadInteractionBase(() => Promise.reject(new Error('réseau'))), null);
  assert.equal(getInteractionBaseStatus(), 'error');
  assert.equal(getInteractionBase(), null);
  const safety = checkPrescriptionSafety({ prescribed: ['Xarelto 20 mg', 'ibuprofène 600'] });
  assert.equal(safety.baseStatus, 'error');
  assert.equal(safety.interactions[0].severity, 'high');

  const asked = [];
  globalThis.window = { confirm: (message) => { asked.push(message); return false; } };
  t.after(() => { delete globalThis.window; });
  assert.equal(confirmPrescriptionSafety(checkPrescriptionSafety({ prescribed: ['paracétamol'] })), false);
  assert.ok(asked[0].includes(FALLBACK_NOTICE));
});

test("un échec n'est pas définitif : l'appel suivant charge la base", async () => {
  const base = await loadInteractionBase();
  assert.equal(getInteractionBaseStatus(), 'ready');
  assert.equal(base, getInteractionBase());
  assert.equal(await loadInteractionBase(), base);
});

test("avec la base : aucune des alertes d'origine ne disparaît ni ne devient moins grave", () => {
  assert.equal(checkOriginalRules(), 616);
});

test('une seule alerte par couple, la plus grave ; le texte officiel garde sa source', () => {
  const alerts = findInteractions(['Zocor 40 mg'], ['Biclar 500']);
  assert.equal(alerts.length, 1);
  const [alert] = alerts;
  assert.equal(alert.severity, 'critical');
  assert.equal(alert.source, 'ansm');
  assert.equal(alert.levelLabel, 'Contre-indication');
  assert.ok(alert.page > 0 && alert.official && alert.more.every((m) => RANK[m.severity] >= 0));
  // Règle d'origine plus grave que le thésaurus : elle reste en tête, le texte officiel suit.
  const own = pairOf('allopurinol', 'azathioprine');
  assert.equal(own.severity, 'critical');
  assert.ok([own, ...own.more].some((i) => i.source === 'ansm'));
});

test('marques belges reconnues', () => {
  const base = getInteractionBase();
  const names = (text) => [...base.identify(text).ids].map((id) => base.substances[id]).sort();
  const expected = {
    'Dafalgan Forte 1 g': ['paracetamol'], 'Nurofen 400 mg': ['ibuprofene'], 'Eliquis 5 mg': ['apixaban'], 'Xarelto 20 mg': ['rivaroxaban'],
    'Zocor 40': ['simvastatine'], 'Cordarone 200 mg': ['amiodarone'], 'Tradonal Odis 50': ['tramadol'], 'Sipralexa 10 mg': ['escitalopram'],
    'Lasix 40': ['furosemide'], 'Pantomed 40 mg': ['pantoprazole'], 'Coversyl Plus 5/1,25 mg': ['indapamide', 'périndopril'],
  };
  for (const [text, substances] of Object.entries(expected)) assert.deepEqual(names(text), substances, text);
  const all = [...Object.keys(expected), 'Marcoumar 3 mg', 'Sintrom 4 mg', 'Emconcor 5 mg', 'Biclar Uno 500', 'Asaflow 80 mg', 'Tritace 5', 'Medrol 32'];
  const safety = checkPrescriptionSafety({ prescribed: all });
  assert.deepEqual(safety.unknownDrugs, []);
});

test('marques belges : niveau attendu', () => {
  const expected = [
    ['Marcoumar 3 mg', 'Nurofen 400 mg', 'high'], ['Sintrom 4 mg', 'Cordarone 200 mg', 'medium'], ['Eliquis 5 mg', 'Nurofen 400', 'high'],
    ['Xarelto 20 mg', 'Nurofen 400', 'high'], ['Emconcor 5 mg', 'verapamil', 'critical'], ['Zocor 40 mg', 'Biclar 500', 'critical'],
    ['Tradonal 50 mg', 'Xanax 0,5 mg', 'high'], ['Marcoumar', 'Dafalgan 1 g', 'medium'],
  ];
  for (const [a, b, severity] of expected) assert.equal(pairOf(a, b)?.severity, severity, `${a} + ${b}`);
});

test('écriture libre : accents, casse, dosage, sel, néerlandais et anglais', () => {
  const base = getInteractionBase();
  const ids = (text) => [...base.identify(text).ids].sort((a, b) => a - b);
  for (const [a, b] of [
    ['AMIODARONE', 'amiodarone chlorhydrate 200 mg'], ['Énalapril', 'enalapril maleaat 20 mg'], ['atorvastatine', 'Atorvastatin calcium 40mg'],
    ['métoprolol', 'metoprolol succinate'], ['ciprofloxacine', 'Ciprofloxacin 500'], ['losartan', 'losartan potassium 50 mg'],
  ]) assert.deepEqual(ids(a), ids(b), `${a} / ${b}`);
  // Le potassium du losartan n'est qu'un sel ; celui d'un supplément compte.
  assert.equal(ids('losartan potassium').length, 1);
  assert.equal(ids('chlorure de potassium 1 g').length, 1);
});

test('associations fixes : chaque substance compte, et deux boîtes identiques ne « réagissent » pas entre elles', () => {
  const base = getInteractionBase();
  const count = (text) => base.identify(text).ids.size;
  for (const text of ['Zaldiar', 'Coversyl Plus', 'Entresto', 'Bactrim Forte', 'metformine/sitagliptine', 'amlodipine + valsartan']) assert.equal(count(text), 2, text);
  assert.equal(pairOf('Zaldiar', 'Xanax')?.severity, 'high'); // par le tramadol
  assert.ok(pairOf('Zaldiar', 'Marcoumar')); // par le paracétamol et le tramadol
  assert.equal(pairOf('Entresto', 'ramipril')?.severity, 'critical'); // par le sacubitril
  assert.equal(findInteractions(['Zaldiar', 'Zaldiar']).filter((i) => i.source === 'ansm' && i.drug2Name === 'Zaldiar').length, 0);
});

test('couples sans interaction : rien dans le résultat', () => {
  for (const [a, b] of [
    ['paracétamol', 'amoxicilline'], ['pantoprazole', 'paracétamol'], ['amlodipine', 'paracétamol'], ['montélukast', 'paracétamol'],
    ['ibuprofène', 'amoxicilline'], ['metformine', 'paracétamol'], ['rosuvastatine', 'amlodipine'],
  ]) {
    assert.ok(getInteractionBase().identify(a).known && getInteractionBase().identify(b).known, 'le test ne vaut que pour des noms reconnus');
    assert.deepEqual(findInteractions([a], [b]), [], `${a} + ${b}`);
  }
});

test('médicament non reconnu : signalé, jamais ignoré', () => {
  const safety = checkPrescriptionSafety({ prescribed: ['Jardiance 10 mg', 'Zzyzxol 5', 'Dafalgan'], current: ['Valtran', 'Xarelto'] });
  assert.deepEqual(safety.unknownDrugs, ['Jardiance 10 mg', 'Zzyzxol 5']);
  assert.deepEqual(safety.unknownCurrent, ['Valtran']);
  // Une seule des deux substances est au thésaurus : contrôle partiel.
  assert.deepEqual(checkPrescriptionSafety({ prescribed: ['metformine / empagliflozine'] }).partialDrugs, ['metformine / empagliflozine']);
});

test("aspirine : une faible dose lisible change le niveau, une dose illisible garde le plus grave", () => {
  const level = (aspirin) => pairOf(aspirin, 'Marcoumar').severity;
  assert.equal(level('acide acétylsalicylique 1 g'), 'critical');
  assert.equal(level('acide acétylsalicylique'), 'critical');
  assert.equal(level('Asaflow 80 mg'), 'high');
});

test('voie locale : indicative, sauf quand le thésaurus la vise ou qu\'une règle de secours existe', () => {
  const base = getInteractionBase();
  const [gel] = base.findBetween(base.identify('Voltaren Emulgel'), base.identify('Eliquis'));
  assert.equal(gel.severity, 'low');
  assert.match(gel.levelLabel, /^Voie locale \(par voie générale : association déconseillée\)$/);
  assert.equal(pairOf('Voltaren Emulgel', 'Eliquis').severity, 'high'); // règle de secours, gardée
  assert.equal(base.findBetween(base.identify('timolol collyre'), base.identify('vérapamil'))[0].severity, 'high'); // « y compris collyres »
  assert.equal(base.findBetween(base.identify('Daktarin gel buccal'), base.identify('Sintrom'))[0].severity, 'critical');
});

test("substance ajoutée par l'app : l'alerte dit qu'elle n'est pas dans le thésaurus", () => {
  const alert = pairOf('Marcoumar', 'fluconazole');
  assert.match([alert, ...alert.more].map((i) => i.note).join(' '), /ne figure pas dans le thésaurus/);
});

test('ordre des médicaments sans effet, et tri du plus grave au moins grave', () => {
  const list = ['Asaflow 80 mg', 'Emconcor 5', 'Zocor 40', 'Coversyl plus', 'Eliquis 5 mg', 'Sipralexa 10', 'Lasix 40', 'Cordarone 200', 'Xanax 0,5', 'Zaldiar'];
  const read = (drugs) => findInteractions(drugs).map((i) => [[i.drug1Name, i.drug2Name].sort().join(' + '), i.severity].join(' ')).sort();
  assert.deepEqual(read(list), read([...list].reverse()));
  const severities = findInteractions(list).map((i) => RANK[i.severity]);
  assert.deepEqual(severities, [...severities].sort());
});

test("les avis disent la source, la date et la limite, jamais l'absence de risque", () => {
  assert.match(LIMITED_LIST_NOTICE, /ANSM/);
  assert.match(LIMITED_LIST_NOTICE, /15 septembre 2023/);
  assert.match(LIMITED_LIST_NOTICE, /française/);
  assert.match(LIMITED_LIST_NOTICE, /ne prouve pas l'absence de risque/);
  assert.match(JSON.stringify(SOURCE), /2023/);
});
