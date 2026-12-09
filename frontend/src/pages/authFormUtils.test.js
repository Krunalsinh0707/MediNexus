import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  evaluatePasswordStrength,
  extractApiErrorMessage,
  validateRegistrationFields,
} from './authFormUtils.js';

test('extractApiErrorMessage formats FastAPI strings, validation arrays, and network states', () => {
  assert.equal(
    extractApiErrorMessage({ response: { data: { detail: 'Email already exists' } } }),
    'Email already exists'
  );
  assert.equal(
    extractApiErrorMessage({
      response: { data: { detail: [{ msg: 'value is not a valid email' }] } },
    }),
    'value is not a valid email'
  );
  assert.equal(
    extractApiErrorMessage({ response: { data: { detail: { message: 'OTP expired' } } } }),
    'OTP expired'
  );
  assert.equal(
    extractApiErrorMessage({ response: { status: 429 } }),
    'Too many attempts. Please wait a moment and try again.'
  );
  assert.equal(
    extractApiErrorMessage({ message: 'Network Error' }),
    'Unable to connect to the server. Check your connection and try again.'
  );
});

test('evaluatePasswordStrength requires all five criteria for score 100', () => {
  assert.equal(evaluatePasswordStrength('').score, 0);
  assert.equal(evaluatePasswordStrength('weak').score, 33);
  const medium = evaluatePasswordStrength('Abcdef12');
  assert.equal(medium.label, 'Medium');
  assert.equal(medium.score, 66);

  const strong = evaluatePasswordStrength('Abcdef12!');
  assert.equal(strong.label, 'Strong');
  assert.equal(strong.score, 100);
});

test('validateRegistrationFields enforces required inputs and normalizes trimmed values', () => {
  assert.equal(
    validateRegistrationFields({
      fullName: ' ',
      email: 'a@b.com',
      mobileNo: '1234567890',
      bloodGroup: 'O+',
      password: 'Password1!',
    }).ok,
    false
  );

  assert.equal(
    validateRegistrationFields({
      fullName: 'Jane Doe',
      email: 'not-an-email',
      mobileNo: '1234567890',
      bloodGroup: 'O+',
      password: 'Password1!',
    }).ok,
    false
  );

  assert.equal(
    validateRegistrationFields({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      mobileNo: '1234567890',
      bloodGroup: 'O+',
      password: 'short',
    }).ok,
    false
  );

  const valid = validateRegistrationFields({
    fullName: ' Jane Doe ',
    email: ' jane@example.com ',
    mobileNo: ' 9876543210 ',
    bloodGroup: 'A+',
    password: 'Password1!',
  });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.values, {
    fullName: 'Jane Doe',
    email: 'jane@example.com',
    mobileNo: '9876543210',
    bloodGroup: 'A+',
    password: 'Password1!',
  });
});

test('passwordResetService inherits shared API baseURL and removed legacy files stay deleted', () => {
  const resetServiceSource = readFileSync(new URL('../services/passwordResetService.js', import.meta.url), 'utf8');
  assert.equal(resetServiceSource.includes('localhost:8000'), false);
  assert.equal(resetServiceSource.includes("import api from './api.js'"), true);

  assert.equal(existsSync(new URL('./Login.jsx', import.meta.url)), false);
  assert.equal(existsSync(new URL('../services/mockVitalsService.js', import.meta.url)), false);
});

test('ClinicalChatConsole separates clinician errors and keeps patient Idempotency-Key unattached', () => {
  const consoleSource = readFileSync(new URL('./doctor/ClinicalChatConsole.jsx', import.meta.url), 'utf8');
  assert.equal(consoleSource.includes('Idempotency-Key'), false);
  assert.equal(consoleSource.includes('inboxError'), true);
  assert.equal(consoleSource.includes('detailError'), true);
  assert.equal(consoleSource.includes('timelineError'), true);
});
