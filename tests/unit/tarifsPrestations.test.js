import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hasForbiddenSupplement, insuranceAfterEdit, patientStatus, priceLine, statusNote, thirdPartyReason, withOfficialRates,
} from '../../src/components/facturation/tarifs.js';
import { invoiceTotals, lineAmount } from '../../src/components/consultation/consultationPayload.js';
import { validateAllActs } from '../../src/components/nomenclature/ActCompatibilityRules.js';

const date = '2026-12-24';
const line = (code, extra) => ({ id: code, code, honorarium: 2700, original_honorarium: 2700, custom_honorarium: 2700, reimbursed: 2100, is_custom_price: false, ...extra });
const priced = (code, situation, extra) => priceLine(line(code, extra), situation, { date, birthDate: '1986-05-01' });

describe('statut du patient', () => {
  const insured = { special_rights: ['BIM'], last_checked_at: '2026-03-12T09:00:00Z' };

  it('vient de la dernière vérification', () => {
    const status = patientStatus({ insured, date });
    assert.deepEqual([status.preferential, status.isOld, status.hasDmg], [true, false, null]);
    assert.equal(statusNote(status, { date }), 'BIM vérifié le 12/03/2026.');
    assert.equal(patientStatus({ insured: { ...insured, special_rights: [] }, date }).preferential, false);
    assert.equal(patientStatus({ insured: { ...insured, special_rights: ['OMNIO'] }, date }).preferential, true);
  });

  it("ne confond pas « inconnu » et « non »", () => {
    const status = patientStatus({ date });
    assert.equal(status.preferential, null);
    assert.equal(statusNote(status, { needsDmg: true, date }), 'BIM et DMG non renseignés : cochez ce qui convient.');
    assert.equal(statusNote(status, { isManual: true, date }), 'Choisi par vous. BIM et DMG sont retenus dans la fiche du patient.');
  });

  it("signale une vérification d'une autre année", () => {
    const noted = { bim: true, bim_note_le: '2026-06-01', dmg_au_cabinet: true };
    assert.deepEqual(patientStatus({ patient: noted, date }), { preferential: true, hasDmg: true, hasGpDmg: true, checkedOn: '2026-06-01', isOld: false });
    assert.equal(patientStatus({ patient: { bim: false, bim_note_le: '2026-06-01' }, insured, date }).preferential, false, 'le plus récent l\'emporte');
    assert.equal(patientStatus({ patient: { bim: false, bim_note_le: '2025-06-01' }, insured, date }).preferential, true);
    assert.equal(patientStatus({ patient: noted, date: '2027-01-04' }).isOld, true, 'à revérifier chaque année');
    const status = patientStatus({ insured, date: '2027-01-04' });
    assert.equal(status.isOld, true);
    assert.equal(statusNote(status, { date: '2027-01-04' }), 'BIM vérifié le 12/03/2026, à revérifier pour 2027.');
  });

  it('ne compte que le DMG en cours, chez ce médecin', () => {
    const dmg = { statut: 'ACTIF', medecin_dmg_nihii: '1-23456-78-004' };
    const hasDmg = (...dmgs) => patientStatus({ dmgs, doctorInami: '12345678004', date }).hasDmg;
    assert.equal(hasDmg(dmg), true);
    assert.equal(hasDmg({ ...dmg, medecin_dmg_nihii: '1-99999-78-004' }), null);
    assert.equal(hasDmg({ ...dmg, date_expiration: '2025-12-31' }), false);
    assert.equal(hasDmg({ ...dmg, statut: 'AUCUN' }), false);
    assert.equal(hasDmg(), null);
  });
});

describe('prestation au tarif du patient', () => {
  const bim = priced('101032', { preferential: true, hasDmg: true });

  it('remplace les anciens montants', () => {
    assert.deepEqual([bim.honorarium, bim.original_honorarium, bim.reimbursed, bim.patient_share], [2350, 2350, 2250, 100]);
    assert.equal(bim.rate_reason, 'Tarif BIM, avec DMG');
    assert.equal(bim.rate_check, '');
  });

  it('ne change plus rien la seconde fois', () => {
    assert.equal(JSON.stringify(priceLine(bim, bim.situation, { date, birthDate: '1986-05-01' })), JSON.stringify(bim));
  });

  it("laisse un code non couvert, et le dit si le patient est BIM", () => {
    const own = priced('PERSO1', { preferential: true });
    assert.deepEqual([own.honorarium, own.reimbursed, own.rate_reason], [2700, 2100, '']);
    assert.match(own.rate_check, /PERSO1 : pas de tarif BIM connu/);
    assert.equal(priced('PERSO1', { preferential: false }).rate_check, '');
  });

  it('ne touche pas aux frais fixes', () => {
    const memo = { id: 'memo', is_memo: true, honorarium: 500 };
    assert.equal(priceLine(memo, { preferential: true }, { date }), memo);
  });

  it('donne les deux parts en tiers payant, et le reste à charge sinon', () => {
    const lines = [bim, priced('145530', bim.situation)];
    assert.deepEqual(invoiceTotals(lines, { conventioned: true, type: 'EFACT' }), { total: 5515, reimbursed: 5415, insurance: 5415, patient: 100 });
    assert.deepEqual(invoiceTotals(lines, { conventioned: true, type: 'EATTEST' }), { total: 5515, reimbursed: 5415, insurance: 0, patient: 5515 });
  });

  it('garde le prix libre du médecin, sans changer la part de la mutuelle', () => {
    const free = priced('101032', { preferential: false }, { is_custom_price: true, custom_honorarium: 4000 });
    assert.equal(lineAmount(free, false), 4000);
    assert.equal(free.reimbursed, 1750);
    assert.equal(hasForbiddenSupplement(free, 4000, date), false);
  });

  it('signale un supplément interdit pour un BIM, depuis 2026', () => {
    const free = priced('101032', { preferential: true }, { is_custom_price: true, custom_honorarium: 4000 });
    assert.equal(hasForbiddenSupplement(free, 4000, date), true);
    assert.equal(hasForbiddenSupplement(free, 2350, date), false);
    assert.equal(hasForbiddenSupplement(free, 4000, '2025-12-31'), false);
  });

  it('rappelle le tiers payant pour une consultation BIM, pas pour une visite', () => {
    assert.equal(thirdPartyReason([bim]), 'bim');
    assert.equal(thirdPartyReason([priced('103132', { preferential: true })]), null);
    assert.equal(thirdPartyReason([priced('101032', { preferential: false })]), null);
  });
});

