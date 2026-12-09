import { parseModelProbability } from '../components/clinicalDisplayHelpers.js';
import {
  RESEARCH_ML_BOUNDARY_DEFAULTS,
  VERIFIED_RESEARCH_MODELS,
} from './verifiedResearchModels.js';

const AUTHORIZED_RESEARCH_ROLES = new Set([
  'admin',
  'hospital_admin',
  'department_admin',
  'doctor',
  'emergency_doctor',
  'research',
]);

export function isResearchMlAuthorizedRole(role) {
  if (typeof role !== 'string') return false;
  return AUTHORIZED_RESEARCH_ROLES.has(role.trim().toLowerCase());
}

export function deriveModelAvailabilityState({
  userRole,
  modelSlug,
  runtimeStatus = null,
  statusLoading = false,
  statusError = '',
} = {}) {
  if (!isResearchMlAuthorizedRole(userRole)) {
    return {
      authorized: false,
      canRunInference: false,
      statusCode: 'ROLE_UNAUTHORIZED',
      badgeLabel: 'Access Denied (Staff / Research Only)',
      badgeTone: 'danger',
      statusMessage:
        'Experimental research models are restricted to authorized clinical and administrative staff and are never exposed for routine patient-facing diagnosis.',
    };
  }

  if (statusLoading) {
    return {
      authorized: true,
      canRunInference: false,
      statusCode: 'LOADING',
      badgeLabel: 'Checking Backend Availability...',
      badgeTone: 'neutral',
      statusMessage: 'Verifying backend research inference availability and artifact integrity...',
    };
  }

  if (statusError) {
    return {
      authorized: true,
      canRunInference: false,
      statusCode: 'STATUS_ERROR',
      badgeLabel: 'Unavailable (Status Check Error)',
      badgeTone: 'danger',
      statusMessage: statusError,
    };
  }

  if (!runtimeStatus || runtimeStatus.inferenceAvailable !== true) {
    return {
      authorized: true,
      canRunInference: false,
      statusCode: runtimeStatus?.statusCode || 'BACKEND_NOT_IMPLEMENTED',
      badgeLabel: 'Inference Disabled — Backend API Pending',
      badgeTone: 'warning',
      statusMessage:
        runtimeStatus?.reason ||
        'Codex backend research inference endpoints are not yet implemented and verified. Input validation and verified evaluation inspection remain available; prediction submission is disabled.',
    };
  }

  const perModel = runtimeStatus?.models?.[modelSlug];
  if (!perModel || perModel.enabled !== true) {
    return {
      authorized: true,
      canRunInference: false,
      statusCode: 'MODEL_DISABLED',
      badgeLabel: perModel?.status || 'Unavailable (Disabled on Server)',
      badgeTone: 'warning',
      statusMessage:
        perModel?.reason ||
        `Server-side inference for the ${modelSlug} research model is disabled or failed artifact SHA-256 / scikit-learn 1.6.1 verification.`,
    };
  }

  return {
    authorized: true,
    canRunInference: true,
    statusCode: 'RESEARCH_ACTIVE',
    badgeLabel: 'Research-Only Inference Active',
    badgeTone: 'teal',
    statusMessage:
      'Backend research inference endpoint verified. Results remain non-diagnostic prototypes and are not saved to patient medical records.',
  };
}

