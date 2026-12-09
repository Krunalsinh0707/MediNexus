import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rememberResetChallenge, getResetChallenge, clearResetChallenge } from './resetChallenge.js';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('verified code is bound to normalized account and cleared on account change', () => {
  assert.equal(rememberResetChallenge(' Patient@Example.test ', '123456', Date.now() + 60_000), true);
  assert.equal(getResetChallenge('patient@example.test'), '123456');
  assert.equal(getResetChallenge('other@example.test'), null);
  assert.equal(getResetChallenge('patient@example.test'), null);
});

test('missing, malformed and expired codes are rejected', () => {
  clearResetChallenge();
  assert.equal(getResetChallenge('patient@example.test'), null);
  assert.equal(rememberResetChallenge('patient@example.test', '12345', Date.now() + 60_000), false);
  assert.equal(rememberResetChallenge('patient@example.test', '123456', Date.now() - 1), false);
});

test('replacement and cancellation discard the earlier challenge', () => {
  rememberResetChallenge('one@example.test', '123456', Date.now() + 60_000);
  rememberResetChallenge('two@example.test', '654321', Date.now() + 60_000);
  assert.equal(getResetChallenge('one@example.test'), null);
  rememberResetChallenge('two@example.test', '654321', Date.now() + 60_000);
  clearResetChallenge();
  assert.equal(getResetChallenge('two@example.test'), null);
});

test('final request carries code and pages keep it out of storage and URL', () => {
  const service = source('./passwordResetService.js');
  const verify = source('../pages/VerifyOTP.jsx');
  const reset = source('../pages/ResetPassword.jsx');
  assert.match(service, /resetPassword\(email, otp, password, confirm_password\)/);
  assert.match(service, /post\('\/reset-password',[\s\S]*?otp,/);
  assert.match(reset, /getResetChallenge\(cleanEmail\)/);
  assert.match(reset, /resetPassword\(cleanEmail, otp, password, confirmPassword\)/);
  assert.doesNotMatch(verify, /sessionStorage\.setItem\('health_reset_otp'/);
  assert.doesNotMatch(verify, /state:\s*\{[^}]*otp/);
  assert.doesNotMatch(source('./resetChallenge.js'), /localStorage|sessionStorage/);
});

test('development API requests use the same-origin proxy', () => {
  const api = source('./api.js');
  const vite = source('../../vite.config.js');
  assert.match(api, /import\.meta\.env\?\.DEV \? '\/api'/);
  assert.match(vite, /'\/api':\s*\{/);
  assert.match(vite, /target: 'http:\/\/127\.0\.0\.1:8000'/);
});

test('admin model cards expose unavailable evaluation fields honestly', () => {
  const page = source('../pages/AdminPage.jsx');
  assert.match(page, /Last trained: \{model\.lastTrained \|\| "Unavailable"\}/);
  assert.match(page, /typeof model\.accuracy === "number" \? `\$\{model\.accuracy\}%` : "Unavailable"/);
  assert.match(page, /No clinical model capability is implied by these cards/);
  assert.doesNotMatch(page, /Only static model evaluation metadata returned by the backend/);
});

test('doctor directory keeps booking IDs and omits public registration display', () => {
  const page = source('../pages/patient/DoctorsPage.jsx');
  assert.match(page, /doctorId: doc\.id, departmentId: doc\.department_id/);
  assert.doesNotMatch(page, /doc\.(?:email|mobile_no|user_id|license_number)/);
});
