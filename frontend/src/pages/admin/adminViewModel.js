/**
 * Pure view-model helpers for Administrator analytics, alerts, and CSV audit exports.
 */

export function normalizeRiskLevel(level) {
  if (typeof level !== 'string') return 'Unspecified';
  const trimmed = level.trim().toLowerCase();
  if (!trimmed) return 'Unspecified';
  if (trimmed === 'high') return 'High';
  if (trimmed === 'moderate' || trimmed === 'medium') return 'Moderate';
  if (trimmed === 'low') return 'Low';
  return 'Unspecified';
}

export function deriveAdminAlerts(patients = []) {
  const alerts = [];
  for (const patient of patients || []) {
    const latestDate = patient?.history?.[0]?.created_at || null;
    const base = {
      patientId: patient?.id ?? null,
      patient: patient?.full_name || 'Unnamed patient',
      recordedAt: latestDate,
    };
    if (patient?.has_heart) {
      alerts.push({
        id: `ALT-${patient.id}-H`,
        condition: 'Positive / High-Risk Cardiac Screening',
        severity: 'Critical',
        ...base,
      });
    }
    if (patient?.has_hypertension) {
      alerts.push({
        id: `ALT-${patient.id}-HT`,
        condition: 'Positive / High-Risk Hypertension Screening',
        severity: 'High',
        ...base,
      });
    }
    if (patient?.has_diabetes) {
      alerts.push({
        id: `ALT-${patient.id}-D`,
        condition: 'Positive Diabetes Screening',
        severity: 'Medium',
        ...base,
      });
    }
  }
  return alerts;
}

export function deriveRiskDistribution(patients = []) {
  const list = Array.isArray(patients) ? patients : [];
  let high = 0;
  let moderate = 0;
  let low = 0;
  let unspecified = 0;

  for (const patient of list) {
    const risk = normalizeRiskLevel(patient?.latest_risk_level);
    if (risk === 'High') high += 1;
    else if (risk === 'Moderate') moderate += 1;
    else if (risk === 'Low') low += 1;
    else unspecified += 1;
  }

  const total = list.length;
  const pct = (count) => (total > 0 ? Math.round((count / total) * 100) : 0);

  return {
    high,
    moderate,
    low,
    unspecified,
    total,
    highPct: pct(high),
    modPct: pct(moderate),
    lowPct: pct(low),
    unspecifiedPct: pct(unspecified),
  };
}

export function deriveAdminSummaryCounts(patients = [], { loading = false, error = '' } = {}) {
  const list = Array.isArray(patients) ? patients : [];
  if (error || (loading && list.length === 0)) {
    return {
      ready: false,
      totalPatients: null,
      highRiskPatients: null,
      totalScreenings: null,
      activeAlerts: null,
    };
  }

  const highRiskPatients = list.filter((p) => normalizeRiskLevel(p?.latest_risk_level) === 'High').length;
  const totalScreenings = list.reduce((sum, p) => sum + (Number(p?.total_assessments) || 0), 0);
  const activeAlerts = deriveAdminAlerts(list).length;

  return {
    ready: true,
    totalPatients: list.length,
    highRiskPatients,
    totalScreenings,
    activeAlerts,
  };
}

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function formatAuditLogsCsv(logs = []) {
  const header = ['Operator', 'Action Description', 'Timestamp', 'Status'].map(escapeCsvCell).join(',');
  const rows = (Array.isArray(logs) ? logs : []).map((log) =>
    [log?.user || 'System', log?.action || '', log?.time || '', log?.status || '']
      .map(escapeCsvCell)
      .join(',')
  );
  return [header, ...rows].join('\r\n');
}

const ADMIN_MODEL_STATUS_TONES = Object.freeze({
  'Research-Only (Ready)': 'bg-teal-50 text-teal-800 border-teal-200',
  'Research-Only (Disabled)': 'bg-amber-50 text-amber-800 border-amber-200',
  'Research Inference Unavailable': 'bg-rose-50 text-rose-800 border-rose-200',
  'Deterministic Rules / Deferred': 'bg-slate-100 text-slate-600 border-slate-200',
  Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
});

export function normalizeAdminModelEntry(rawModel = {}) {
  const model = rawModel && typeof rawModel === 'object' ? rawModel : {};
  const status = typeof model.status === 'string' && model.status.trim() ? model.status.trim() : 'Unknown';
  const inferenceStatus =
    typeof model.inference_status === 'string' && model.inference_status.trim()
      ? model.inference_status.trim()
      : null;
  const artifactVerified = typeof model.artifact_verified === 'boolean' ? model.artifact_verified : null;
  const researchOnly = model.research_only === true;
  const clinicallyValidated = typeof model.clinically_validated === 'boolean' ? model.clinically_validated : null;
  const inferenceEnabled = status === 'Research-Only (Ready)' && inferenceStatus === 'READY';

  const ev = model.evaluation_metrics && typeof model.evaluation_metrics === 'object' ? model.evaluation_metrics : null;
  const toPercent = (value) => (typeof value === 'number' && Number.isFinite(value) ? Number((value * 100).toFixed(1)) : null);

  return {
    ...model,
    status,
    statusBadgeClass: ADMIN_MODEL_STATUS_TONES[status] || 'bg-slate-50 text-slate-600 border-slate-200',
    inferenceStatus,
    artifactVerified,
    researchOnly,
    clinicallyValidated,
    inferenceEnabled,
    specificityPct: toPercent(ev?.specificity),
    prAucPct: toPercent(ev?.pr_auc),
    ece10Bin: typeof model.ece_10_bin === 'number' && Number.isFinite(model.ece_10_bin) ? model.ece_10_bin : null,
    threshold: typeof ev?.threshold === 'number' && Number.isFinite(ev.threshold) ? ev.threshold : null,
  };
}
