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
});

const INTERNAL_LEAK_RE = /(traceback|sqlalchemy|psycopg|postgres|select\s+.*from|exception|stack|syntaxerror)/i;

function safeBackendMessage(message) {
  if (typeof message !== 'string') return null;
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 260) return null;
  if (INTERNAL_LEAK_RE.test(trimmed)) return null;
  return trimmed;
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
  // Cancelling reaches a terminal state where backend eligibility disables further mutations.
  // Rescheduling keeps status REQUESTED and direct endpoints lack idempotency/operation IDs,
  // so observing the requested slot cannot rule out a delayed request overwriting later writes.
  return unresolvedOutcome.action !== APPOINTMENT_MUTATION_ACTIONS.CANCEL;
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
  { isMutationInFlight = false, unresolvedOutcome = null } = {}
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
  const blockedByUnresolved = isUnresolvedBlockingAppointment(unresolvedOutcome);
  const blockedByInFlight = Boolean(isMutationInFlight);

  const canCancel = backendCanCancel && !blockedByUnresolved && !blockedByInFlight;
  const canReschedule =
    backendCanReschedule && doctorIdValid && !blockedByUnresolved && !blockedByInFlight;

  let reasonText = null;
  if (blockedByInFlight) {
    reasonText = 'An update for this appointment is currently in progress.';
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
      isNetworkOrTimeout: true,
      isLocalContractError: false,
    };
  }

  if (error.isLocalContractError) {
    return {
      status: 400,
      code: error.code || 'LOCAL_CONTRACT_ERROR',
      message: safeBackendMessage(error.message) || 'Check the selected appointment details.',
      isNetworkOrTimeout: false,
      isLocalContractError: true,
    };
  }

  if (!error.response) {
    return {
      status: null,
      code: typeof error.code === 'string' ? error.code : 'NETWORK_OR_TIMEOUT',
      message: null,
      isNetworkOrTimeout: true,
      isLocalContractError: false,
    };
  }

  const status = error.response.status ?? null;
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

  return {
    status,
    code,
    message,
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
 * Classifies direct appointment mutation HTTP outcomes strictly against BE-002.
 * Network losses, timeouts, malformed 2xx payloads, 500/502/504, and non-config 503s
 * classify as UNCERTAIN so no retry or false rollback claim occurs.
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
 * Evaluates a refreshed GET /appointments/my snapshot against an unresolved mutation.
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
      // Fail closed until GET /appointments/my returns authoritative eligibility flags.
      can_cancel: false,
      can_reschedule: false,
      eligibility_reason:
        authoritativeRow.status === 'CANCELLED' ? 'INVALID_STATE' : null,
    };
  });
}
