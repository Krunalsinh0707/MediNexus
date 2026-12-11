import api from './api.js';
import {
  RESEARCH_MODEL_SLUGS,
  resolveResearchMlCapabilities,
} from '../researchMl/verifiedResearchModels.js';
import { validateResearchForm } from '../researchMl/researchMlValidation.js';
import {
  APPROVED_RESEARCH_ML_ROLES,
  isResearchMlAuthorizedRole,
  parseResearchPredictionResponse,
  parseResearchStatusResponse,
} from '../researchMl/researchMlViewModel.js';

export const RESEARCH_ML_API_CONTRACT = Object.freeze({
  statusEndpoint: '/ml/research/status',
  predictEndpoints: Object.freeze({
    heart: '/ml/research/heart',
    diabetes: '/ml/research/diabetes',
  }),
  adminModelsEndpoint: '/admin/models',
  allowedRoles: APPROVED_RESEARCH_ML_ROLES,
  maxRequestBytes: 4096,
  requestTimeoutMs: 25_000,
  patientAutoSaveAllowed: false,
});

export const PROPOSED_RESEARCH_ML_API_CONTRACT = RESEARCH_ML_API_CONTRACT;

function createBoundaryError(code, message, status = 503, extra = {}) {
  const err = new Error(message);
  err.isResearchBoundaryError = true;
  err.code = code;
  err.status = status;
  Object.assign(err, extra);
  return err;
}

function isRuntimeStatusReadyForModel(runtimeStatus, modelSlug) {
  if (!runtimeStatus || runtimeStatus.source !== 'backend_status_api') return false;
  if (
    runtimeStatus.backendImplemented !== true ||
    runtimeStatus.researchInferenceEnabled !== true ||
    runtimeStatus.inferenceAvailable !== true
  ) {
    return false;
  }
  const perModel = runtimeStatus.models?.[modelSlug];
  return Boolean(
    perModel &&
      perModel.enabled === true &&
      perModel.status === 'READY' &&
      perModel.artifact_verified === true
  );
}

