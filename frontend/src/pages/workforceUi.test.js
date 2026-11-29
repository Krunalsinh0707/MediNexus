import test from 'node:test';
import assert from 'node:assert/strict';
import { workforceError, canSubmitAssignment, canSubmitShift, toOffsetISOString } from './workforceUi.js';

test('workforce errors expose storage, permission, conflict and network states', () => {
  assert.equal(workforceError({ response: { status: 503 } }).unavailable, true);
  assert.equal(workforceError({ response: { status: 403 } }).retryable, false);
  assert.equal(workforceError({ response: { status: 409 } }).retryable, true);
  assert.equal(workforceError({}).retryable, true);
});

test('assignment form requires real scope and reason', () => {
  const form = { user_id: '22', department_id: '7', source_module: 'WARD',
    assignment_role: 'NURSE', starts_at: '2026-10-16T09:00', reason: 'Approved staffing' };
  assert.equal(canSubmitAssignment(form), false);
  assert.equal(canSubmitAssignment({ ...form, ward_id: '5' }), true);
  assert.equal(canSubmitAssignment({ ...form, ward_id: '5', reason: '' }), false);
});

test('shift form rejects reversed times and serializes timezone', () => {
  const form = { user_id: '22', department_id: '7', title: 'Day',
    starts_at: '2026-10-16T09:00', ends_at: '2026-10-16T17:00' };
  assert.equal(canSubmitShift(form), true);
  assert.equal(canSubmitShift({ ...form, ends_at: '2026-10-16T08:00' }), false);
  assert.match(toOffsetISOString(form.starts_at), /Z$/);
});
