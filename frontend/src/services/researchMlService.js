import api from './api.js';
import { RESEARCH_ML_BOUNDARY_DEFAULTS, RESEARCH_MODEL_SLUGS } from '../researchMl/verifiedResearchModels.js';
import { validateResearchForm } from '../researchMl/researchMlValidation.js';
import {
  isResearchMlAuthorizedRole,
  parseResearchPredictionResponse,
} from '../researchMl/researchMlViewModel.js';

export const PROPOSED_RESEARCH_ML_API_CONTRACT = Object.freeze({
  statusEndpoint: '/ml/research/status',
  predictEndpoints: Object.freeze({
    heart: '/ml/research/heart',
    diabetes: '/ml/research/diabetes',
  }),
  allowedRoles: Object.freeze(['admin', 'hospital_admin', 'department_admin', 'doctor', 'emergency_doctor', 'research']),
  patientAutoSaveAllowed: false,
});

function createBoundaryError(code, message, status = 503, extra = {}) {
  const err = new Error(message);
  err.isResearchBoundaryError = true;
  err.code = code;
  err.status = status;
  Object.assign(err, extra);
  return err;
}

export function createResearchMlService(
  httpClient = api,
  baseCapabilities = RESEARCH_ML_BOUNDARY_DEFAULTS
) {
  return {
    getStatus: async ({ userRole, capabilities } = {}) => {
      if (!isResearchMlAuthorizedRole(userRole)) {
        return {
          authorized: false,
          inferenceAvailable: false,
          statusCode: 'ROLE_UNAUTHORIZED',
          reason:
            'Research ML access is restricted to authorized clinical, research, and administrative roles.',
          models: {
            heart: { enabled: false, status: 'Unauthorized' },
            diabetes: { enabled: false, status: 'Unauthorized' },
          },
          source: 'role_guard',
        };
      }

      const effectiveCaps = { ...baseCapabilities, ...capabilities };
      if (effectiveCaps.statusEndpointImplemented !== true) {
        return {
          authorized: true,
          inferenceAvailable: false,
          statusCode: 'BACKEND_NOT_IMPLEMENTED',
          reason:
            'Research inference endpoints (/ml/research/status, /ml/research/heart, /ml/research/diabetes) are not yet implemented on the backend. No requests to unimplemented endpoints were made.',
          models: {
            heart: { enabled: false, status: 'Unavailable (Backend API Pending)' },
            diabetes: { enabled: false, status: 'Unavailable (Backend API Pending)' },
          },
          source: 'client_boundary_guard',
        };
      }

      const response = await httpClient.get(PROPOSED_RESEARCH_ML_API_CONTRACT.statusEndpoint);
      const data = response?.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw createBoundaryError(
          'INVALID_STATUS_RESPONSE',
          'Backend research ML status endpoint returned an invalid response.'
        );
      }

      return {
        authorized: true,
        inferenceAvailable: data.inference_available === true && effectiveCaps.backendInferenceImplemented === true,
        statusCode: data.inference_available === true ? 'RESEARCH_ACTIVE' : 'BACKEND_DISABLED',
        reason: typeof data.reason === 'string' ? data.reason : '',
        models: {
          heart: {
            enabled: Boolean(data.models?.heart?.enabled),
            status: data.models?.heart?.status || 'Unavailable',
            reason: data.models?.heart?.reason || '',
          },
          diabetes: {
            enabled: Boolean(data.models?.diabetes?.enabled),
            status: data.models?.diabetes?.status || 'Unavailable',
            reason: data.models?.diabetes?.reason || '',
          },
        },
        source: 'backend_status_api',
      };
    },

    runPrediction: async (modelSlug, formValues, { userRole, capabilities } = {}) => {
      if (!RESEARCH_MODEL_SLUGS.includes(modelSlug)) {
        throw createBoundaryError('UNSUPPORTED_MODEL', `Unsupported research model "${String(modelSlug)}".`, 400);
      }

      if (!isResearchMlAuthorizedRole(userRole)) {
        throw createBoundaryError(
          'ROLE_UNAUTHORIZED',
          'Access denied. Patient accounts cannot invoke research inference.',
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

      const effectiveCaps = { ...baseCapabilities, ...capabilities };
      if (effectiveCaps.backendInferenceImplemented !== true) {
        throw createBoundaryError(
          'RESEARCH_INFERENCE_DISABLED',
          'Research inference is disabled because the backend API is not yet implemented and verified. No request was sent and no prediction was fabricated.',
          503
        );
      }

      const endpoint = PROPOSED_RESEARCH_ML_API_CONTRACT.predictEndpoints[modelSlug];
      const response = await httpClient.post(endpoint, validation.payload);
      const parsed = parseResearchPredictionResponse(response?.data, modelSlug);
      if (!parsed.ok) {
        throw createBoundaryError('INVALID_INFERENCE_RESPONSE', parsed.error, 502);
      }
      return parsed.result;
    },
  };
}

const defaultResearchMlService = createResearchMlService(api, RESEARCH_ML_BOUNDARY_DEFAULTS);

export default defaultResearchMlService;
