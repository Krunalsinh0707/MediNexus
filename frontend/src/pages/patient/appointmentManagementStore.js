import {
  APPOINTMENT_MUTATION_ACTIONS,
  APPOINTMENT_OUTCOME_KINDS,
  UNCERTAIN_APPOINTMENT_MESSAGE,
  UNRESOLVED_PHASES,
  applyAuthoritativeAppointmentUpdate,
  classifyAppointmentMutationOutcome,
  deriveAppointmentEligibility,
  evaluateRefreshedAppointmentOutcome,
  formatAvailabilityErrorMessage,
  isValidDateOnly,
  parseAppointmentErrorEnvelope,
  sanitizeAvailabilityResult,
  validateRescheduleSelection,
} from './appointmentManagementModel.js';
import { clinicalWriteError } from '../clinicalWriteErrors.js';

function initialState() {
  return {
    accountScopeId: null,
    sessionEpoch: 0,
    appointments: [],
    loadingAppointments: false,
    appointmentsError: null,
    inFlightByAppointmentId: {},
    unresolvedByAppointmentId: {},
    checkingStatusByAppointmentId: {},
    noticeBanner: null,
    activeCancelAppointmentId: null,
    cancelModalError: null,
    activeRescheduleAppointmentId: null,
    rescheduleDraft: { targetDate: '', targetSlot: '' },
    rescheduleAvailability: null,
    rescheduleAvailabilityLoading: false,
    rescheduleAvailabilityError: null,
    rescheduleModalError: null,
  };
}

/**
 * Creates an in-memory, framework-agnostic store for direct patient appointment
 * cancellation and rescheduling. Never persists clinical payloads to browser storage.
 */
