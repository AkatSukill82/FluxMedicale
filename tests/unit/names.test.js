import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanName, headName, isLoginName, paperName, physicianName, showChosenNames, withChosenName } from '../../src/lib/names.js';

test('le nom choisi remplace celui de la connexion', () => {
  assert.equal(withChosenName({ full_name: 'cfontaine77', nom_affiche: 'Claire Fontaine' }).full_name, 'Claire Fontaine');
  assert.equal(withChosenName({ full_name: 'Claire Fontaine', nom_affiche: '' }).full_name, 'Claire Fontaine');
  assert.equal(withChosenName(null), null);
});

test('« Dr » s’imprime une seule fois, et jamais devant un collègue qui n’est pas médecin', () => {
  assert.equal(paperName({ full_name: 'Claire Fontaine' }), 'Dr Claire Fontaine');
  assert.equal(paperName({ full_name: 'Dr. Claire Fontaine' }), 'Dr Claire Fontaine');
  assert.equal(paperName({ full_name: 'docteur Claire Fontaine' }), 'Dr Claire Fontaine');
  assert.equal(paperName({ full_name: 'Drissa Koné' }), 'Dr Drissa Koné');
  assert.equal(paperName({ full_name: 'Sofia Lambert', role: 'user' }), 'Sofia Lambert');
  assert.equal(paperName({ full_name: 'claire@example.be' }), 'claire@example.be');
  assert.equal(paperName({}), '');
  assert.equal(cleanName('  Dr   Claire   Fontaine '), 'Claire Fontaine');
});

test('un médecin traitant noté à la main reçoit son titre, un cabinet garde son nom', () => {
  for (const name of ['Claire Fontaine', 'Jan Van den Berghe', 'Marie de Smet']) assert.equal(physicianName(name), `Dr ${name}`);
  for (const name of ['Dr Paul Petit', 'Docteur Petit', 'Pr. Anne Roy', 'Cabinet du Chêne', 'Maison Médicale Nord', 'Petit', 'pas de médecin', 'Paul Petit 0470 00 00 00', '']) assert.equal(physicianName(name), name);
  assert.equal(physicianName(undefined), '');
});

test('un nom de connexion est reconnu, un nom choisi jamais', () => {
  assert.equal(isLoginName({ full_name: 'cfontaine77' }), true);
  assert.equal(isLoginName({ full_name: 'Claire Fontaine' }), false);
  assert.equal(isLoginName({ full_name: 'cfontaine77', nom_affiche: 'Fontaine' }), false);
});

test('en haut d’une ordonnance : le nom du cabinet s’il est écrit, sinon le médecin', () => {
  const doctor = { full_name: 'Claire Fontaine' };
  assert.equal(headName({ cabinet_name: 'Cabinet du Chêne' }, doctor), 'Cabinet du Chêne');
  assert.equal(headName({ cabinet_name: 'Dr. cfontaine77' }, doctor), 'Dr Claire Fontaine');
  assert.equal(headName({ cabinet_name: '' }, doctor), 'Dr Claire Fontaine');
  assert.equal(headName(null, doctor), 'Dr Claire Fontaine');
});

test('chaque lecture d’un compte donne le nom choisi', async () => {
  const claire = { id: 'claire', full_name: 'cfontaine77', nom_affiche: 'Claire Fontaine' };
  const client = showChosenNames({
    auth: { me: async () => claire, logout: () => 'sorti' },
    entities: { User: { list: async () => [claire], filter: async () => [claire], get: async () => claire }, Patient: { list: async () => [{ full_name: 'x', nom_affiche: 'y' }] } },
  });
  assert.equal((await client.auth.me()).full_name, 'Claire Fontaine');
  assert.equal(client.auth.logout(), 'sorti');
  assert.equal((await client.entities.User.list())[0].full_name, 'Claire Fontaine');
  assert.equal((await client.entities.User.filter({}))[0].full_name, 'Claire Fontaine');
  assert.equal((await client.entities.User.get('claire')).full_name, 'Claire Fontaine');
  assert.equal((await client.entities.Patient.list())[0].full_name, 'x');
});
