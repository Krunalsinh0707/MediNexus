/**
 * Pure clinical-display derivation helpers for Dashboard.jsx and AnalyticsPage.jsx.
 * Ensures no fabricated measurements, simulated sparklines/trajectories, or
 * artificial confidence/risk scores are ever rendered when source data is missing.
 */

const isFiniteNumber = (val) => {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') {
    return false;
  }
  const num = Number(val);
  return Number.isFinite(num);
};

export const deriveDashboardDisplay = ({
  vitals = null,
  healthScore = null,
  chartData = [],
  telemetry = [],
  riskData = { low: 0, moderate: 0, high: 0 },
  insights = null,
  loading = false,
  error = null
} = {}) => {
  const safeChartData = Array.isArray(chartData) ? chartData : [];
  const safeTelemetry = Array.isArray(telemetry) ? telemetry : [];

  // 1. Glucose KPI
  const hasGlucose = isFiniteNumber(vitals?.glucose?.value);
  const glucoseKpi = {
    available: hasGlucose,
    value: hasGlucose ? Number(vitals.glucose.value) : 'Unavailable',
    unit: hasGlucose ? (vitals.glucose.unit || 'mg/dL') : '',
    change: isFiniteNumber(vitals?.glucose?.change) ? Number(vitals.glucose.change) : null,
    sparklineData: safeChartData
      .filter((d) => isFiniteNumber(d?.glucose))
      .map((d) => ({ value: Number(d.glucose) }))
  };

  // 2. Blood Pressure KPI (never render "null/null" or "132/null")
  const hasSys = isFiniteNumber(vitals?.bloodPressure?.systolic);
  const hasDia = isFiniteNumber(vitals?.bloodPressure?.diastolic);
  const bpKpi = {
    available: hasSys,
    value: hasSys
      ? hasDia
        ? `${Number(vitals.bloodPressure.systolic)}/${Number(vitals.bloodPressure.diastolic)}`
        : `${Number(vitals.bloodPressure.systolic)}`
      : 'Unavailable',
    unit: hasSys
      ? hasDia
        ? (vitals.bloodPressure.unit || 'mmHg')
        : `${vitals.bloodPressure.unit || 'mmHg'} (systolic)`
      : '',
    sparklineData: safeChartData
      .filter((d) => isFiniteNumber(d?.systolic))
      .map((d) => ({ value: Number(d.systolic) }))
  };

  // 3. Heart Rate KPI (no simulated glucose * 0.8 sparkline)
  const hasHr = isFiniteNumber(vitals?.heartRate?.value);
  const heartRateKpi = {
    available: hasHr,
    value: hasHr ? Number(vitals.heartRate.value) : 'Unavailable',
    unit: hasHr ? (vitals.heartRate.unit || 'bpm') : '',
    change: isFiniteNumber(vitals?.heartRate?.change) ? Number(vitals.heartRate.change) : null,
    sparklineData: []
  };

  // 4. Composite Health Score KPI (never fall back to 100 or reversed glucose)
  const hasHealthScore = isFiniteNumber(healthScore);
  const numericScore = hasHealthScore ? Number(healthScore) : null;
  const healthScoreKpi = {
    available: hasHealthScore,
    value: hasHealthScore ? `${numericScore}/100` : 'Unavailable',
    unit: hasHealthScore
      ? numericScore >= 80
        ? 'Optimal'
        : numericScore >= 60
          ? 'Moderate'
          : 'Low'
      : '',
    sparklineData: []
  };

  // 5. Risk Distribution (never fabricate low || 1)
  const lowCount = isFiniteNumber(riskData?.low) ? Number(riskData.low) : 0;
  const modCount = isFiniteNumber(riskData?.moderate) ? Number(riskData.moderate) : 0;
  const highCount = isFiniteNumber(riskData?.high) ? Number(riskData.high) : 0;
  const totalAssessments = lowCount + modCount + highCount;
  const riskSummary = {
    low: error ? null : lowCount,
    moderate: error ? null : modCount,
    high: error ? null : highCount,
    total: error ? 0 : totalAssessments,
    hasData: !error && totalAssessments > 0
  };

  // 6. Alert Status (never claim "Nominal" when loading, errored, or empty)
  const highRiskScans = safeTelemetry.filter((t) => t?.status === 'High Risk');
  const hasAnyClinicalData = Boolean(
    hasGlucose ||
      hasSys ||
      hasHr ||
      hasHealthScore ||
      safeTelemetry.length > 0 ||
      totalAssessments > 0
  );

  let alertMode = 'unavailable';
  if (error) {
    alertMode = 'error';
  } else if (loading && !hasAnyClinicalData) {
    alertMode = 'loading';
  } else if (highRiskScans.length > 0 || highCount > 0) {
    alertMode = 'high_risk';
  } else if (hasAnyClinicalData) {
    alertMode = 'nominal';
  }

  // 7. Predictive AI Insights (never fall back to 0.15, 0.12, or 0.20)
  const insightDefs = [
    { key: 'cardiac_confidence', label: 'Cardiac Vector Stability' },
    { key: 'glucose_confidence', label: 'Glycemic Response Index' },
    { key: 'hypertension_confidence', label: 'Hypertension Progression' }
  ];
  const insightItems = insightDefs.map(({ key, label }) => {
    const raw = insights?.[key];
    const available = isFiniteNumber(raw);
    return {
      key,
      label,
      available,
      percent: available ? Number(raw) * 100 : null
    };
  });
  const hasAnyInsight = insightItems.some((item) => item.available);

  return {
    glucoseKpi,
    bpKpi,
    heartRateKpi,
    healthScoreKpi,
    riskSummary,
    alertState: {
      mode: alertMode,
      highRiskScans,
      highRiskCount: highRiskScans.length || highCount
    },
    insightsState: {
      hasAnyInsight,
      items: insightItems
    }
  };
};

