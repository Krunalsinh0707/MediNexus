import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInitialProfileForm,
  deriveCareTeamDisplay,
  deriveProfileSummary,
  formatPatientId
} from './profileModel.js';

test('buildInitialProfileForm never fabricates blood group, DOB, allergies, or primary doctor when missing', () => {
  const form = buildInitialProfileForm({
    id: 12,
    full_name: 'Test Patient',
    email: 'patient@example.com',
    mobile_no: '9999999999',
    blood_group: null,
    profile_data: null
  });

  assert.equal(form.bloodGroup, '');
  assert.equal(form.dob, '');
  assert.equal(form.gender, '');
  assert.equal(form.allergies, '');
  assert.equal(form.medications, '');
  assert.equal(form.conditions, '');
  assert.equal(form.surgeries, '');
  assert.equal(form.familyHistory, '');
  assert.equal(form.primaryDoctor, '');
  assert.equal(form.primaryDepartment, '');
  assert.equal(form.emergencyName, '');
  assert.equal(form.emergencyPhone, '');
  assert.equal(form.preferredHospital, 'MediNexus Hospital');
});

test('deriveProfileSummary preserves legitimate zero counts when endpoints succeed with empty data', () => {
  const summary = deriveProfileSummary({
    reports: [],
    reportsOk: true,
    appointments: [],
    appointmentsOk: true,
    analytics: { total_reports: 0, total_appointments: 0 },
    analyticsOk: true,
    activityLogs: [],
    activityOk: true
  });

  assert.deepEqual(summary.summaryStats, {
    reportsCount: 0,
    appointmentsCount: 0,
    aiAssessmentsCount: 0,
    doctorsCount: 0
  });
  assert.equal(summary.primaryDoctorInfo, null);
  assert.equal(summary.partialError, false);
  assert.deepEqual(summary.activityState, { available: true, items: [] });
});

test('deriveProfileSummary distinguishes endpoint failure from zero and never fabricates 3 AI assessments or 1 doctor', () => {
  const summary = deriveProfileSummary({
    reports: [],
    reportsOk: false,
    appointments: [],
    appointmentsOk: false,
    analytics: null,
    analyticsOk: false,
    activityLogs: [],
    activityOk: false
  });

  assert.deepEqual(summary.summaryStats, {
    reportsCount: null,
    appointmentsCount: null,
    aiAssessmentsCount: null,
    doctorsCount: null
  });
  assert.equal(summary.primaryDoctorInfo, null);
  assert.equal(summary.partialError, true);
  assert.deepEqual(summary.activityState, { available: false, items: [] });
});

test('deriveProfileSummary handles partial data and real appointment/report counts accurately', () => {
  const summary = deriveProfileSummary({
    reports: [],
    reportsOk: false,
    appointments: [
      {
        doctor_name: 'Dr. Meera Nair',
        specialization: 'Endocrinology',
        department_name: 'Endocrinology',
        status: 'CONFIRMED',
        appointment_date: '2026-12-01'
      },
      {
        doctor_name: 'Dr. Meera Nair',
        status: 'COMPLETED'
      }
    ],
    appointmentsOk: true,
    analytics: { total_reports: 2, total_appointments: 2 },
    analyticsOk: true,
    activityLogs: [],
    activityOk: true
  });

  assert.equal(summary.summaryStats.reportsCount, 2);
  assert.equal(summary.summaryStats.appointmentsCount, 2);
  assert.equal(summary.summaryStats.aiAssessmentsCount, null);
  assert.equal(summary.summaryStats.doctorsCount, 1);
  assert.equal(summary.primaryDoctorInfo.name, 'Dr. Meera Nair');
  assert.equal(summary.primaryDoctorInfo.specialization, 'Endocrinology');
  assert.equal(summary.partialError, true);
});

test('deriveCareTeamDisplay and formatPatientId never invent Dr. Aarav Shah or PAT-000002', () => {
  const unassigned = deriveCareTeamDisplay({
    primaryDoctorInfo: null,
    formPrimaryDoctor: '',
    appointmentsOk: true
  });
  assert.equal(unassigned.status, 'unassigned');
  assert.equal(unassigned.badgeText, 'Unassigned');
  assert.equal(unassigned.name, null);

  const unavailable = deriveCareTeamDisplay({
    primaryDoctorInfo: null,
    formPrimaryDoctor: '',
    appointmentsOk: false
  });
  assert.equal(unavailable.status, 'unavailable');
  assert.equal(unavailable.badgeText, 'Unavailable');
  assert.equal(unavailable.name, null);

  assert.equal(formatPatientId(null), 'ID Unavailable');
  assert.equal(formatPatientId(undefined), 'ID Unavailable');
  assert.equal(formatPatientId(42), 'PAT-000042');
});
