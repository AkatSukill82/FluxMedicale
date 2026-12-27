import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { describeAllergies, mergeAllergies, toDrugList } from '../../src/components/prescriptions/drugSafety.js';
import { classify, indexPatients } from '../../src/components/import/matching.js';
import { hasSamePerson } from '../../src/components/patients/duplicates.js';
import { ERASED } from '../../base44/shared/retention.ts';
import { joinPatients, kindOf, MERGED_FIELDS, OTHER_KIND, sortLinks, twinsIn } from '../../base44/shared/patientMerge.ts';

const TODAY = '2026-12-27';
const join = (keep, other, ...taken) => joinPatients(keep, other, new Set(taken), TODAY);
const schema = JSON.parse(readFileSync(new URL('../../base44/entities/Patient.jsonc', import.meta.url), 'utf8'));

test('chaque champ de la fiche est réuni, ou laissé pour une raison écrite ici', () => {
  const left = {
    'propre à chaque dossier': ['creation_ref', 'last_accessed_at', 'last_accessed_by', 'fusionne_dans', 'fusionne_le', 'fusionne_par', 'fusion_avec', 'fusion_etape'],
    'le même dans les deux, sinon refus': ['cabinet_id', 'partage_note_le', 'partage_note_par', 'partage_medecin_id', 'partage_cabinet_id', 'partage_en_cours', 'processing_restricted'],
  };
  const known = [...MERGED_FIELDS, ...Object.values(left).flat()];
  assert.deepEqual(Object.keys(schema.properties).filter((field) => !known.includes(field)), [], 'dites ce que devient ce champ dans base44/shared/patientMerge.ts');
  assert.deepEqual(MERGED_FIELDS.filter((field) => !schema.properties[field]), []);
});

test('une case vide prend la valeur de l’autre, sans question ni note', () => {
  const other = {
    gender: 'female', address: [{ line: ['Rue Neuve 2'], postalCode: '1000', city: 'Bruxelles', country: 'BE' }], telecom: [{ system: 'phone', use: 'home', value: '081 00 00 10' }],
    mutuelle: 'Mutualité inventée', numero_mutuelle: '12', bim: false, bim_note_le: '2026-01-01', trusted_person: { name: 'Rose' }, insurance_regime: 'SNCB', groupe_sanguin: 'A+',
  };
  const { changes, differences } = join({ gender: 'unknown', telecom: [], insurance_regime: 'MUTUELLE_BE' }, other);
  assert.deepEqual(differences, []);
  for (const [field, value] of Object.entries(other)) assert.deepEqual(changes[field], value, field);
  assert.equal(changes.notes_importantes, undefined);
  assert.deepEqual(join(other, { gender: 'unknown', address: [], mutuelle: '', insurance_status: 'NON_VERIFIE' }).changes, {}, 'un dossier vide ne change rien');
});

test('même valeur écrite autrement : pas de question', () => {
  const pairs = [
    [{ name: [{ family: 'D’Hondt', given: ['Léa'] }] }, { name: [{ family: "d'hondt", given: ['LEA'] }] }],
    [{ telecom: [{ system: 'phone', value: '0470 00 00 10' }] }, { telecom: [{ system: 'phone', value: '+32470000010' }] }],
    [{ telecom: [{ system: 'phone', use: 'mobile', value: '0470 00 00 10' }, { system: 'phone', value: '0471 00 00 10' }] }, { telecom: [{ system: 'phone', use: 'mobile', value: '0471000010' }] }],
    [{ address: [{ line: ['Rue Neuve, 2'], city: 'Namur' }] }, { address: [{ line: ['rue neuve 2'], city: 'NAMUR', country: 'BE' }] }],
    [{ birthDate: '1980-05-02' }, { birthDate: '1980-05-02T00:00:00Z' }],
  ];
  for (const [keep, other] of pairs) assert.deepEqual([join(keep, other).differences, join(keep, other).changes], [[], {}], JSON.stringify(keep));
  assert.equal(join({ groupe_sanguin: 'A+' }, { groupe_sanguin: 'A-' }).differences.length, 1, 'le signe compte');
  assert.deepEqual(join({ mutuelle: 'Une' }, { mutuelle: 'Une', numero_mutuelle: '12' }).changes, { numero_mutuelle: '12' });
});

