import { clinicalWriteError } from '../clinicalWriteErrors.js';

export const APPOINTMENT_MUTATION_ACTIONS = Object.freeze({
  CANCEL: 'cancel',
  RESCHEDULE: 'reschedule',
});

export const APPOINTMENT_OUTCOME_KINDS = Object.freeze({
  COMMITTED: 'committed',
  DEFINITIVE_ERROR: 'definitive_error',
  AUTH_ERROR: 'auth_error',
  UNCERTAIN: 'uncertain',
});

export const UNRESOLVED_PHASES = Object.freeze({
  UNRESOLVED: 'unresolved',
  CHECKING: 'checking',
  OBSERVED_MATCHING: 'observed_matching',
  OBSERVED_DIFFERING: 'observed_differing',
  MISSING: 'missing',
  REFRESH_FAILED: 'refresh_failed',
});

export const APPOINTMENT_RECOVERY_STATES = Object.freeze({
  IDLE: 'idle',
  SUBMITTING: 'submitting',
  CONFIRMED_SUCCESS: 'confirmed_success',
  CONFIRMED_REJECTION: 'confirmed_rejection',
  UNKNOWN_OUTCOME: 'unknown_outcome',
  RECONCILING: 'reconciling',
  RECONCILED_SUCCESS: 'reconciled_success',
  RECONCILED_REJECTION: 'reconciled_rejection',
});

export const APPOINTMENT_UNKNOWN_SUBSTATES = Object.freeze({
  NETWORK_OR_SERVER: 'network_or_server',
  WAITING_COMPLETION: 'waiting_completion',
  NO_COMMITTED_RESULT: 'no_committed_result',
  RECOVERY_UNAVAILABLE: 'recovery_unavailable',
  CONTRACT_BLOCKED: 'contract_blocked',
  LOOKUP_DENIED: 'lookup_denied',
  AUTH_ERROR: 'auth_error',
  REFRESH_REQUIRED: 'refresh_required',
});

/**
 * BE-008 backend endpoints are not yet active. Keep keyed appointment mutations
 * and operation reconciliation disabled by default until backend integration is verified.
 */
export const APPOINTMENT_RECOVERY_CAPABILITIES_DEFAULTS = Object.freeze({
  keyedMutationsEnabled: false,
  reconciliationEndpointEnabled: false,
});

export function resolveAppointmentRecoveryCapabilities(overrides = null) {
  const envEnabled =
    typeof import.meta !== 'undefined' &&
    import.meta.env?.VITE_ENABLE_BE008_APPOINTMENT_RECOVERY === 'true';

  const base = envEnabled
    ? { keyedMutationsEnabled: true, reconciliationEndpointEnabled: true }
    : APPOINTMENT_RECOVERY_CAPABILITIES_DEFAULTS;

  if (!overrides || typeof overrides !== 'object') {
    return Object.freeze({ ...base });
  }

  return Object.freeze({
    keyedMutationsEnabled:
      typeof overrides.keyedMutationsEnabled === 'boolean'
        ? overrides.keyedMutationsEnabled
        : base.keyedMutationsEnabled,
    reconciliationEndpointEnabled:
      typeof overrides.reconciliationEndpointEnabled === 'boolean'
        ? overrides.reconciliationEndpointEnabled
        : base.reconciliationEndpointEnabled,
  });
}

export const KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS = 15_000;
export const MAX_AUTO_RECONCILIATION_ATTEMPTS = 5;
export const DEFAULT_RETRY_AFTER_SECONDS = 2;
export const MANUAL_RECONCILE_COOLDOWN_SECONDS = 2;
export const MANUAL_RECONCILE_COOLDOWN_MS = MANUAL_RECONCILE_COOLDOWN_SECONDS * 1000;

export const UNCERTAIN_APPOINTMENT_MESSAGE =
  'Your appointment may already have been updated. Refresh its status before trying again.';

const MONTH_ABBR = Object.freeze([
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]);

const CODE_MESSAGES = Object.freeze({
  INVALID_DATE: 'Select a valid appointment date in YYYY-MM-DD format.',
  INVALID_SLOT: 'Select an available canonical 30-minute time slot.',
  PAST_SLOT: 'Select a future appointment date and time in the hospital timezone.',
  DEPARTMENT_MISMATCH: 'The appointment department does not match the assigned doctor.',
  DOCTOR_UNAVAILABLE: 'The assigned doctor is unavailable on the selected date. Choose another date.',
  DOCTOR_NOT_FOUND: 'Doctor availability could not be found for this appointment.',
  SLOT_UNAVAILABLE: 'That time slot is no longer available. Select another available slot.',
  UNCHANGED_SLOT: 'Select a different date or time slot from your current appointment.',
  INVALID_STATE: 'This appointment can no longer be changed in its current status. Your appointment list has been refreshed.',
  VISIT_WORKFLOW_REQUIRED: 'This appointment is linked to a clinical visit and must be managed in the visit workflow.',
  NOT_FOUND: 'This appointment could not be found for your account.',
  PATIENT_REQUIRED: 'A patient account is required to manage appointments.',
  SCHEDULING_NOT_READY: 'Appointment scheduling is temporarily unavailable while slot protection is unavailable.',
  INVALID_IDEMPOTENCY_KEY: 'A valid operation key is required for this appointment update.',
  INVALID_OPERATION_TYPE: 'This appointment operation type is not supported.',
  KEYED_APPOINTMENT_WORKFLOW_DISABLED:
    'Durable keyed appointment recovery is disabled until backend support is verified.',
  RECONCILIATION_ENDPOINT_DISABLED:
    'Appointment operation status lookup is disabled until backend support is verified.',
});

