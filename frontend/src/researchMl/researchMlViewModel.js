import {
  RESEARCH_ML_BOUNDARY_DEFAULTS,
  VERIFIED_RESEARCH_MODELS,
} from './verifiedResearchModels.js';

export const APPROVED_RESEARCH_ML_ROLES = Object.freeze([
  'doctor',
  'emergency_doctor',
  'admin',
  'hospital_admin',
]);

const AUTHORIZED_RESEARCH_ROLES = new Set(APPROVED_RESEARCH_ML_ROLES);

export const BACKEND_MODEL_STATUS_CODES = Object.freeze([
  'READY',
  'ARTIFACT_UNAVAILABLE',
  'ARTIFACT_INTEGRITY_FAILURE',
  'ARTIFACT_UNTRUSTED',
  'DEPENDENCY_INCOMPATIBILITY',
  'WORKER_UNAVAILABLE',
  'WORKER_TIMEOUT',
  'WORKER_PROTOCOL_INVALID',
  'WORKER_BUSY',
  'MODEL_STRUCTURE_INVALID',
  'RESEARCH_INFERENCE_DISABLED',
  'CONFIGURATION_INVALID',
]);

const BACKEND_STATUS_SET = new Set(BACKEND_MODEL_STATUS_CODES);

const OPTIONAL_FEATURES_BY_MODEL = Object.freeze({
  heart: new Set(['ca', 'thal']),
  diabetes: new Set(['skin_thickness', 'insulin']),
});

const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

const STATUS_BADGE_MAP = Object.freeze({
  READY: { label: 'Research-Only Inference Ready', tone: 'teal' },
  RESEARCH_INFERENCE_DISABLED: { label: 'Disabled on Backend', tone: 'warning' },
  ARTIFACT_UNAVAILABLE: { label: 'Artifact Unavailable', tone: 'warning' },
  ARTIFACT_INTEGRITY_FAILURE: { label: 'Artifact Integrity Failure', tone: 'danger' },
  ARTIFACT_UNTRUSTED: { label: 'Artifact Untrusted', tone: 'danger' },
  DEPENDENCY_INCOMPATIBILITY: { label: 'Worker Dependency Mismatch', tone: 'danger' },
  WORKER_UNAVAILABLE: { label: 'Worker Unavailable', tone: 'danger' },
  WORKER_TIMEOUT: { label: 'Worker Timeout', tone: 'danger' },
  WORKER_PROTOCOL_INVALID: { label: 'Worker Protocol Invalid', tone: 'danger' },
  WORKER_BUSY: { label: 'Worker Busy', tone: 'warning' },
  MODEL_STRUCTURE_INVALID: { label: 'Model Structure Invalid', tone: 'danger' },
  CONFIGURATION_INVALID: { label: 'Configuration Invalid', tone: 'danger' },
});

