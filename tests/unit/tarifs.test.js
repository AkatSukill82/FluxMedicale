import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SOURCES, TARIFFS } from '../../src/data/tarifs/officiel.js';
import { getOfficialRate, rateFactors } from '../../src/components/facturation/tarifs.js';

const BIM = { preferential: true };
const DMG = { hasDmg: true };
const AGE = {
  5: { birthDate: '2021-05-01' },
  8: { birthDate: '2018-05-01' },
  20: { birthDate: '2006-05-01' },
  40: { birthDate: '1986-05-01' },
  80: { birthDate: '1946-05-01' },
};

/**
 * Montants recopiés à la main des circulaires de l'INAMI, en centimes : honoraire, mutuelle,
 * patient. `ref` : page du PDF et tableau.
 * https://www.inami.fgov.be/SiteCollectionDocuments/<fichier>
 */
const OFFICIAL = {
  // Circulaire OA 2026/187 : consultations, visites et avis au 01/09/2026, en vigueur le 24/12/2026.
  'tarif_medecins_partie01_20260901.pdf': ['2026-12-24', [
    ['101010', {}, 1646, 1046, 600, 'p. 2, I.1.a'],
    ['101010', BIM, 1646, 1496, 150, 'p. 2, I.1.a'],
    ['101032', {}, 2350, 1750, 600, 'p. 2, I.1.a'],
    ['101032', BIM, 2350, 2200, 150, 'p. 2, I.1.a'],
    ['101076', {}, 3374, 2774, 600, 'p. 2, I.1.a'],
    ['101076', BIM, 3374, 3224, 150, 'p. 2, I.1.a'],
    ['101032', { ...DMG, ...AGE[40] }, 2350, 1950, 400, 'p. 2, I.1.b'],
    ['101032', { ...BIM, ...DMG, ...AGE[40] }, 2350, 2250, 100, 'p. 2, I.1.b'],
    ['101076', { ...DMG, ...AGE[40] }, 3374, 2974, 400, 'p. 2, I.1.b'],
    ['101076', { ...BIM, ...DMG, ...AGE[40] }, 3374, 3274, 100, 'p. 2, I.1.b'],
    ['101032', { ...BIM, ...DMG, ...AGE[20] }, 2350, 2350, 0, 'p. 2, I.1.c'],
    ['101032', { ...DMG, ...AGE[20] }, 2350, 1950, 400, 'p. 2, I.1.b : le tableau I.1.c ne vaut que pour les BIM'],
    ['101076', { careTrajectory: true, ...AGE[40] }, 3374, 3374, 0, 'p. 2, I.1.d'],
    ['101533', {}, 3882, 3882, 0, 'p. 2, I.1.e'],
    ['101555', BIM, 7117, 7117, 0, 'p. 2, I.1.f'],
    ['102410', BIM, 1618, 1618, 0, 'p. 3, I.1.h'],
    ['102432', {}, 3235, 3235, 0, 'p. 3, I.1.h'],
    ['107052', {}, 11461, 11461, 0, 'p. 3, I.1.m'],
    ['101673', {}, 2757, 2357, 400, 'p. 14, I.3'],
    ['101673', BIM, 2757, 2657, 100, 'p. 14, I.3'],
    ['103132', AGE[40], 4856, 3057, 1799, 'p. 19, II.2.b'],
    ['103132', { ...BIM, ...AGE[40] }, 4856, 4479, 377, 'p. 19, II.2.b'],
    ['103132', { ...DMG, ...AGE[40] }, 4856, 3157, 1699, 'p. 19, II.2.a'],
    ['103132', { ...DMG, ...AGE[80] }, 4856, 3667, 1189, 'p. 20, II.2.c'],
    ['103132', { ...BIM, ...DMG, ...AGE[80] }, 4856, 4593, 263, 'p. 20, II.2.c'],
    ['103132', { ...DMG, ...AGE[40], chronic: true }, 4856, 3667, 1189, 'p. 20, II.2.c'],
    ['103132', { ...BIM, ...AGE[8] }, 4856, 4656, 200, 'p. 21, II.2.f'],
    ['103132', { ...DMG, ...AGE[8] }, 4856, 4056, 800, 'p. 21, II.2.g'],
    ['103132', { ...BIM, ...DMG, ...AGE[20] }, 4856, 4856, 0, 'p. 22, II.2.h'],
    ['103132', { palliative: true, ...AGE[40] }, 4856, 4856, 0, 'p. 23, II.2.m'],
    ['104230', { ...DMG, ...AGE[80] }, 11169, 7419, 3750, 'p. 20, II.2.d'],
    ['104296', { ...BIM, ...DMG, ...AGE[20] }, 2428, 2428, 0, 'p. 22, II.2.j'],
    ['106610', BIM, 4856, 4606, 250, 'p. 23, II.2.k'],
    ['419952', {}, 1550, 1550, 0, 'p. 25, IV : vaccin contre la grippe'],
    ['109012', BIM, 492, 443, 49, 'p. 27, VI.2'],
  ]],
  // Prestations techniques au 01/01/2026.
  'tarif_medecins_partie07_20260101_corr.pdf': ['2026-12-31', [
    ['145530', {}, 3165, 2374, 791, 'p. 3 : ongle incarné'],
    ['145530', BIM, 3165, 3165, 0, 'p. 3'],
    ['148013', {}, 4273, 3205, 1068, 'p. 3 : suture de la face'],
    ['114030', {}, 633, 633, 0, 'p. 4 : frottis'],
    ['114133', {}, 1582, 1345, 237, 'p. 4 : spirométrie du généraliste'],
    ['475075', AGE[40], 2104, 1789, 315, 'p. 5 : ECG'],
    ['475075', { ...BIM, ...AGE[5] }, 2377, 2377, 0, 'p. 6 : ECG avant 7 ans'],
  ]],
  // Les mêmes, au 01/01/2027.
  'tarif_medecins_partie07_20270101.pdf': ['2027-01-01', [
    ['145530', {}, 3252, 2439, 813, 'p. 2'],
    ['145530', BIM, 3252, 3252, 0, 'p. 2'],
    ['148013', {}, 4390, 3293, 1097, 'p. 2'],
    ['114030', {}, 650, 650, 0, 'p. 2'],
    ['475075', AGE[40], 2162, 1838, 324, 'p. 3'],
    ['475075', { ...BIM, ...AGE[5] }, 2443, 2443, 0, 'p. 3'],
  ]],
  'tarif_medecins_partie01_20250215corr.pdf': ['2025-12-31', [
    ['101032', {}, 2650, 2050, 600, 'p. 2, A.I.1.a'],
    ['101076', { ...BIM, ...DMG, ...AGE[40] }, 3284, 3184, 100, 'p. 2, A.I.1.b'],
    ['107634', {}, 4566, 4566, 0, 'p. 2, A.I.1.f'],
  ]],
};

