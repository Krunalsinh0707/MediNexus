import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  EMPTY_REPORT_PARAMETERS,
  validateAndBuildHospitalReportPayload,
} from './doctorPatientViewModel.js';

test('EMPTY_REPORT_PARAMETERS starts empty without fabricated defaults', () => {
  assert.deepEqual(EMPTY_REPORT_PARAMETERS, { glucose: '', blood_pressure: '' });

  const viewSource = readFileSync(new URL('./DoctorPatientView.jsx', import.meta.url), 'utf8');
  assert.equal(viewSource.includes("glucose: '110'"), false);
  assert.equal(viewSource.includes("blood_pressure: '120/80'"), false);
  assert.equal(viewSource.includes('department_id || 1'), false);
});

test('validateAndBuildHospitalReportPayload rejects missing prerequisites and invalid clinical values', () => {
  assert.equal(
    validateAndBuildHospitalReportPayload({
      patientId: 'abc',
      doctorProfile: { id: 3, department_id: 2 },
      reportTitle: 'Panel',
      reportFindings: 'Stable',
      reportParams: EMPTY_REPORT_PARAMETERS,
    }).ok,
    false
  );

  assert.equal(
    validateAndBuildHospitalReportPayload({
      patientId: '9',
      doctorProfile: { id: 3, department_id: null },
      reportTitle: 'Panel',
      reportFindings: 'Stable',
      reportParams: EMPTY_REPORT_PARAMETERS,
    }).ok,
    false
  );

  assert.equal(
    validateAndBuildHospitalReportPayload({
      patientId: '9',
      doctorProfile: { id: 3, department_id: 2 },
      reportTitle: '   ',
      reportFindings: 'Stable',
      reportParams: EMPTY_REPORT_PARAMETERS,
    }).ok,
    false
  );

  assert.equal(
    validateAndBuildHospitalReportPayload({
      patientId: '9',
      doctorProfile: { id: 3, department_id: 2 },
      reportTitle: 'Metabolic Panel',
      reportFindings: 'Reviewed.',
      reportParams: { glucose: '-12', blood_pressure: '' },
    }).ok,
    false
  );

  assert.equal(
    validateAndBuildHospitalReportPayload({
      patientId: '9',
      doctorProfile: { id: 3, department_id: 2 },
      reportTitle: 'Vitals Review',
      reportFindings: 'Reviewed.',
      reportParams: { glucose: '', blood_pressure: 'normal' },
    }).ok,
    false
  );
});

test('validateAndBuildHospitalReportPayload omits blank optional params and retains measured inputs', () => {
  const withoutOptional = validateAndBuildHospitalReportPayload({
    patientId: '14',
    doctorProfile: { id: 4, department_id: 2 },
    reportTitle: ' Follow-up Note ',
    reportType: 'General Health Evaluation',
    reportFindings: ' Clinical exam unremarkable. ',
    reportParams: EMPTY_REPORT_PARAMETERS,
  });

  assert.equal(withoutOptional.ok, true);
  assert.deepEqual(withoutOptional.payload, {
    patient_id: 14,
    department_id: 2,
    report_title: 'Follow-up Note',
    report_type: 'General Health Evaluation',
    findings: 'Clinical exam unremarkable.',
    parameters: {},
  });

  const withMeasured = validateAndBuildHospitalReportPayload({
    patientId: '14',
    doctorProfile: { id: 4, department_id: 2 },
    reportTitle: 'Metabolic Follow-up',
    reportType: 'Endocrine & Diabetes Panel',
    reportFindings: 'Measured during clinic visit.',
    reportParams: { glucose: '98.5', blood_pressure: '118/76' },
  });

  assert.equal(withMeasured.ok, true);
  assert.deepEqual(withMeasured.payload.parameters, {
    glucose: 98.5,
    blood_pressure: '118/76',
  });
});
