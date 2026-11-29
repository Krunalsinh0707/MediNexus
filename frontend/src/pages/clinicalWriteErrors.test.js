import test from 'node:test';
import assert from 'node:assert/strict';
import { clinicalWriteError } from './clinicalWriteErrors.js';

test('newly denied clinical writes give actionable, non-sensitive errors', () => {
  assert.match(clinicalWriteError({ response: { status: 404 } }, 'message'), /Message not sent/i);
  assert.match(clinicalWriteError({ response: { status: 403 } }, 'report'), /Action denied/i);
  assert.match(clinicalWriteError({ response: { status: 409 } }, 'review'), /already has a review/i);
  assert.match(clinicalWriteError({ response: { status: 409 } }, 'hide'), /clinical history is retained/i);
  assert.match(clinicalWriteError({ response: { status: 403 } }, 'chat'), /assigned active clinician/i);
  assert.match(clinicalWriteError({ response: { status: 409 } }, 'chat'), /Reload its current status/i);
});

test('network and invalid-input errors remain visible', () => {
  assert.match(clinicalWriteError({}, 'report'), /could not be completed/i);
  assert.match(clinicalWriteError({ response: { status: 422 } }, 'report'), /entered details/i);
});