describe('tarifs officiels', () => {
  for (const [file, [date, rows]] of Object.entries(OFFICIAL)) {
    for (const [code, situation, fee, insurance, patient, ref] of rows) {
      it(`${code} le ${date} : ${fee}/${insurance}/${patient} (${file}, ${ref}, ${JSON.stringify(situation)})`, () => {
        const rate = getOfficialRate(code, { ...situation, date });
        assert.deepEqual([rate.honorarium, rate.reimbursed, rate.patient], [fee, insurance, patient]);
        assert.equal(rate.isOutdated, false);
      });
    }
  }

  it('change au 1er janvier, le jour même', () => {
    assert.equal(getOfficialRate('101032', { date: '2025-12-31' }).honorarium, 2650);
    assert.equal(getOfficialRate('101032', { date: '2026-01-01' }).honorarium, 2350);
    assert.equal(getOfficialRate('101032', { date: '2026-12-31' }).honorarium, 2350);
    assert.equal(getOfficialRate('101032', { date: '2027-01-01' }).honorarium, 2415);
    assert.match(getOfficialRate('101032', { date: '2027-01-01' }).source.url, /partie01_20270101/);
    assert.equal(getOfficialRate('114133', { date: '2026-12-31' }).honorarium, 1582);
    assert.equal(getOfficialRate('114133', { date: '2027-01-01' }).honorarium, 1626);
    assert.match(getOfficialRate('114133', { date: '2027-01-01' }).source.url, /partie07_20270101/);
  });

  it("garde le tarif de 2026 et le dit, quand celui de 2027 n'est pas publié", () => {
    const rate = getOfficialRate('400374', { ...BIM, date: '2027-01-05' });
    assert.deepEqual([rate.honorarium, rate.reimbursed], [2645, 2645]);
    assert.equal(rate.isOutdated, true);
    assert.match(rate.aVerifier, /Tarif de 2026 : celui de 2027 n'était pas encore publié/);
  });

  it('ne répond pas pour un code non couvert ou une date trop ancienne', () => {
    assert.equal(getOfficialRate('102010', { date: '2026-12-24' }), null); // code qui n'existe pas
    assert.equal(getOfficialRate('102034', { date: '2026-12-24' }), null); // spécialiste, pas embarqué
    assert.equal(getOfficialRate('PERSO1', { date: '2026-12-24' }), null);
    assert.equal(getOfficialRate('101032', { date: '2024-12-31' }), null);
  });

  it('dit pourquoi, sans jargon', () => {
    const reason = (code, situation) => getOfficialRate(code, { date: '2026-12-24', ...AGE[40], ...situation }).reason;
    assert.equal(reason('101032', { ...BIM, ...DMG }), 'Tarif BIM, avec DMG');
    assert.equal(reason('101032', {}), 'Tarif normal, sans DMG');
    assert.equal(reason('145530', BIM), 'Tarif BIM');
    assert.equal(reason('101533', BIM), 'Entièrement remboursé, pour tous les patients');
    assert.equal(reason('101032', { careTrajectory: true }), 'Tarif normal, trajet de soins');
    assert.equal(reason('101032', { ...BIM, ...DMG, ...AGE[20] }), 'Tarif BIM, avec DMG, moins de 25 ans');
    assert.equal(reason('103132', { ...DMG, ...AGE[80] }), 'Tarif normal, avec DMG, 75 ans ou plus');
  });

  it("signale l'âge manquant seulement quand il compte", () => {
    const check = (code, situation) => getOfficialRate(code, { date: '2026-12-24', ...situation }).aVerifier;
    assert.match(check('103132', {}), /Date de naissance absente/);
    assert.match(check('101032', { ...BIM, ...DMG }), /Date de naissance absente/);
    assert.equal(check('101032', BIM), null);
    assert.equal(check('145530', {}), null);
  });

  it("change de tranche d'âge le jour de l'anniversaire", () => {
    const patient = { ...BIM, ...DMG, birthDate: '2001-12-24' };
    assert.equal(getOfficialRate('101032', { ...patient, date: '2026-12-23' }).patient, 0);
    assert.equal(getOfficialRate('101032', { ...patient, date: '2026-12-24' }).patient, 100);
  });

  it('ne demande que ce qui change le tarif', () => {
    assert.deepEqual(rateFactors(['145530', '101533'], '2026-12-24'), []);
    assert.deepEqual(rateFactors(['101032'], '2026-12-24'), ['dmg', 'careTrajectory']);
    assert.deepEqual(rateFactors(['103132'], '2026-12-24'), ['dmg', 'chronic', 'palliative']);
  });
});

describe('données embarquées', () => {
  const amounts = Object.entries(TARIFFS).flatMap(([code, { periods }]) => periods
    .flatMap(([from, , , variants]) => Object.entries(variants).map(([name, values]) => [`${code} ${from} ${name}`, values])));

  it('ne contiennent que des centimes entiers', () => {
    for (const [name, values] of amounts) {
      assert.ok(values.every((v) => v === null || (Number.isInteger(v) && v >= 0)), name);
    }
  });

  it('remboursent toujours un BIM au moins autant, et jamais plus que l\'honoraire', () => {
    for (const [name, [fee, bim, std]] of amounts) assert.ok(std <= bim && bim <= fee, name);
  });

  it('ont des périodes qui se suivent et une source', () => {
    for (const [code, { periods }] of Object.entries(TARIFFS)) {
      periods.forEach(([from, to, source], i) => {
        assert.ok(from <= to && SOURCES[source], code);
        assert.ok(i === 0 || from > periods[i - 1][1], code);
      });
    }
  });

  it('donnent, pour chaque situation, deux parts qui font exactement l\'honoraire', () => {
    const flags = [true, false];
    for (const code of Object.keys(TARIFFS)) {
      for (const preferential of flags) for (const hasDmg of flags) for (const chronic of flags) for (const age of Object.values(AGE)) {
        const rate = getOfficialRate(code, { date: '2026-12-24', preferential, hasDmg, chronic, ...age });
        assert.ok(rate, `${code} sans tarif`);
        assert.equal(rate.reimbursed + rate.patient, rate.honorarium, code);
        assert.ok(rate.patient >= 0, code);
      }
    }
  });
});
