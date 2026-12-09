import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('operations sidebar links to administrator routes rather than patient-only routes', () => {
  const sidebar = readFileSync(new URL('../components/Sidebar.jsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  const admin = readFileSync(new URL('./AdminPage.jsx', import.meta.url), 'utf8');
  assert.match(sidebar, /path: '\/admin\/dashboard', name: 'Hospital Overview'/);
  assert.match(sidebar, /path: '\/admin\/patients', name: 'Medical Records'/);
  assert.match(app, /path="\/admin\/\*" element=\{<AdminProtectedRoute>/);
  assert.match(admin, /path="\/dashboard" element=\{<AdminOverview/);
  assert.match(admin, /path="\/patients" element=\{<PatientDirectory/);
  assert.equal(/\/ml-studio/.test(sidebar), false);
  assert.match(sidebar, /path: '\/admin\/registry', name: 'Patient Registry'/);
  assert.match(sidebar, /path: '\/admin\/encounters', name: 'Encounter Queue'/);
});
