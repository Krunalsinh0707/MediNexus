import { isValidUuidV4 } from './chatIdempotencyKey.js';

export const OPERATION_TYPES = Object.freeze({
  CONVERSATION_CREATE: 'conversation_create',
  PATIENT_MESSAGE: 'patient_message',
});

export const OPERATION_STATUS = Object.freeze({
  IDLE: 'idle',
  SENDING: 'sending',
  WAITING_COMPLETION: 'waiting_completion',
  UNCERTAIN: 'uncertain',
  CHECKING_STATUS: 'checking_status',
  COMMITTED: 'committed',
  REJECTED: 'rejected',
  RECOVERY_UNAVAILABLE: 'recovery_unavailable',
  CONTRACT_ERROR: 'contract_error',
  AUTH_ERROR: 'auth_error',
});

export const MAX_RECONCILIATION_ATTEMPTS = 5;
export const MAX_AUTO_RECONCILIATION_ATTEMPTS = MAX_RECONCILIATION_ATTEMPTS;
export const DEFAULT_RETRY_AFTER_SECONDS = 2;
export const MANUAL_RECONCILE_COOLDOWN_SECONDS = 2;
export const MANUAL_RECONCILE_COOLDOWN_MS = MANUAL_RECONCILE_COOLDOWN_SECONDS * 1000;

export const UNCERTAIN_OUTCOME_MESSAGE =
  'Your request may already have been completed. Check its status before submitting another request.';

const COMMITTED_UNRECOVERABLE_CODES = new Set([
  'UNSUPPORTED_RESPONSE_SCHEMA',
  'RESPONSE_UNAVAILABLE',
]);

const PRE_WRITE_CONTRACT_CODES = new Set([
  'INVALID_IDEMPOTENCY_KEY',
  'INVALID_OPERATION_TYPE',
  'IDEMPOTENCY_CONFIG_UNAVAILABLE',
]);

export function readHeader(headers, targetName) {
  if (!headers) return undefined;
  const lowerTarget = targetName.toLowerCase();
  if (typeof headers.get === 'function') {
    const val = headers.get(targetName) ?? headers.get(lowerTarget);
    return val === null ? undefined : val;
  }
  if (typeof headers === 'object') {
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === lowerTarget) {
        return v;
      }
    }
  }
  return undefined;
}

export function parseReplayedHeader(headers) {
  const raw = readHeader(headers, 'idempotency-replayed');
  if (raw === undefined || raw === null) return null;
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return null;
}

export function parseRetryAfterSeconds(headers, fallback = DEFAULT_RETRY_AFTER_SECONDS) {
  const raw = readHeader(headers, 'retry-after');
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  const numeric = Number(String(raw).trim());
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(60, Math.max(1, Math.ceil(numeric)));
  }
  return fallback;
}

export function parseChatApiError(error) {
  if (!error) {
    return {
      status: null,
      code: null,
      message: 'An unexpected error occurred.',
      retryAfterSeconds: null,
      isNetworkOrTimeout: true,
    };
  }

  if (error.isLocalContractError) {
    return {
      status: 400,
      code: error.code || 'INVALID_IDEMPOTENCY_KEY',
      message: error.message || 'Invalid operation key or type.',
      retryAfterSeconds: null,
      isNetworkOrTimeout: false,
    };
  }

  const response = error.response;
  if (!response) {
    return {
      status: null,
      code: error.code || 'NETWORK_OR_TIMEOUT',
      message: error.message || 'Connection interrupted or timed out.',
      retryAfterSeconds: null,
      isNetworkOrTimeout: true,
    };
  }

  const status = response.status ?? null;
  const headers = response.headers;
  const detail = response.data?.detail;

  let code = null;
  let message = null;
  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    code = typeof detail.code === 'string' ? detail.code : null;
    message = typeof detail.message === 'string' ? detail.message : null;
  } else if (typeof detail === 'string') {
    message = detail;
  } else if (Array.isArray(detail) && detail.length > 0) {
    code = 'VALIDATION_ERROR';
    message = detail[0]?.msg || 'Please check the submitted input.';
  }

  return {
    status,
    code,
    message,
    retryAfterSeconds:
      status === 409 && code === 'OPERATION_IN_PROGRESS'
        ? parseRetryAfterSeconds(headers, DEFAULT_RETRY_AFTER_SECONDS)
        : status === 202
        ? parseRetryAfterSeconds(headers, DEFAULT_RETRY_AFTER_SECONDS)
        : null,
    isNetworkOrTimeout: false,
  };
}

export function isClinicalRejectionResponse(data) {
  return Boolean(
    data &&
      typeof data === 'object' &&
      data.action_result &&
      typeof data.action_result === 'object' &&
      data.action_result.success === false
  );
}

