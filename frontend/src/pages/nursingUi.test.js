import test from 'node:test';
import assert from 'node:assert/strict';
import { allowed, medicationState, nursingError } from './nursingUi.js';

test('storage and assignment failures cannot look like an empty station', () => {
  assert.equal(nursingError({ response: { status: 503 } }).retryable, false);
  assert.match(nursingError({ response: { status: 403 } }).message, /assignment/);
});
test('stale conflict asks for reload and actions follow server', () => {
  assert.equal(nursingError({ response: { status: 409 } }).retryable, true);
  assert.equal(allowed({ allowed_actions: ['DONE'] }, 'DONE'), true);
  assert.equal(allowed({ allowed_actions: [] }, 'DONE'), false);
});
test('prescribed or dispensed does not imply administration', () => {
  assert.deepEqual(medicationState({ prescription_status: 'SIGNED', pharmacy_status: 'COMPLETED' }),
    { prescription: 'SIGNED', pharmacy: 'COMPLETED', administration: 'UNAVAILABLE' });
});