const INTERNAL_LEAK_RE = /(traceback|sqlalchemy|psycopg|postgres|select\s+.*from|exception|stack|syntaxerror)/i;

const COMMITTED_UNRECOVERABLE_CODES = new Set([
  'UNSUPPORTED_RESPONSE_SCHEMA',
  'RESPONSE_UNAVAILABLE',
]);

const PRE_WRITE_CONTRACT_CODES = new Set([
  'INVALID_IDEMPOTENCY_KEY',
  'INVALID_OPERATION_TYPE',
  'KEYED_APPOINTMENT_WORKFLOW_DISABLED',
  'RECONCILIATION_ENDPOINT_DISABLED',
]);

function safeBackendMessage(message) {
  if (typeof message !== 'string') return null;
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 260) return null;
  if (INTERNAL_LEAK_RE.test(trimmed)) return null;
  return trimmed;
}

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

export function isPositiveIntegerId(value) {
  return Number.isInteger(value) && value > 0;
}

export function isValidDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

/**
 * Extracts YYYY-MM-DD strictly by prefix without browser-local timezone conversion.
 */
export function extractDateOnly(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/);
  if (!match) return null;
  const dateOnly = match[1];
  return isValidDateOnly(dateOnly) ? dateOnly : null;
}

/**
 * Formats an appointment date string cleanly without local/UTC date shifting.
 */
export function formatAppointmentDateDisplay(value) {
  const dateOnly = extractDateOnly(value);
  if (!dateOnly) {
    return typeof value === 'string' && value.trim() ? value.trim() : 'Date unavailable';
  }
  const [year, month, day] = dateOnly.split('-').map(Number);
  const monthLabel = MONTH_ABBR[month - 1] || String(month).padStart(2, '0');
  return `${day} ${monthLabel} ${year} (${dateOnly})`;
}

export function formatDoctorDisplayName(doctorName) {
  if (typeof doctorName !== 'string' || !doctorName.trim()) {
    return 'Assigned Doctor';
  }
  const trimmed = doctorName.trim();
  if (/^dr\.?\s/i.test(trimmed) || trimmed.toLowerCase() === 'doctor') {
    return trimmed;
  }
  return `Dr. ${trimmed}`;
}

export function isUnresolvedBlockingAppointment(unresolvedOutcome) {
  if (!unresolvedOutcome) return false;
  if (unresolvedOutcome.phase !== UNRESOLVED_PHASES.OBSERVED_MATCHING) {
    return true;
  }
  return unresolvedOutcome.action !== APPOINTMENT_MUTATION_ACTIONS.CANCEL;
}

export function isRecoveryOperationBlockingMutations(operation) {
  if (!operation) return false;
  if (
    operation.state === APPOINTMENT_RECOVERY_STATES.SUBMITTING ||
    operation.state === APPOINTMENT_RECOVERY_STATES.RECONCILING ||
    operation.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME
  ) {
    return true;
  }
  if (
    (operation.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS ||
      operation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS) &&
    operation.needsAuthoritativeRefresh === true
  ) {
    return true;
  }
  return false;
}

function mapIneligibleReason(reasonCode, canCancelFlag, canRescheduleFlag) {
  if (reasonCode === 'VISIT_WORKFLOW_REQUIRED') {
    return 'Linked to a clinical visit. Manage changes through the visit workflow rather than self-service.';
  }
  if (reasonCode === 'INVALID_STATE') {
    return 'Self-service changes are unavailable for this appointment in its current status.';
  }
  if (typeof canCancelFlag !== 'boolean' || typeof canRescheduleFlag !== 'boolean') {
    return 'Appointment action eligibility could not be verified. Refresh appointments to check status.';
  }
  return 'Self-service changes are unavailable for this appointment.';
}

/**
 * Derives cancel and reschedule action eligibility strictly from authoritative backend flags.
 * Never infers eligibility from status or dates alone; fails closed on missing/invalid fields.
 */