export function createAppointmentManagementStore({
  service,
  nowFn = () => Date.now(),
} = {}) {
  let state = initialState();
  let appointmentsLoadSeq = 0;
  let rescheduleAvailabilitySeq = 0;
  let mutationRevision = 0;
  const inFlightKeys = new Set();
  const listeners = new Set();

  function emit() {
    for (const listener of listeners) {
      listener(state);
    }
  }

  function setState(updater) {
    state = typeof updater === 'function' ? updater(state) : { ...state, ...updater };
    emit();
  }

  function setAccountScope(nextAccountScopeId) {
    const normalized =
      typeof nextAccountScopeId === 'string' && nextAccountScopeId.trim()
        ? nextAccountScopeId.trim()
        : null;

    if (state.accountScopeId === normalized) {
      return;
    }

    appointmentsLoadSeq += 1;
    rescheduleAvailabilitySeq += 1;
    mutationRevision = 0;
    inFlightKeys.clear();

    setState((prev) => ({
      ...initialState(),
      accountScopeId: normalized,
      sessionEpoch: prev.sessionEpoch + 1,
    }));
  }

  function findAppointment(appointmentId) {
    return state.appointments.find((item) => item && item.id === appointmentId) || null;
  }

  function dismissNoticeBanner() {
    setState((prev) => ({ ...prev, noticeBanner: null }));
  }

  async function loadAppointments() {
    if (!state.accountScopeId) {
      return { blocked: true, reason: 'UNAUTHENTICATED' };
    }

    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const loadSeq = ++appointmentsLoadSeq;
    const mutationAtStart = mutationRevision;

    setState((prev) => ({
      ...prev,
      loadingAppointments: true,
      appointmentsError: null,
    }));

    try {
      const list = await service.getMyAppointments();

      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        loadSeq !== appointmentsLoadSeq
      ) {
        return { stale: true };
      }

      if (mutationRevision !== mutationAtStart) {
        // A mutation occurred while this list fetch was in flight; never overwrite newer state.
        setState((prev) => ({
          ...prev,
          loadingAppointments: false,
        }));
        return { stale: true };
      }

      if (!Array.isArray(list)) {
        const message = 'Could not load appointments. Try again.';
        setState((prev) => ({
          ...prev,
          loadingAppointments: false,
          appointmentsError: message,
        }));
        return { error: new Error(message), message };
      }

      setState((prev) => ({
        ...prev,
        appointments: list,
        loadingAppointments: false,
        appointmentsError: null,
      }));
      return { appointments: list };
    } catch (error) {
      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        loadSeq !== appointmentsLoadSeq
      ) {
        return { stale: true };
      }

      const parsed = parseAppointmentErrorEnvelope(error);
      const message =
        parsed.status === 401
          ? clinicalWriteError(error, 'appointment')
          : 'Could not load your appointments. Please try again.';
      setState((prev) => ({
        ...prev,
        loadingAppointments: false,
        appointmentsError: message,
      }));
      return { error, message };
    }
  }

  function openCancelDialog(appointmentId) {
    const appointment = findAppointment(appointmentId);
    const eligibility = deriveAppointmentEligibility(appointment, {
      isMutationInFlight: Boolean(state.inFlightByAppointmentId[appointmentId]),
      unresolvedOutcome: state.unresolvedByAppointmentId[appointmentId],
    });
    if (!eligibility.canCancel) {
      return { blocked: true, reason: eligibility.reasonText };
    }

    const closingReschedule = state.activeRescheduleAppointmentId === appointmentId;
    if (closingReschedule) {
      rescheduleAvailabilitySeq += 1;
    }

    setState((prev) => ({
      ...prev,
      activeCancelAppointmentId: appointmentId,
      cancelModalError: null,
      ...(closingReschedule
        ? {
            activeRescheduleAppointmentId: null,
            rescheduleDraft: { targetDate: '', targetSlot: '' },
            rescheduleAvailability: null,
            rescheduleAvailabilityLoading: false,
            rescheduleAvailabilityError: null,
            rescheduleModalError: null,
          }
        : {}),
    }));
    return { opened: true };
  }

  function closeCancelDialog() {
    // Deliberately does not abort or clear any in-flight mutation for the appointment.
    setState((prev) => ({
      ...prev,
      activeCancelAppointmentId: null,
      cancelModalError: null,
    }));
  }

  async function loadRescheduleAvailability(explicitDate) {
    const appointmentId = state.activeRescheduleAppointmentId;
    if (!appointmentId || !state.accountScopeId) {
      return { blocked: true, reason: 'NO_ACTIVE_RESCHEDULE' };
    }

    const appointment = findAppointment(appointmentId);
    const eligibility = deriveAppointmentEligibility(appointment, {
      isMutationInFlight: Boolean(state.inFlightByAppointmentId[appointmentId]),
      unresolvedOutcome: state.unresolvedByAppointmentId[appointmentId],
    });
    if (!eligibility.doctorIdValid || !eligibility.canReschedule) {
      return { blocked: true, reason: eligibility.reasonText };
    }

    const targetDate = explicitDate !== undefined ? explicitDate : state.rescheduleDraft.targetDate;
    if (!isValidDateOnly(targetDate)) {
      setState((prev) => ({
        ...prev,
        rescheduleAvailability: null,
        rescheduleAvailabilityLoading: false,
        rescheduleAvailabilityError: 'Select a valid date in YYYY-MM-DD format.',
      }));
      return { blocked: true, reason: 'INVALID_DATE' };
    }

    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const seq = ++rescheduleAvailabilitySeq;
    const doctorId = appointment.doctor_id;

    setState((prev) => ({
      ...prev,
      rescheduleAvailabilityLoading: true,
      rescheduleAvailabilityError: null,
      rescheduleAvailability: null,
    }));

    try {
      const result = await service.getAppointmentAvailability(doctorId, targetDate);

      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        state.activeRescheduleAppointmentId !== appointmentId ||
        seq !== rescheduleAvailabilitySeq
      ) {
        return { stale: true };
      }

      const sanitized = sanitizeAvailabilityResult(result, {
        expectedDoctorId: doctorId,
        expectedDate: targetDate,
      });

      if (!sanitized.ok) {
        setState((prev) => ({
          ...prev,
          rescheduleAvailability: null,
          rescheduleAvailabilityLoading: false,
          rescheduleAvailabilityError: sanitized.message,
          rescheduleDraft: { ...prev.rescheduleDraft, targetSlot: '' },
        }));
        return { error: new Error(sanitized.message), message: sanitized.message };
      }

      setState((prev) => {
        const keepSlot =
          prev.rescheduleDraft.targetSlot &&
          sanitized.availability.available_slots.includes(prev.rescheduleDraft.targetSlot);
        return {
          ...prev,
          rescheduleAvailability: sanitized.availability,
          rescheduleAvailabilityLoading: false,
          rescheduleAvailabilityError: null,
          rescheduleDraft: {
            ...prev.rescheduleDraft,
            targetSlot: keepSlot ? prev.rescheduleDraft.targetSlot : '',
          },
        };
      });
      return { availability: sanitized.availability };
    } catch (error) {
      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        state.activeRescheduleAppointmentId !== appointmentId ||
        seq !== rescheduleAvailabilitySeq
      ) {
        return { stale: true };
      }

      const message = formatAvailabilityErrorMessage(error);
      setState((prev) => ({
        ...prev,
        rescheduleAvailability: null,
        rescheduleAvailabilityLoading: false,
        rescheduleAvailabilityError: message,
        rescheduleDraft: { ...prev.rescheduleDraft, targetSlot: '' },
      }));
      return { error, message };
    }
  }

  function openRescheduleDialog(appointmentId) {
    const appointment = findAppointment(appointmentId);
    const eligibility = deriveAppointmentEligibility(appointment, {
      isMutationInFlight: Boolean(state.inFlightByAppointmentId[appointmentId]),
      unresolvedOutcome: state.unresolvedByAppointmentId[appointmentId],
    });
    if (!eligibility.canReschedule) {
      return { blocked: true, reason: eligibility.reasonText };
    }

    rescheduleAvailabilitySeq += 1;

    setState((prev) => ({
      ...prev,
      activeCancelAppointmentId:
        prev.activeCancelAppointmentId === appointmentId
          ? null
          : prev.activeCancelAppointmentId,
      cancelModalError:
        prev.activeCancelAppointmentId === appointmentId ? null : prev.cancelModalError,
      activeRescheduleAppointmentId: appointmentId,
      rescheduleDraft: { targetDate: '', targetSlot: '' },
      rescheduleAvailability: null,
      rescheduleAvailabilityLoading: false,
      rescheduleAvailabilityError: null,
      rescheduleModalError: null,
    }));
    return { opened: true };
  }

  function closeRescheduleDialog() {
    // Invalidates pending availability reads, but never aborts or clears an in-flight mutation.
    rescheduleAvailabilitySeq += 1;
    setState((prev) => ({
      ...prev,
      activeRescheduleAppointmentId: null,
      rescheduleDraft: { targetDate: '', targetSlot: '' },
      rescheduleAvailability: null,
      rescheduleAvailabilityLoading: false,
      rescheduleAvailabilityError: null,
      rescheduleModalError: null,
    }));
  }

  function setRescheduleDate(nextDate) {
    const normalizedDate = typeof nextDate === 'string' ? nextDate : '';
    rescheduleAvailabilitySeq += 1;

    if (!normalizedDate) {
      setState((prev) => ({
        ...prev,
        rescheduleDraft: { targetDate: '', targetSlot: '' },
        rescheduleAvailability: null,
        rescheduleAvailabilityLoading: false,
        rescheduleAvailabilityError: null,
        rescheduleModalError: null,
      }));
      return null;
    }

    if (!isValidDateOnly(normalizedDate)) {
      setState((prev) => ({
        ...prev,
        rescheduleDraft: { targetDate: normalizedDate, targetSlot: '' },
        rescheduleAvailability: null,
        rescheduleAvailabilityLoading: false,
        rescheduleAvailabilityError: 'Select a valid date in YYYY-MM-DD format.',
        rescheduleModalError: null,
      }));
      return null;
    }

    setState((prev) => ({
      ...prev,
      rescheduleDraft: { targetDate: normalizedDate, targetSlot: '' },
      rescheduleAvailability: null,
      rescheduleAvailabilityLoading: true,
      rescheduleAvailabilityError: null,
      rescheduleModalError: null,
    }));

    return loadRescheduleAvailability(normalizedDate);
  }

  function setRescheduleSlot(slot) {
    const normalizedSlot = typeof slot === 'string' ? slot : '';
    setState((prev) => ({
      ...prev,
      rescheduleDraft: { ...prev.rescheduleDraft, targetSlot: normalizedSlot },
      rescheduleModalError: null,
    }));
  }

  function clearInFlight(appointmentId) {
    inFlightKeys.delete(appointmentId);
    setState((prev) => {
      if (!prev.inFlightByAppointmentId[appointmentId]) return prev;
      const next = { ...prev.inFlightByAppointmentId };
      delete next[appointmentId];
      return { ...prev, inFlightByAppointmentId: next };
    });
  }

  async function submitCancel(appointmentId) {
    if (!state.accountScopeId) {
      return { blocked: true, reason: 'UNAUTHENTICATED' };
    }
    if (inFlightKeys.has(appointmentId) || state.inFlightByAppointmentId[appointmentId]) {
      return { blocked: true, reason: 'IN_FLIGHT' };
    }
    const existingUnresolved = state.unresolvedByAppointmentId[appointmentId];
    if (existingUnresolved && existingUnresolved.phase !== UNRESOLVED_PHASES.OBSERVED_MATCHING) {
      return { blocked: true, reason: 'UNRESOLVED_OUTCOME' };
    }

    const appointment = findAppointment(appointmentId);
    const eligibility = deriveAppointmentEligibility(appointment, {
      isMutationInFlight: false,
      unresolvedOutcome: existingUnresolved,
    });
    if (!eligibility.canCancel) {
      return { blocked: true, reason: eligibility.reasonText || 'INELIGIBLE' };
    }

    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    inFlightKeys.add(appointmentId);
    mutationRevision += 1;

    setState((prev) => ({
      ...prev,
      inFlightByAppointmentId: {
        ...prev.inFlightByAppointmentId,
        [appointmentId]: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
      },
      cancelModalError: null,
      noticeBanner: null,
      ...(prev.activeRescheduleAppointmentId === appointmentId
        ? {
            activeRescheduleAppointmentId: null,
            rescheduleDraft: { targetDate: '', targetSlot: '' },
            rescheduleAvailability: null,
            rescheduleAvailabilityLoading: false,
            rescheduleAvailabilityError: null,
            rescheduleModalError: null,
          }
        : {}),
    }));

    let outcome;
    try {
      const data = await service.cancelPatientAppointment(appointmentId);
      if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
        return { stale: true };
      }
      outcome = classifyAppointmentMutationOutcome({
        action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
        expectedAppointmentId: appointmentId,
        data,
      });
    } catch (error) {
      if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
        return { stale: true };
      }
      outcome = classifyAppointmentMutationOutcome({
        action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
        expectedAppointmentId: appointmentId,
        error,
      });
    } finally {
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        clearInFlight(appointmentId);
      }
    }

    if (outcome.kind === APPOINTMENT_OUTCOME_KINDS.COMMITTED) {
      mutationRevision += 1;
      setState((prev) => ({
        ...prev,
        appointments: applyAuthoritativeAppointmentUpdate(
          prev.appointments,
          outcome.authoritativeAppointment
        ),
        activeCancelAppointmentId:
          prev.activeCancelAppointmentId === appointmentId
            ? null
            : prev.activeCancelAppointmentId,
        cancelModalError: null,
        noticeBanner: { type: 'success', message: outcome.message },
      }));
      await loadAppointments();
      return { outcome };
    }

    if (outcome.kind === APPOINTMENT_OUTCOME_KINDS.UNCERTAIN) {
      const unresolved = {
        appointmentId,
        action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
        requested: { expectedStatus: 'CANCELLED' },
        previousSnapshot: {
          appointment_date: appointment.appointment_date,
          time_slot: appointment.time_slot,
          status: appointment.status,
        },
        phase: UNRESOLVED_PHASES.UNRESOLVED,
        message: UNCERTAIN_APPOINTMENT_MESSAGE,
        observedAppointment: null,
        createdAt: nowFn(),
      };
      setState((prev) => ({
        ...prev,
        activeCancelAppointmentId:
          prev.activeCancelAppointmentId === appointmentId
            ? null
            : prev.activeCancelAppointmentId,
        cancelModalError: null,
        unresolvedByAppointmentId: {
          ...prev.unresolvedByAppointmentId,
          [appointmentId]: unresolved,
        },
        noticeBanner: { type: 'warning', message: UNCERTAIN_APPOINTMENT_MESSAGE },
      }));
      return { outcome, unresolved };
    }

    setState((prev) => ({
      ...prev,
      cancelModalError:
        prev.activeCancelAppointmentId === appointmentId ? outcome.message : prev.cancelModalError,
      noticeBanner: { type: 'error', message: outcome.message },
    }));

    if (outcome.refreshAppointments) {
      await loadAppointments();
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        const refreshed = findAppointment(appointmentId);
        const refreshedEligibility = deriveAppointmentEligibility(refreshed);
        if (!refreshedEligibility.canCancel) {
          setState((prev) => ({
            ...prev,
            activeCancelAppointmentId:
              prev.activeCancelAppointmentId === appointmentId
                ? null
                : prev.activeCancelAppointmentId,
            cancelModalError: null,
          }));
        }
      }
    }

    return { outcome };
  }

  async function submitReschedule(appointmentId) {
    if (!state.accountScopeId) {
      return { blocked: true, reason: 'UNAUTHENTICATED' };
    }
    if (inFlightKeys.has(appointmentId) || state.inFlightByAppointmentId[appointmentId]) {
      return { blocked: true, reason: 'IN_FLIGHT' };
    }
    const existingUnresolved = state.unresolvedByAppointmentId[appointmentId];
    if (existingUnresolved && existingUnresolved.phase !== UNRESOLVED_PHASES.OBSERVED_MATCHING) {
      return { blocked: true, reason: 'UNRESOLVED_OUTCOME' };
    }

    const appointment = findAppointment(appointmentId);
    const eligibility = deriveAppointmentEligibility(appointment, {
      isMutationInFlight: false,
      unresolvedOutcome: existingUnresolved,
    });
    if (!eligibility.canReschedule) {
      return { blocked: true, reason: eligibility.reasonText || 'INELIGIBLE' };
    }

    const requestedDate = state.rescheduleDraft.targetDate;
    const requestedSlot = state.rescheduleDraft.targetSlot;
    const validation = validateRescheduleSelection({
      appointment,
      targetDate: requestedDate,
      targetSlot: requestedSlot,
      availability: state.rescheduleAvailability,
    });
    if (!validation.valid) {
      setState((prev) => ({
        ...prev,
        rescheduleModalError: validation.reason,
      }));
      return { blocked: true, reason: validation.reason };
    }

    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const previousSnapshot = {
      appointment_date: appointment.appointment_date,
      time_slot: appointment.time_slot,
      status: appointment.status,
    };
    inFlightKeys.add(appointmentId);
    mutationRevision += 1;

    setState((prev) => ({
      ...prev,
      inFlightByAppointmentId: {
        ...prev.inFlightByAppointmentId,
        [appointmentId]: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
      },
      rescheduleModalError: null,
      noticeBanner: null,
    }));

    let outcome;
    try {
      const data = await service.reschedulePatientAppointment(appointmentId, {
        appointment_date: requestedDate,
        time_slot: requestedSlot,
      });
      if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
        return { stale: true };
      }
      outcome = classifyAppointmentMutationOutcome({
        action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
        expectedAppointmentId: appointmentId,
        data,
      });
    } catch (error) {
      if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
        return { stale: true };
      }
      outcome = classifyAppointmentMutationOutcome({
        action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
        expectedAppointmentId: appointmentId,
        error,
      });
    } finally {
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        clearInFlight(appointmentId);
      }
    }

    if (outcome.kind === APPOINTMENT_OUTCOME_KINDS.COMMITTED) {
      mutationRevision += 1;
      rescheduleAvailabilitySeq += 1;
      setState((prev) => ({
        ...prev,
        appointments: applyAuthoritativeAppointmentUpdate(
          prev.appointments,
          outcome.authoritativeAppointment
        ),
        activeRescheduleAppointmentId:
          prev.activeRescheduleAppointmentId === appointmentId
            ? null
            : prev.activeRescheduleAppointmentId,
        rescheduleDraft: { targetDate: '', targetSlot: '' },
        rescheduleAvailability: null,
        rescheduleAvailabilityLoading: false,
        rescheduleAvailabilityError: null,
        rescheduleModalError: null,
        noticeBanner: { type: 'success', message: outcome.message },
      }));
      await loadAppointments();
      return { outcome };
    }

    if (outcome.kind === APPOINTMENT_OUTCOME_KINDS.UNCERTAIN) {
      rescheduleAvailabilitySeq += 1;
      const unresolved = {
        appointmentId,
        action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
        requested: {
          appointmentDate: requestedDate,
          timeSlot: requestedSlot,
          expectedStatus: 'REQUESTED',
        },
        previousSnapshot,
        phase: UNRESOLVED_PHASES.UNRESOLVED,
        message: UNCERTAIN_APPOINTMENT_MESSAGE,
        observedAppointment: null,
        createdAt: nowFn(),
      };
      setState((prev) => ({
        ...prev,
        activeRescheduleAppointmentId:
          prev.activeRescheduleAppointmentId === appointmentId
            ? null
            : prev.activeRescheduleAppointmentId,
        rescheduleDraft: { targetDate: '', targetSlot: '' },
        rescheduleAvailability: null,
        rescheduleAvailabilityLoading: false,
        rescheduleAvailabilityError: null,
        rescheduleModalError: null,
        unresolvedByAppointmentId: {
          ...prev.unresolvedByAppointmentId,
          [appointmentId]: unresolved,
        },
        noticeBanner: { type: 'warning', message: UNCERTAIN_APPOINTMENT_MESSAGE },
      }));
      return { outcome, unresolved };
    }

    setState((prev) => ({
      ...prev,
      rescheduleModalError:
        prev.activeRescheduleAppointmentId === appointmentId
          ? outcome.message
          : prev.rescheduleModalError,
      rescheduleDraft:
        outcome.clearSelectedSlot && prev.activeRescheduleAppointmentId === appointmentId
          ? { ...prev.rescheduleDraft, targetSlot: '' }
          : prev.rescheduleDraft,
      noticeBanner: { type: 'error', message: outcome.message },
    }));

    if (
      outcome.refreshAvailability &&
      state.activeRescheduleAppointmentId === appointmentId
    ) {
      await loadRescheduleAvailability(requestedDate);
    }

    if (outcome.refreshAppointments) {
      await loadAppointments();
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        const refreshed = findAppointment(appointmentId);
        const refreshedEligibility = deriveAppointmentEligibility(refreshed);
        if (!refreshedEligibility.canReschedule) {
          setState((prev) => ({
            ...prev,
            activeRescheduleAppointmentId:
              prev.activeRescheduleAppointmentId === appointmentId
                ? null
                : prev.activeRescheduleAppointmentId,
            rescheduleDraft: { targetDate: '', targetSlot: '' },
            rescheduleAvailability: null,
            rescheduleAvailabilityLoading: false,
            rescheduleAvailabilityError: null,
            rescheduleModalError: null,
          }));
        }
      }
    }

    return { outcome };
  }

  async function checkAppointmentStatus(appointmentId) {
    if (!state.accountScopeId) {
      return { blocked: true, reason: 'UNAUTHENTICATED' };
    }
    const unresolved = state.unresolvedByAppointmentId[appointmentId];
    if (
      !unresolved ||
      state.checkingStatusByAppointmentId[appointmentId] ||
      inFlightKeys.has(appointmentId) ||
      state.inFlightByAppointmentId[appointmentId]
    ) {
      return { blocked: true, reason: 'CHECK_NOT_ALLOWED' };
    }

    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;

    setState((prev) => ({
      ...prev,
      checkingStatusByAppointmentId: {
        ...prev.checkingStatusByAppointmentId,
        [appointmentId]: true,
      },
      unresolvedByAppointmentId: {
        ...prev.unresolvedByAppointmentId,
        [appointmentId]: {
          ...unresolved,
          phase: UNRESOLVED_PHASES.CHECKING,
        },
      },
    }));

    const refreshResult = await loadAppointments();

    if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
      return { stale: true };
    }

    if (refreshResult.stale) {
      setState((prev) => {
        const nextChecking = { ...prev.checkingStatusByAppointmentId };
        delete nextChecking[appointmentId];
        return {
          ...prev,
          checkingStatusByAppointmentId: nextChecking,
          unresolvedByAppointmentId: {
            ...prev.unresolvedByAppointmentId,
            [appointmentId]: unresolved,
          },
        };
      });
      return { stale: true };
    }

    if (refreshResult.error) {
      const updatedUnresolved = {
        ...unresolved,
        phase: UNRESOLVED_PHASES.REFRESH_FAILED,
        message:
          'Could not verify the current appointment status. Keep this appointment paused and check status again before trying again.',
      };
      setState((prev) => {
        const nextChecking = { ...prev.checkingStatusByAppointmentId };
        delete nextChecking[appointmentId];
        return {
          ...prev,
          checkingStatusByAppointmentId: nextChecking,
          unresolvedByAppointmentId: {
            ...prev.unresolvedByAppointmentId,
            [appointmentId]: updatedUnresolved,
          },
        };
      });
      return { unresolved: updatedUnresolved, error: refreshResult.error };
    }

    const evaluated = evaluateRefreshedAppointmentOutcome(
      unresolved,
      refreshResult.appointments
    );
    const updatedUnresolved = {
      ...unresolved,
      phase: evaluated.phase,
      observedAppointment: evaluated.observedAppointment,
      message: evaluated.message,
    };

    setState((prev) => {
      const nextChecking = { ...prev.checkingStatusByAppointmentId };
      delete nextChecking[appointmentId];
      return {
        ...prev,
        checkingStatusByAppointmentId: nextChecking,
        unresolvedByAppointmentId: {
          ...prev.unresolvedByAppointmentId,
          [appointmentId]: updatedUnresolved,
        },
        noticeBanner:
          evaluated.phase === UNRESOLVED_PHASES.OBSERVED_MATCHING
            ? { type: 'info', message: evaluated.message }
            : prev.noticeBanner,
      };
    });

    return { unresolved: updatedUnresolved, evaluated };
  }

  function dismissUnresolvedOutcome(appointmentId) {
    const unresolved = state.unresolvedByAppointmentId[appointmentId];
    if (!unresolved) return { blocked: true, reason: 'NOT_FOUND' };

    if (
      unresolved.phase !== UNRESOLVED_PHASES.OBSERVED_MATCHING ||
      unresolved.action !== APPOINTMENT_MUTATION_ACTIONS.CANCEL
    ) {
      return { blocked: true, reason: 'STILL_UNRESOLVED' };
    }

    const currentRow = findAppointment(appointmentId);
    if (!currentRow) {
      return { blocked: true, reason: 'STILL_UNRESOLVED' };
    }
    const elig = deriveAppointmentEligibility(currentRow);
    if (elig.canCancel || elig.canReschedule) {
      return { blocked: true, reason: 'STILL_UNRESOLVED' };
    }

    setState((prev) => {
      const nextUnresolved = { ...prev.unresolvedByAppointmentId };
      delete nextUnresolved[appointmentId];
      return {
        ...prev,
        unresolvedByAppointmentId: nextUnresolved,
      };
    });
    return { dismissed: true };
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setAccountScope,
    dismissNoticeBanner,
    loadAppointments,
    openCancelDialog,
    closeCancelDialog,
    submitCancel,
    openRescheduleDialog,
    closeRescheduleDialog,
    setRescheduleDate,
    setRescheduleSlot,
    loadRescheduleAvailability,
    submitReschedule,
    checkAppointmentStatus,
    dismissUnresolvedOutcome,
  };
}