const BACKEND_503_MESSAGES = Object.freeze({
  RESEARCH_INFERENCE_DISABLED:
    'Research inference is disabled on the backend (HMS_ENABLE_RESEARCH_ML_INFERENCE=false).',
  ARTIFACT_UNAVAILABLE:
    'Research model artifacts are unavailable or not configured on the backend.',
  ARTIFACT_INTEGRITY_FAILURE:
    'Backend artifact SHA-256 or schema verification failed. Inference blocked.',
  ARTIFACT_UNTRUSTED:
    'Backend artifact storage failed private ownership or symlink trust verification.',
  DEPENDENCY_INCOMPATIBILITY:
    'Isolated Python 3.13 worker dependencies do not match the pinned manifest.',
  WORKER_UNAVAILABLE:
    'Isolated Python 3.13 research worker is unavailable or exited unexpectedly.',
  WORKER_TIMEOUT:
    'Research inference worker timed out (20s limit) and was terminated. You may retry.',
  WORKER_PROTOCOL_INVALID:
    'Research worker returned an invalid protocol payload.',
  WORKER_BUSY:
    'Research inference worker is currently busy processing another request. Please retry shortly.',
  MODEL_STRUCTURE_INVALID:
    'Loaded research model failed backend estimator structure verification.',
  CONFIGURATION_INVALID:
    'Backend research ML configuration is invalid and failed closed.',
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateModelStatus(rawModel) {
  if (!isPlainObject(rawModel)) return null;
  if (typeof rawModel.enabled !== 'boolean') return null;
  if (typeof rawModel.status !== 'string' || !BACKEND_STATUS_SET.has(rawModel.status)) return null;
  if (typeof rawModel.reason !== 'string') return null;
  if (typeof rawModel.artifact_verified !== 'boolean') return null;
  if (rawModel.enabled && (rawModel.status !== 'READY' || rawModel.artifact_verified !== true)) {
    return null;
  }
  return {
    enabled: rawModel.enabled,
    status: rawModel.status,
    reason: rawModel.reason,
    artifact_verified: rawModel.artifact_verified,
  };
}

export function isResearchMlAuthorizedRole(role) {
  if (typeof role !== 'string') return false;
  return AUTHORIZED_RESEARCH_ROLES.has(role.trim().toLowerCase());
}

export function parseResearchStatusResponse(rawStatus) {
  if (!isPlainObject(rawStatus)) {
    return { ok: false, error: 'Backend research ML status endpoint returned an empty or malformed response.' };
  }
  if (rawStatus.backend_implemented !== true) {
    return { ok: false, error: 'Rejected status response: backend_implemented=true is required.' };
  }
  if (typeof rawStatus.research_inference_enabled !== 'boolean') {
    return { ok: false, error: 'Rejected status response: research_inference_enabled boolean is required.' };
  }
  if (rawStatus.research_only !== true) {
    return { ok: false, error: 'Rejected status response: research_only=true is required.' };
  }
  if (rawStatus.clinically_validated !== false) {
    return { ok: false, error: 'Rejected status response: clinically_validated=false is required.' };
  }
  if (typeof rawStatus.inference_available !== 'boolean') {
    return { ok: false, error: 'Rejected status response: inference_available boolean is required.' };
  }
  if (typeof rawStatus.reason !== 'string') {
    return { ok: false, error: 'Rejected status response: reason string is required.' };
  }
  if (!isPlainObject(rawStatus.models)) {
    return { ok: false, error: 'Rejected status response: models object is required.' };
  }

  const heart = validateModelStatus(rawStatus.models.heart);
  const diabetes = validateModelStatus(rawStatus.models.diabetes);
  if (!heart || !diabetes) {
    return { ok: false, error: 'Rejected status response: models.heart and models.diabetes statuses are malformed.' };
  }

  const anyEnabled = heart.enabled || diabetes.enabled;
  if (anyEnabled && !rawStatus.research_inference_enabled) {
    return {
      ok: false,
      error: 'Rejected status response: model cannot be enabled while research_inference_enabled is false.',
    };
  }
  if (rawStatus.inference_available !== anyEnabled) {
    return {
      ok: false,
      error: 'Rejected status response: inference_available disagrees with per-model enabled states.',
    };
  }

  return {
    ok: true,
    status: {
      backendImplemented: true,
      researchInferenceEnabled: rawStatus.research_inference_enabled,
      researchOnly: true,
      clinicallyValidated: false,
      inferenceAvailable: rawStatus.inference_available,
      reason: rawStatus.reason,
      models: { heart, diabetes },
    },
  };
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
      canRetryStatus: false,
      statusCode: 'ROLE_UNAUTHORIZED',
      badgeLabel: 'Access Denied (Doctor / Admin Only)',
      badgeTone: 'danger',
      artifactVerified: false,
      researchInferenceEnabled: false,
      statusMessage:
        'Experimental research models are restricted to doctor, emergency_doctor, admin, and hospital_admin roles. Patients, department_admin, and unrelated roles are blocked.',
    };
  }

  if (statusLoading) {
    return {
      authorized: true,
      canRunInference: false,
      canRetryStatus: false,
      statusCode: 'LOADING',
      badgeLabel: 'Checking Backend Availability...',
      badgeTone: 'neutral',
      artifactVerified: false,
      researchInferenceEnabled: false,
      statusMessage: 'Querying authenticated backend /ml/research/status endpoint...',
    };
  }

  if (statusError) {
    return {
      authorized: true,
      canRunInference: false,
      canRetryStatus: true,
      statusCode: 'STATUS_ERROR',
      badgeLabel: 'Status Check Failed',
      badgeTone: 'danger',
      artifactVerified: false,
      researchInferenceEnabled: false,
      statusMessage: statusError,
    };
  }

  if (!runtimeStatus || runtimeStatus.source === 'client_boundary_guard') {
    return {
      authorized: true,
      canRunInference: false,
      canRetryStatus: false,
      statusCode: runtimeStatus?.statusCode || 'CLIENT_INTEGRATION_DISABLED',
      badgeLabel: 'Inference Disabled by Default',
      badgeTone: 'warning',
      artifactVerified: false,
      researchInferenceEnabled: false,
      statusMessage:
        runtimeStatus?.reason ||
        'Frontend research ML integration is disabled by default (VITE_ENABLE_RESEARCH_ML_INTEGRATION is not "true"). No requests were sent to /ml/research/*; schema validation and verified holdout evaluations remain inspectable.',
    };
  }

  const perModel = runtimeStatus?.models?.[modelSlug];
  if (!perModel || !BACKEND_STATUS_SET.has(perModel.status)) {
    return {
      authorized: true,
      canRunInference: false,
      canRetryStatus: true,
      statusCode: 'INVALID_STATUS_RESPONSE',
      badgeLabel: 'Unavailable (Malformed Status)',
      badgeTone: 'danger',
      artifactVerified: false,
      researchInferenceEnabled: Boolean(runtimeStatus?.researchInferenceEnabled),
      statusMessage: 'Backend status did not return a valid model state. Prediction submission remains blocked.',
    };
  }

  const badge = STATUS_BADGE_MAP[perModel.status] || {
    label: perModel.status,
    tone: 'warning',
  };

  const clientReady = runtimeStatus.clientInferenceEnabled !== false;
  const backendReady =
    runtimeStatus.backendImplemented === true &&
    runtimeStatus.researchInferenceEnabled === true &&
    runtimeStatus.inferenceAvailable === true &&
    perModel.enabled === true &&
    perModel.status === 'READY' &&
    perModel.artifact_verified === true;

  if (!clientReady || !backendReady) {
    const artifactNote = perModel.artifact_verified
      ? 'Artifacts verified (metadata only; does not enable inference).'
      : 'Artifacts not verified.';
    const reasonText = perModel.reason || runtimeStatus.reason || 'Research inference is currently unavailable.';
    return {
      authorized: true,
      canRunInference: false,
      canRetryStatus: true,
      statusCode: perModel.status,
      badgeLabel: badge.label,
      badgeTone: badge.tone,
      artifactVerified: Boolean(perModel.artifact_verified),
      researchInferenceEnabled: Boolean(runtimeStatus.researchInferenceEnabled),
      statusMessage: `${reasonText} ${artifactNote}`,
    };
  }

  return {
    authorized: true,
    canRunInference: true,
    canRetryStatus: true,
    statusCode: 'READY',
    badgeLabel: badge.label,
    badgeTone: badge.tone,
    artifactVerified: true,
    researchInferenceEnabled: true,
    statusMessage:
      'Authenticated backend status confirmed READY (SHA-256 verified, isolated Python 3.13 worker active). Results remain research-only prototypes and are never saved to patient records.',
  };
}

