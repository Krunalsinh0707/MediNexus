import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardState,
  deriveHealthMetrics,
  deriveAlertData,
  deriveHistoricalData,
  deriveActivities
} from './patientDashboardModel.js';

test('empty state produces no fabricated measurements, trends, confidence, or activities', () => {
  const state = buildDashboardState({
    diabetesReports: [],
    heartReports: [],
    hypertensionReports: [],
    cbcReports: []
  });

  assert.equal(state.healthScore, null);
  assert.deepEqual(state.chartData, []);
  assert.deepEqual(state.telemetry, []);
  assert.equal(state.insights, null);
  assert.equal(state.vitals.glucose.value, null);
  assert.equal(state.vitals.bloodPressure.systolic, null);
  assert.equal(state.vitals.bloodPressure.diastolic, null);
  assert.equal(state.vitals.heartRate.value, null);

  const metrics = deriveHealthMetrics(state.vitals);
  assert.equal(metrics.bp.hasData, false);
  assert.equal(metrics.bp.value, null);
  assert.equal(metrics.bp.badgeText, 'UNAVAILABLE');
  assert.equal(metrics.glucose.hasData, false);
  assert.equal(metrics.glucose.value, null);
  assert.equal(metrics.heartRate.hasData, false);
  assert.equal(metrics.heartRate.value, null);
  assert.equal(metrics.bmi.hasData, false);
  assert.equal(metrics.bmi.value, null);

  const alert = deriveAlertData(metrics, []);
  assert.equal(alert.hasAlert, false);
  assert.equal(alert.hasClinicalData, false);

  const trends = deriveHistoricalData(state.chartData);
  assert.deepEqual(trends, { bp: [], glucose: [], hr: [], weight: [] });

  const activities = deriveActivities([], []);
  assert.deepEqual(activities, []);
});

test('partial-data state preserves real values, units, timestamps, provenance without fabricating diastolic or confidence', () => {
  const state = buildDashboardState({
    diabetesReports: [
      {
        id: 'd-1',
        glucose: 114,
        diabetes_prediction: 'Negative',
        risk_level: 'Low',
        created_at: '2026-11-20T09:15:00Z'
      }
    ],
    heartReports: [
      {
        id: 'h-1',
        trestbps: 132,
        prediction: 'Low Risk',
        created_at: '2026-11-21T10:30:00Z'
      }
    ],
    hypertensionReports: [],
    cbcReports: []
  });

  assert.equal(state.insights, null);
  assert.equal(state.vitals.bloodPressure.systolic, 132);
  assert.equal(state.vitals.bloodPressure.diastolic, null);
  assert.equal(state.vitals.bloodPressure.provenance, 'Cardiac Assessment');

  const metrics = deriveHealthMetrics(state.vitals);
  assert.equal(metrics.bp.hasData, true);
  assert.equal(metrics.bp.value, '132');
  assert.equal(metrics.bp.unit, 'mmHg (systolic)');
  assert.match(metrics.bp.infoText, /Cardiac Assessment/);
  assert.match(metrics.bp.infoText, /Recorded/);

  assert.equal(metrics.glucose.hasData, true);
  assert.equal(metrics.glucose.value, '114');
  assert.equal(metrics.glucose.unit, 'mg/dL');
  assert.equal(metrics.glucose.badgeText, 'ELEVATED');
  assert.match(metrics.glucose.infoText, /Diabetes Report/);

  assert.equal(metrics.heartRate.hasData, false);
  assert.equal(metrics.bmi.hasData, false);

  const alert = deriveAlertData(metrics, []);
  assert.equal(alert.hasAlert, false);
  assert.equal(alert.hasClinicalData, true);

  // Single glucose point should not invent a multi-point HR or BMI trend
  const trends = deriveHistoricalData(state.chartData);
  assert.equal(trends.glucose.length, 1);
  assert.equal(trends.glucose[0].value, 114);
  assert.deepEqual(trends.bp, []);
  assert.deepEqual(trends.hr, []);
  assert.deepEqual(trends.weight, []);
});

test('real clinical data preserves probability, multi-point trends, alerts, and real activities', () => {
  const state = buildDashboardState({
    diabetesReports: [
      {
        id: 'd-1',
        glucose: 98,
        blood_pressure: 118,
        created_at: '2026-11-18T08:00:00Z',
        risk_level: 'Low'
      },
      {
        id: 'd-2',
        glucose: 156,
        blood_pressure: 146,
        created_at: '2026-11-22T08:00:00Z',
        risk_level: 'High',
        probability: 84
      }
    ],
    heartReports: [
      {
        id: 'h-1',
        thalach: 76,
        trestbps: 146,
        diastolic: 92,
        probability: 0.78,
        prediction: 'High Risk',
        created_at: '2026-11-22T09:00:00Z'
      }
    ]
  });

  assert.deepEqual(state.insights, {
    cardiac_confidence: 0.78,
    glucose_confidence: 0.84,
    hypertension_confidence: null
  });

  const metrics = deriveHealthMetrics(state.vitals);
  assert.equal(metrics.bp.value, '146 / 92');
  assert.equal(metrics.bp.unit, 'mmHg');
  assert.equal(metrics.bp.badgeText, 'ELEVATED');
  assert.equal(metrics.glucose.value, '156');
  assert.equal(metrics.glucose.badgeText, 'CRITICAL');
  assert.equal(metrics.heartRate.value, '76');
  assert.equal(metrics.heartRate.badgeText, 'NORMAL');

  const alert = deriveAlertData(metrics, []);
  assert.equal(alert.hasAlert, true);
  assert.match(alert.title, /glucose is elevated/i);

  const trends = deriveHistoricalData(state.chartData);
  assert.equal(trends.glucose.length, 2);
  assert.equal(trends.bp.length, 2);
  assert.equal(trends.bp[0].systolic, 118);
  assert.equal(trends.bp[0].diastolic, undefined);

  const activities = deriveActivities(
    [{ report_title: 'CBC Panel', department_name: 'Hematology', status: 'REVIEWED', created_at: '2026-11-22T10:00:00Z' }],
    [{ status: 'CONFIRMED', department_name: 'Cardiology', doctor_name: 'Dr. Patel', created_at: '2026-11-21T10:00:00Z' }]
  );
  assert.equal(activities.length, 2);
  assert.match(activities[0].title, /CBC Panel uploaded/);
  assert.match(activities[1].title, /Appointment confirmed/);
});

test('missing timestamps in activities never fabricate hardcoded dates', () => {
  const activities = deriveActivities([{ report_title: 'Lab Sheet' }], [{ status: 'REQUESTED' }]);
  assert.equal(activities.length, 2);
  assert.equal(activities[0].date, 'Date N/A');
  assert.equal(activities[1].date, 'Date N/A');
});
