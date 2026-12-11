import defaultResearchMlService from '../services/researchMlService.js';
import { RESEARCH_MODEL_SLUGS } from './verifiedResearchModels.js';
import {
  createEmptyFormValues,
  validateResearchForm,
} from './researchMlValidation.js';
import {
  deriveModelAvailabilityState,
  mapResearchMlHttpError,
} from './researchMlViewModel.js';

function createInitialFormMap() {
  return {
    heart: createEmptyFormValues('heart'),
    diabetes: createEmptyFormValues('diabetes'),
  };
}

function buildActorKey(userId, userRole) {
  const normalizedRole = typeof userRole === 'string' ? userRole.trim().toLowerCase() : '';
  if (!normalizedRole) return null;
  const normalizedId = userId === null || userId === undefined ? '' : String(userId);
  return `${normalizedId}:${normalizedRole}`;
}

export function createResearchMlWorkspaceStore(service = defaultResearchMlService) {
  let sessionEpoch = 0;
  let statusSeq = 0;
  let modelEpoch = 0;
  let inFlightSubmit = false;
  const listeners = new Set();

  let state = {
    actorKey: null,
    userRole: '',
    selectedModel: 'heart',
    runtimeStatus: null,
    statusLoading: false,
    statusError: '',
    formStateByModel: createInitialFormMap(),
    errorsByModel: { heart: {}, diabetes: {} },
    validationNotice: null,
    submitting: false,
    predictionError: '',
    predictionResult: null,
  };

  function emit(patch) {
    state = { ...state, ...patch };
    for (const listener of listeners) {
      listener();
    }
  }

  function getAvailability(slug = state.selectedModel) {
    return deriveModelAvailabilityState({
      userRole: state.userRole,
      modelSlug: slug,
      runtimeStatus: state.runtimeStatus,
      statusLoading: state.statusLoading,
      statusError: state.statusError,
    });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    getSnapshot() {
      return state;
    },

    syncActor({ userId = null, userRole = '' } = {}) {
      const normalizedRole = typeof userRole === 'string' ? userRole.trim().toLowerCase() : '';
      const nextActorKey = buildActorKey(userId, normalizedRole);
      if (nextActorKey === state.actorKey && normalizedRole === state.userRole) {
        return false;
      }

      sessionEpoch += 1;
      statusSeq += 1;
      modelEpoch += 1;
      inFlightSubmit = false;

      emit({
        actorKey: nextActorKey,
        userRole: normalizedRole,
        runtimeStatus: null,
        statusLoading: false,
        statusError: '',
        formStateByModel: createInitialFormMap(),
        errorsByModel: { heart: {}, diabetes: {} },
        validationNotice: null,
        submitting: false,
        predictionError: '',
        predictionResult: null,
      });
      return true;
    },

    async refreshStatus() {
      const reqSessionEpoch = sessionEpoch;
      const reqSeq = ++statusSeq;
      const role = state.userRole;

      emit({ statusLoading: true, statusError: '' });
      try {
        const nextStatus = await service.getStatus({ userRole: role });
        if (reqSessionEpoch !== sessionEpoch || reqSeq !== statusSeq) {
          return null;
        }
        emit({ runtimeStatus: nextStatus, statusLoading: false, statusError: '' });
        return nextStatus;
      } catch (err) {
        if (reqSessionEpoch !== sessionEpoch || reqSeq !== statusSeq) {
          return null;
        }
        emit({
          runtimeStatus: null,
          statusLoading: false,
          statusError: mapResearchMlHttpError(err),
        });
        return null;
      }
    },

    selectModel(slug) {
      if (!RESEARCH_MODEL_SLUGS.includes(slug) || slug === state.selectedModel) {
        return;
      }
      modelEpoch += 1;
      inFlightSubmit = false;
      emit({
        selectedModel: slug,
        validationNotice: null,
        submitting: false,
        predictionError: '',
        predictionResult: null,
      });
    },

    updateField(fieldName, value) {
      const slug = state.selectedModel;
      const currentErrors = state.errorsByModel[slug] || {};
      let nextErrorsByModel = state.errorsByModel;
      if (currentErrors[fieldName]) {
        const updatedModelErrors = { ...currentErrors };
        delete updatedModelErrors[fieldName];
        nextErrorsByModel = { ...state.errorsByModel, [slug]: updatedModelErrors };
      }

      emit({
        formStateByModel: {
          ...state.formStateByModel,
          [slug]: {
            ...state.formStateByModel[slug],
            [fieldName]: value,
          },
        },
        errorsByModel: nextErrorsByModel,
        validationNotice: null,
      });
    },

    clearForm() {
      const slug = state.selectedModel;
      modelEpoch += 1;
      inFlightSubmit = false;
      emit({
        formStateByModel: {
          ...state.formStateByModel,
          [slug]: createEmptyFormValues(slug),
        },
        errorsByModel: {
          ...state.errorsByModel,
          [slug]: {},
        },
        validationNotice: null,
        submitting: false,
        predictionError: '',
        predictionResult: null,
      });
    },

    validateOnly() {
      const slug = state.selectedModel;
      const check = validateResearchForm(slug, state.formStateByModel[slug]);
      const availability = getAvailability(slug);

      let validationNotice;
      if (check.valid) {
        const imputedText =
          check.imputedCandidates.length > 0
            ? ` Optional fields left blank for pipeline imputation: ${check.imputedCandidates.join(', ')}.`
            : '';
        const readinessText = availability.canRunInference
          ? ' Backend research inference is READY.'
          : ' Backend inference remains blocked until availability is active.';
        validationNotice = {
          valid: true,
          message: `Schema validation passed (${check.providedCount} features supplied).${imputedText}${readinessText}`,
        };
      } else {
        const count = Object.keys(check.errors).length;
        validationNotice = {
          valid: false,
          message: `Schema validation failed on ${count} field${count === 1 ? '' : 's'}. Review the highlighted fields below.`,
        };
      }

      emit({
        errorsByModel: {
          ...state.errorsByModel,
          [slug]: check.errors,
        },
        validationNotice,
      });
      return check;
    },

    async submitPrediction() {
      if (inFlightSubmit || state.submitting) {
        return null;
      }

      const slug = state.selectedModel;
      const check = validateResearchForm(slug, state.formStateByModel[slug]);
      if (!check.valid) {
        emit({
          errorsByModel: {
            ...state.errorsByModel,
            [slug]: check.errors,
          },
          validationNotice: {
            valid: false,
            message: 'Correct the highlighted schema validation errors before submitting.',
          },
        });
        return null;
      }

      const availability = getAvailability(slug);
      if (!availability.canRunInference) {
        emit({
          errorsByModel: {
            ...state.errorsByModel,
            [slug]: check.errors,
          },
          predictionError:
            'Research inference controls are disabled because backend inference capability is unavailable or unauthorized.',
        });
        return null;
      }

      inFlightSubmit = true;
      const reqSessionEpoch = sessionEpoch;
      const reqModelEpoch = modelEpoch;
      const reqRole = state.userRole;
      const reqRuntimeStatus = state.runtimeStatus;
      const reqFormValues = state.formStateByModel[slug];

      emit({
        errorsByModel: {
          ...state.errorsByModel,
          [slug]: check.errors,
        },
        submitting: true,
        predictionError: '',
        predictionResult: null,
      });

      try {
        const result = await service.runPrediction(slug, reqFormValues, {
          userRole: reqRole,
          runtimeStatus: reqRuntimeStatus,
        });
        if (reqSessionEpoch !== sessionEpoch || reqModelEpoch !== modelEpoch) {
          return null;
        }
        inFlightSubmit = false;
        emit({
          submitting: false,
          predictionError: '',
          predictionResult: result,
        });
        return result;
      } catch (err) {
        if (reqSessionEpoch !== sessionEpoch || reqModelEpoch !== modelEpoch) {
          return null;
        }
        inFlightSubmit = false;
        emit({
          submitting: false,
          predictionError: mapResearchMlHttpError(err),
          predictionResult: null,
        });
        return null;
      }
    },
  };
}
