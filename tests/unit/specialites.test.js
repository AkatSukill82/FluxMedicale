import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as officiel from '../../src/data/tarifs/officiel.js';
import * as specialistes from '../../src/data/tarifs/specialistes.js';
import {
  ALL_SPECIALTIES, competenceLabels, findSpecialty, fitOf, GENERAL_PRACTICE, isSpecialist, SPECIALTIES, specialtyFromInami,
} from '../../src/data/specialites.js';
import { categoryOf, ownFirst } from '../../src/components/consultation-templates/order.js';
import { addSpecialistRates, competencesOf, getOfficialRate, priceLine, rateFactors, thirdPartyReason, withOfficialRates } from '../../src/components/facturation/tarifs.js';
import { codesWithReport } from '../../src/components/letters/reportLink.js';
import { searchCodes } from '../../src/components/nomenclature/searchCodes.js';
import { checkInami, formatInami, inamiDigits } from '../../src/lib/inami.js';

const generalOnly = competencesOf('102034');
addSpecialistRates(specialistes);
const labelOf = (code) => specialistes.TARIFFS[code]?.[0] || officiel.TARIFFS[code]?.fr || '';

/** Mots du libellé officiel, quand il ne reprend pas le nom de la spécialité. */
const OFFICIAL = {
  'Chirurgie orthopédique': /orthopédie/, Dermatologie: /dermato-vénéréologie/, 'Endocrino-diabétologie': /endocrino/, 'Gynécologie-obstétrique': /gynécologie/,
  Hématologie: /hématologie clinique/, 'Hématologie et oncologie pédiatriques': /oncologie pédiatriques/, 'Médecine physique et réadaptation': /médecine physique/,
  Neuropédiatrie: /neurologie pédiatrique/, 'Oto-rhino-laryngologie (ORL)': /oto-rhinolaryngologie/, 'Psychiatrie infanto-juvénile': /psychiatrie/,
  'Radiothérapie-oncologie': /radiothérapie et en oncologie/, 'Anesthésie-réanimation': /anesthésie/, [GENERAL_PRACTICE]: /médecin généraliste/, Autre: /autre que ceux cités/,
};

test('chaque spécialité a le code de consultation que lui donne l’INAMI', () => {
  for (const { name, code, accredited } of ALL_SPECIALTIES.filter((s) => s.code)) {
    const expected = OFFICIAL[name] || new RegExp(`en ${name.toLowerCase().replace(/'/g, '[’\']')}`);
    for (const label of [labelOf(code), labelOf(accredited)]) {
      assert.match(label, /^Consultation au ?cabinet/, name);
      assert.match(label.toLowerCase(), expected, name);
    }
    assert.doesNotMatch(labelOf(code), /accrédité/, name);
    assert.match(labelOf(accredited), /accrédité/, name);
    for (const each of [code, accredited]) assert.ok(getOfficialRate(each, { date: '2026-12-24', birthDate: '1980-01-01' })?.honorarium > 0, `${name} ${each}`);
    assert.equal(fitOf(competencesOf(code), name), 'own', name);
  }
});

test('la liste est rangée, et un numéro INAMI ne mène qu’à une spécialité', () => {
  const labels = SPECIALTIES.map((s) => s.label);
  assert.deepEqual(labels, [...labels].sort((a, b) => a.localeCompare(b, 'fr')));
  const codes = ALL_SPECIALTIES.flatMap((s) => s.inami);
  assert.equal(new Set(codes).size, codes.length);
  assert.equal(specialtyFromInami('10000000730').name, 'Cardiologie');
  assert.equal(specialtyFromInami('10000000003').name, GENERAL_PRACTICE);
  assert.equal(specialtyFromInami('10000000999'), null);
});

test('un spécialiste n’est pas deviné quand la spécialité est inconnue', () => {
  assert.equal(isSpecialist({ specialite: 'Cardiologie' }), true);
  for (const specialite of [GENERAL_PRACTICE, 'Ostéopathie', '', undefined]) assert.equal(isSpecialist({ specialite }), false);
  assert.equal(isSpecialist(null), false);
});

test('à qui s’adresse un code', () => {
  assert.equal(generalOnly, null, 'fichier des spécialistes pas encore chargé');
  assert.equal(fitOf(competencesOf('102093'), 'Cardiologie'), 'own');
  assert.equal(fitOf(competencesOf('102093'), 'Dermatologie'), 'other');
  assert.equal(fitOf(competencesOf('101032'), 'Cardiologie'), 'other');
  assert.equal(fitOf(competencesOf('102093'), GENERAL_PRACTICE), 'other');
  assert.equal(fitOf(null, 'Cardiologie'), 'own', 'code personnel');
  assert.equal(fitOf(competencesOf('102093'), 'Médecine du sport'), 'open', 'discipline que l’INAMI ne reconnaît pas');
  assert.deepEqual(competenceLabels(competencesOf('102093')), ['cardiologie']);
});