describe('nomenclature de la base', () => {
  const find = (rows, code, day = date) => withOfficialRates(rows, day).filter((row) => row.code === code);

  it('prend les montants et le libellé officiels', () => {
    const [row, ...others] = find([
      { id: 'a', code: '103412', title_fr: 'Supplément de nuit', honorarium: 100, reimbursed: 50, valid_from: '2024-01-01' },
      { id: 'b', code: '103412', title_fr: 'Ancien', honorarium: 90, valid_from: '2023-01-01', valid_to: '2023-12-31' },
    ], '103412');
    assert.equal(others.length, 0);
    assert.equal(row.honorarium, 3885);
    assert.match(row.title_fr, /^Visite à l'occasion d'un même déplacement pour deux bénéficiaires/);
  });

  it('ajoute les codes officiels absents, et garde les codes personnels', () => {
    assert.equal(find([], '101076')[0].id, 'inami-101076');
    const own = { id: 'x', code: 'PERSO1', honorarium: 1234 };
    assert.deepEqual(find([own], 'PERSO1'), [own]);
  });

  it('laisse un tarif plus récent de la base', () => {
    const next = { id: 'n', code: '400374', honorarium: 2720, reimbursed: 2720, valid_from: '2027-01-01' };
    assert.equal(find([next], '400374', '2027-01-02')[0].honorarium, 2720);
    assert.equal(find([next], '400374', '2026-12-31')[0].honorarium, 2645);
    // Une date récente ne suffit pas : l'INAMI a déjà publié ce tarif de 2027.
    assert.equal(find([{ ...next, code: '145530' }], '145530', '2027-01-02')[0].honorarium, 3252);
    const line2027 = priceLine({ ...line('400374'), ...next }, { preferential: true }, { date: '2027-01-02' });
    assert.equal(line2027.honorarium, 2720);
    assert.match(line2027.rate_check, /pas de tarif BIM connu/);
  });
});

describe('facture corrigée', () => {
  const row = (code, amount) => ({ nomenclature_code: code, quantity: 1, amount });

  it('retrouve la part exacte de la mutuelle', () => {
    // 23,50 dont 22,50 (BIM avec DMG) ; on ajoute un ongle incarné, entièrement remboursé en BIM.
    assert.equal(insuranceAfterEdit([row('101032', 2350)], [row('101032', 2350), row('145530', 3165)], 2250, date), 5415);
    assert.equal(insuranceAfterEdit([row('101032', 2350)], [row('101032', 2350), row('145530', 3165)], 1950, date), 4324);
  });

  it('ne devine pas', () => {
    assert.equal(insuranceAfterEdit([row('101032', 2350)], [row('145530', 3165)], 1234, date), null);
    assert.equal(insuranceAfterEdit([row('101032', 2350)], [row('PERSO1', 100)], 2250, date), null);
    // Un frottis est remboursé pareil pour tous : il ne dit pas si le patient est BIM.
    assert.equal(insuranceAfterEdit([row('114030', 633)], [row('101032', 2350)], 633, date), null);
  });
});

describe('prestations incompatibles', () => {
  const check = (...codes) => validateAllActs(codes.map((code) => ({ code })));

  it('prévient pour deux consultations, ou une consultation et une visite', () => {
    assert.match(check('101032', '101076')[0], /Deux consultations/);
    assert.match(check('101032', '103132')[0], /consultation et une visite/);
    assert.deepEqual(check('101032', '145530'), []);
  });

  it("vérifie les suppléments d'horaire", () => {
    assert.deepEqual(check('101076', '102410'), []);
    assert.match(check('101010', '102410')[0], /101032 ou 101076/);
    assert.equal(check('101032', '102410', '102432').length, 1);
  });

  it('ne prend plus une visite pour un supplément de nuit', () => {
    assert.deepEqual(check('103412', '104296'), []);
  });
});