export function deriveAppointmentEligibility(
  appointment,
  { isMutationInFlight = false, unresolvedOutcome = null, recoveryOperation = null } = {}
) {
  if (!appointment || typeof appointment !== 'object' || !isPositiveIntegerId(appointment.id)) {
    return {
      idValid: false,
      doctorIdValid: false,
      canCancel: false,
      canReschedule: false,
      eligibilityUnavailable: true,
      rescheduleDoctorUnavailable: false,
      blockedByUnresolved: false,
      blockedByInFlight: false,
      reasonText: 'Appointment details are incomplete. Refresh appointments to check status.',
    };
  }

  const hasValidCancelFlag = typeof appointment.can_cancel === 'boolean';
  const hasValidRescheduleFlag = typeof appointment.can_reschedule === 'boolean';
  const eligibilityUnavailable = !hasValidCancelFlag || !hasValidRescheduleFlag;
  const doctorIdValid = isPositiveIntegerId(appointment.doctor_id);

  const backendCanCancel = hasValidCancelFlag && appointment.can_cancel === true;
  const backendCanReschedule = hasValidRescheduleFlag && appointment.can_reschedule === true;

  const rescheduleDoctorUnavailable = backendCanReschedule && !doctorIdValid;
  const blockedByRecoveryOperation = isRecoveryOperationBlockingMutations(recoveryOperation);
  const blockedByUnresolved =
    blockedByRecoveryOperation || isUnresolvedBlockingAppointment(unresolvedOutcome);
  const blockedByInFlight =
    Boolean(isMutationInFlight) ||
    recoveryOperation?.state === APPOINTMENT_RECOVERY_STATES.SUBMITTING;

  const canCancel = backendCanCancel && !blockedByUnresolved && !blockedByInFlight;
  const canReschedule =
    backendCanReschedule && doctorIdValid && !blockedByUnresolved && !blockedByInFlight;

  let reasonText = null;
  if (blockedByInFlight) {
    reasonText = 'An update for this appointment is currently in progress.';
  } else if (blockedByRecoveryOperation) {
    if (
      recoveryOperation?.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS &&
      recoveryOperation?.needsAuthoritativeRefresh
    ) {
      reasonText =
        'Original operation result was recovered, but current appointment eligibility must be refreshed before further changes.';
    } else {
      reasonText =
        'Actions are paused until the pending appointment operation status is verified.';
    }
  } else if (blockedByUnresolved) {
    if (
      unresolvedOutcome?.phase === UNRESOLVED_PHASES.OBSERVED_MATCHING &&
      unresolvedOutcome?.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE
    ) {
      reasonText =
        'Current schedule matches your requested reschedule, but without operation tracking a delayed request cannot be ruled out. Conflicting actions remain paused in this session.';
    } else {
      reasonText =
        'Actions are paused until the unresolved update status is checked and confirmed.';
    }
  } else if (eligibilityUnavailable) {
    reasonText =
      'Appointment action eligibility could not be verified. Refresh appointments to check status.';
  } else if (!backendCanCancel && !backendCanReschedule) {
    reasonText = mapIneligibleReason(
      appointment.eligibility_reason,
      appointment.can_cancel,
      appointment.can_reschedule
    );
  } else if (rescheduleDoctorUnavailable) {
    reasonText =
      'Rescheduling is unavailable because the server did not include the assigned physician identifier for availability lookup.';
  } else if (!backendCanCancel || !backendCanReschedule) {
    reasonText = mapIneligibleReason(
      appointment.eligibility_reason,
      appointment.can_cancel,
      appointment.can_reschedule
    );
  }

  return {
    idValid: true,
    doctorIdValid,
    canCancel,
    canReschedule,
    eligibilityUnavailable,
    rescheduleDoctorUnavailable,
    blockedByUnresolved,
    blockedByInFlight,
    reasonText,
  };
}

export function parseAppointmentErrorEnvelope(error) {
  if (!error) {
    return {
      status: null,
      code: null,
      message: null,
      retryAfterSeconds: null,
      isNetworkOrTimeout: true,
      isLocalContractError: false,
    };
  }

  if (error.isLocalContractError) {
    return {
      status: error.status ?? 400,
      code: error.code || 'LOCAL_CONTRACT_ERROR',
      message: safeBackendMessage(error.message) || 'Check the selected appointment details.',
      retryAfterSeconds: null,
      isNetworkOrTimeout: false,
      isLocalContractError: true,
    };
  }

  if (!error.response) {
    return {
      status: null,
      code: typeof error.code === 'string' ? error.code : 'NETWORK_OR_TIMEOUT',
      message: null,
      retryAfterSeconds: null,
      isNetworkOrTimeout: true,
      isLocalContractError: false,
    };
  }

  const status = error.response.status ?? null;
  const headers = error.response.headers;
  const detail = error.response.data?.detail;

  let code = null;
  let message = null;

  if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
    code = typeof detail.code === 'string' ? detail.code : null;
    message = safeBackendMessage(detail.message);
  } else if (typeof detail === 'string') {
    message = safeBackendMessage(detail);
  } else if (Array.isArray(detail) && detail.length > 0) {
    code = 'VALIDATION_ERROR';
    message = safeBackendMessage(detail[0]?.msg);
  }

  const retryAfterSeconds =
    (status === 409 && code === 'OPERATION_IN_PROGRESS') || status === 202
      ? parseRetryAfterSeconds(headers, DEFAULT_RETRY_AFTER_SECONDS)
      : null;

  return {
    status,
    code,
    message,
    retryAfterSeconds,
    isNetworkOrTimeout: false,
    isLocalContractError: false,
  };
}

export function formatAvailabilityErrorMessage(error) {
  const parsed = parseAppointmentErrorEnvelope(error);
  if (parsed.status === 401) {
    return clinicalWriteError(error, 'appointment');
  }
  if (parsed.status === 403) {
    return CODE_MESSAGES.PATIENT_REQUIRED;
  }
  if (parsed.code && CODE_MESSAGES[parsed.code]) {
    return CODE_MESSAGES[parsed.code];
  }
  if (parsed.message && (parsed.status === 400 || parsed.status === 404 || parsed.status === 409)) {
    return parsed.message;
  }
  return 'Could not load live appointment availability.';
}