export function parseResearchPredictionResponse(rawResponse, expectedModelSlug) {
  if (!rawResponse || typeof rawResponse !== 'object' || Array.isArray(rawResponse)) {
    return { ok: false, error: 'Research inference response was empty or malformed.' };
  }

  if (rawResponse.research_only !== true) {
    return {
      ok: false,
      error: 'Rejected server response: research_only=true flag is required.',
    };
  }

  if (rawResponse.clinically_validated !== false) {
    return {
      ok: false,
      error: 'Rejected server response: clinically_validated must be explicitly false for research models.',
    };
  }

  if (rawResponse.model_slug !== expectedModelSlug) {
    return {
      ok: false,
      error: `Rejected server response: expected model_slug "${expectedModelSlug}", received "${String(rawResponse.model_slug ?? '')}".`,
    };
  }

  const parsedProbability = parseModelProbability(rawResponse.probability);
  if (!parsedProbability.available) {
    return {
      ok: false,
      error: 'Rejected server response: probability must be a finite number between 0.0 and 1.0.',
    };
  }

  if (rawResponse.predicted_class !== 0 && rawResponse.predicted_class !== 1) {
    return {
      ok: false,
      error: 'Rejected server response: predicted_class must be 0 or 1.',
    };
  }

  const thresholdParsed = parseModelProbability(rawResponse.threshold_used);
  if (!thresholdParsed.available) {
    return {
      ok: false,
      error: 'Rejected server response: threshold_used must be a finite number between 0.0 and 1.0.',
    };
  }

  const imputedFeatures = Array.isArray(rawResponse.imputed_optional_features)
    ? rawResponse.imputed_optional_features.map(String)
    : [];

  const limitations = Array.isArray(rawResponse.limitations)
    ? rawResponse.limitations.map(String)
    : [...(VERIFIED_RESEARCH_MODELS[expectedModelSlug]?.limitations || [])];

  return {
    ok: true,
    result: {
      research_only: true,
      clinically_validated: false,
      model_slug: rawResponse.model_slug,
      model_version: String(rawResponse.model_version || 'Unavailable'),
      artifact_sha256: typeof rawResponse.artifact_sha256 === 'string' ? rawResponse.artifact_sha256 : null,
      target_definition:
        typeof rawResponse.target_definition === 'string' && rawResponse.target_definition.trim()
          ? rawResponse.target_definition
          : VERIFIED_RESEARCH_MODELS[expectedModelSlug]?.target?.definition || 'Unavailable',
      predicted_class: rawResponse.predicted_class,
      probability: parsedProbability.value,
      probabilityPercent: Number((parsedProbability.value * 100).toFixed(1)),
      threshold_used: thresholdParsed.value,
      imputed_optional_features: imputedFeatures,
      requires_doctor_review: rawResponse.requires_doctor_review !== false,
      saved_to_patient_record: false,
      limitations,
      disclaimer:
        typeof rawResponse.disclaimer === 'string' && rawResponse.disclaimer.trim()
          ? rawResponse.disclaimer
          : RESEARCH_ML_BOUNDARY_DEFAULTS.researchDisclaimer,
    },
  };
}

export function formatMetricPercent(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unavailable';
  return `${(value * 100).toFixed(1)}%`;
}

export function formatMetricDecimal(value, digits = 4) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Unavailable';
  return value.toFixed(digits);
}

export function getVerifiedEvaluationSummary(modelSlug) {
  const model = VERIFIED_RESEARCH_MODELS[modelSlug];
  if (!model) return null;
  const metrics = model.evaluation?.held_out_test_metrics;
  return {
    modelSlug: model.model_slug,
    modelName: model.name,
    version: model.version,
    algorithm: model.algorithm,
    lastTrained: model.lastTrained,
    evaluationScope: model.evaluation.evaluation_scope,
    clinicallyValidated: model.evaluation.clinically_validated,
    threshold: metrics?.threshold ?? null,
    testSampleCount: metrics?.test_sample_count ?? null,
    testPositiveCount: metrics?.test_positive_count ?? null,
    testNegativeCount: metrics?.test_negative_count ?? null,
    accuracy: metrics?.accuracy ?? null,
    precision: metrics?.precision ?? null,
    recall: metrics?.recall ?? null,
    specificity: metrics?.specificity ?? null,
    f1Score: metrics?.f1_score ?? null,
    aucRoc: metrics?.auc_roc ?? null,
    prAuc: metrics?.pr_auc ?? null,
    brierScore: metrics?.brier_score ?? null,
    ece10Bin: metrics?.ece_10_bin ?? null,
    confusionMatrix: metrics?.confusion_matrix ?? null,
    calibrationMode: model.evaluation.calibration_mode ?? null,
    calibrationCvBrier: model.evaluation.calibration_cv_brier ?? null,
    calibrationBins5: metrics?.calibration_bins_5 ?? [],
    crossValidationSplit: model.evaluation.cross_validation_training_split ?? [],
    featureAblation: model.evaluation.cv_7_vs_8_feature_lr_roc_auc ?? null,
  };
}

export function mapResearchMlHttpError(error) {
  if (error?.isResearchBoundaryError) {
    return error.message;
  }
  const status = error?.response?.status;
  const detail = error?.response?.data?.detail;
  const detailMsg =
    typeof detail === 'string' && detail.trim()
      ? detail
      : detail && typeof detail.message === 'string' && detail.message.trim()
      ? detail.message
      : '';

  if (status === 401) {
    return 'Session authentication is required or expired. Sign in again to continue.';
  }
  if (status === 403) {
    return detailMsg || 'Access denied. Research ML tools require an authorized staff or research role.';
  }
  if (status === 404) {
    return detailMsg || 'Research ML endpoint or model artifact was not found on the server.';
  }
  if (status === 422) {
    return detailMsg || 'The server rejected one or more input values against the verified feature schema.';
  }
  if (status === 503) {
    return (
      detailMsg ||
      'Research ML inference is currently unavailable on the backend (feature flag disabled or artifact verification failed).'
    );
  }
  return detailMsg || error?.message || 'Unable to communicate with the research ML service.';
}