export function classifyWriteOutcome({ data, headers, error, isRetryAttempt = false }) {
  if (!error && data) {
    const replayed = parseReplayedHeader(headers);
    if (isClinicalRejectionResponse(data)) {
      const rejectionMessage =
        data.action_result?.message ||
        data.assistant_message?.body ||
        'The clinical action could not be completed.';
      return {
        status: OPERATION_STATUS.REJECTED,
        replayed,
        errorCode: data.action_result?.error || 'CLINICAL_ACTION_REJECTED',
        errorMessage: rejectionMessage,
        outcomeNotice: rejectionMessage,
      };
    }
    return {
      status: OPERATION_STATUS.COMMITTED,
      replayed,
      errorCode: null,
      errorMessage: null,
      outcomeNotice: null,
    };
  }

  const parsed = parseChatApiError(error);

  if (parsed.status === 401 || parsed.status === 403) {
    return {
      status: OPERATION_STATUS.AUTH_ERROR,
      errorCode: parsed.code || (parsed.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN'),
      errorMessage:
        parsed.status === 401
          ? 'Your session has expired. Please sign in again.'
          : 'You do not have permission to access or update this consultation.',
      retryAfterSeconds: null,
    };
  }

  if (parsed.status === 409 && parsed.code === 'OPERATION_IN_PROGRESS') {
    const waitSeconds = parsed.retryAfterSeconds || DEFAULT_RETRY_AFTER_SECONDS;
    return {
      status: OPERATION_STATUS.WAITING_COMPLETION,
      errorCode: 'OPERATION_IN_PROGRESS',
      errorMessage: `Your request is still being processed. Wait ${waitSeconds}s before checking its status.`,
      retryAfterSeconds: waitSeconds,
    };
  }

  if (parsed.status === 409 && parsed.code === 'IDEMPOTENCY_KEY_REUSED') {
    return {
      status: OPERATION_STATUS.CONTRACT_ERROR,
      errorCode: 'IDEMPOTENCY_KEY_REUSED',
      errorMessage:
        'This operation key belongs to a different request. Your new text was not sent; you can check the original request status.',
      retryAfterSeconds: null,
      canCheckViaGet: true,
      isPreWriteRejection: false,
      isCommittedOutcomeUnavailable: false,
    };
  }

  // Existing committed operation whose replay cannot verify historical HMAC/canonicalization:
  // GET /clinical-chat/operations/{type}/{key} does not require HMAC verification and can still recover it.
  if (parsed.status === 503 && parsed.code === 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE') {
    return {
      status: OPERATION_STATUS.RECOVERY_UNAVAILABLE,
      errorCode: 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE',
      errorMessage:
        'Your original request already completed on the server, but replay verification is unavailable for its historical key. Check its status or reload your consultations instead of submitting a duplicate.',
      retryAfterSeconds: null,
      canCheckViaGet: true,
      isPreWriteRejection: false,
      isCommittedOutcomeUnavailable: true,
    };
  }

  // Existing committed operation whose stored response snapshot cannot currently be decoded/replayed:
  // Not a rollback — block silent replacement submissions and direct user to reload consultations.
  if (parsed.status === 503 && COMMITTED_UNRECOVERABLE_CODES.has(parsed.code)) {
    return {
      status: OPERATION_STATUS.RECOVERY_UNAVAILABLE,
      errorCode: parsed.code,
      errorMessage:
        'Your original request already completed on the server, but its saved confirmation cannot currently be displayed. Reload your consultations before submitting another request.',
      retryAfterSeconds: null,
      canCheckViaGet: false,
      isPreWriteRejection: false,
      isCommittedOutcomeUnavailable: true,
    };
  }

  // Config unavailable on POST: before any lock/write on an initial attempt,
  // but on a retry attempt an earlier write may already have committed (GET does not need HMAC config).
  if (parsed.status === 503 && parsed.code === 'IDEMPOTENCY_CONFIG_UNAVAILABLE') {
    if (isRetryAttempt) {
      return {
        status: OPERATION_STATUS.RECOVERY_UNAVAILABLE,
        errorCode: 'IDEMPOTENCY_CONFIG_UNAVAILABLE',
        errorMessage:
          'Idempotency verification is temporarily unavailable for retry, so your earlier request may have completed. Check its status or reload your consultations before submitting another request.',
        retryAfterSeconds: null,
        canCheckViaGet: true,
        isPreWriteRejection: false,
        isCommittedOutcomeUnavailable: false,
      };
    }
    return {
      status: OPERATION_STATUS.CONTRACT_ERROR,
      errorCode: 'IDEMPOTENCY_CONFIG_UNAVAILABLE',
      errorMessage:
        parsed.message ||
        'Idempotency protection is temporarily unavailable. Your request was not submitted.',
      retryAfterSeconds: null,
      canCheckViaGet: false,
      isPreWriteRejection: true,
      isCommittedOutcomeUnavailable: false,
    };
  }

  if (
    parsed.status === 400 ||
    parsed.status === 404 ||
    parsed.status === 409 ||
    parsed.status === 422 ||
    (parsed.status === 503 && PRE_WRITE_CONTRACT_CODES.has(parsed.code))
  ) {
    return {
      status: OPERATION_STATUS.CONTRACT_ERROR,
      errorCode: parsed.code || `HTTP_${parsed.status}`,
      errorMessage:
        parsed.message ||
        (parsed.status === 422
          ? 'Please review your message and try again.'
          : 'The request could not be processed.'),
      retryAfterSeconds: null,
      canCheckViaGet: false,
      isPreWriteRejection: true,
      isCommittedOutcomeUnavailable: false,
    };
  }

  // Network error, timeout, interrupted response, or 5xx (e.g. postcommit exception -> 500)
  return {
    status: OPERATION_STATUS.UNCERTAIN,
    errorCode: parsed.code || (parsed.status ? `HTTP_${parsed.status}` : 'NETWORK_UNCERTAIN'),
    errorMessage: UNCERTAIN_OUTCOME_MESSAGE,
    retryAfterSeconds: null,
    canCheckViaGet: true,
    isPreWriteRejection: false,
    isCommittedOutcomeUnavailable: false,
  };
}

export function classifyReconcileOutcome({ result, error }) {
  if (!error && result) {
    if (result.status === 202) {
      const waitSeconds =
        result.retryAfterSeconds ??
        parseRetryAfterSeconds(result.headers, DEFAULT_RETRY_AFTER_SECONDS);
      return {
        status: OPERATION_STATUS.WAITING_COMPLETION,
        retryAfterSeconds: waitSeconds,
        errorCode: 'OPERATION_IN_PROGRESS',
        errorMessage: `Your request is still in progress. Check status again in ${waitSeconds}s.`,
        responsePayload: null,
      };
    }

    if (result.status === 200 && result.data && result.data.response) {
      const payload = result.data.response;
      if (isClinicalRejectionResponse(payload)) {
        const rejectionMessage =
          payload.action_result?.message ||
          payload.assistant_message?.body ||
          'The clinical action could not be completed.';
        return {
          status: OPERATION_STATUS.REJECTED,
          responsePayload: payload,
          errorCode: payload.action_result?.error || 'CLINICAL_ACTION_REJECTED',
          errorMessage: rejectionMessage,
          outcomeNotice: 'Original result recovered.',
        };
      }
      return {
        status: OPERATION_STATUS.COMMITTED,
        responsePayload: payload,
        errorCode: null,
        errorMessage: null,
        outcomeNotice: 'Original result recovered.',
      };
    }

    return {
      status: OPERATION_STATUS.RECOVERY_UNAVAILABLE,
      errorCode: 'RESPONSE_UNAVAILABLE',
      errorMessage:
        'Your original request completed on the server, but its saved confirmation could not be read. Reload your consultations before submitting another request.',
      canCheckViaGet: false,
      isCommittedOutcomeUnavailable: true,
      responsePayload: null,
    };
  }

  const parsed = parseChatApiError(error);

  if (parsed.status === 401 || parsed.status === 403) {
    return {
      status: OPERATION_STATUS.AUTH_ERROR,
      errorCode: parsed.code || (parsed.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN'),
      errorMessage:
        parsed.status === 401
          ? 'Your session has expired. Please sign in again.'
          : 'You are not authorized to view this operation.',
      responsePayload: null,
    };
  }

  if (parsed.status === 404 && (parsed.code === 'NO_COMMITTED_RESULT' || !parsed.code)) {
    return {
      status: OPERATION_STATUS.UNCERTAIN,
      errorCode: 'NO_COMMITTED_RESULT',
      errorMessage:
        'No completed result was found yet. Your original request may still arrive or may not have reached the server.',
      noCommittedResultObserved: true,
      canCheckViaGet: true,
      responsePayload: null,
    };
  }

  if (parsed.status === 503 && COMMITTED_UNRECOVERABLE_CODES.has(parsed.code)) {
    return {
      status: OPERATION_STATUS.RECOVERY_UNAVAILABLE,
      errorCode: parsed.code,
      errorMessage:
        'Your original request already completed on the server, but its saved confirmation cannot currently be displayed. Reload your consultations before submitting another request.',
      canCheckViaGet: false,
      isCommittedOutcomeUnavailable: true,
      responsePayload: null,
    };
  }

  if (
    parsed.status === 503 &&
    (parsed.code === 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE' ||
      parsed.code === 'IDEMPOTENCY_CONFIG_UNAVAILABLE')
  ) {
    return {
      status: OPERATION_STATUS.RECOVERY_UNAVAILABLE,
      errorCode: parsed.code,
      errorMessage:
        parsed.message ||
        'Recovery verification is temporarily unavailable, so your request may already have completed. Try checking status again or reload your consultations.',
      canCheckViaGet: true,
      isCommittedOutcomeUnavailable:
        parsed.code === 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE',
      responsePayload: null,
    };
  }

  if (parsed.status === 400) {
    return {
      status: OPERATION_STATUS.CONTRACT_ERROR,
      errorCode: parsed.code || 'HTTP_400',
      errorMessage: parsed.message || 'Unable to check request status.',
      canCheckViaGet: false,
      isPreWriteRejection: true,
      responsePayload: null,
    };
  }

  return {
    status: OPERATION_STATUS.UNCERTAIN,
    errorCode: parsed.code || 'RECONCILE_NETWORK_ERROR',
    errorMessage:
      'Could not reach the server to check request status. Your pending operation was preserved.',
    canCheckViaGet: true,
    responsePayload: null,
  };
}

export function canRetryOriginalRequest(
  op,
  { accountScopeId, operationType, conversationId = null, now = Date.now() } = {}
) {
  if (!op || !isValidUuidV4(op.key)) return false;
  if (!op.originalPayload || typeof op.originalPayload !== 'object') return false;
  if (typeof accountScopeId !== 'string' || !accountScopeId || op.accountScopeId !== accountScopeId) {
    return false;
  }
  if (operationType && op.operationType !== operationType) return false;
  if (op.operationType === OPERATION_TYPES.PATIENT_MESSAGE && op.conversationId !== conversationId) {
    return false;
  }
  if (op.status === OPERATION_STATUS.SENDING || op.status === OPERATION_STATUS.CHECKING_STATUS) {
    return false;
  }
  if (
    op.status !== OPERATION_STATUS.UNCERTAIN &&
    op.status !== OPERATION_STATUS.WAITING_COMPLETION
  ) {
    return false;
  }
  if (
    op.status === OPERATION_STATUS.WAITING_COMPLETION &&
    op.nextCheckAt &&
    now < op.nextCheckAt
  ) {
    return false;
  }
  return true;
}

export function canCheckOperationStatus(
  op,
  { accountScopeId, now = Date.now(), automatic = false } = {}
) {
  if (!op || !isValidUuidV4(op.key)) return false;
  if (typeof accountScopeId !== 'string' || !accountScopeId || op.accountScopeId !== accountScopeId) {
    return false;
  }
  if (op.status === OPERATION_STATUS.SENDING || op.status === OPERATION_STATUS.CHECKING_STATUS) {
    return false;
  }
  if (
    op.status === OPERATION_STATUS.COMMITTED ||
    op.status === OPERATION_STATUS.REJECTED ||
    op.status === OPERATION_STATUS.AUTH_ERROR
  ) {
    return false;
  }
  if (
    op.status === OPERATION_STATUS.CONTRACT_ERROR &&
    op.errorCode !== 'IDEMPOTENCY_KEY_REUSED'
  ) {
    return false;
  }
  if (op.status === OPERATION_STATUS.RECOVERY_UNAVAILABLE && op.canCheckViaGet === false) {
    return false;
  }
  if (automatic) {
    const autoAttempts = op.autoReconciliationAttempts ?? 0;
    const maxAutoAttempts =
      op.maxAutoReconciliationAttempts ?? op.maxReconciliationAttempts ?? MAX_RECONCILIATION_ATTEMPTS;
    if (autoAttempts >= maxAutoAttempts) {
      return false;
    }
  }
  if (op.nextCheckAt && now < op.nextCheckAt) {
    return false;
  }
  return true;
}

export function isOperationBlockingNewSubmission(op) {
  if (!op) return false;
  if (
    op.status === OPERATION_STATUS.SENDING ||
    op.status === OPERATION_STATUS.CHECKING_STATUS ||
    op.status === OPERATION_STATUS.WAITING_COMPLETION ||
    op.status === OPERATION_STATUS.UNCERTAIN ||
    op.status === OPERATION_STATUS.RECOVERY_UNAVAILABLE
  ) {
    return true;
  }
  if (
    op.status === OPERATION_STATUS.CONTRACT_ERROR &&
    op.errorCode === 'IDEMPOTENCY_KEY_REUSED'
  ) {
    return true;
  }
  return false;
}
