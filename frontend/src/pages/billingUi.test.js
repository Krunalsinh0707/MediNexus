import test from 'node:test';
import assert from 'node:assert/strict';
import { billingError, canEditDraft, canRecordPayment, manualPaymentLabel } from './billingUi.js';

test('storage and authorization failures are not presented as empty results', () => {
  assert.match(billingError({ response: { status: 503 } }).message, /unavailable/);
  assert.equal(billingError({ response: { status: 403 } }).retryable, false);
});
test('conflicts can be retried after reloading', () => {
  assert.equal(billingError({ response: { status: 409 } }).retryable, true);
});
test('issued invoice cannot be silently edited and payments remain manual', () => {
  assert.equal(canEditDraft({ status: 'ISSUED' }), false);
  assert.equal(canEditDraft({ status: 'DRAFT' }), false);
  assert.equal(canEditDraft({ status: 'DRAFT', allowed_actions: ['add_charge'] }), true);
  assert.equal(canRecordPayment({ status: 'PAID', outstanding: '0.00' }), false);
  assert.equal(canRecordPayment({ status: 'PARTIALLY_PAID', outstanding: '1.00', allowed_actions: ['record_payment'] }), true);
  assert.match(manualPaymentLabel({ status: 'MANUALLY_RECORDED' }), /unverified/);
});
