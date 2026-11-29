import test from 'node:test';
import assert from 'node:assert/strict';
import { canCreateClinicalOrder, clinicalOrderError, clinicalOrderErrorIsRetryable, orderActionLabel, ordersForEncounter, releasedResultForEncounter } from './clinicalOrderUi.js';

test('order creation requires the assigned doctor and active encounter', () => {
  assert.equal(canCreateClinicalOrder({ doctor_id: 7, status: 'IN_PROGRESS' }, 7), true);
  assert.equal(canCreateClinicalOrder({ doctor_id: 7, status: 'COMPLETED' }, 7), false);
  assert.equal(canCreateClinicalOrder({ doctor_id: 7, status: 'IN_PROGRESS' }, 8), false);
});

test('conflict and schema readiness failures remain actionable', () => {
  assert.deepEqual(
    clinicalOrderError({ response: { status: 409, data: { detail: 'Order changed' } } }),
    { conflict: true, unavailable: false, message: 'Order changed' },
  );
  assert.equal(clinicalOrderError({ response: { status: 503, data: { detail: 'Storage pending' } } }).unavailable, true);
  assert.equal(clinicalOrderErrorIsRetryable({ response: { status: 500 } }), true);
  assert.equal(clinicalOrderErrorIsRetryable({ response: { status: 403 } }), false);
  assert.equal(clinicalOrderErrorIsRetryable({}), true);
});

test('server-provided lifecycle actions have clear labels', () => {
  assert.equal(orderActionLabel('SIGNED'), 'Sign order');
  assert.equal(orderActionLabel('IN_PROGRESS'), 'Start work');
  assert.equal(orderActionLabel('CANCELLED'), 'Cancel order');
});

test('orders from a previous encounter are hidden while the next encounter loads', () => {
  const prior = [{ id: 1, encounter_id: 10 }];
  assert.deepEqual(ordersForEncounter(prior, 10, 11), []);
  assert.deepEqual(ordersForEncounter(prior, 10, 10), prior);
});

test('released results are scoped to the current patient, encounter, and signed order', () => {
  const encounter = { id: 33, patient_id: 22 };
  const order = { id: 51, patient_id: 22, encounter_id: 33, order_type: 'LAB', status: 'SIGNED', signed_at: 'now' };
  const payload = { order_id: 51, patient_id: 22, encounter_id: 33,
    results: [{ test_identifier: 'HGB', test_name: 'Haemoglobin', result_value: '12', revision_number: 2,
      corrected: true, finalized_at: 'now', entered_by_user_id: 80 }],
    revision_history: [{ test_identifier: 'HGB', test_name: 'Haemoglobin', result_value: '11',
      revision_number: 1, entered_by_user_id: 80 }] };
  const result = releasedResultForEncounter(payload, order, encounter);
  assert.equal(result.results[0].revision_number, 2);
  assert.equal('entered_by_user_id' in result.results[0], false);
  assert.equal(result.revisionHistory[0].revision_number, 1);
  assert.equal('entered_by_user_id' in result.revisionHistory[0], false);
  for (const change of [{ patient_id: 99 }, { encounter_id: 99 }, { order_id: 99 }]) {
    assert.throws(() => releasedResultForEncounter({ ...payload, ...change }, order, encounter));
  }
  assert.throws(() => releasedResultForEncounter(payload, { ...order, status: 'CANCELLED' }, encounter));
  assert.throws(() => releasedResultForEncounter(payload, { ...order, signed_at: null }, encounter));
  assert.throws(() => releasedResultForEncounter({ ...payload, results: null }, order, encounter));
});

test('released imaging reports show only finalized reader fields', () => {
  const order = { id: 51, patient_id: 22, encounter_id: 33, order_type: 'IMAGING', status: 'SIGNED', signed_at: 'now' };
  const result = releasedResultForEncounter({ order_id: 51, patient_id: 22, encounter_id: 33,
    report: { findings: 'Recorded findings', impression: 'Review needed', revision_number: 2,
      amended: true, authored_by_user_id: 80 },
    revision_history: [{ findings: 'Prior findings', impression: 'Prior impression', revision_number: 1,
      authored_by_user_id: 80 }] }, order, { id: 33, patient_id: 22 });
  assert.equal(result.report.amended, true);
  assert.equal('authored_by_user_id' in result.report, false);
  assert.equal('authored_by_user_id' in result.revisionHistory[0], false);
});