export function sanitizeAvailabilityResult(result, { expectedDoctorId = null, expectedDate = null } = {}) {
  if (!result || typeof result !== 'object') {
    return {
      ok: false,
      errorCode: 'INVALID_AVAILABILITY_RESPONSE',
      message: 'Could not load live appointment availability.',
      availability: null,
    };
  }

  if (result.success !== true) {
    const code = typeof result.error === 'string' ? result.error : 'AVAILABILITY_UNAVAILABLE';
    return {
      ok: false,
      errorCode: code,
      message: CODE_MESSAGES[code] || safeBackendMessage(result.message) || 'Availability is currently unavailable.',
      availability: null,
    };
  }

  if (
    expectedDoctorId !== null &&
    result.doctor_id !== undefined &&
    result.doctor_id !== null &&
    Number(result.doctor_id) !== Number(expectedDoctorId)
  ) {
    return {
      ok: false,
      errorCode: 'DOCTOR_MISMATCH',
      message: 'Availability response did not match the assigned doctor.',
      availability: null,
    };
  }

  if (
    expectedDate &&
    result.date !== undefined &&
    result.date !== null &&
    result.date !== expectedDate
  ) {
    return {
      ok: false,
      errorCode: 'DATE_MISMATCH',
      message: 'Availability response did not match the selected date.',
      availability: null,
    };
  }

  const availableSlots = Array.isArray(result.available_slots)
    ? result.available_slots.filter((s) => typeof s === 'string' && s.trim().length > 0)
    : [];
  const slots = Array.isArray(result.slots)
    ? result.slots.filter((s) => typeof s === 'string' && s.trim().length > 0)
    : availableSlots;

  return {
    ok: true,
    errorCode: null,
    message: null,
    availability: {
      ...result,
      slots,
      available_slots: availableSlots,
      hospital_date: isValidDateOnly(result.hospital_date) ? result.hospital_date : null,
      timezone: typeof result.timezone === 'string' && result.timezone.trim() ? result.timezone.trim() : null,
      is_working_day: result.is_working_day !== false,
    },
  };
}

export function validateRescheduleSelection({ appointment, targetDate, targetSlot, availability }) {
  if (!appointment || !isPositiveIntegerId(appointment.id)) {
    return { valid: false, reason: 'Select a valid appointment to reschedule.' };
  }
  if (appointment.can_reschedule !== true) {
    return { valid: false, reason: 'This appointment is not eligible for rescheduling.' };
  }
  if (!isPositiveIntegerId(appointment.doctor_id)) {
    return {
      valid: false,
      reason: 'Assigned physician identifier is unavailable for availability lookup.',
    };
  }
  if (!isValidDateOnly(targetDate)) {
    return { valid: false, reason: 'Select a valid appointment date in YYYY-MM-DD format.' };
  }
  if (!availability || availability.success !== true) {
    return { valid: false, reason: 'Load availability for the selected date first.' };
  }
  if (availability.date && availability.date !== targetDate) {
    return { valid: false, reason: 'Availability does not match the selected date.' };
  }
  if (availability.doctor_id != null && Number(availability.doctor_id) !== appointment.doctor_id) {
    return { valid: false, reason: 'Availability does not match the assigned doctor.' };
  }
  if (availability.is_working_day === false) {
    return { valid: false, reason: 'The assigned doctor is not scheduled on the selected date.' };
  }
  if (typeof targetSlot !== 'string' || !availability.available_slots?.includes(targetSlot)) {
    return { valid: false, reason: 'Select an available canonical time slot.' };
  }
  return { valid: true, reason: null };
}

export function isValidAuthoritativeAppointmentResponse(data, expectedAppointmentId) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (!isPositiveIntegerId(data.id)) return false;
  if (expectedAppointmentId != null && data.id !== expectedAppointmentId) return false;
  if (!isPositiveIntegerId(data.doctor_id)) return false;
  if (!extractDateOnly(data.appointment_date)) return false;
  if (typeof data.time_slot !== 'string' || !data.time_slot.trim()) return false;
  if (typeof data.status !== 'string' || !data.status.trim()) return false;
  return true;
}

/**
 * Classifies unkeyed BE-002 direct appointment mutation HTTP outcomes.
 */
