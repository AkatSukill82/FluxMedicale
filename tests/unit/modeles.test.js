import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_SPECIALTIES, GENERAL_PRACTICE, SPECIALTIES } from '../../src/data/specialites.js';
import { DEFAULT_CONSULTATION_TEMPLATES as TEMPLATES } from '../../src/components/consultation-templates/defaultTemplates.js';
import { categoryOf, myGroups, otherGroups, searchTemplates } from '../../src/components/consultation-templates/order.js';

/** Les 17 modèles d'avant la version 0.14 : des médecins s'en servent. */
const FIRST = ['grippe', 'angine', 'iu', 'hypertension', 'douleur_thoracique', 'diabetes', 'asthme', 'pediatrie_otite', 'pediatrie_visite',
  'dermato_eczema', 'lombalgie', 'psy_anxiete', 'gastro_rgo', 'certificat', 'arret_travail', 'visite_domicile', 'check_up'].map((id) => `default_${id}`);
/** Ces disciplines voient peu de patients : un avis ou un compte rendu leur suffit. */
const FEW_PATIENTS = ['Anatomie pathologique', 'Biologie clinique', 'Radiodiagnostic', 'Médecine nucléaire', 'Médecine légale', "Médecine d'assurance et expertise"];
const FIELDS = ['motif', 'anamnese', 'examen_clinique', 'diagnostic', 'prescriptions'];

const names = (templates) => templates.map((t) => t.name);
const titles = (groups) => groups.map((g) => g.title);
const each = (check) => TEMPLATES.forEach((t) => Object.entries(t.content).forEach(([field, text]) => check(text, `${t.id}, ${field}`, field)));

test('chaque spécialité a ses modèles, rangés sous son nom', () => {
  for (const { name } of ALL_SPECIALTIES.filter((s) => s.name !== 'Autre')) {
    const count = TEMPLATES.filter((t) => t.category === categoryOf(name)).length;
    const [min, max] = FEW_PATIENTS.includes(name) ? [1, 2] : [3, name === GENERAL_PRACTICE ? 20 : 5];
    assert.ok(count >= min && count <= max, `${name} : ${count}`);
  }
  const labels = ALL_SPECIALTIES.map((s) => s.label);
  assert.deepEqual(TEMPLATES.filter((t) => !labels.includes(t.category)), []);
});

test('un identifiant par modèle, et ceux d’avant sont restés', () => {
  const ids = TEMPLATES.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(FIRST.filter((id) => !ids.includes(id)), []);
  assert.equal(new Set(TEMPLATES.map((t) => `${t.category} ${t.name}`)).size, TEMPLATES.length);
});

test('des rubriques connues, jamais vides, et des champs que la consultation sait rappeler', () => {
  each((text, where, field) => {
    assert.ok(FIELDS.includes(field), where);
    assert.ok(text.trim(), where);
    const fields = text.match(/\[[^[\]\n]{1,60}\]/g) || [];
    assert.doesNotMatch(fields.reduce((rest, each) => rest.replace(each, ''), text), /[[\]]/, `${where} : crochets ou champ trop long`);
  });
  for (const t of TEMPLATES) assert.ok(t.content.motif, t.id);
});

test('aucun constat, diagnostic ou traitement n’est écrit à la place du médecin', () => {
  each((text, where, field) => {
    if (field === 'motif') return;
    for (const line of text.split('\n')) assert.match(line, /\[/, `${where} : « ${line} »`);
  });
});

test('aucune dose', () => {
  each((text, where) => {
    assert.doesNotMatch(text, /\b(mg|µg|mcg|UI)\b|\d\s?(g|ml)\b|comprimé|gélule|ampoule|\d\s?gouttes|\d\s?(x|fois)\s?(\/|par)\s?j/i, where);
  });
});

test('le médecin voit les siens, puis sa spécialité, puis le commun à tous', () => {
  const own = [{ id: 'a', name: 'Voyage' }, { id: 'b', name: 'Bilan maison' }];
  const groups = myGroups(own, 'Ophtalmologie');
  assert.deepEqual(titles(groups), ['Mes modèles', 'Ophtalmologie', 'Pour tout médecin']);
  assert.deepEqual(names(groups[0].templates), ['Bilan maison', 'Voyage']);
  assert.ok(names(groups[1].templates).includes('Œil rouge'));
  assert.deepEqual(names(groups[2].templates), ['Arrêt de travail', 'Certificat médical']);
  for (const { name, label } of SPECIALTIES) assert.equal(titles(myGroups([], name))[0], label);
});

test('le généraliste retrouve tous ses modèles d’avant ; une spécialité inconnue voit la médecine générale', () => {
  const [general, ...rest] = myGroups([], GENERAL_PRACTICE);
  assert.equal(general.title, 'Médecine générale');
  assert.equal(rest.length, 0);
  assert.deepEqual(FIRST.filter((id) => !general.templates.some((t) => t.id === id)), []);
  assert.ok(general.templates.length < 35, 'la liste tient sous les yeux');
  for (const specialty of [undefined, '', 'Ostéopathie', 'Autre']) assert.deepEqual(myGroups([], specialty), [general]);
});

test('les autres spécialités se déplient, sans celle du médecin', () => {
  assert.equal(otherGroups('Cardiologie').length, SPECIALTIES.length);
  assert.ok(!titles(otherGroups('Cardiologie')).includes('Cardiologie'));
  assert.ok(!titles(otherGroups(undefined)).includes('Médecine générale'));
});

test('la recherche passe par toutes les spécialités, les siens en premier', () => {
  const own = [{ id: 'a', name: 'Glaucome, mon suivi', category: 'Ophtalmologie', content: {} }];
  assert.deepEqual(names(searchTemplates(own, 'Ophtalmologie', 'glaucome')), ['Glaucome, mon suivi', 'Suivi de glaucome', 'Œil rouge']);
  assert.match(names(searchTemplates([], 'Cardiologie', 'douleur')).slice(0, 2).join(), /^Douleur thoracique,Douleur /, 'le nom avant le motif');
  assert.ok(names(searchTemplates([], 'Ophtalmologie', 'GROSSESSE suivi')).includes('Consultation de grossesse'));
  assert.equal(names(searchTemplates([], undefined, 'oeil rouge'))[0], 'Œil rouge');
  assert.ok(searchTemplates([], 'Cardiologie', 'orl').every((t) => /ORL/i.test(`${t.category} ${t.content.motif}`)));
  assert.equal(searchTemplates([], 'Cardiologie', 'e'), null);
  assert.deepEqual(searchTemplates([], 'Cardiologie', 'zzzz'), []);
});