export const deriveAnalyticsDisplay = ({
  chartData = [],
  healthScore = null,
  riskData = { low: 0, moderate: 0, high: 0 },
  dashboardError = null,
  patientAnalytics = null,
  analyticsError = null
} = {}) => {
  const hasScore = !dashboardError && isFiniteNumber(healthScore);
  const scoreDisplay = hasScore ? `${Number(healthScore)} / 100` : 'Unavailable';

  let riskSummary = { low: null, moderate: null, high: null, hasSource: false };
  if (!dashboardError && riskData && typeof riskData === 'object') {
    riskSummary = {
      low: isFiniteNumber(riskData.low) ? Number(riskData.low) : 0,
      moderate: isFiniteNumber(riskData.moderate) ? Number(riskData.moderate) : 0,
      high: isFiniteNumber(riskData.high) ? Number(riskData.high) : 0,
      hasSource: true
    };
  } else if (!analyticsError && patientAnalytics?.risk_summary) {
    const rs = patientAnalytics.risk_summary;
    riskSummary = {
      low: isFiniteNumber(rs.LOW) ? Number(rs.LOW) : 0,
      moderate: isFiniteNumber(rs.MODERATE) ? Number(rs.MODERATE) : 0,
      high: isFiniteNumber(rs.HIGH) ? Number(rs.HIGH) : 0,
      hasSource: true
    };
  }

  const totalReports =
    !analyticsError && isFiniteNumber(patientAnalytics?.total_reports)
      ? Number(patientAnalytics.total_reports)
      : null;

  const safeChartData = Array.isArray(chartData) ? chartData : [];
  const trajectorySeries = !dashboardError
    ? safeChartData
        .map((pt) => ({
          day: pt?.day || 'Recorded',
          bpSys: isFiniteNumber(pt?.systolic) ? Number(pt.systolic) : null,
          bpDia: isFiniteNumber(pt?.diastolic) ? Number(pt.diastolic) : null,
          glucose: isFiniteNumber(pt?.glucose) ? Number(pt.glucose) : null
        }))
        .filter((pt) => pt.bpSys !== null || pt.bpDia !== null || pt.glucose !== null)
    : [];

  const hasSystolicSeries = trajectorySeries.some((pt) => pt.bpSys !== null);
  const hasDiastolicSeries = trajectorySeries.some((pt) => pt.bpDia !== null);
  const hasGlucoseSeries = trajectorySeries.some((pt) => pt.glucose !== null);

  return {
    hasScore,
    scoreDisplay,
    riskSummary,
    totalReports,
    trajectorySeries,
    hasSystolicSeries,
    hasDiastolicSeries,
    hasGlucoseSeries
  };
};