test('valeurs différentes : la fiche gardée reste, ou celle que le médecin prend ; l’autre va dans les notes', () => {
  const keep = { mutuelle: 'Une', name: [{ use: 'official', family: 'Dubois', given: ['Anne'] }, { use: 'maiden', family: 'Leroy' }], bim: true, bim_note_le: '2025-01-01' };
  const other = { mutuelle: 'Deux', numero_mutuelle: '22', name: [{ family: 'Dubois', given: ['Anna'] }], bim: false, bim_note_le: '2026-01-01' };
  const kept = join(keep, other).changes;
  assert.deepEqual([kept.mutuelle, kept.numero_mutuelle, kept.name, kept.bim], [undefined, undefined, undefined, undefined], 'le numéro de l’autre mutuelle ne vient pas seul');
  assert.equal(kept.notes_importantes, "Gardé de l'autre dossier, réuni le 27/12/2026 :\nNom : Anna Dubois\nMutuelle : Deux, 22\nIntervention majorée (BIM) : Non");
  const taken = join(keep, other, 'mutuelle', 'name', 'bim').changes;
  assert.deepEqual([taken.mutuelle, taken.numero_mutuelle, taken.name, taken.bim, taken.bim_note_le], ['Deux', '22', [other.name[0], keep.name[1]], false, '2026-01-01']);
  assert.match(taken.notes_importantes, /Nom : Anne Dubois\nMutuelle : Une\nIntervention majorée \(BIM\) : Oui$/);
});

test('allergies : aucune ne se perd, et « aucune allergie » ne cache pas celle de l’autre dossier', () => {
  const status = (keep, other) => {
    const text = join({ allergies: keep }, { allergies: other }).changes.allergies ?? keep;
    const { status: found, label } = describeAllergies({ allergies: mergeAllergies({ freeText: text }), freeText: text });
    return [found, label];
  };
  assert.deepEqual(status('Aucune allergie connue', 'Pénicilline (éruption, 2009)'), ['known', 'Pénicilline (éruption, 2009)']);
  assert.deepEqual(status('Pénicilline', 'Aucune allergie connue'), ['known', 'Pénicilline']);
  assert.deepEqual(status('Pénicilline', 'pénicilline, latex'), ['known', 'Pénicilline, latex']);
  assert.deepEqual(status('', 'Latex'), ['known', 'Latex']);
  assert.deepEqual(status('Aucune allergie connue', 'aucune allergie connue')[0], 'none');
});

test('antécédents, notes et volontés : les deux textes restent', () => {
  const text = (field, keep, other) => join({ [field]: keep }, { [field]: other }).changes[field] ?? keep;
  assert.equal(text('antecedents_medicaux', 'Diabète\nAsthme', 'asthme\nHTA'), 'Diabète\nAsthme\nHTA');
  assert.equal(text('notes_importantes', 'Pas de diabète', 'Diabète'), 'Pas de diabète\nDiabète', 'une phrase contenue dans une autre peut dire le contraire');
  assert.equal(text('care_wishes', 'Refuse la réanimation', 'Refuse la réanimation\nPas de sonde'), 'Refuse la réanimation\nPas de sonde');
});

test('traitements : listes et anciens textes se réunissent, sans double', () => {
  const list = (...names) => JSON.stringify(names.map((name, i) => ({ id: `m${i}`, name, archived: false })));
  const drugs = (keep, other) => join({ medicaments_actuels: keep }, { medicaments_actuels: other }).changes.medicaments_actuels ?? keep;
  const names = (value) => toDrugList(value).map((drug) => drug.name || drug);
  assert.deepEqual(names(drugs(list('Metformine'), list('Metformine', 'Bisoprolol'))), ['Metformine', 'Bisoprolol']);
  const joined = JSON.parse(drugs(list('Metformine'), list('Bisoprolol')));
  assert.equal(new Set(joined.map(({ id }) => id)).size, 2, 'en arrêter un n’arrête pas l’autre');
  assert.deepEqual(names(drugs(list('Metformine'), 'Bisoprolol 2,5 mg')), ['Metformine', 'Bisoprolol 2,5 mg']);
  assert.deepEqual(names(drugs('Bisoprolol 2,5 mg', list('Metformine'))), ['Bisoprolol 2,5 mg', 'Metformine']);
  assert.equal(drugs('Bisoprolol', 'Metformine'), 'Bisoprolol\nMetformine');
  assert.equal(drugs('[]', ''), '[]');
});

test('accords du patient : le choix le plus récent, et un refus sans date l’emporte', () => {
  const consent = (yes, on, more) => ({ gdpr_consent: { communication_consent: yes, consent_date: on, ...(on && { consent_dates: { communication_consent: on } }), ...more } });
  const agreed = (keep, other) => (join(keep, other).changes.gdpr_consent ?? keep.gdpr_consent)?.communication_consent;
  assert.equal(agreed(consent(true, '2025-01-01'), consent(false, '2026-01-01')), false);
  assert.equal(agreed(consent(false, '2025-01-01'), consent(true, '2026-01-01')), true);
  assert.equal(agreed(consent(true), consent(false)), false);
  assert.equal(agreed(consent(true, '2025-01-01'), consent(true, '2024-01-01', { revoked: true, revoked_date: '2026-01-01' })), false);
  assert.equal(agreed({}, consent(true, '2026-01-01')), true);
  const objections = join({ objections: [{ subject: 'Contact par e-mail' }] }, { objections: [{ subject: 'Contact par e-mail' }, { subject: 'Intelligence artificielle' }] }).changes.objections;
  assert.deepEqual(objections.map(({ subject }) => subject), ['Contact par e-mail', 'Intelligence artificielle']);
});