test('la recherche montre d’abord les codes du médecin', () => {
  const codes = withOfficialRates([], '2026-12-24');
  assert.ok(codes.length > 2700);
  const first = (term, specialty) => searchCodes(codes, term, specialty)[0].code;
  assert.equal(first('consultation cabinet', 'Cardiologie'), '102093');
  assert.equal(first('consultation cabinet', 'Dermatologie'), '102734');
  assert.equal(first('consultation cabinet', GENERAL_PRACTICE), '101032');
  assert.ok(searchCodes(codes, 'ECHOGRAPHIE', 'Cardiologie').every((c) => /[ée]chographi/i.test([c.title_fr, c.description_fr].join(' '))));
  assert.deepEqual(searchCodes(codes, 'e', 'Cardiologie'), []);
});

test('le tarif d’un spécialiste, copié de la circulaire', () => {
  // 102034, interniste : 43,69 ; 40,69 remboursés en BIM ; 31,69 sinon ; 5 € de moins si le généraliste l'envoie (2 € en BIM).
  const at = (date, situation) => { const r = getOfficialRate('102034', { date, birthDate: '1980-01-01', ...situation }); return [r.honorarium, r.reimbursed, r.patient]; };
  assert.deepEqual(at('2026-12-24', {}), [4369, 3169, 1200]);
  assert.deepEqual(at('2026-12-24', { preferential: true }), [4369, 4069, 300]);
  assert.deepEqual(at('2026-12-24', { referred: true }), [4369, 3669, 700]);
  assert.deepEqual(at('2026-12-24', { referred: true, preferential: true }), [4369, 4269, 100]);
  assert.deepEqual(at('2027-01-04', {}), [4490, 3290, 1200]);
  assert.deepEqual(at('2027-01-04', { referred: true }), [4490, 3790, 700]);
  assert.ok(rateFactors(['102034'], '2026-12-24').includes('referred'));
  assert.ok(!rateFactors(['101032'], '2026-12-24').includes('referred'));
});

test('le tiers payant n’est obligatoire pour un BIM que chez le généraliste', () => {
  const bim = (code) => priceLine({ id: code, code, honorarium: 0, custom_honorarium: 0 }, { preferential: true }, { date: '2026-12-24', birthDate: '1980-01-01' });
  assert.equal(thirdPartyReason([bim('102034')]), null);
  assert.equal(thirdPartyReason([bim('101032')]), 'bim');
  assert.equal(thirdPartyReason([{ code: '101695' }]), 'distance', 'consultation à distance, chez tout médecin');
});

test('l’app dit quand le rapport au médecin traitant est obligatoire', () => {
  const codes = ['102093', '102130', '102270', '101032'].map((code) => ({ code, title_fr: labelOf(code) }));
  assert.deepEqual(codesWithReport(codes), ['102130', '102270']);
  assert.deepEqual(codesWithReport([{ code: 'PERSO1' }]), []);
});

test('les modèles de la spécialité viennent en premier', () => {
  const categories = ['Infectiologie', 'Cardiologie', 'Endocrinologie', 'Pédiatrie'];
  assert.deepEqual(ownFirst(categories, 'Endocrino-diabétologie'), ['Endocrinologie', 'Infectiologie', 'Cardiologie', 'Pédiatrie']);
  assert.deepEqual(ownFirst(categories, GENERAL_PRACTICE), categories);
  assert.deepEqual(ownFirst(categories, undefined), categories);
  assert.equal(categoryOf('Cardiologie'), findSpecialty('Cardiologie').label);
});

test('le numéro INAMI : refusé, à relire ou correct', () => {
  const withControl = (modulus) => { const n = 123456; return `${n}${String(modulus - (n % modulus)).padStart(2, '0')}001`; };
  assert.deepEqual(checkInami(withControl(97)), {});
  assert.deepEqual(checkInami(withControl(89)), {}, 'médecins inscrits depuis avril 2019');
  assert.match(checkInami('12345600001').warning, /Relisez/);
  assert.match(checkInami('1234').error, /11 chiffres/);
  assert.match(checkInami('32345678004').error, /commence par 1/);
  assert.equal(formatInami('12345678901'), '1-23456-78-901');
  assert.equal(formatInami('123'), '123');
  assert.equal(inamiDigits('1-23456-78-901'), '12345678901');
});
