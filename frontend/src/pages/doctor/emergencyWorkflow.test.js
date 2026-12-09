import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emergencyActions } from './emergencyWorkflow.js';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('emergency actions advance only from active states', () => {
  assert.deepEqual(emergencyActions('REQUESTED', true), ['ACKNOWLEDGED', 'ASSIGNED']);
  assert.deepEqual(emergencyActions('ASSIGNED', true), ['IN_REVIEW']);
  assert.deepEqual(emergencyActions('IN_TREATMENT', true), ['RESOLVED']);
  assert.deepEqual(emergencyActions('RESOLVED', true), []);
  assert.deepEqual(emergencyActions('CANCELLED', true), []);
});

test('ordinary clinicians cannot assign from the queue', () => {
  assert.deepEqual(emergencyActions('REQUESTED', false), ['ACKNOWLEDGED']);
  assert.deepEqual(emergencyActions('ACKNOWLEDGED', false), ['IN_REVIEW']);
});

test('patient form and staff queue use distinct protected routes', () => {
  const app = source('../../App.jsx');
  const sidebar = source('../../components/Sidebar.jsx');
  assert.match(app, /path="\/emergency" element=\{<PatientProtectedRoute>/);
  assert.match(app, /path="\/emergency\/queue" element=\{<EmergencyStaffProtectedRoute>/);
  assert.match(sidebar, /!isDepartmentAdmin \? \[\{ path: '\/emergency\/queue'/);
});

test('doctor completion uses encounter check-in and status refresh', () => {
  const dashboard = source('./DoctorDashboard.jsx');
  const list = source('./DoctorAppointments.jsx');
  const entry = source('./DoctorEncounterEntry.jsx');
  assert.doesNotMatch(dashboard, /handleStatusChange\(app\.id, 'COMPLETED'/);
  assert.match(dashboard, /doctor\/encounters\/new\?appointment_id=\$\{app\.id\}/);
  assert.match(list, /doctor\/encounters\/new\?appointment_id=\$\{app\.id\}/);
  assert.match(entry, /listEncounters\(\{ patient_id: patientId, limit: 100 \}\)/);
  assert.match(entry, /Refresh visit status/);
});

test('duplicate writes and queue errors have explicit guards and retry', () => {
  const patient = source('../patient/EmergencyPage.jsx');
  const queue = source('./EmergencyQueue.jsx');
  assert.match(patient, /inFlight\.current/);
  assert.match(patient, /getMyEmergencies\(\)/);
  assert.match(queue, /pending\.current\.has\(request\.id\)/);
  assert.match(queue, /getEmergencyQueue\(\)/);
  assert.match(queue, /role="alert"/);
  assert.match(queue, /Retry/);
  assert.match(queue, /disabled=\{busyId !== null \|\| loading \|\| Boolean\(error\)\}/);
});
