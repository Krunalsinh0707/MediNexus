import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  canSubmitPharmacyAction, pharmacyActionLabel, pharmacyError, pharmacyTransitionPayload,
} from './pharmacyUi.js';

test('pharmacy errors distinguish assignment, conflict, and unavailable storage', () => {
  assert.match(pharmacyError({ response: { status: 403 } }).message, /active assignment/i);
  assert.equal(pharmacyError({ response: { status: 409, data: { detail: 'Reload first' } } }).conflict, true);
  assert.match(pharmacyError({ response: { status: 503, data: { detail: 'Inventory unavailable' } } }).message, /inventory/i);
});

test('review reasons are required and trimmed', () => {
  assert.equal(canSubmitPharmacyAction('REJECTED', { reason: '  ' }), false);
  assert.equal(canSubmitPharmacyAction('CLARIFICATION_REQUESTED', { reason: 'Confirm dose' }), true);
  assert.deepEqual(
    pharmacyTransitionPayload({ version: 3 }, 'REJECTED', { reason: '  Unsafe dose  ' }),
    { expected_version: 3, status: 'REJECTED', reason: 'Unsafe dose' },
  );
});

test('dispensing payload contains stock fields but no actor or prescription edits', () => {
  const payload = pharmacyTransitionPayload({ version: 4 }, 'COMPLETED', {
    quantity: '12', quantity_unit: ' tablets ', stock_item_identifier: ' BATCH-12 ',
    actor_user_id: 999, medication_identifier: 'FORGED',
  });
  assert.deepEqual(payload, {
    expected_version: 4, status: 'COMPLETED', quantity: 12,
    quantity_unit: 'tablets', stock_item_identifier: 'BATCH-12',
  });
  assert.equal(canSubmitPharmacyAction('COMPLETED', { quantity: 12, quantity_unit: 'tablets', stock_item_identifier: '' }), false);
});

test('labels describe distinct review and dispensing events', () => {
  assert.equal(pharmacyActionLabel('ACCEPTED'), 'Accept prescription');
  assert.equal(pharmacyActionLabel('PARTIALLY_DISPENSED'), 'Record partial dispense');
});

test('pharmacy workspace status filter preserves canonical API enum values', () => {
  const source = readFileSync(new URL('./pharmacy/PharmacyWorkspace.jsx', import.meta.url), 'utf8');
  assert.match(source, /<option key=\{value\} value=\{value\}>\{value\.replaceAll\('_', ' '\)\}<\/option>/);
});