export function classifyAppointmentMutationOutcome({
  action,
  expectedAppointmentId,
  data,
  error,
}) {
  if (!error) {
    if (!isValidAuthoritativeAppointmentResponse(data, expectedAppointmentId)) {
      return {
        kind: APPOINTMENT_OUTCOME_KINDS.UNCERTAIN,
        code: 'MALFORMED_RESPONSE',
        message: UNCERTAIN_APPOINTMENT_MESSAGE,
        refreshAppointments: false,
        refreshAvailability: false,
        clearSelectedSlot: false,
      };
    }
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.COMMITTED,
      code: null,
      authoritativeAppointment: data,
      message:
        action === APPOINTMENT_MUTATION_ACTIONS.CANCEL
          ? `Appointment #${data.id} status is now ${data.status}.`
          : `Appointment #${data.id} rescheduled to ${extractDateOnly(data.appointment_date)} at ${data.time_slot} (${data.status}).`,
    };
  }

  const parsed = parseAppointmentErrorEnvelope(error);

  if (parsed.isLocalContractError) {
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR,
      code: parsed.code,
      message: parsed.message,
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 401) {
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.AUTH_ERROR,
      code: 'UNAUTHORIZED',
      message: clinicalWriteError(error, 'appointment'),
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 403) {
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR,
      code: parsed.code || 'PATIENT_REQUIRED',
      message: CODE_MESSAGES[parsed.code] || CODE_MESSAGES.PATIENT_REQUIRED,
      refreshAppointments: true,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 404) {
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR,
      code: parsed.code || 'NOT_FOUND',
      message: CODE_MESSAGES.NOT_FOUND,
      refreshAppointments: true,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 400) {
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR,
      code: parsed.code || 'VALIDATION_ERROR',
      message:
        (parsed.code && CODE_MESSAGES[parsed.code]) ||
        parsed.message ||
        'Please review the selected appointment date and time slot.',
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: parsed.code === 'INVALID_SLOT' || parsed.code === 'PAST_SLOT',
    };
  }

  if (parsed.status === 422) {
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR,
      code: 'VALIDATION_ERROR',
      message: clinicalWriteError(error, 'appointment'),
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 409) {
    const code = parsed.code || 'CONFLICT';
    const refreshAvailability =
      code === 'DOCTOR_UNAVAILABLE' || code === 'SLOT_UNAVAILABLE';
    const refreshAppointments =
      code === 'INVALID_STATE' ||
      code === 'VISIT_WORKFLOW_REQUIRED' ||
      (!refreshAvailability && code !== 'UNCHANGED_SLOT');
    const clearSelectedSlot =
      refreshAvailability || code === 'UNCHANGED_SLOT';

    return {
      kind: APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR,
      code,
      message:
        CODE_MESSAGES[code] ||
        parsed.message ||
        'This appointment could not be updated due to a scheduling conflict.',
      refreshAppointments,
      refreshAvailability,
      clearSelectedSlot,
    };
  }

  if (parsed.status === 503 && parsed.code === 'SCHEDULING_NOT_READY') {
    return {
      kind: APPOINTMENT_OUTCOME_KINDS.DEFINITIVE_ERROR,
      code: 'SCHEDULING_NOT_READY',
      message: CODE_MESSAGES.SCHEDULING_NOT_READY,
      refreshAppointments: false,
      refreshAvailability: true,
      clearSelectedSlot: true,
    };
  }

  return {
    kind: APPOINTMENT_OUTCOME_KINDS.UNCERTAIN,
    code: parsed.code || (parsed.status ? `HTTP_${parsed.status}` : 'NETWORK_UNCERTAIN'),
    message: UNCERTAIN_APPOINTMENT_MESSAGE,
    refreshAppointments: false,
    refreshAvailability: false,
    clearSelectedSlot: false,
  };
}

/**
 * Classifies BE-008 keyed appointment POST outcomes across the 8-state recovery machine.
 * Distinguishes first-attempt pre-write rejections from rejections after an earlier uncertain attempt.
 */
