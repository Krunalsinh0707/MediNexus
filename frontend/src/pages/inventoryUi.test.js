import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryError, canMove, stockLabel } from './inventoryUi.js';

test('inventory failures distinguish storage, permission, conflict and network', () => {
  assert.match(inventoryError({ response: { status: 503 } }).message, /not installed/);
  assert.match(inventoryError({ response: { status: 403 } }).message, /not assigned/);
  assert.equal(inventoryError({ response: { status: 409, data: { detail: 'Stale' } } }).retryable, true);
  assert.equal(inventoryError({}).retryable, true);
});

test('movement form requires quantity, reason and workflow or transfer target', () => {
  const base = { movement_type: 'ISSUE', quantity: '2', reason: 'Ward request', reference: 'WARD-1' };
  assert.equal(canMove({ id: 1 }, base), true);
  assert.equal(canMove({ id: 1 }, { ...base, quantity: '-1' }), false);
  assert.equal(canMove({ id: 1 }, { ...base, movement_type: 'TRANSFER' }), false);
  assert.equal(canMove({ id: 1 }, { ...base, movement_type: 'RESERVE' }), false);
});

test('unknown and quarantined expiry never display as eligible', () => {
  assert.match(stockLabel({ status: 'AVAILABLE' }), /unavailable/);
  assert.equal(stockLabel({ status: 'QUARANTINED', expires_on: '2099-01-01' }), 'QUARANTINED');
});
