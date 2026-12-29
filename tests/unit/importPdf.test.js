import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { classify, findDate, readAnalysis, toPatient } from '../../src/components/import/parse/pdfRecord.js';
import { readPdfLines, toLines } from '../../src/components/import/parse/pdfText.js';
import { dossierPdf } from '../../src/components/dossier/dossierPdf.js';
import { plain as westernText } from '../../src/lib/paper.js';
import { nissOf } from './importFixtures.js';

const today = '2026-12-25';
/** Lignes d'un PDF : « # » devant un titre plus grand. */
const lines = (text) => text.trim().split('\n').map((line) => line.replace(/^\s+/, '')).filter(Boolean)
  .map((line) => ({ page: 1, text: line.replace(/^# /, '').replace(/ \| ?/g, '\t'), size: line.startsWith('# ') ? 14 : 10 }));
const read = (text) => {
  const found = classify(lines(text), today);
  return { ...found, patient: toPatient(found, { today, file: { name: 'dossier.pdf', base64: 'JVBERi0=' } }) };
};
const niss = nissOf('491115', 123);
const dotted = niss.replace(/(\d\d)(\d\d)(\d\d)(\d{3})(\d\d)/, '$1.$2.$3-$4.$5');

test('dossier français : chaque rubrique va dans sa fiche', () => {
  const { patient, isLab } = read(`
    # Dossier médical
    Nom : Delvaux
    Prénom : Marc
    Date de naissance : 15/11/1949
    N° national : ${dotted}
    Sexe : Homme
    # Allergies
    Pénicilline (œdème, 1995), latex
    # Problèmes actifs
    - Hypertension artérielle (I10) depuis 2011
    - Diabète de type 2, 12/03/2016
    # Antécédents
    Pneumonie en mars 2003
    # Antécédents chirurgicaux
    04/05/1965 Appendicectomie
    # Antécédents familiaux
    Infarctus chez le père
    # Traitement en cours
    Bisoprolol 2,5 mg compr. 1 le matin depuis le 01/03/2011
    Metformine 850 mg : 1 matin et soir
    Amoxicilline 500 mg arrêté le 12/02/2024
    # Vaccins
    20/11/2025 Prevenar 20 (lot AB-123)
    Grippe
    # Paramètres
    12/12/2026 TA 142/84 mmHg, poids 84,5 kg
    # Consultations
    12/12/2026 10:15 Contrôle de la tension
    Anamnèse : se sent bien
    pas de vertige
    Examen : TA 138/80, cœur régulier
    Diagnostic : hypertension contrôlée
    Traitement : bisoprolol inchangé
    03/09/2026 Genou droit
    Douleur à la marche.
    # Remarques diverses
    Habite au 3e étage`);
  assert.equal(isLab, false);
  const { identity } = patient;
  assert.deepEqual([identity.family, identity.given, identity.birthDate, identity.niss, identity.gender], ['Delvaux', ['Marc'], '1949-11-15', niss, 'male']);
  assert.deepEqual(patient.allergies.map(({ title, notes }) => [title, notes.split('\n')[0]]), [['Pénicilline', 'Réaction : œdème'], ['latex', "Repris d'un PDF"]]);
  assert.deepEqual(patient.history.map(({ title, type, date_onset: at, icd10_code: code, is_active: on }) => [title, type, at, code, on]), [
    ['Hypertension artérielle', 'maladie_chronique', undefined, 'I10', true], ['Diabète de type 2', 'maladie_chronique', '2016-03-12', undefined, true],
    ['Pneumonie', 'maladie_passee', undefined, undefined, false], ['Appendicectomie', 'chirurgie', '1965-05-04', undefined, false], ['Infarctus chez le père', 'antecedent_familial', undefined, undefined, false],
  ]);
  assert.match(patient.history[0].notes, /Date : 2011/);
  assert.match(patient.history[2].notes, /Date : 03\/2003/);
  assert.deepEqual(patient.medications.map((m) => [m.name, m.frequency, m.startDate, m.endDate, m.archived]), [
    ['Bisoprolol 2,5 mg compr.', '1 le matin', '2011-03-01', '', false], ['Metformine 850 mg', '1 matin et soir', '', '', false], ['Amoxicilline 500 mg', '', '', '2024-02-12', true],
  ]);
  assert.deepEqual(patient.vaccinations.map((v) => [v.vaccine_name, v.vaccine_type, v.vaccination_date, v.lot_number]), [['Prevenar 20', 'PNEUMOCOQUE', '2025-11-20', 'AB-123']]);
  assert.ok(patient.warnings.some((w) => w.startsWith('Vaccin sans date complète : Grippe')));
  assert.deepEqual(patient.consultations.map((c) => [c.date_consultation.slice(0, 10), c.motif]), [['2026-12-12', 'Contrôle de la tension'], ['2026-09-03', 'Genou droit']]);
  const [visit] = patient.consultations;
  assert.equal(new Date(visit.date_consultation).getHours(), 10);
  assert.match(visit.anamnese, /^se sent bien\npas de vertige/);
  assert.deepEqual([visit.examen_clinique, visit.diagnostic, visit.prescriptions], ['TA 138/80, cœur régulier', 'hypertension contrôlée', 'bisoprolol inchangé']);
  assert.deepEqual(patient.vitals.map((v) => [v.measured_at.slice(0, 10), v.systolic_bp, v.weight, Boolean(v.consultation)]).sort(), [['2026-12-12', 138, undefined, true], ['2026-12-12', 142, 84.5, false]]);
  const [rest, original] = patient.documents;
  assert.match(rest.file.text, /Remarques diverses\nHabite au 3e étage/);
  assert.match(rest.file.text, /Vaccin\nGrippe/);
  assert.deepEqual([original.file.mime, original.title], ['application/pdf', 'dossier']);
});

test('dossier néerlandais et tableaux', () => {
  const { patient } = read(`
    # Patiëntendossier
    Naam: Van den Berg
    Voornaam: Lotte
    Geboortedatum: 3 mei 1980
    Geslacht: vrouw
    # Allergieën
    Geen gekende allergieën
    # Actieve problemen
    Probleem | Sinds | Opmerking
    Astma | 2005 | licht
    # Huidige medicatie
    Geneesmiddel | Dosering | Startdatum | Einddatum
    Ventolin 100 µg | 2 puffs zo nodig | 01/02/2015 | 
    Medrol 32 mg | 1/dag | 01/02/2015 | 10/02/2015
    # Vaccinaties
    Datum | Vaccin | Lotnummer
    14/10/2025 | Vaxigrip Tetra | X1Y2Z3
    # Raadplegingen
    10-06-2026: hoesten
    Onderzoek: longen vrij
    Besluit: virale infectie`);
  assert.deepEqual([patient.identity.family, patient.identity.given, patient.identity.birthDate, patient.identity.gender], ['Van den Berg', ['Lotte'], '1980-05-03', 'female']);
  assert.deepEqual([patient.allergies.length, patient.warnings], [0, ['Allergies : le PDF dit « Geen gekende allergieën ». À confirmer avec le patient.']]);
  assert.deepEqual(patient.history.map((h) => [h.title, h.type, h.notes.split('\n')[0]]), [['Astma', 'maladie_chronique', 'licht']]);
  assert.deepEqual(patient.medications.map((m) => [m.name, m.frequency, m.startDate, m.endDate, m.archived]), [['Ventolin 100 µg', '2 puffs zo nodig', '2015-02-01', '', false], ['Medrol 32 mg', '1/dag', '2015-02-01', '2015-02-10', true]]);
  assert.deepEqual(patient.vaccinations.map((v) => [v.vaccine_name, v.vaccine_type, v.vaccination_date, v.lot_number]), [['Vaxigrip Tetra', 'GRIPPE', '2025-10-14', 'X1Y2Z3']]);
  assert.deepEqual(patient.consultations.map((c) => [c.motif, c.examen_clinique, c.diagnostic]), [['hoesten', 'longen vrij', 'virale infectie']]);
});

test('résultat de laboratoire : le laboratoire, la demande, le jour et chaque valeur', () => {
  const { patient, isLab } = read(`
    # Laboratoire du Parc
    N° INAMI 8-12345-67-998
    Patient : Delvaux Marc
    Né le 15/11/1949
    N° de demande : 24-000123
    Prélevé le : 02/12/2026 07:30
    HEMATOLOGIE
    Analyse | Résultat | Unité | Valeurs de référence
    Hémoglobine | 9,8 | g/dL | 12,0 - 16,0
    Plaquettes | 250 | 10³/µL | 150 - 400
    CHIMIE
    Glucose 92 mg/dL 70 - 110
    Créatinine * 1,45 mg/dL (0.70 - 1.20)
    CRP < 0,5 mg/L < 5
    Nitrites urinaires négatif
    Commentaire : à contrôler dans un mois`);
  assert.equal(isLab, true);
  const [lab] = patient.labs;
  assert.deepEqual([patient.labs.length, lab.laboratory_name, lab.laboratory_code, lab.order_number, lab.sample_date.slice(0, 10)], [1, 'Laboratoire du Parc', '81234567998', '24-000123', '2026-12-02']);
  assert.deepEqual(lab.results.map((r) => [r.name, r.value, r.unit, r.reference_low, r.reference_high, r.flag]), [
    ['Hémoglobine', '9,8', 'g/dL', 12, 16, 'low'], ['Plaquettes', '250', '10³/µL', 150, 400, 'normal'], ['Glucose', '92', 'mg/dL', 70, 110, 'normal'],
    ['Créatinine', '1,45', 'mg/dL', 0.7, 1.2, 'high'], ['CRP', '< 0,5', 'mg/L', undefined, 5, undefined], ['Nitrites urinaires', 'négatif', undefined, undefined, undefined, undefined],
  ]);
  assert.match(patient.documents[0].file.text, /à contrôler dans un mois/);
  assert.equal(patient.documents[1].document_type, 'resultat_labo');
});

test('ce qui est douteux reste un texte', () => {
  for (const text of ['Page 1 / 3', 'Rue du Parc 12', 'Tél. 02 000 00 00', 'Patient vu 3 fois', 'Bisoprolol 2,5 mg 1 co le matin']) assert.equal(readAnalysis(text), null, text);
  const { patient } = read(`
    # Laboratoire
    Hémoglobine 9,8 g/dL 12 - 16
    # Allergies
    Aucune allergie connue
    # Vaccins
    12/12/2099 Prevenar`);
  assert.deepEqual([patient.labs.length, patient.allergies.length, patient.vaccinations.length], [0, 0, 0], 'sans date, sans allergie, dans le futur');
  assert.match(patient.documents[0].file.text, /Hémoglobine.*Aucune allergie connue.*Prevenar/s);
  const mixed = read(`# Dossier médical\nNISS ${niss}\nMédecin ${nissOf('600101', 1)}\n# Allergies\nLatex`).patient;
  assert.equal(mixed.identity.niss, null);
  assert.ok(mixed.warnings.some((w) => w.includes('plusieurs numéros nationaux')));
});

test('le médecin change le rangement d’une ligne', () => {
  const found = classify(lines('# Antécédents\nAspirine (urticaire)\nNote sans importance'), today);
  found.entries[0].kind = 'allergie';
  found.entries[1].kind = 'texte';
  const patient = toPatient(found, { today });
  assert.deepEqual([patient.allergies[0].title, patient.history.length], ['Aspirine', 0]);
  assert.match(patient.documents[0].file.text, /Note sans importance/);
});

test('dates écrites de plusieurs façons', () => {
  const iso = (text) => findDate(text, today)?.iso ?? findDate(text, today)?.text;
  assert.deepEqual(['le 3/5/2020', '2020-05-03', '3 mai 2020', '1er août 2020', '03.05.98', 'mars 2019', '05/2006', 'depuis 2011', '31/02/2020', '2,5 mg', 'Prevenar 20'].map(iso),
    ['2020-05-03', '2020-05-03', '2020-05-03', '2020-08-01', '1998-05-03', '03/2019', '05/2006', '2011', undefined, undefined, undefined]);
});

test('les morceaux d’une page se remettent en lignes, les colonnes restent séparées', () => {
  const at = (str, x, y, width = str.length * 5) => ({ str, width, height: 10, transform: [10, 0, 0, 10, x, y] });
  const made = toLines([at('9,8', 200, 700), at('Hémo', 40, 700.4), at('globine', 60, 700), at('Titre', 40, 760), { str: 'COPIE', width: 90, transform: [0, 40, -40, 0, 100, 300] }], 842);
  assert.deepEqual(made.map(({ text }) => text), ['Titre', 'Hémoglobine\t9,8']);
});

const dutch = JSON.parse(fs.readFileSync(new URL('../../src/i18n/nl.json', import.meta.url))).phrases;
for (const [language, say] of [['français', (text) => text], ['néerlandais', (text) => dutch[text] ?? text]]) test(`un dossier exporté en PDF par FluxMed se relit, page après page : ${language}`, async () => {
  const visits = Array.from({ length: 30 }, (_, i) => ({
    id: `c${i}`, date_consultation: `2026-0${1 + (i % 9)}-1${i % 9}T09:30:00.000Z`, statut: 'Completee', motif: `Visite ${i}`, anamnese: 'Se sent bien.\nPas de vertige.', examen_clinique: 'Cœur régulier', diagnostic: 'Hypertension', prescriptions: 'Bisoprolol inchangé', author: 'Tom Janssens',
  }));
  visits[3].dessins = [{ id: 'd', modele: 'dos', elements: [{ couleur: 'rouge', points: '10,10 40,60 80,20' }, { x: 120, y: 90, texte: 'Douleur' }], legende: 'Dessin : Dos. 1. Douleur' }];
  const doc = dossierPdf({
    name: 'Marc Delvaux', niss: dotted, doctor: { full_name: 'Claire Fontaine', numero_inami: '1-00000-01-004' }, now: new Date('2026-12-25T10:00:00Z'), notes: [],
    patient: { birthDate: '1949-11-15', gender: 'male', groupe_sanguin: 'O+' },
    allergies: [{ label: 'Pénicilline', reaction: 'œdème' }, { label: 'Latex' }],
    medications: [{ name: 'Bisoprolol 2,5 mg', frequency: '1 le matin', startDate: '2011-03-01' }, { name: 'Apixaban 5 mg', frequency: '1 matin et soir', notes: 'Cardiologue' }, { name: 'Medrol 32 mg', frequency: '1 par jour', startDate: '2015-02-01', endDate: '2015-02-10', archived: true }],
    records: {
      MedicalHistory: [{ type: 'maladie_chronique', title: 'Hypertension', icd10_code: 'I10', date_onset: '2011-03-01' }, { type: 'maladie_chronique', title: 'Diabète de type 2' }, { type: 'maladie_passee', title: 'Pneumonie', date_onset: '2003-03-04', notes: 'Hospitalisé' }, { type: 'chirurgie', title: 'Appendicectomie', date_onset: '1965-05-04' }],
      Vaccination: [{ vaccine_name: 'Prevenar 20', vaccination_date: '2025-11-20', lot_number: 'AB-123' }, { vaccine_name: 'Vaxigrip', vaccination_date: '2026-10-01' }],
      Consultation: visits,
      VitalSigns: [{ consultation_id: 'c5', measured_at: '2026-06-15T09:30:00.000Z', systolic_bp: 130, diastolic_bp: 80, weight: 82.5 }, { measured_at: '2026-10-01T08:00:00.000Z', systolic_bp: 142, diastolic_bp: 84, weight: 84.5 }],
      LabResult: [{ laboratory_name: 'Laboratoire du Parc', order_number: 'D-42', sample_date: '2026-12-02T07:00:00.000Z', results: [{ name: 'HbA1c', value: '7,1', unit: '%', reference_high: 6, flag: 'high' }, { name: 'Créatinine', value: '1,12', unit: 'mg/dL', reference_low: 0.7, reference_high: 1.2 }] }],
    },
  }, { jsPDF, autoTable, say });
  const { lines: made, pages, emptyPages } = await readPdfLines(new Uint8Array(doc.output('arraybuffer')));
  assert.ok(pages > 2);
  assert.equal(emptyPages, 0);
  const patient = toPatient(classify(made, today), { today });
  assert.deepEqual([patient.identity.family, patient.identity.niss, patient.identity.birthDate, patient.identity.gender], ['Marc Delvaux', niss, '1949-11-15', 'male']);
  assert.deepEqual(patient.allergies.map((a) => a.title), ['Pénicilline', 'Latex']);
  assert.deepEqual(patient.history.map((h) => [h.title, h.type, h.date_onset]), [
    ['Hypertension', 'maladie_chronique', '2011-03-01'], ['Diabète de type 2', 'maladie_chronique', undefined], ['Pneumonie', 'maladie_passee', '2003-03-04'], ['Appendicectomie', 'chirurgie', '1965-05-04'],
  ]);
  assert.deepEqual(patient.medications.map((m) => [m.name, m.frequency, m.startDate, m.archived]), [['Bisoprolol 2,5 mg', '1 le matin', '2011-03-01', false], ['Apixaban 5 mg', '1 matin et soir', '', false], ['Medrol 32 mg', '1 par jour', '2015-02-01', true]]);
  assert.deepEqual(patient.vaccinations.map((v) => [v.vaccine_name, v.lot_number]), [['Vaxigrip', undefined], ['Prevenar 20', 'AB-123']]);
  assert.equal(patient.consultations.length, 30);
  assert.ok(patient.consultations.every((c) => /^Visite \d+$/.test(c.motif) && c.diagnostic === 'Hypertension' && c.prescriptions === 'Bisoprolol inchangé' && c.examen_clinique.startsWith('Cœur régulier')));
  assert.deepEqual(patient.consultations.map((c) => c.examen_clinique).filter((text) => text !== 'Cœur régulier'), ['Cœur régulier\nTension 130/80 mmHg, poids 82,5 kg'], 'les mesures restent lisibles, à part');
  assert.deepEqual(patient.vitals.map((v) => [v.systolic_bp, v.weight]), [[130, 82.5], [142, 84.5]], 'celles de la consultation reviennent aussi, une seule fois');
  assert.deepEqual(patient.labs.map((l) => [l.laboratory_name, l.order_number, l.sample_date.slice(0, 10), l.results.map((r) => [r.name, r.value, r.flag])]), [['Laboratoire du Parc', 'D-42', '2026-12-02', [['HbA1c', '7,1', 'high'], ['Créatinine', '1,12', 'normal']]]]);
});

test('un signe que la police ne connaît pas est remplacé, jamais dessiné en carré', () => {
  assert.equal(westernText('Œdème ≥ 3 μg, Łukasz Šimić, 日本 €'), 'Œdème >= 3 µg, ?ukasz Šimic, ?? €');
});

test('un pied de page ne devient jamais un médicament', () => {
  const body = lines(`Nom : Delvaux\nNé le : 15/11/1949\n# Traitement en cours\nBisoprolol 2,5 mg\nMarc Delvaux 15/11/1949`);
  const { entries } = classify([...body, { page: 1, text: 'Cabinet du Chêne', size: 8, edge: true }], today);
  assert.deepEqual(entries.filter((e) => e.kind === 'traitement').map((e) => e.text), ['Bisoprolol 2,5 mg']);
});

test('une ligne démesurée reste un texte et ne fige pas l’écran', () => {
  const long = ['a1 '.repeat(40_000), '-'.repeat(100_000), `Traitement en cours : ${'1 mg '.repeat(20_000)}`, `12/12/2026 ${'TA 1'.repeat(20_000)}`];
  const started = performance.now();
  const found = classify([...lines('# Consultations\n12/12/2026 Contrôle'), ...long.map((text) => ({ page: 1, text, size: 10 }))], today);
  found.entries.push(...long.flatMap((text, i) => ['allergie', 'traitement', 'labo', 'vaccin', 'mesure'].map((kind) => ({ id: `x${i}${kind}`, page: 1, kind, text }))));
  const patient = toPatient(found, { today });
  assert.ok(performance.now() - started < 1500, `${Math.round(performance.now() - started)} ms`);
  assert.deepEqual([patient.allergies.length, patient.medications.length, patient.labs.length], [0, 0, 0]);
});