export function classifyKeyedAppointmentWriteOutcome({
  action,
  expectedAppointmentId,
  data,
  headers,
  error,
  isRetryAttempt = false,
}) {
  if (!error) {
    if (!isValidAuthoritativeAppointmentResponse(data, expectedAppointmentId)) {
      return {
        state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
        substate: APPOINTMENT_UNKNOWN_SUBSTATES.NETWORK_OR_SERVER,
        code: 'MALFORMED_RESPONSE',
        message: UNCERTAIN_APPOINTMENT_MESSAGE,
        replayed: parseReplayedHeader(headers),
        isHistoricalReplay: false,
        canCheckViaGet: true,
        canRetryOriginal: false,
        isPreWriteRejection: false,
        wasRetryAttempt: Boolean(isRetryAttempt),
      };
    }

    const replayed = parseReplayedHeader(headers);
    const isHistoricalReplay = replayed === true;
    return {
      state: APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS,
      substate: null,
      code: null,
      replayed,
      isHistoricalReplay,
      authoritativeAppointment: data,
      message:
        action === APPOINTMENT_MUTATION_ACTIONS.CANCEL
          ? `Appointment #${data.id} status is now ${data.status}.`
          : `Appointment #${data.id} rescheduled to ${extractDateOnly(data.appointment_date)} at ${data.time_slot} (${data.status}).`,
      canCheckViaGet: false,
      canRetryOriginal: false,
      isPreWriteRejection: false,
      wasRetryAttempt: Boolean(isRetryAttempt),
    };
  }

  const parsed = parseAppointmentErrorEnvelope(error);

  if (parsed.isLocalContractError) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.CONFIRMED_REJECTION,
      substate: null,
      code: parsed.code,
      message: parsed.message,
      retryAfterSeconds: null,
      canCheckViaGet: false,
      canRetryOriginal: false,
      isPreWriteRejection: true,
      wasRetryAttempt: Boolean(isRetryAttempt),
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 401) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.AUTH_ERROR,
      code: 'UNAUTHORIZED',
      message: 'Your session has expired. Sign in again to verify or retry this appointment update.',
      retryAfterSeconds: null,
      canCheckViaGet: true,
      canRetryOriginal: false,
      isPreWriteRejection: !isRetryAttempt,
      preserveMetadataOnAuthError: Boolean(isRetryAttempt),
      wasRetryAttempt: Boolean(isRetryAttempt),
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 409 && parsed.code === 'OPERATION_IN_PROGRESS') {
    const waitSeconds = parsed.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS;
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION,
      code: 'OPERATION_IN_PROGRESS',
      message: `Your appointment request is still processing on the server. Checking status again in ${waitSeconds}s.`,
      retryAfterSeconds: waitSeconds,
      canCheckViaGet: true,
      canRetryOriginal: true,
      isPreWriteRejection: false,
      wasRetryAttempt: Boolean(isRetryAttempt),
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 409 && parsed.code === 'IDEMPOTENCY_KEY_REUSED') {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.CONTRACT_BLOCKED,
      code: 'IDEMPOTENCY_KEY_REUSED',
      message:
        'This operation key belongs to a different appointment request. Your new selection was not applied; check the existing operation status.',
      retryAfterSeconds: null,
      canCheckViaGet: true,
      canRetryOriginal: false,
      isPreWriteRejection: false,
      wasRetryAttempt: Boolean(isRetryAttempt),
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 503 && parsed.code === 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE') {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE,
      code: 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE',
      message:
        'Your original appointment request already completed, but replay key verification is unavailable. Check operation status or refresh your appointments.',
      retryAfterSeconds: null,
      canCheckViaGet: true,
      canRetryOriginal: false,
      isPreWriteRejection: false,
      wasRetryAttempt: Boolean(isRetryAttempt),
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 503 && COMMITTED_UNRECOVERABLE_CODES.has(parsed.code)) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE,
      code: parsed.code,
      message:
        'Your original appointment request already completed on the server, but its saved confirmation cannot currently be read. Refresh appointments to verify current status.',
      retryAfterSeconds: null,
      canCheckViaGet: false,
      canRetryOriginal: false,
      isPreWriteRejection: false,
      wasRetryAttempt: Boolean(isRetryAttempt),
      refreshAppointments: true,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (parsed.status === 503 && parsed.code === 'IDEMPOTENCY_CONFIG_UNAVAILABLE') {
    if (isRetryAttempt) {
      return {
        state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
        substate: APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE,
        code: 'IDEMPOTENCY_CONFIG_UNAVAILABLE',
        message:
          'Idempotency verification is temporarily unavailable for retry, so your earlier request may already have completed. Check operation status before submitting a new change.',
        retryAfterSeconds: null,
        canCheckViaGet: true,
        canRetryOriginal: false,
        isPreWriteRejection: false,
        wasRetryAttempt: true,
        refreshAppointments: false,
        refreshAvailability: false,
        clearSelectedSlot: false,
      };
    }

    return {
      state: APPOINTMENT_RECOVERY_STATES.CONFIRMED_REJECTION,
      substate: null,
      code: 'IDEMPOTENCY_CONFIG_UNAVAILABLE',
      message:
        parsed.message ||
        'Idempotency protection is temporarily unavailable. Your appointment update was not submitted.',
      retryAfterSeconds: null,
      canCheckViaGet: false,
      canRetryOriginal: false,
      isPreWriteRejection: true,
      wasRetryAttempt: false,
      refreshAppointments: false,
      refreshAvailability: false,
      clearSelectedSlot: false,
    };
  }

  if (
    parsed.status === 400 ||
    parsed.status === 403 ||
    parsed.status === 404 ||
    parsed.status === 409 ||
    parsed.status === 422 ||
    (parsed.status === 503 &&
      (parsed.code === 'SCHEDULING_NOT_READY' || PRE_WRITE_CONTRACT_CODES.has(parsed.code)))
  ) {
    const legacy = classifyAppointmentMutationOutcome({
      action,
      expectedAppointmentId,
      error,
    });
    const baseMessage = legacy.message || 'This appointment update was rejected.';
    return {
      state: APPOINTMENT_RECOVERY_STATES.CONFIRMED_REJECTION,
      substate: null,
      code: legacy.code,
      message: isRetryAttempt
        ? `Following an earlier uncertain attempt, the server rejected this retry: ${baseMessage}`
        : baseMessage,
      retryAfterSeconds: null,
      canCheckViaGet: false,
      canRetryOriginal: false,
      isPreWriteRejection: !isRetryAttempt,
      wasRetryAttempt: Boolean(isRetryAttempt),
      refreshAppointments: Boolean(legacy.refreshAppointments || isRetryAttempt),
      refreshAvailability: Boolean(legacy.refreshAvailability),
      clearSelectedSlot: Boolean(legacy.clearSelectedSlot),
    };
  }

  return {
    state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
    substate: APPOINTMENT_UNKNOWN_SUBSTATES.NETWORK_OR_SERVER,
    code: parsed.code || (parsed.status ? `HTTP_${parsed.status}` : 'NETWORK_UNCERTAIN'),
    message: UNCERTAIN_APPOINTMENT_MESSAGE,
    retryAfterSeconds: null,
    canCheckViaGet: true,
    canRetryOriginal: true,
    isPreWriteRejection: false,
    wasRetryAttempt: Boolean(isRetryAttempt),
    refreshAppointments: false,
    refreshAvailability: false,
    clearSelectedSlot: false,
  };
}

/**
 * Classifies GET /appointments/operations/{operation_type}/{key} reconciliation responses.
 * Mandatory safety rules:
 * - 404 NO_COMMITTED_RESULT stays UNKNOWN_OUTCOME (never RECONCILED_REJECTION).
 * - 200 historical response snapshot requires GET /appointments/my verification before unlock.
 */