test('conservation : réunir ne raccourcit jamais le délai', () => {
  const old = { import_ref: 'x', created_date: '2026-10-01T09:00:00Z' };
  assert.equal(join({ ...old, last_contact_at: '1999-01-01' }, { ...old, last_contact_at: '2001-01-01' }).changes.last_contact_at, '2001-01-01');
  assert.equal(join({ created_date: '2026-11-02T09:00:00Z' }, { ...old, last_contact_at: '1999-01-01' }).changes.last_contact_at, '2026-11-02', 'la clé de reprise de l’autre ne fait pas oublier ce jour');
});

test('fiches et liens en double', () => {
  const fact = (id, more) => ({ id, allergen: 'Latex', created_date: id, ...more });
  assert.deepEqual(twinsIn([fact('1')], [fact('2', { allergen: ' latex' }), fact('3', { severity: 'SEVERE' }), fact('4', { deleted_at: 'x' })]).map(({ id }) => id), ['2']);
  const { drop, move } = sortLinks([{ id: '1', patient_id: 'b', related_patient_id: 'a' }, { id: '2', patient_id: 'x', related_patient_id: 'b', relation: 'PARENT' }, { id: '3', patient_id: 'b', related_patient_id: 'x', relation: 'ENFANT' }], 'a', 'b');
  assert.deepEqual([drop.map(({ id }) => id), move.map(({ id }) => id)], [['1', '3'], ['2']]);
});

test('le compte ne dit rien des factures ni des brouillons d’un collègue', () => {
  const [me, boss] = [{ id: 'me', role: 'editor' }, { id: 'boss', role: 'admin' }];
  const theirs = { created_by_id: 'x' };
  assert.deepEqual([kindOf('Invoice', theirs, me), kindOf('Invoice', theirs, boss), kindOf('Invoice', { created_by_id: 'me' }, me)], [OTHER_KIND, 'Factures et paiements', 'Factures et paiements']);
  assert.equal(kindOf('Consultation', { ...theirs, statut: 'Brouillon' }, boss), OTHER_KIND);
  ERASED.forEach((entity) => assert.ok(kindOf(entity, theirs, me)));
});

test('repérer un double : même numéro, ou mêmes nom, prénom et naissance', () => {
  const zoe = { id: '1', name: [{ family: 'Van den Berg', given: ['Zoé', 'Marie'] }], birthDate: '1980-05-02' };
  const ssin = (value) => ({ identifier: [{ system: 'x/ssin', value }] });
  const cases = [
    [{ name: [{ family: 'VANDENBERG', given: ['Zoe'] }] }, 'name'], [{ name: [{ family: 'Van den Berg', given: ['Max'] }] }, ''], [{ birthDate: '1980-05-03' }, ''], [ssin('85073003328'), 'name'],
  ];
  for (const [fields, expected] of cases) assert.equal(hasSamePerson(zoe, { ...zoe, id: '2', ...fields }), expected, JSON.stringify(fields));
  const known = { ...zoe, ...ssin('80050200105') };
  assert.equal(hasSamePerson(known, { ...zoe, ...ssin('80.05.02-001.05'), birthDate: '1980-05-03' }), 'niss');
  assert.equal(hasSamePerson(known, { ...zoe, ...ssin('85073003328') }), '', 'deux numéros valides : deux personnes');
  assert.equal(hasSamePerson(known, { ...zoe, ...ssin('80050200106') }), 'name', 'un numéro mal écrit ne prouve rien');
  assert.equal(hasSamePerson({ name: [], birthDate: '1980-05-02' }, { name: [], birthDate: '1980-05-02' }), '');
});

test('reprendre une seconde fois l’ancien fichier ne recrée pas un dossier déjà réuni', () => {
  const kept = { id: 'a', import_ref: 'x', name: [{ family: 'Inventé', given: ['Zoé'] }], birthDate: '1980-05-02' };
  const archived = [{ id: 'b', import_ref: 'y', fusionne_dans: 'a' }];
  // Sans numéro national, et sous un nom mal écrit que la réunion a corrigé.
  const entry = { ref: 'y', family: 'Invente-Dupont', given: 'Zoe', birthDate: '1980-05-02', niss: null };
  const [row] = classify([entry], indexPatients([kept], archived));
  assert.deepEqual([row.status, row.matchId], ['done', 'a']);
});
