import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { checkAmounts, FLAGS, knownSituation, officialRate } from '../../base44/shared/officialRates.ts';
import { serverRates } from '../../scripts/tarifs/serveur.mjs';
import { TARIFFS } from '../../src/data/tarifs/officiel.js';
import * as specialists from '../../src/data/tarifs/specialistes.js';
import { checkPrices } from '../../src/components/facturation/priceCheck.js';
import { addSpecialistRates, getOfficialRate, patientStatus } from '../../src/components/facturation/tarifs.js';

addSpecialistRates(specialists);
const CODES = [...Object.keys(TARIFFS), ...Object.keys(specialists.TARIFFS)];
const DAYS = ['2024-12-31', '2025-02-20', '2026-12-28', '2027-01-04', '2028-01-04'];
/** Nés à : quelques mois, 4, 6, 9, 24, 40 et 80 ans fin 2026. */
const BIRTHS = ['2026-09-01', '2022-05-01', '2020-05-01', '2017-05-01', '2002-05-01', '1986-05-01', '1946-05-01'];
const situations = FLAGS.reduce((list, flag) => list.flatMap((s) => [{ ...s, [flag]: false }, { ...s, [flag]: true }]), [{}]);

test('le fichier du serveur est celui que donnent les tarifs de l’écran', () => {
  const written = fs.readFileSync(new URL('../../base44/shared/officialRatesData.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(written === serverRates(), 'Les tarifs ont changé : lancez « node scripts/tarifs/serveur.mjs ».');
  assert.ok(written.length < 100_000, 'le fichier du serveur reste léger');
});

test('le serveur et l’écran donnent le même tarif, pour chaque code et chaque situation', () => {
  // Beaucoup de codes ont la même forme : toutes les situations pour un code de chaque forme, quelques-unes pour les autres.
  const seen = new Set();
  const few = situations.filter((_, i) => i % 13 === 0);
  let compared = 0;
  for (const code of CODES) {
    const periods = TARIFFS[code]?.periods || specialists.TARIFFS[code][4];
    const form = [code in TARIFFS, ...periods.flatMap(([, , , variants]) => Object.keys(variants).sort())].join();
    const all = seen.has(form) ? few : situations;
    seen.add(form);
    for (const day of DAYS) for (const birthDate of BIRTHS) for (const situation of all) {
      const screen = getOfficialRate(code, { ...situation, date: day, birthDate });
      const server = officialRate(code, situation, { day, birthDate });
      const expected = screen && !screen.aVerifier ? [screen.honorarium, screen.reimbursed] : null;
      if (String(server && [server.honorarium, server.reimbursed]) !== String(expected)) assert.fail(`${code} ${day} ${birthDate} ${JSON.stringify(situation)} : ${JSON.stringify(server)}, pas ${expected}`);
      compared += 1;
    }
  }
  assert.ok(compared > 500_000, `${compared} comparaisons`);
  for (const code of ['999999', 'DOSSIER', '', 'constructor']) assert.equal(officialRate(code, {}, { day: '2026-12-28', birthDate: '1986-05-01' }), null, code);
});

test('le serveur refuse ce que l’écran dit faux, avec les mêmes mots', () => {
  const day = '2026-12-28';
  const birthDate = '1986-05-01';
  let refusals = 0;
  for (const code of ['101032', '103132', '145530', '350055', '101275', '101592', '999999']) for (const extra of [-100, 0, 1, 2000]) for (const quantity of [1, 2]) {
    for (const isConventioned of [true, false]) for (const situation of situations.filter((_, i) => i % 5 === 0)) {
      const price = (getOfficialRate(code, { ...situation, date: day, birthDate })?.honorarium ?? 3000) + extra;
      const screen = checkPrices([{ code, price, quantity }], { situation, date: day, birthDate, isConventioned });
      const ask = (insurance) => checkAmounts([{ code, price, quantity }], { day, birthDate, isConventioned, situation, insurance });
      const [line] = screen.lines;
      const isTooHigh = line.verdict === 'wrong' && price > line.official;
      const { refusal, unverified } = ask(screen.insurer ?? 0);
      assert.equal(refusal, isTooHigh ? line.text : null, `${code} ${extra} ${isConventioned} ${JSON.stringify(situation)}`);
      assert.deepEqual(unverified, line.verdict === 'unsure' ? [code] : []);
      if (isTooHigh) refusals += 1;
      if (!isTooHigh && screen.insurer !== null) assert.match(ask(screen.insurer + 1).refusal, /^La mutuelle rembourse au plus /);
    }
  }
  assert.ok(refusals > 100, `${refusals} refus`);
});

test('avant 2026, un médecin non conventionné pouvait demander un supplément à un patient BIM : l’écran et le serveur le savent', () => {
  const lines = [{ code: '101032', price: 4000, quantity: 1 }];
  for (const [day, isRefused] of [['2025-12-31', false], ['2026-01-01', true]]) {
    const situation = { preferential: true };
    assert.equal(!!checkAmounts(lines, { day, birthDate: '1986-05-01', isConventioned: false, insurance: 0, situation: { ...Object.fromEntries(FLAGS.map((f) => [f, false])), ...situation } }).refusal, isRefused, day);
    assert.equal(checkPrices(lines, { date: day, birthDate: '1986-05-01', isConventioned: false, situation }).lines[0].verdict, isRefused ? 'wrong' : 'extra', day);
  }
});

test('un point inconnu de la situation du patient ne fait pas refuser une facture', () => {
  const ask = (situation, insurance, price = 2350) => checkAmounts([{ code: '101032', price, quantity: 1 }], { day: '2026-12-28', birthDate: '1986-05-01', isConventioned: true, insurance, situation }).refusal;
  assert.equal(ask({}, 2250), null, 'peut-être BIM avec DMG');
  assert.equal(ask({}, 2350), null, 'peut-être un trajet de soins');
  assert.match(ask({ preferential: false, hasDmg: false, careTrajectory: false }, 2250), /au plus 17,50/);
  assert.match(ask({}, 0, 2351), /médecin conventionné/, 'le prix, lui, ne dépend pas de ces points');
});

test('le serveur lit le statut du patient comme l’écran', () => {
  const day = '2026-12-28';
  const dmg = { statut: 'ACTIF', medecin_dmg_nihii: '1-23456-78-004' };
  const right = (special_rights, last_checked_at) => ({ special_rights, last_checked_at });
  const notes = [{}, { bim: true, bim_note_le: '2026-06-01' }, { bim: false }, { bim: false, bim_note_le: '2026-11-01', dmg_au_cabinet: false, dmg_generaliste: true }, { dmg_au_cabinet: true }, { dmg_generaliste: false }];
  const checks = [undefined, right(['BIM'], '2026-03-12T09:00:00Z'), right([], '2026-08-12T09:00:00Z'), right(['OMNIO', 'x']), right(undefined, '2026-08-12T09:00:00Z')];
  const files = [[], [dmg], [{ ...dmg, medecin_dmg_nihii: '1-99999-78-004' }], [{ ...dmg, date_expiration: '2025-12-31' }], [{ ...dmg, statut: 'EXPIRE' }, dmg]];
  for (const patient of notes) for (const insured of checks) for (const dmgs of files) for (const doctorInami of ['12345678004', undefined]) {
    const { situation, checkedOn } = knownSituation({ patient, insured, dmgs, doctorInami, day });
    const screen = patientStatus({ patient, insured, dmgs, doctorInami, date: day });
    const name = JSON.stringify([patient, insured, dmgs, doctorInami]);
    for (const flag of ['preferential', 'hasDmg', 'hasGpDmg']) assert.equal(situation[flag] ?? null, screen[flag], `${flag} ${name}`);
    assert.equal(checkedOn || null, screen.checkedOn, name);
  }
});