export function classifyKeyedAppointmentReconcileOutcome({
  expectedAppointmentId,
  expectedOperationType,
  result,
  error,
}) {
  if (!error && result) {
    if (result.status === 202) {
      const waitSeconds =
        result.retryAfterSeconds ??
        parseRetryAfterSeconds(result.headers, DEFAULT_RETRY_AFTER_SECONDS);
      return {
        state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
        substate: APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION,
        code: 'OPERATION_IN_PROGRESS',
        retryAfterSeconds: waitSeconds,
        message: `Your appointment update is still processing on the server. Check status again in ${waitSeconds}s.`,
        canCheckViaGet: true,
        historicalAppointment: null,
        noCommittedResultObserved: false,
        refreshAppointments: false,
      };
    }

    const payload = result.data;
    if (
      result.status === 200 &&
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      payload.operation_type === expectedOperationType &&
      payload.response_status === 200 &&
      isValidAuthoritativeAppointmentResponse(payload.response, expectedAppointmentId)
    ) {
      return {
        state: APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS,
        substate: null,
        code: null,
        retryAfterSeconds: null,
        message: 'Original appointment update result recovered from the server.',
        canCheckViaGet: false,
        historicalAppointment: payload.response,
        noCommittedResultObserved: false,
        refreshAppointments: true,
      };
    }

    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE,
      code: 'RESPONSE_UNAVAILABLE',
      retryAfterSeconds: null,
      message:
        'Your original appointment request completed, but its saved confirmation could not be validated. Refresh appointments to inspect the current schedule.',
      canCheckViaGet: false,
      historicalAppointment: null,
      noCommittedResultObserved: false,
      refreshAppointments: true,
    };
  }

  const parsed = parseAppointmentErrorEnvelope(error);

  if (parsed.status === 401) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.AUTH_ERROR,
      code: 'UNAUTHORIZED',
      retryAfterSeconds: null,
      message: 'Your session has expired. Sign in again to continue checking this operation.',
      canCheckViaGet: true,
      historicalAppointment: null,
      noCommittedResultObserved: false,
      refreshAppointments: false,
    };
  }

  if (parsed.status === 403) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.LOOKUP_DENIED,
      code: parsed.code || 'PATIENT_REQUIRED',
      retryAfterSeconds: null,
      message:
        'Status lookup was denied for the current account or role. This lookup failure does not prove whether your original appointment update succeeded or failed; verify your account and refresh appointments.',
      canCheckViaGet: false,
      historicalAppointment: null,
      noCommittedResultObserved: false,
      refreshAppointments: true,
    };
  }

  if (parsed.status === 404 && (parsed.code === 'NO_COMMITTED_RESULT' || !parsed.code)) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.NO_COMMITTED_RESULT,
      code: 'NO_COMMITTED_RESULT',
      retryAfterSeconds: null,
      message:
        'No committed result was found for this operation key yet. Your original request may not have reached the server, may have rolled back, or may still arrive.',
      canCheckViaGet: true,
      historicalAppointment: null,
      noCommittedResultObserved: true,
      refreshAppointments: true,
    };
  }

  if (parsed.status === 503 && COMMITTED_UNRECOVERABLE_CODES.has(parsed.code)) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE,
      code: parsed.code,
      retryAfterSeconds: null,
      message:
        'Your original request completed on the server, but its saved confirmation cannot currently be displayed. Refresh appointments to verify current status.',
      canCheckViaGet: false,
      historicalAppointment: null,
      noCommittedResultObserved: false,
      refreshAppointments: true,
    };
  }

  if (
    parsed.status === 503 &&
    (parsed.code === 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE' ||
      parsed.code === 'IDEMPOTENCY_CONFIG_UNAVAILABLE')
  ) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE,
      code: parsed.code,
      retryAfterSeconds: null,
      message:
        parsed.message ||
        'Operation recovery is temporarily unavailable. Check status again or refresh appointments.',
      canCheckViaGet: true,
      historicalAppointment: null,
      noCommittedResultObserved: false,
      refreshAppointments: false,
    };
  }

  if (parsed.status === 400 || parsed.isLocalContractError) {
    return {
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: APPOINTMENT_UNKNOWN_SUBSTATES.CONTRACT_BLOCKED,
      code: parsed.code || 'HTTP_400',
      retryAfterSeconds: null,
      message:
        'Status lookup was rejected as invalid. This lookup failure does not prove whether your original appointment update succeeded or failed; refresh appointments to check current status.',
      canCheckViaGet: false,
      historicalAppointment: null,
      noCommittedResultObserved: false,
      refreshAppointments: true,
    };
  }

  return {
    state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
    substate: APPOINTMENT_UNKNOWN_SUBSTATES.NETWORK_OR_SERVER,
    code: parsed.code || 'RECONCILE_NETWORK_ERROR',
    retryAfterSeconds: null,
    message:
      'Could not reach the server to check operation status. Your pending operation metadata was preserved.',
    canCheckViaGet: true,
    historicalAppointment: null,
    noCommittedResultObserved: false,
    refreshAppointments: false,
  };
}

export function canRetryAppointmentOperation(
  operation,
  { accountScopeId, now = Date.now() } = {}
) {
  if (!operation || typeof operation !== 'object') return false;
  if (typeof accountScopeId !== 'string' || !accountScopeId || operation.accountScopeId !== accountScopeId) {
    return false;
  }
  if (!operation.originalPayload || typeof operation.originalPayload !== 'object') {
    return false;
  }
  if (operation.state !== APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME) {
    return false;
  }
  if (
    operation.substate !== APPOINTMENT_UNKNOWN_SUBSTATES.NETWORK_OR_SERVER &&
    operation.substate !== APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION
  ) {
    return false;
  }
  if (
    operation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION &&
    operation.nextCheckAt &&
    now < operation.nextCheckAt
  ) {
    return false;
  }
  return true;
}

