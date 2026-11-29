import test from 'node:test';
import assert from 'node:assert/strict';
import { insuranceError, can, canTransition, eligibilityLabel, remittanceLabel } from './insuranceUi.js';

test('storage failures, denial and conflict are distinct', () => {
  assert.equal(insuranceError({ response: { status: 503 } }).retryable, false);
  assert.equal(insuranceError({ response: { status: 403 } }).retryable, false);
  assert.equal(insuranceError({ response: { status: 409 } }).retryable, true);
});
test('workflow controls follow server-authorized actions', () => {
  assert.equal(can({ allowed_actions: ['release'] }, 'release'), true);
  assert.equal(can({}, 'release'), false);
  assert.equal(canTransition({ allowed_transitions: ['READY_FOR_REVIEW'] }, 'SUBMITTED'), false);
});
test('manual evidence never implies live eligibility or settled funds', () => {
  assert.match(eligibilityLabel({ last_check_method: 'MANUAL_STAFF_ENTRY' }), /integration unavailable/);
  assert.match(remittanceLabel({ payment_status: 'MANUALLY_RECONCILED_UNVERIFIED' }), /settlement unverified/);
});
