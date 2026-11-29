import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardState } from './patient/patientDashboardModel.js';
import { deriveDashboardDisplay, deriveAnalyticsDisplay } from './clinicalDashboardViewModel.js';

test('Dashboard display: empty state never fabricates score, BP, HR sparkline, risk slice, nominal alert, or confidence', () => {
  const emptyState = buildDashboardState({
    diabetesReports: [],
    heartReports: [],
    hypertensionReports: [],
    cbcReports: []
  });

  const display = deriveDashboardDisplay({
    ...emptyState,
    loading: false,
    error: null
  });

  assert.equal(display.glucoseKpi.available, false);
  assert.equal(display.glucoseKpi.value, 'Unavailable');
  assert.equal(display.glucoseKpi.change, null);
  assert.deepEqual(display.glucoseKpi.sparklineData, []);

  assert.equal(display.bpKpi.available, false);
  assert.equal(display.bpKpi.value, 'Unavailable');
  assert.notEqual(display.bpKpi.value, 'null/null');

  assert.equal(display.heartRateKpi.available, false);
  assert.equal(display.heartRateKpi.value, 'Unavailable');
  assert.deepEqual(display.heartRateKpi.sparklineData, []);

  assert.equal(display.healthScoreKpi.available, false);
  assert.equal(display.healthScoreKpi.value, 'Unavailable');
  assert.notEqual(display.healthScoreKpi.value, '100/100');

  assert.equal(display.riskSummary.hasData, false);
  assert.equal(display.riskSummary.low, 0);
  assert.equal(display.riskSummary.total, 0);

  assert.equal(display.alertState.mode, 'unavailable');
  assert.equal(display.insightsState.hasAnyInsight, false);
  assert.ok(display.insightsState.items.every((item) => item.available === false && item.percent === null));
});

test('Dashboard display: partial-data state preserves systolic-only BP and partial insights without fallback 0.15/0.12/0.20', () => {
  const partialState = buildDashboardState({
    diabetesReports: [
      {
        id: 'd-1',
        glucose: 112,
        risk_level: 'Low',
        created_at: '2026-11-20T09:00:00Z'
      }
    ],
    heartReports: [
      {
        id: 'h-1',
        trestbps: 134,
        probability: 0.72,
        prediction: 'Low Risk',
        created_at: '2026-11-21T10:00:00Z'
      }
    ]
  });

  const display = deriveDashboardDisplay({
    ...partialState,
    loading: false,
    error: null
  });

  assert.equal(display.bpKpi.available, true);
  assert.equal(display.bpKpi.value, '134');
  assert.equal(display.bpKpi.unit, 'mmHg (systolic)');
  assert.equal(display.heartRateKpi.available, false);
  assert.deepEqual(display.heartRateKpi.sparklineData, []);

  assert.equal(display.insightsState.hasAnyInsight, true);
  const [cardiac, glycemic, htn] = display.insightsState.items;
  assert.equal(cardiac.available, true);
  assert.equal(cardiac.percent, 72);
  assert.equal(glycemic.available, false);
  assert.equal(glycemic.percent, null);
  assert.equal(htn.available, false);
  assert.equal(htn.percent, null);

  assert.equal(display.alertState.mode, 'nominal');
});

test('Dashboard display: error and loading states never claim nominal status', () => {
  const emptyState = buildDashboardState();

  const loadingDisplay = deriveDashboardDisplay({
    ...emptyState,
    loading: true,
    error: null
  });
  assert.equal(loadingDisplay.alertState.mode, 'loading');

  const errorDisplay = deriveDashboardDisplay({
    ...emptyState,
    loading: false,
    error: 'Unable to load clinical measurements from the server.'
  });
  assert.equal(errorDisplay.alertState.mode, 'error');
  assert.equal(errorDisplay.riskSummary.hasData, false);
  assert.equal(errorDisplay.riskSummary.low, null);
});

test('Analytics display: empty and error states never fabricate 98 score, 8/1/4 counts, or Sep trajectory', () => {
  const emptyDisplay = deriveAnalyticsDisplay({
    chartData: [],
    healthScore: null,
    riskData: { low: 0, moderate: 0, high: 0 },
    dashboardError: null,
    patientAnalytics: null,
    analyticsError: null
  });

  assert.equal(emptyDisplay.hasScore, false);
  assert.equal(emptyDisplay.scoreDisplay, 'Unavailable');
  assert.deepEqual(emptyDisplay.riskSummary, { low: 0, moderate: 0, high: 0, hasSource: true });
  assert.equal(emptyDisplay.totalReports, null);
  assert.deepEqual(emptyDisplay.trajectorySeries, []);

  const errorDisplay = deriveAnalyticsDisplay({
    chartData: [{ day: 'Mon', glucose: 100 }],
    healthScore: 85,
    riskData: { low: 1, moderate: 0, high: 0 },
    dashboardError: 'Network error',
    patientAnalytics: null,
    analyticsError: 'Network error'
  });

  assert.equal(errorDisplay.hasScore, false);
  assert.equal(errorDisplay.scoreDisplay, 'Unavailable');
  assert.deepEqual(errorDisplay.riskSummary, { low: null, moderate: null, high: null, hasSource: false });
  assert.equal(errorDisplay.totalReports, null);
  assert.deepEqual(errorDisplay.trajectorySeries, []);
});

test('Analytics display: real data preserves zero counts, real trajectory points, and optional diastolic series', () => {
  const realState = buildDashboardState({
    diabetesReports: [
      {
        id: 'd-1',
        glucose: 96,
        blood_pressure: 118,
        created_at: '2026-11-20T08:00:00Z',
        risk_level: 'Low'
      },
      {
        id: 'd-2',
        glucose: 142,
        blood_pressure: 144,
        diastolic: 90,
        created_at: '2026-11-22T08:00:00Z',
        risk_level: 'High'
      }
    ]
  });

  const display = deriveAnalyticsDisplay({
    chartData: realState.chartData,
    healthScore: realState.healthScore,
    riskData: realState.riskData,
    dashboardError: null,
    patientAnalytics: { total_reports: 0, risk_summary: { LOW: 0, MODERATE: 0, HIGH: 0 } },
    analyticsError: null
  });

  assert.equal(display.hasScore, true);
  assert.equal(display.totalReports, 0);
  assert.equal(display.riskSummary.low, 1);
  assert.equal(display.riskSummary.moderate, 0);
  assert.equal(display.riskSummary.high, 1);
  assert.equal(display.trajectorySeries.length, 2);
  assert.equal(display.hasSystolicSeries, true);
  assert.equal(display.hasDiastolicSeries, true);
  assert.equal(display.hasGlucoseSeries, true);
});