export function canCheckAppointmentOperationStatus(
  operation,
  { accountScopeId, now = Date.now(), automatic = false } = {}
) {
  if (!operation || typeof operation !== 'object') return false;
  if (typeof accountScopeId !== 'string' || !accountScopeId || operation.accountScopeId !== accountScopeId) {
    return false;
  }
  if (
    operation.state === APPOINTMENT_RECOVERY_STATES.SUBMITTING ||
    operation.state === APPOINTMENT_RECOVERY_STATES.RECONCILING
  ) {
    return false;
  }
  if (
    operation.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_REJECTION ||
    operation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION
  ) {
    return false;
  }
  if (
    (operation.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS ||
      operation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS) &&
    !operation.needsAuthoritativeRefresh
  ) {
    return false;
  }
  if (operation.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME) {
    if (operation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.AUTH_ERROR) {
      return false;
    }
    if (operation.canCheckViaGet === false && !operation.needsAuthoritativeRefresh) {
      return false;
    }
  }
  if (automatic) {
    if (
      operation.state !== APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME ||
      operation.substate !== APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION
    ) {
      return false;
    }
    const autoAttempts = operation.autoReconciliationAttempts ?? 0;
    const maxAttempts =
      operation.maxAutoReconciliationAttempts ?? MAX_AUTO_RECONCILIATION_ATTEMPTS;
    if (autoAttempts >= maxAttempts) {
      return false;
    }
  }
  if (operation.nextCheckAt && now < operation.nextCheckAt) {
    return false;
  }
  return true;
}

/**
 * Evaluates a refreshed GET /appointments/my snapshot against an unresolved unkeyed mutation.
 */
export function evaluateRefreshedAppointmentOutcome(unresolvedOutcome, appointmentsList) {
  if (!unresolvedOutcome || !Array.isArray(appointmentsList)) {
    return {
      phase: UNRESOLVED_PHASES.REFRESH_FAILED,
      observedAppointment: null,
      message:
        'Could not verify the current appointment status. Use Check appointment status before taking further action.',
    };
  }

  const row = appointmentsList.find((item) => item && item.id === unresolvedOutcome.appointmentId);
  if (!row) {
    return {
      phase: UNRESOLVED_PHASES.MISSING,
      observedAppointment: null,
      message:
        'This appointment was not found in your refreshed appointment list. Do not resend the request blindly; use Check appointment status to re-verify.',
    };
  }

  if (unresolvedOutcome.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL) {
    if (row.status === 'CANCELLED') {
      return {
        phase: UNRESOLVED_PHASES.OBSERVED_MATCHING,
        observedAppointment: row,
        message:
          'Your refreshed appointment list currently shows this appointment as CANCELLED. Note: refreshing confirms only the current server status.',
      };
    }
    return {
      phase: UNRESOLVED_PHASES.OBSERVED_DIFFERING,
      observedAppointment: row,
      message: `Current server status is ${row.status || 'unknown'} on ${row.appointment_date || 'unknown date'} (${row.time_slot || 'unknown slot'}). A delayed cancellation request may still complete or may not have succeeded.`,
    };
  }

  const observedDateOnly = extractDateOnly(row.appointment_date);
  const matchesReschedule =
    observedDateOnly === unresolvedOutcome.requested.appointmentDate &&
    row.time_slot === unresolvedOutcome.requested.timeSlot &&
    row.status === 'REQUESTED';

  if (matchesReschedule) {
    return {
      phase: UNRESOLVED_PHASES.OBSERVED_MATCHING,
      observedAppointment: row,
      message: `Your refreshed appointment list currently shows ${observedDateOnly} at ${row.time_slot} with status REQUESTED. Note: refreshing confirms only the current server state; conflicting actions remain paused in this session.`,
    };
  }

  return {
    phase: UNRESOLVED_PHASES.OBSERVED_DIFFERING,
    observedAppointment: row,
    message: `Current server state is ${row.status || 'unknown'} on ${row.appointment_date || 'unknown date'} (${row.time_slot || 'unknown slot'}) rather than your requested ${unresolvedOutcome.requested.appointmentDate} (${unresolvedOutcome.requested.timeSlot}). A delayed reschedule request may still complete or may not have succeeded.`,
  };
}

/**
 * Merges an authoritative mutation response into the in-memory appointment list
 * while resetting action flags to fail-closed until GET /appointments/my refreshes eligibility.
 */
export function applyAuthoritativeAppointmentUpdate(appointments, authoritativeRow) {
  if (!Array.isArray(appointments) || !authoritativeRow) return appointments || [];
  return appointments.map((item) => {
    if (!item || item.id !== authoritativeRow.id) return item;
    return {
      ...item,
      id: authoritativeRow.id,
      doctor_id: authoritativeRow.doctor_id,
      appointment_date: authoritativeRow.appointment_date,
      time_slot: authoritativeRow.time_slot,
      status: authoritativeRow.status,
      can_cancel: false,
      can_reschedule: false,
      eligibility_reason:
        authoritativeRow.status === 'CANCELLED' ? 'INVALID_STATE' : null,
    };
  });
}
