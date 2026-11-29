import test from 'node:test';
import assert from 'node:assert/strict';
import { availableBed, canAct, inpatientError } from './inpatientUi.js';

test('storage unavailable is explicit and cannot be retried as a fake success', () => {
  assert.equal(inpatientError({ response: { status: 503 } }).retryable, false);
  assert.match(inpatientError({ response: { status: 503 } }).message, /not installed/);
});
test('conflicts call for reload and authorization does not disclose records', () => {
  assert.equal(inpatientError({ response: { status: 409 } }).retryable, true);
  assert.match(inpatientError({ response: { status: 403 } }).message, /do not have access/);
});
test('actions and bed selection follow server projection', () => {
  assert.equal(canAct({ allowed_actions: ['ADMIT'] }, 'ADMIT'), true);
  assert.equal(canAct({ allowed_actions: [] }, 'DISCHARGE'), false);
  assert.equal(availableBed({ status: 'AVAILABLE', ward_id: 2 }, 2), true);
  assert.equal(availableBed({ status: 'OCCUPIED', ward_id: 2 }, 2), false);
});