export function createResearchMlService(
  httpClient = api,
  baseCapabilities = resolveResearchMlCapabilities()
) {
  return {
    getStatus: async ({ userRole, capabilities } = {}) => {
      if (!isResearchMlAuthorizedRole(userRole)) {
        return {
          authorized: false,
          integrationEnabled: false,
          backendImplemented: false,
          researchInferenceEnabled: false,
          inferenceAvailable: false,
          clientInferenceEnabled: false,
          statusCode: 'ROLE_UNAUTHORIZED',
          reason:
            'Research ML access is restricted to approved doctor, emergency_doctor, admin, and hospital_admin roles.',
          models: {
            heart: {
              enabled: false,
              status: 'RESEARCH_INFERENCE_DISABLED',
              reason: 'Unauthorized role',
              artifact_verified: false,
            },
            diabetes: {
              enabled: false,
              status: 'RESEARCH_INFERENCE_DISABLED',
              reason: 'Unauthorized role',
              artifact_verified: false,
            },
          },
          source: 'role_guard',
        };
      }

      const effectiveCaps = resolveResearchMlCapabilities({ ...baseCapabilities, ...capabilities });
      if (effectiveCaps.statusEndpointImplemented !== true) {
        return {
          authorized: true,
          integrationEnabled: false,
          backendImplemented: false,
          researchInferenceEnabled: false,
          inferenceAvailable: false,
          clientInferenceEnabled: false,
          statusCode: 'CLIENT_INTEGRATION_DISABLED',
          reason:
            'Frontend research ML integration is disabled by default (set VITE_ENABLE_RESEARCH_ML_INTEGRATION=true when testing against a verified backend). No requests to /ml/research/* were sent.',
          models: {
            heart: {
              enabled: false,
              status: 'RESEARCH_INFERENCE_DISABLED',
              reason: 'Client integration disabled by default',
              artifact_verified: false,
            },
            diabetes: {
              enabled: false,
              status: 'RESEARCH_INFERENCE_DISABLED',
              reason: 'Client integration disabled by default',
              artifact_verified: false,
            },
          },
          source: 'client_boundary_guard',
        };
      }

      const response = await httpClient.get(RESEARCH_ML_API_CONTRACT.statusEndpoint, {
        timeout: RESEARCH_ML_API_CONTRACT.requestTimeoutMs,
      });
      const parsed = parseResearchStatusResponse(response?.data);
      if (!parsed.ok) {
        throw createBoundaryError('INVALID_STATUS_RESPONSE', parsed.error, 502);
      }

      const clientInferenceEnabled = effectiveCaps.backendInferenceImplemented === true;
      const inferenceAvailable = parsed.status.inferenceAvailable && clientInferenceEnabled;
      return {
        authorized: true,
        integrationEnabled: true,
        backendImplemented: parsed.status.backendImplemented,
        researchInferenceEnabled: parsed.status.researchInferenceEnabled,
        researchOnly: parsed.status.researchOnly,
        clinicallyValidated: parsed.status.clinicallyValidated,
        inferenceAvailable,
        clientInferenceEnabled,
        statusCode: inferenceAvailable ? 'READY' : 'BACKEND_UNAVAILABLE',
        reason: parsed.status.reason,
        models: parsed.status.models,
        source: 'backend_status_api',
      };
    },

    runPrediction: async (modelSlug, formValues, { userRole, capabilities, runtimeStatus } = {}) => {
      if (!RESEARCH_MODEL_SLUGS.includes(modelSlug)) {
        throw createBoundaryError('UNSUPPORTED_MODEL', `Unsupported research model "${String(modelSlug)}".`, 400);
      }

      if (!isResearchMlAuthorizedRole(userRole)) {
        throw createBoundaryError(
          'ROLE_UNAUTHORIZED',
          'Access denied. Research inference requires doctor, emergency_doctor, admin, or hospital_admin.',
          403
        );
      }

      const validation = validateResearchForm(modelSlug, formValues);
      if (!validation.valid) {
        throw createBoundaryError(
          'CLIENT_VALIDATION_FAILED',
          'Input validation failed. Correct highlighted schema fields before submitting.',
          422,
          { fieldErrors: validation.errors }
        );
      }

      const effectiveCaps = resolveResearchMlCapabilities({ ...baseCapabilities, ...capabilities });
      if (effectiveCaps.statusEndpointImplemented !== true || effectiveCaps.backendInferenceImplemented !== true) {
        throw createBoundaryError(
          'RESEARCH_INFERENCE_DISABLED',
          'Frontend research inference integration is disabled by default. No request was sent and no prediction was fabricated.',
          503
        );
      }

      if (runtimeStatus !== undefined && !isRuntimeStatusReadyForModel(runtimeStatus, modelSlug)) {
        throw createBoundaryError(
          'RESEARCH_INFERENCE_DISABLED',
          'Backend research capability for this model is currently unavailable according to /ml/research/status. No prediction request was sent.',
          503
        );
      }

      const serializedBytes = new TextEncoder().encode(JSON.stringify(validation.payload)).length;
      if (serializedBytes > RESEARCH_ML_API_CONTRACT.maxRequestBytes) {
        throw createBoundaryError(
          'PAYLOAD_TOO_LARGE',
          `Research payload exceeds the ${RESEARCH_ML_API_CONTRACT.maxRequestBytes}-byte backend request limit.`,
          413
        );
      }

      const endpoint = RESEARCH_ML_API_CONTRACT.predictEndpoints[modelSlug];
      const response = await httpClient.post(endpoint, validation.payload, {
        timeout: RESEARCH_ML_API_CONTRACT.requestTimeoutMs,
      });
      const parsed = parseResearchPredictionResponse(response?.data, modelSlug);
      if (!parsed.ok) {
        throw createBoundaryError('INVALID_INFERENCE_RESPONSE', parsed.error, 502);
      }
      return parsed.result;
    },
  };
}

const defaultResearchMlService = createResearchMlService(api);

export default defaultResearchMlService;
