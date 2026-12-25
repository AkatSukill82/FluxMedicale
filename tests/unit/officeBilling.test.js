import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getBalance, getPatientDue, isInsuranceError } from '../../src/components/facturation/invoiceRules.js';
import { balanceOf, isRefused, patientDueOf } from '../../base44/shared/officeBilling.ts';

test('le serveur et l’écran calculent la même somme à payer, et comptent les mêmes refus', () => {
  const statuses = ['DRAFT', 'PENDING', 'NOT_SENT', 'SENT', 'ERROR', 'ACCEPTED', 'REJECTED', 'PARTIAL', 'PAID', 'CANCELLED', 'CREDIT_NOTE'];
  for (const status of statuses) for (const type of ['EFACT', 'EATTEST', 'PAPER', 'STANDARD']) for (const amount_paid of [undefined, 0, 400, 3000, 9000]) {
    for (const shares of [{}, { patient_contribution: 400, insurance_contribution: 2600 }, { patient_contribution: 3000, insurance_contribution: 0 }]) {
      const invoice = { status, type, total_amount: 3000, amount_paid, ...shares };
      assert.equal(patientDueOf(invoice), getPatientDue(invoice), JSON.stringify(invoice));
      assert.equal(balanceOf(invoice), getBalance(invoice), JSON.stringify(invoice));
      for (const oa_error_code of [undefined, '101420']) assert.equal(isRefused({ ...invoice, oa_error_code }), isInsuranceError({ ...invoice, oa_error_code }), JSON.stringify(invoice));
    }
  }
});