export function parseResearchPredictionResponse(rawResponse, expectedModelSlug) {
  if (!isPlainObject(rawResponse)) {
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

  if (rawResponse.requires_doctor_review !== true) {
    return {
      ok: false,
      error: 'Rejected server response: requires_doctor_review=true flag is required.',
    };
  }

  if (rawResponse.model_slug !== expectedModelSlug || !OPTIONAL_FEATURES_BY_MODEL[expectedModelSlug]) {
    return {
      ok: false,
      error: `Rejected server response: expected model_slug "${expectedModelSlug}", received "${String(rawResponse.model_slug ?? '')}".`,
    };
  }

  if (rawResponse.model_version !== '1.0.0') {
    return {
      ok: false,
      error: `Rejected server response: expected model_version "1.0.0", received "${String(rawResponse.model_version ?? '')}".`,
    };
  }

  if (typeof rawResponse.artifact_sha256 !== 'string' || !SHA256_HEX_PATTERN.test(rawResponse.artifact_sha256)) {
    return {
      ok: false,
      error: 'Rejected server response: artifact_sha256 must be a 64-character lowercase SHA-256 hex digest.',
    };
  }

  if (
    typeof rawResponse.probability !== 'number' ||
    !Number.isFinite(rawResponse.probability) ||
    rawResponse.probability < 0 ||
    rawResponse.probability > 1
  ) {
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

  if (rawResponse.threshold_used !== 0.5) {
    return {
      ok: false,
      error: 'Rejected server response: threshold_used must equal 0.5.',
    };
  }

  const expectedClass = rawResponse.probability >= rawResponse.threshold_used ? 1 : 0;
  if (rawResponse.predicted_class !== expectedClass) {
    return {
      ok: false,
      error: 'Rejected server response: predicted_class is inconsistent with probability and threshold_used.',
    };
  }

  if (!Array.isArray(rawResponse.imputed_optional_features)) {
    return {
      ok: false,
      error: 'Rejected server response: imputed_optional_features must be an array.',
    };
  }

  const allowedOptional = OPTIONAL_FEATURES_BY_MODEL[expectedModelSlug];
  const imputedFeatures = [];
  for (const item of rawResponse.imputed_optional_features) {
    if (typeof item !== 'string' || !allowedOptional.has(item)) {
      return {
        ok: false,
        error: `Rejected server response: unexpected imputed_optional_features entry "${String(item)}".`,
      };
    }
    imputedFeatures.push(item);
  }

  if (typeof rawResponse.target_definition !== 'string' || !rawResponse.target_definition.trim()) {
    return {
      ok: false,
      error: 'Rejected server response: target_definition string is required.',
    };
  }

  if (
    !Array.isArray(rawResponse.limitations) ||
    rawResponse.limitations.length === 0 ||
    rawResponse.limitations.some((item) => typeof item !== 'string' || !item.trim())
  ) {
    return {
      ok: false,
      error: 'Rejected server response: limitations array must contain non-empty limitation strings.',
    };
  }

  if (typeof rawResponse.disclaimer !== 'string' || !rawResponse.disclaimer.trim()) {
    return {
      ok: false,
      error: 'Rejected server response: disclaimer string is required.',
    };
  }

  return {
    ok: true,
    result: {
      research_only: true,
      clinically_validated: false,
      requires_doctor_review: true,
      model_slug: rawResponse.model_slug,
      model_version: rawResponse.model_version,
      artifact_sha256: rawResponse.artifact_sha256,
      target_definition: rawResponse.target_definition.trim(),
      predicted_class: rawResponse.predicted_class,
      probability: rawResponse.probability,
      probabilityPercent: Number((rawResponse.probability * 100).toFixed(1)),
      threshold_used: rawResponse.threshold_used,
      imputed_optional_features: imputedFeatures,
      saved_to_patient_record: false,
      limitations: rawResponse.limitations.map((item) => item.trim()),
      disclaimer: rawResponse.disclaimer.trim() || RESEARCH_ML_BOUNDARY_DEFAULTS.researchDisclaimer,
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

  if (
    error?.code === 'ECONNABORTED' ||
    error?.code === 'ETIMEDOUT' ||
    (typeof error?.message === 'string' && /timeout/i.test(error.message))
  ) {
    return 'Research ML request timed out waiting for the backend worker. No prediction was generated; you may retry.';
  }

  const status = error?.response?.status;
  const detail = error?.response?.data?.detail;
  const detailCode = isPlainObject(detail) && typeof detail.code === 'string' ? detail.code : '';
  const detailMsg =
    typeof detail === 'string' && detail.trim()
      ? detail.trim()
      : isPlainObject(detail) && typeof detail.message === 'string' && detail.message.trim()
      ? detail.message.trim()
      : '';

  if (status === 401) {
    return 'Session authentication is required or expired. Sign in again to continue.';
  }
  if (status === 403) {
    return (
      detailMsg ||
      'Access denied. Research ML endpoints require an approved doctor, emergency_doctor, admin, or hospital_admin role.'
    );
  }
  if (status === 404) {
    return detailMsg || 'Research ML endpoint or model artifact was not found on the server.';
  }
  if (status === 413) {
    return detailMsg || 'Research request exceeded the 4096-byte server payload limit.';
  }
  if (status === 422) {
    if (Array.isArray(detail) && detail.length > 0) {
      const fields = detail
        .map((entry) => {
          const loc = Array.isArray(entry?.loc) ? entry.loc.filter((part) => part !== 'body').join('.') : '';
          const msg = typeof entry?.msg === 'string' ? entry.msg : '';
          return loc && msg ? `${loc}: ${msg}` : msg || loc;
        })
        .filter(Boolean)
        .slice(0, 3);
      if (fields.length > 0) {
        return `Input validation rejected by server schema (${fields.join('; ')}).`;
      }
    }
    return detailMsg || 'The server rejected one or more input values against the verified feature schema.';
  }
  if (status === 503) {
    if (detailCode && BACKEND_503_MESSAGES[detailCode]) {
      return BACKEND_503_MESSAGES[detailCode];
    }
    return (
      detailMsg ||
      'Research ML inference is currently unavailable on the backend (feature flag disabled, worker unavailable, or artifact verification failed).'
    );
  }

  return detailMsg || error?.message || 'Unable to communicate with the research ML service.';
}
