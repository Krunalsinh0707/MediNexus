import { VERIFIED_RESEARCH_MODELS, RESEARCH_MODEL_SLUGS } from './verifiedResearchModels.js';

const STRICT_DECIMAL_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export function isBlankResearchInput(rawValue) {
  if (rawValue === null || rawValue === undefined) return true;
  if (typeof rawValue === 'string' && rawValue.trim() === '') return true;
  return false;
}

export function parseStrictFiniteNumber(rawValue) {
  if (typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    return null;
  }
  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : null;
  }
  if (typeof rawValue !== 'string') {
    return null;
  }
  const trimmed = rawValue.trim();
  if (!trimmed || !STRICT_DECIMAL_PATTERN.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function createEmptyFormValues(modelSlug) {
  const model = VERIFIED_RESEARCH_MODELS[modelSlug];
  if (!model) {
    throw new Error(`Unsupported research model slug: ${String(modelSlug)}`);
  }
  const values = {};
  for (const feature of model.features) {
    values[feature.name] = '';
  }
  if (modelSlug === 'diabetes') {
    values.diastolicConfirmed = false;
  }
  return values;
}

/**
 * Guard preventing ambiguous historical PatientReport.blood_pressure values
 * (labeled systolic in context_builder.py) from being reused in the Diabetes form.
 */
export function assessHistoricalBloodPressureReuse(record) {
  if (!record || typeof record !== 'object') {
    return { allowed: false, reason: 'No verified diastolic measurement supplied.' };
  }
  if (record.blood_pressure_type === 'diastolic') {
    const parsed = parseStrictFiniteNumber(record.diastolic_blood_pressure_mmhg ?? record.blood_pressure);
    if (parsed !== null && parsed >= 20 && parsed <= 180) {
      return { allowed: true, value: parsed, reason: null };
    }
  }
  return {
    allowed: false,
    reason:
      'Historical PatientReport.blood_pressure records are ambiguous (labeled systolic in clinical context) and must not be reused for the Pima diastolic blood pressure model.',
  };
}

export function validateResearchFeature(modelSlug, featureName, rawValue) {
  const model = VERIFIED_RESEARCH_MODELS[modelSlug];
  if (!model) {
    return { valid: false, value: null, imputed: false, error: 'Unsupported research model.' };
  }
  const feature = model.features.find((item) => item.name === featureName);
  if (!feature) {
    return { valid: false, value: null, imputed: false, error: `Unknown feature: ${featureName}` };
  }

  if (isBlankResearchInput(rawValue)) {
    if (feature.nullable) {
      return { valid: true, value: null, imputed: true, error: null };
    }
    return {
      valid: false,
      value: null,
      imputed: false,
      error: `${feature.label} is required.`,
    };
  }

  if (modelSlug === 'diabetes' && featureName === 'blood_pressure' && typeof rawValue === 'string' && rawValue.includes('/')) {
    return {
      valid: false,
      value: null,
      imputed: false,
      error: 'Enter numeric diastolic blood pressure only (mmHg), not systolic/diastolic notation.',
    };
  }

  const parsed = parseStrictFiniteNumber(rawValue);
  if (parsed === null) {
    return {
      valid: false,
      value: null,
      imputed: false,
      error: `${feature.label} must be a valid finite number.`,
    };
  }

  if (feature.kind === 'category') {
    if (!Number.isInteger(parsed)) {
      return {
        valid: false,
        value: null,
        imputed: false,
        error: `${feature.label} must be a whole integer category code.`,
      };
    }
    const allowedValues = feature.options.map((opt) => opt.value);
    if (!allowedValues.includes(parsed)) {
      if (modelSlug === 'heart' && featureName === 'cp' && parsed === 0) {
        return {
          valid: false,
          value: null,
          imputed: false,
          error: 'Chest pain type must be canonical UCI code 1, 2, 3, or 4 (0 is rejected).',
        };
      }
      if (modelSlug === 'heart' && featureName === 'slope' && parsed === 0) {
        return {
          valid: false,
          value: null,
          imputed: false,
          error: 'ST segment slope must be canonical UCI code 1, 2, or 3 (0 is rejected).',
        };
      }
      if (modelSlug === 'heart' && featureName === 'thal' && [0, 1, 2].includes(parsed)) {
        return {
          valid: false,
          value: null,
          imputed: false,
          error: 'Thallium stress test must be canonical UCI code 3, 6, or 7, or left blank (0–2 rejected).',
        };
      }
      return {
        valid: false,
        value: null,
        imputed: false,
        error: `${feature.label} must be one of the permitted codes (${allowedValues.join(', ')}).`,
      };
    }
    return { valid: true, value: parsed, imputed: false, error: null };
  }

  if (feature.integerOnly && !Number.isInteger(parsed)) {
    return {
      valid: false,
      value: null,
      imputed: false,
      error: `${feature.label} must be an integer (${feature.min}–${feature.max}).`,
    };
  }

  if (parsed === 0 && !feature.allowZero) {
    return {
      valid: false,
      value: null,
      imputed: false,
      error: feature.nullable
        ? `${feature.label} cannot be 0 ${feature.unit} (valid range: ${feature.min}–${feature.max}). Leave blank if unmeasured.`
        : `${feature.label} cannot be 0 ${feature.unit} (valid range: ${feature.min}–${feature.max}).`,
    };
  }

  if (parsed < feature.min || parsed > feature.max) {
    if (modelSlug === 'diabetes' && featureName === 'age' && parsed < 21) {
      return {
        valid: false,
        value: null,
        imputed: false,
        error: 'Age must be between 21 and 110 years (NIDDK Pima research cohort lower bound is 21).',
      };
    }
    return {
      valid: false,
      value: null,
      imputed: false,
      error: `${feature.label} must be between ${feature.min} and ${feature.max} ${feature.unit}.`,
    };
  }

  return { valid: true, value: parsed, imputed: false, error: null };
}

export function validateResearchForm(modelSlug, formValues = {}) {
  if (!RESEARCH_MODEL_SLUGS.includes(modelSlug)) {
    return {
      valid: false,
      errors: { _form: 'Select either the Heart Disease or Diabetes research model.' },
      payload: null,
      providedCount: 0,
      imputedCandidates: [],
    };
  }

  const model = VERIFIED_RESEARCH_MODELS[modelSlug];
  const errors = {};
  const payload = {};
  const imputedCandidates = [];
  let providedCount = 0;

  for (const feature of model.features) {
    const result = validateResearchFeature(modelSlug, feature.name, formValues?.[feature.name]);
    if (!result.valid) {
      errors[feature.name] = result.error;
    } else {
      if (result.imputed) {
        imputedCandidates.push(feature.name);
      } else {
        providedCount += 1;
      }
      if (modelSlug === 'diabetes' && feature.name === 'blood_pressure') {
        payload.diastolic_blood_pressure_mmhg = result.value;
        payload.blood_pressure_type = 'diastolic';
      } else {
        payload[feature.name] = result.value;
      }
    }
  }

  if (modelSlug === 'diabetes' && formValues?.diastolicConfirmed !== true) {
    errors.diastolicConfirmed =
      'Confirm that the entered blood pressure is a DIASTOLIC measurement (mmHg), not systolic.';
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    payload: valid ? payload : null,
    providedCount,
    imputedCandidates,
  };
}
