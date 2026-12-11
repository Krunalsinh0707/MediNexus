/**
 * Pure clinical-display helpers for AI probability and doctor directory credentials.
 * Backend AIAnalysis.probability contract is a nullable float in [0.0, 1.0].
 * Invalid, out-of-range, or missing values are marked unavailable (never clamped or fabricated).
 */

const isFiniteNumber = (val) => {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') {
    return false;
  }
  const num = Number(val);
  return Number.isFinite(num);
};

export const parseModelProbability = (rawProbability) => {
  if (!isFiniteNumber(rawProbability)) {
    return { available: false, value: null, percent: null };
  }
  const num = Number(rawProbability);
  if (num < 0 || num > 1) {
    return { available: false, value: null, percent: null };
  }
  return {
    available: true,
    value: num,
    percent: Math.round(num * 100)
  };
};

export const deriveRiskBadgeState = (riskLevel) => {
  const normalized = typeof riskLevel === 'string' ? riskLevel.trim().toUpperCase() : '';
  switch (normalized) {
    case 'CRITICAL':
    case 'HIGH':
      return {
        available: true,
        level: normalized,
        label: `${normalized} RISK`,
        badgeClass: 'bg-rose-100 text-rose-700 border-rose-200'
      };
    case 'MODERATE':
      return {
        available: true,
        level: normalized,
        label: 'MODERATE RISK',
        badgeClass: 'bg-amber-100 text-amber-700 border-amber-200'
      };
    case 'LOW':
      return {
        available: true,
        level: normalized,
        label: 'LOW RISK',
        badgeClass: 'bg-emerald-100 text-emerald-700 border-emerald-200'
      };
    default:
      return {
        available: false,
        level: null,
        label: 'RISK UNSPECIFIED',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200'
      };
  }
};

export const parseExtractionConfidence = (rawConfidence) => {
  if (!isFiniteNumber(rawConfidence)) {
    return { available: false, value: null, percent: null };
  }
  const num = Number(rawConfidence);
  if (num < 0 || num > 1) {
    return { available: false, value: null, percent: null };
  }
  return {
    available: true,
    value: num,
    percent: Math.round(num * 100)
  };
};

export const deriveMlModelDisclaimer = ({
  modelName = '',
  departmentSlug = '',
  reportType = '',
  assessmentType = ''
} = {}) => {
  const combined = `${modelName} ${departmentSlug} ${reportType} ${assessmentType}`.toLowerCase();

  if (
    combined.includes('heart') ||
    combined.includes('cardiac') ||
    combined.includes('cardio') ||
    combined.includes('coronary') ||
    combined.includes('angiograph')
  ) {
    return {
      category: 'heart',
      badge: 'Research Model Output',
      title: 'Heart Model Scope: Existing Angiographic Coronary Disease Only',
      scopeNotice:
        'This research model classifies existing angiographic coronary disease in its study cohort. It does NOT predict future heart attack risk or acute cardiac events and is not a clinical diagnosis.',
      patientInferenceRestricted: true
    };
  }

  if (
    combined.includes('diabetes') ||
    combined.includes('endocrine') ||
    combined.includes('glucose') ||
    combined.includes('glycemic')
  ) {
    return {
      category: 'diabetes',
      badge: 'Research Model Output',
      title: 'Diabetes Model Limitation: Restricted Applicability & 50% Held-Out Recall',
      scopeNotice:
        'This research model has restricted population applicability and 50% held-out recall (approximately half of true positive cases may not be detected). Do not use for standalone screening, exclusion, or routine patient diagnosis.',
      patientInferenceRestricted: true
    };
  }

  return {
    category: 'general',
    badge: 'Research Model Output',
    title: 'Research Decision-Support Output Only',
    scopeNotice:
      'Model outputs are statistical research indicators, not confirmed clinical findings or OCR extraction confidence. Qualified clinician review is required.',
    patientInferenceRestricted: true
  };
};

export const deriveDoctorCredentials = (doc = {}) => {
  const qual = typeof doc?.qualification === 'string' ? doc.qualification.trim() : '';
  const hasExp = isFiniteNumber(doc?.experience_years) && Number(doc.experience_years) >= 0;
  const expYears = hasExp ? Number(doc.experience_years) : null;

  const qualificationLabel = qual || 'Qualification unavailable';
  const experienceLabel = hasExp ? `${expYears} yrs clinical exp` : 'Experience unavailable';

  return {
    qualification: qual || null,
    experienceYears: expYears,
    qualificationLabel,
    experienceLabel,
    summaryText: `${qualificationLabel} • ${experienceLabel}`
  };
};
