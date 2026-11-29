import test from 'node:test';
import assert from 'node:assert/strict';
import { historyDateParams, historyError, provenanceLabel } from './medicalHistoryUi.js';

test('AI assessments are never labeled as confirmed diagnoses', () => {
  assert.match(provenanceLabel('ai_generated_assessment'), /not a confirmed diagnosis/i);
  assert.match(provenanceLabel('client_submitted_unverified'), /client-submitted.*unverified/i);
  assert.match(provenanceLabel('signed_clinical_finding'), /signed clinical/i);
  assert.match(provenanceLabel('legacy_unverified'), /unverified/i);
  assert.match(provenanceLabel('clinician_reviewed_report'), /reviewed report/i);
});

test('history date bounds use exclusive next-day UTC end', () => {
  assert.deepEqual(historyDateParams('2026-10-14', '2026-10-14'), {
    after: '2026-10-14T00:00:00Z', before: '2026-10-15T00:00:00.000Z',
  });
});

test('authorization and invalid-cursor failures remain visible', () => {
  assert.match(historyError({ response: { status: 404 } }), /unavailable to your account/i);
  assert.match(historyError({ response: { status: 422 } }), /cursor is invalid/i);
  assert.match(historyError({}), /could not be loaded/i);
});
