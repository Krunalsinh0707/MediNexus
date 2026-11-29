import test from 'node:test';
import assert from 'node:assert/strict';
import { medicationOrderCanSubmit, medicationStatusMessage, visibleMedicationOrders } from './medicationOrderUi.js';

const form = {
  medication_identifier: 'AMOX500', medication_display_name: 'Amoxicillin 500 mg capsule',
  dose: '500', dose_unit: 'mg', route: 'oral', frequency: 'three times daily',
  duration_value: '5', duration_unit: 'DAYS', quantity: '15', quantity_unit: 'capsules',
  start_date: '2026-10-16',
};

test('prescribing requires valid quantities, allergy context, and explicit acknowledgement', () => {
  assert.equal(medicationOrderCanSubmit(form, { current_records: [] }, true), true);
  assert.equal(medicationOrderCanSubmit(form, null, true), false);
  assert.equal(medicationOrderCanSubmit(form, { current_records: [] }, false), false);
  assert.equal(medicationOrderCanSubmit({ ...form, dose: '0' }, {}, true), false);
  assert.equal(medicationOrderCanSubmit({ ...form, duration_unit: '' }, {}, true), false);
});

test('orders from another encounter are never retained in the prescribing panel', () => {
  const items = [{ order: { id: 1, encounter_id: 10 } }];
  assert.deepEqual(visibleMedicationOrders(items, 10, 11), []);
  assert.deepEqual(visibleMedicationOrders(items, 10, 10), items);
});

test('signed status does not imply dispensing or administration', () => {
  assert.match(medicationStatusMessage('SIGNED'), /not been dispensed or administered/);
});
