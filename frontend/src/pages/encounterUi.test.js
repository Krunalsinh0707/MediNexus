import test from 'node:test';
import assert from 'node:assert/strict';
import { encounterError, latestRevisions, canEditEncounter, patientSummaries } from './encounterUi.js';

test('409 conflicts require reload and 422 validation remains visible', () => {
  assert.deepEqual(encounterError({ response: { status: 409, data: { detail: 'Visit changed' } } }), { conflict: true, message: 'Visit changed' });
  assert.match(encounterError({ response: { status: 422, data: { detail: [{ msg: 'Measurement required' }] } } }).message, /Measurement required/);
});

test('clinical editor requires assigned doctor and in-progress status', () => {
  assert.equal(canEditEncounter({ doctor_id: 3, status: 'IN_PROGRESS' }, 3), true);
  assert.equal(canEditEncounter({ doctor_id: 3, status: 'COMPLETED' }, 3), false);
  assert.equal(canEditEncounter({ doctor_id: 3, status: 'IN_PROGRESS' }, 4), false);
});

test('correction history keeps current records while retaining earlier revisions', () => {
  assert.deepEqual(latestRevisions([{ id: 1 }, { id: 2, previous_id: 1 }, { id: 3 }]).map(row => row.id), [2, 3]);
});

test('patient summary view excludes drafts and unfinished visits', () => {
  assert.deepEqual(patientSummaries({ status: 'IN_PROGRESS', summaries: [{ signed_at: 'now', patient_summary: 'x' }] }), []);
  assert.deepEqual(patientSummaries({ status: 'COMPLETED', summaries: [{ patient_summary: 'draft' }, { signed_at: 'now', patient_summary: 'approved' }] }).map(row => row.patient_summary), ['approved']);
});
