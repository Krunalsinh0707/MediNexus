import {
  APPOINTMENT_MUTATION_ACTIONS,
  APPOINTMENT_OUTCOME_KINDS,
  APPOINTMENT_RECOVERY_STATES,
  APPOINTMENT_UNKNOWN_SUBSTATES,
  KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS,
  MANUAL_RECONCILE_COOLDOWN_MS,
  MAX_AUTO_RECONCILIATION_ATTEMPTS,
  UNCERTAIN_APPOINTMENT_MESSAGE,
  UNRESOLVED_PHASES,
  applyAuthoritativeAppointmentUpdate,
  canCheckAppointmentOperationStatus,
  canRetryAppointmentOperation,
  classifyAppointmentMutationOutcome,
  classifyKeyedAppointmentReconcileOutcome,
  classifyKeyedAppointmentWriteOutcome,
  deriveAppointmentEligibility,
  evaluateRefreshedAppointmentOutcome,
  extractDateOnly,
  formatAvailabilityErrorMessage,
  isRecoveryOperationBlockingMutations,
  isValidDateOnly,
  parseAppointmentErrorEnvelope,
  resolveAppointmentRecoveryCapabilities,
  sanitizeAvailabilityResult,
  validateRescheduleSelection,
} from './appointmentManagementModel.js';
import {
  APPOINTMENT_OPERATION_TYPES,
  MAX_PENDING_APPOINTMENT_OPERATIONS,
  PERSISTABLE_APPOINTMENT_OPERATION_STATUSES,
  isAppointmentOperationMetadataAged,
  loadPendingAppointmentOperations,
  savePendingAppointmentOperations,
} from './appointmentOperationStorage.js';
import { generateIdempotencyKey } from '../../utils/idempotencyKey.js';
import { clinicalWriteError } from '../clinicalWriteErrors.js';

const STORAGE_UNAVAILABLE_WARNING =
  'Browser storage is unavailable, so durable operation recovery cannot be saved. Your appointment change was not submitted.';

function buildCapacityExceededMessage() {
  return `You already have ${MAX_PENDING_APPOINTMENT_OPERATIONS} pending or unresolved appointment updates. Check status and resolve or dismiss an existing update before starting another change.`;
}

function cloneFrozenPayload(payload) {
  if (!payload || typeof payload !== 'object') return null;
  return Object.freeze({ ...payload });
}

function toPersistableStatus(operation) {
  if (!operation) return null;
  if (operation.state === APPOINTMENT_RECOVERY_STATES.SUBMITTING) {
    return PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.SUBMITTING;
  }
  if (operation.state === APPOINTMENT_RECOVERY_STATES.RECONCILING) {
    return PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.RECONCILING;
  }
  if (
    (operation.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS ||
      operation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS) &&
    operation.needsAuthoritativeRefresh
  ) {
    return PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.REFRESH_REQUIRED;
  }
  if (operation.state !== APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME) {
    return null;
  }
  if (operation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.AUTH_ERROR) {
    return operation.preserveMetadataOnAuthError
      ? PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.UNKNOWN_OUTCOME
      : null;
  }
  if (operation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION) {
    return PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.WAITING_COMPLETION;
  }
  if (
    operation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE ||
    operation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.REFRESH_REQUIRED
  ) {
    return PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.RECOVERY_UNAVAILABLE;
  }
  if (operation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.CONTRACT_BLOCKED) {
    return PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.CONTRACT_BLOCKED;
  }
  return PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.UNKNOWN_OUTCOME;
}

function buildPersistableMap(operationsByAppointmentId, accountScopeId) {
  const result = {};
  for (const [idKey, op] of Object.entries(operationsByAppointmentId || {})) {
    const status = toPersistableStatus(op);
    if (!status) continue;
    result[idKey] = {
      key: op.key,
      operationType: op.operationType,
      appointmentId: op.appointmentId,
      accountScopeId,
      status,
      createdAt: op.createdAt,
    };
  }
  return result;
}

function normalizeRestoredOperation(stored, now = Date.now()) {
  if (!stored) return null;
  const isAged = isAppointmentOperationMetadataAged(stored, now);
  if (stored.status === PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.REFRESH_REQUIRED) {
    return {
      key: stored.key,
      operationType: stored.operationType,
      action:
        stored.operationType === APPOINTMENT_OPERATION_TYPES.CANCEL
          ? APPOINTMENT_MUTATION_ACTIONS.CANCEL
          : APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
      appointmentId: stored.appointmentId,
      accountScopeId: stored.accountScopeId,
      state: APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS,
      substate: null,
      originalPayload: null,
      historicalSnapshot: null,
      createdAt: stored.createdAt,
      retryAfterSeconds: null,
      nextCheckAt: null,
      reconciliationAttempts: 0,
      autoReconciliationAttempts: 0,
      maxAutoReconciliationAttempts: MAX_AUTO_RECONCILIATION_ATTEMPTS,
      replayed: true,
      errorCode: null,
      message:
        'Your appointment update succeeded on the server, but current appointment eligibility has not been verified yet. Verify current status before making further changes.',
      noCommittedResultObserved: false,
      hasAttemptedWrite: true,
      preserveMetadataOnAuthError: true,
      canCheckViaGet: true,
      canRetryOriginal: false,
      needsAuthoritativeRefresh: true,
      isAged,
      restoredFromStorage: true,
      storagePersisted: true,
      applied: true,
    };
  }

  let substate = APPOINTMENT_UNKNOWN_SUBSTATES.NETWORK_OR_SERVER;
  let message =
    'Your previous appointment request may have completed before the page reloaded. Check operation status before submitting another change.';
  let canCheckViaGet = true;

  if (stored.status === PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.WAITING_COMPLETION) {
    substate = APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION;
    message =
      'Your previous appointment request was still processing on the server. Check status to recover the outcome.';
  } else if (stored.status === PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.RECOVERY_UNAVAILABLE) {
    substate = APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE;
    message =
      'Your previous appointment request may have completed, but its confirmation could not yet be verified against your current schedule. Check status or refresh appointments.';
  } else if (stored.status === PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.CONTRACT_BLOCKED) {
    substate = APPOINTMENT_UNKNOWN_SUBSTATES.CONTRACT_BLOCKED;
    message =
      'A pending operation key conflict was recorded before reload. Check status for this key before submitting another change.';
  } else if (isAged) {
    message =
      'This pending appointment operation is over 24 hours old and still unconfirmed on this device. Check status before making another change.';
  }

  return {
    key: stored.key,
    operationType: stored.operationType,
    action:
      stored.operationType === APPOINTMENT_OPERATION_TYPES.CANCEL
        ? APPOINTMENT_MUTATION_ACTIONS.CANCEL
        : APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
    appointmentId: stored.appointmentId,
    accountScopeId: stored.accountScopeId,
    state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
    substate,
    originalPayload: null,
    historicalSnapshot: null,
    createdAt: stored.createdAt,
    retryAfterSeconds: null,
    nextCheckAt: null,
    reconciliationAttempts: 0,
    autoReconciliationAttempts: 0,
    maxAutoReconciliationAttempts: MAX_AUTO_RECONCILIATION_ATTEMPTS,
    replayed: null,
    errorCode: null,
    message,
    noCommittedResultObserved: false,
    hasAttemptedWrite: true,
    preserveMetadataOnAuthError: true,
    canCheckViaGet,
    canRetryOriginal: false,
    needsAuthoritativeRefresh:
      stored.status === PERSISTABLE_APPOINTMENT_OPERATION_STATUSES.RECOVERY_UNAVAILABLE,
    isAged,
    restoredFromStorage: true,
    storagePersisted: true,
    applied: false,
  };
}

function summarizeHistoricalSnapshot(snapshot, operationType) {
  if (!snapshot) return '';
  if (operationType === APPOINTMENT_OPERATION_TYPES.CANCEL) {
    return `${snapshot.status || 'CANCELLED'}`;
  }
  const dateOnly = extractDateOnly(snapshot.appointment_date) || snapshot.appointment_date;
  return `${snapshot.status || 'REQUESTED'} on ${dateOnly} at ${snapshot.time_slot}`;
}

function snapshotsDiffer(historical, current) {
  if (!historical || !current) return false;
  return (
    historical.status !== current.status ||
    extractDateOnly(historical.appointment_date) !== extractDateOnly(current.appointment_date) ||
    historical.time_slot !== current.time_slot ||
    historical.doctor_id !== current.doctor_id
  );
}

function initialState(keyedRecoveryEnabled) {
  return {
    accountScopeId: null,
    sessionEpoch: 0,
    keyedRecoveryEnabled,
    appointments: [],
    loadingAppointments: false,
    appointmentsError: null,
    inFlightByAppointmentId: {},
    unresolvedByAppointmentId: {},
    operationsByAppointmentId: {},
    checkingStatusByAppointmentId: {},
    storageAvailable: true,
    storageWarning: null,
    pendingOperationsCapacity: MAX_PENDING_APPOINTMENT_OPERATIONS,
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
 * Creates a framework-agnostic store for direct patient appointment cancellation
 * and rescheduling. Keeps BE-008 keyed recovery gated behind capabilities until
 * backend integration is verified.
 */
export function createAppointmentManagementStore({
  service,
  capabilities = null,
  storage,
  cryptoProvider,
  nowFn = () => Date.now(),
} = {}) {
  const effectiveCapabilities = resolveAppointmentRecoveryCapabilities(
    capabilities ??
      (typeof service?.getCapabilities === 'function' ? service.getCapabilities() : null)
  );
  const keyedRecoveryEnabled = Boolean(
    effectiveCapabilities.keyedMutationsEnabled &&
      effectiveCapabilities.reconciliationEndpointEnabled
  );

  let state = initialState(keyedRecoveryEnabled);
  let appointmentsLoadSeq = 0;
  let rescheduleAvailabilitySeq = 0;
  let mutationRevision = 0;
  const inFlightKeys = new Set();
  const appliedOperationKeys = new Set();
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

  function persistOperationsMap(nextOperationsMap, accountScopeId = state.accountScopeId) {
    if (!keyedRecoveryEnabled || !accountScopeId) {
      return { ok: true, count: 0 };
    }
    const persistable = buildPersistableMap(nextOperationsMap, accountScopeId);
    return savePendingAppointmentOperations(persistable, accountScopeId, storage);
  }

  function findAppointment(appointmentId) {
    return state.appointments.find((item) => item && item.id === appointmentId) || null;
  }

  function countBlockingOrPersistedOperations(operationsMap = state.operationsByAppointmentId) {
    return Object.values(operationsMap || {}).filter(
      (op) => op && toPersistableStatus(op) !== null
    ).length;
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
    appliedOperationKeys.clear();

    if (!keyedRecoveryEnabled || !normalized) {
      setState((prev) => ({
        ...initialState(keyedRecoveryEnabled),
        accountScopeId: normalized,
        sessionEpoch: prev.sessionEpoch + 1,
      }));
      return;
    }

    const loaded = loadPendingAppointmentOperations(normalized, storage);
    const restoredOperations = {};
    const now = nowFn();
    for (const [idKey, storedEntry] of Object.entries(loaded.operationsByAppointmentId)) {
      const normalizedOp = normalizeRestoredOperation(storedEntry, now);
      if (normalizedOp) {
        restoredOperations[idKey] = normalizedOp;
      }
    }

    setState((prev) => ({
      ...initialState(keyedRecoveryEnabled),
      accountScopeId: normalized,
      sessionEpoch: prev.sessionEpoch + 1,
      operationsByAppointmentId: restoredOperations,
      storageAvailable: loaded.storageAvailable,
      storageWarning: loaded.storageAvailable ? null : STORAGE_UNAVAILABLE_WARNING,
    }));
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
      recoveryOperation: keyedRecoveryEnabled
        ? state.operationsByAppointmentId[appointmentId]
        : null,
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
      recoveryOperation: keyedRecoveryEnabled
        ? state.operationsByAppointmentId[appointmentId]
        : null,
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
      recoveryOperation: keyedRecoveryEnabled
        ? state.operationsByAppointmentId[appointmentId]
        : null,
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

  function updateOperationState(appointmentId, nextOp) {
    const nextMap = { ...state.operationsByAppointmentId };
    if (nextOp) {
      nextMap[appointmentId] = nextOp;
    } else {
      delete nextMap[appointmentId];
    }
    const saveResult = persistOperationsMap(nextMap, state.accountScopeId);
    const storageUnavailable = saveResult.reason === 'STORAGE_UNAVAILABLE';
    const nextOpWithStorage = nextOp
      ? {
          ...nextOp,
          storagePersisted: saveResult.ok,
        }
      : null;
    if (nextOpWithStorage) {
      nextMap[appointmentId] = nextOpWithStorage;
    }

    setState((prev) => ({
      ...prev,
      operationsByAppointmentId: nextMap,
      storageAvailable: storageUnavailable ? false : prev.storageAvailable && saveResult.ok,
      storageWarning: storageUnavailable ? STORAGE_UNAVAILABLE_WARNING : prev.storageWarning,
    }));
    return saveResult;
  }

  async function finalizeHistoricalOutcomeWithRefresh({
    operation,
    historicalSnapshot,
    nextStateName,
    outcomeNotice,
    epochAtStart,
    accountAtStart,
  }) {
    const appointmentId = operation.appointmentId;
    const refreshingOp = {
      ...operation,
      state: nextStateName,
      substate: null,
      historicalSnapshot,
      needsAuthoritativeRefresh: true,
      replayed: true,
      errorCode: null,
      message: `${outcomeNotice} Verifying current appointment status...`,
      applied: true,
    };

    // Never overwrite newer authoritative appointment rows with a historical snapshot.
    // Keep mutations blocked until GET /appointments/my completes.
    updateOperationState(appointmentId, refreshingOp);

    const refreshResult = await loadAppointments();
    if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
      return { stale: true };
    }

    if (refreshResult.stale) {
      return { stale: true };
    }

    const summary = summarizeHistoricalSnapshot(historicalSnapshot, operation.operationType);
    if (refreshResult.error) {
      const blockedOp = {
        ...refreshingOp,
        needsAuthoritativeRefresh: true,
        canCheckViaGet: false,
        message: `Original request result recovered (${summary}), but current appointment eligibility could not be verified. Refresh appointments before making further changes.`,
      };
      updateOperationState(appointmentId, blockedOp);
      setState((prev) => ({
        ...prev,
        noticeBanner: { type: 'warning', message: blockedOp.message },
      }));
      return { operation: blockedOp, refreshFailed: true };
    }

    const currentRow = findAppointment(appointmentId);
    const differed = snapshotsDiffer(historicalSnapshot, currentRow);
    const finalMessage = differed && currentRow
      ? `Original request result recovered (${summary}). Your current appointment status is ${currentRow.status} (${extractDateOnly(currentRow.appointment_date)} at ${currentRow.time_slot}).`
      : currentRow
      ? `${outcomeNotice} Current appointment status is ${currentRow.status} (${extractDateOnly(currentRow.appointment_date)} at ${currentRow.time_slot}).`
      : `${outcomeNotice} Your appointment list has been refreshed.`;

    const resolvedOp = {
      ...refreshingOp,
      needsAuthoritativeRefresh: false,
      message: finalMessage,
    };

    // Keep resolved RECONCILED_SUCCESS in memory for user visibility (dismissible) while
    // removing from pending operation storage so it does not consume the 20-entry budget.
    // Clear CONFIRMED_SUCCESS once authoritative refresh completes.
    if (nextStateName === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS) {
      updateOperationState(appointmentId, null);
    } else {
      updateOperationState(appointmentId, resolvedOp);
    }
    setState((prev) => ({
      ...prev,
      noticeBanner: { type: 'success', message: finalMessage },
    }));
    return { operation: resolvedOp, data: historicalSnapshot, differed };
  }

  async function executeKeyedAppointmentWrite(operation) {
    const appointmentId = operation.appointmentId;
    if (inFlightKeys.has(appointmentId) || state.inFlightByAppointmentId[appointmentId]) {
      return { blocked: true, reason: 'IN_FLIGHT' };
    }
    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    if (!accountAtStart || operation.accountScopeId !== accountAtStart) {
      return { blocked: true, reason: 'ACCOUNT_MISMATCH' };
    }

    const isRetryAttempt = Boolean(operation.hasAttemptedWrite);
    const submittingOp = {
      ...operation,
      state: APPOINTMENT_RECOVERY_STATES.SUBMITTING,
      substate: null,
      hasAttemptedWrite: true,
      errorCode: null,
      retryAfterSeconds: null,
      nextCheckAt: null,
      message:
        operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL
          ? 'Submitting cancellation request...'
          : 'Submitting reschedule request...',
    };

    const preWriteMap = {
      ...state.operationsByAppointmentId,
      [appointmentId]: submittingOp,
    };
    const persistAttempt = persistOperationsMap(preWriteMap, accountAtStart);
    if (persistAttempt.reason === 'CAPACITY_EXCEEDED') {
      const capMessage = buildCapacityExceededMessage();
      setState((prev) => ({
        ...prev,
        cancelModalError:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL
            ? capMessage
            : prev.cancelModalError,
        rescheduleModalError:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE
            ? capMessage
            : prev.rescheduleModalError,
        noticeBanner: { type: 'error', message: capMessage },
      }));
      return { blocked: true, reason: 'PENDING_CAPACITY_REACHED' };
    }

    if (persistAttempt.reason === 'STORAGE_UNAVAILABLE') {
      setState((prev) => ({
        ...prev,
        storageAvailable: false,
        storageWarning: STORAGE_UNAVAILABLE_WARNING,
        cancelModalError:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL
            ? STORAGE_UNAVAILABLE_WARNING
            : prev.cancelModalError,
        rescheduleModalError:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE
            ? STORAGE_UNAVAILABLE_WARNING
            : prev.rescheduleModalError,
        noticeBanner: { type: 'error', message: STORAGE_UNAVAILABLE_WARNING },
      }));
      return { blocked: true, reason: 'STORAGE_UNAVAILABLE' };
    }

    const trackedSubmittingOp = {
      ...submittingOp,
      storagePersisted: persistAttempt.ok,
    };

    inFlightKeys.add(appointmentId);
    mutationRevision += 1;

    setState((prev) => ({
      ...prev,
      inFlightByAppointmentId: {
        ...prev.inFlightByAppointmentId,
        [appointmentId]: operation.action,
      },
      operationsByAppointmentId: {
        ...prev.operationsByAppointmentId,
        [appointmentId]: trackedSubmittingOp,
      },
      storageAvailable: prev.storageAvailable,
      storageWarning: prev.storageWarning,
      cancelModalError: null,
      rescheduleModalError: null,
      noticeBanner: null,
      ...(operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL &&
      prev.activeRescheduleAppointmentId === appointmentId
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

    let result = null;
    let caughtError = null;
    try {
      const requestOptions = {
        idempotencyKey: trackedSubmittingOp.key,
        requireIdempotencyKey: true,
        includeMeta: true,
        timeoutMs: KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS,
        capabilities: effectiveCapabilities,
      };
      result =
        operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL
          ? await service.cancelPatientAppointment(appointmentId, requestOptions)
          : await service.reschedulePatientAppointment(
              appointmentId,
              trackedSubmittingOp.originalPayload,
              requestOptions
            );
    } catch (error) {
      caughtError = error;
    } finally {
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        clearInFlight(appointmentId);
      }
    }

    if (
      state.sessionEpoch !== epochAtStart ||
      state.accountScopeId !== accountAtStart ||
      appliedOperationKeys.has(trackedSubmittingOp.key)
    ) {
      return { stale: true };
    }

    const classified = classifyKeyedAppointmentWriteOutcome({
      action: operation.action,
      expectedAppointmentId: appointmentId,
      data: result?.data,
      headers: result?.headers,
      error: caughtError,
      isRetryAttempt,
    });

    if (classified.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS) {
      appliedOperationKeys.add(trackedSubmittingOp.key);
      mutationRevision += 1;
      if (operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE) {
        rescheduleAvailabilitySeq += 1;
      }

      setState((prev) => ({
        ...prev,
        activeCancelAppointmentId:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL &&
          prev.activeCancelAppointmentId === appointmentId
            ? null
            : prev.activeCancelAppointmentId,
        activeRescheduleAppointmentId:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE &&
          prev.activeRescheduleAppointmentId === appointmentId
            ? null
            : prev.activeRescheduleAppointmentId,
        ...(operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE
          ? {
              rescheduleDraft: { targetDate: '', targetSlot: '' },
              rescheduleAvailability: null,
              rescheduleAvailabilityLoading: false,
              rescheduleAvailabilityError: null,
            }
          : {}),
        cancelModalError: null,
        rescheduleModalError: null,
      }));

      if (classified.isHistoricalReplay) {
        const finalized = await finalizeHistoricalOutcomeWithRefresh({
          operation: trackedSubmittingOp,
          historicalSnapshot: classified.authoritativeAppointment,
          nextStateName: APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS,
          outcomeNotice: classified.message,
          epochAtStart,
          accountAtStart,
        });
        return { ...finalized, outcome: classified };
      }

      // Fresh non-replayed commit: apply authoritative row fail-closed and require list refresh.
      const pendingRefreshOp = {
        ...trackedSubmittingOp,
        state: APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS,
        replayed: classified.replayed,
        historicalSnapshot: classified.authoritativeAppointment,
        message: `${classified.message} Verifying current appointment status...`,
        needsAuthoritativeRefresh: true,
        applied: true,
      };
      setState((prev) => ({
        ...prev,
        appointments: applyAuthoritativeAppointmentUpdate(
          prev.appointments,
          classified.authoritativeAppointment
        ),
        noticeBanner: { type: 'success', message: classified.message },
      }));
      updateOperationState(appointmentId, pendingRefreshOp);

      const refreshResult = await loadAppointments();
      if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
        return { stale: true };
      }
      if (refreshResult.error) {
        const refreshBlockedOp = {
          ...pendingRefreshOp,
          message: `${classified.message} Current appointment eligibility could not be verified. Verify current status before making further changes.`,
        };
        updateOperationState(appointmentId, refreshBlockedOp);
        setState((prev) => ({
          ...prev,
          noticeBanner: { type: 'warning', message: refreshBlockedOp.message },
        }));
        return {
          operation: refreshBlockedOp,
          outcome: classified,
          data: result.data,
          refreshFailed: true,
        };
      }

      if (!refreshResult.stale) {
        updateOperationState(appointmentId, null);
      }
      return {
        operation: {
          ...pendingRefreshOp,
          needsAuthoritativeRefresh: false,
          message: classified.message,
        },
        outcome: classified,
        data: result.data,
      };
    }

    if (classified.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME) {
      if (operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE) {
        rescheduleAvailabilitySeq += 1;
      }
      const nextCheckAt = classified.retryAfterSeconds
        ? nowFn() + classified.retryAfterSeconds * 1000
        : null;
      const unknownOp = {
        ...trackedSubmittingOp,
        state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
        substate: classified.substate,
        errorCode: classified.code,
        message: classified.message,
        retryAfterSeconds: classified.retryAfterSeconds ?? null,
        nextCheckAt,
        canCheckViaGet: classified.canCheckViaGet ?? true,
        canRetryOriginal: Boolean(classified.canRetryOriginal),
        preserveMetadataOnAuthError: Boolean(classified.preserveMetadataOnAuthError),
        needsAuthoritativeRefresh: Boolean(classified.refreshAppointments),
      };

      setState((prev) => ({
        ...prev,
        activeCancelAppointmentId:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL &&
          prev.activeCancelAppointmentId === appointmentId
            ? null
            : prev.activeCancelAppointmentId,
        activeRescheduleAppointmentId:
          operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE &&
          prev.activeRescheduleAppointmentId === appointmentId
            ? null
            : prev.activeRescheduleAppointmentId,
        ...(operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE
          ? {
              rescheduleDraft: { targetDate: '', targetSlot: '' },
              rescheduleAvailability: null,
              rescheduleAvailabilityLoading: false,
              rescheduleAvailabilityError: null,
            }
          : {}),
        cancelModalError: null,
        rescheduleModalError: null,
        noticeBanner: { type: 'warning', message: classified.message },
      }));
      updateOperationState(appointmentId, unknownOp);

      if (classified.refreshAppointments) {
        await loadAppointments();
      }

      return { operation: unknownOp, outcome: classified, error: caughtError };
    }

    // CONFIRMED_REJECTION
    const rejectedOp = {
      ...trackedSubmittingOp,
      state: APPOINTMENT_RECOVERY_STATES.CONFIRMED_REJECTION,
      substate: null,
      errorCode: classified.code,
      message: classified.message,
      isPreWriteRejection: classified.isPreWriteRejection,
      wasRetryAttempt: classified.wasRetryAttempt,
      canCheckViaGet: false,
      canRetryOriginal: false,
      needsAuthoritativeRefresh: false,
    };

    updateOperationState(appointmentId, null);

    setState((prev) => ({
      ...prev,
      cancelModalError:
        operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL &&
        prev.activeCancelAppointmentId === appointmentId
          ? classified.message
          : prev.cancelModalError,
      rescheduleModalError:
        operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE &&
        prev.activeRescheduleAppointmentId === appointmentId
          ? classified.message
          : prev.rescheduleModalError,
      rescheduleDraft:
        operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE &&
        classified.clearSelectedSlot &&
        prev.activeRescheduleAppointmentId === appointmentId
          ? { ...prev.rescheduleDraft, targetSlot: '' }
          : prev.rescheduleDraft,
      noticeBanner: { type: 'error', message: classified.message },
    }));

    if (
      operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE &&
      classified.refreshAvailability &&
      state.activeRescheduleAppointmentId === appointmentId
    ) {
      await loadRescheduleAvailability(trackedSubmittingOp.originalPayload?.appointment_date);
    }

    if (classified.refreshAppointments) {
      await loadAppointments();
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        const refreshed = findAppointment(appointmentId);
        const refreshedEligibility = deriveAppointmentEligibility(refreshed);
        if (
          operation.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL &&
          !refreshedEligibility.canCancel
        ) {
          setState((prev) => ({
            ...prev,
            activeCancelAppointmentId:
              prev.activeCancelAppointmentId === appointmentId
                ? null
                : prev.activeCancelAppointmentId,
            cancelModalError: null,
          }));
        } else if (
          operation.action === APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE &&
          !refreshedEligibility.canReschedule
        ) {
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

    return { operation: rejectedOp, outcome: classified, error: caughtError };
  }

  async function submitCancel(appointmentId) {
    if (!state.accountScopeId) {
      return { blocked: true, reason: 'UNAUTHENTICATED' };
    }
    if (inFlightKeys.has(appointmentId) || state.inFlightByAppointmentId[appointmentId]) {
      return { blocked: true, reason: 'IN_FLIGHT' };
    }

    if (keyedRecoveryEnabled) {
      const existingOp = state.operationsByAppointmentId[appointmentId];
      if (isRecoveryOperationBlockingMutations(existingOp)) {
        return { blocked: true, reason: 'UNRESOLVED_OUTCOME' };
      }

      const appointment = findAppointment(appointmentId);
      const eligibility = deriveAppointmentEligibility(appointment, {
        isMutationInFlight: false,
        recoveryOperation: existingOp,
      });
      if (!eligibility.canCancel) {
        return { blocked: true, reason: eligibility.reasonText || 'INELIGIBLE' };
      }

      if (
        !existingOp ||
        toPersistableStatus(existingOp) === null
      ) {
        const activeCount = countBlockingOrPersistedOperations();
        const alreadyCounted = Boolean(existingOp && toPersistableStatus(existingOp) !== null);
        if (!alreadyCounted && activeCount >= MAX_PENDING_APPOINTMENT_OPERATIONS) {
          const capMessage = buildCapacityExceededMessage();
          setState((prev) => ({
            ...prev,
            cancelModalError:
              prev.activeCancelAppointmentId === appointmentId
                ? capMessage
                : prev.cancelModalError,
            noticeBanner: { type: 'error', message: capMessage },
          }));
          return { blocked: true, reason: 'PENDING_CAPACITY_REACHED' };
        }
      }

      const operation = {
        key: generateIdempotencyKey(cryptoProvider),
        operationType: APPOINTMENT_OPERATION_TYPES.CANCEL,
        action: APPOINTMENT_MUTATION_ACTIONS.CANCEL,
        appointmentId,
        accountScopeId: state.accountScopeId,
        state: APPOINTMENT_RECOVERY_STATES.SUBMITTING,
        substate: null,
        originalPayload: Object.freeze({}),
        historicalSnapshot: null,
        createdAt: nowFn(),
        retryAfterSeconds: null,
        nextCheckAt: null,
        reconciliationAttempts: 0,
        autoReconciliationAttempts: 0,
        maxAutoReconciliationAttempts: MAX_AUTO_RECONCILIATION_ATTEMPTS,
        replayed: null,
        errorCode: null,
        message: 'Submitting cancellation request...',
        noCommittedResultObserved: false,
        hasAttemptedWrite: false,
        preserveMetadataOnAuthError: false,
        canCheckViaGet: true,
        canRetryOriginal: false,
        needsAuthoritativeRefresh: false,
        isAged: false,
        restoredFromStorage: false,
        storagePersisted: true,
        applied: false,
      };

      return executeKeyedAppointmentWrite(operation);
    }

    // Legacy unkeyed FE-002A path (default while BE-008 is unverified)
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

    if (keyedRecoveryEnabled) {
      const existingOp = state.operationsByAppointmentId[appointmentId];
      if (isRecoveryOperationBlockingMutations(existingOp)) {
        return { blocked: true, reason: 'UNRESOLVED_OUTCOME' };
      }

      const appointment = findAppointment(appointmentId);
      const eligibility = deriveAppointmentEligibility(appointment, {
        isMutationInFlight: false,
        recoveryOperation: existingOp,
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

      const alreadyCounted = Boolean(existingOp && toPersistableStatus(existingOp) !== null);
      if (
        !alreadyCounted &&
        countBlockingOrPersistedOperations() >= MAX_PENDING_APPOINTMENT_OPERATIONS
      ) {
        const capMessage = buildCapacityExceededMessage();
        setState((prev) => ({
          ...prev,
          rescheduleModalError:
            prev.activeRescheduleAppointmentId === appointmentId
              ? capMessage
              : prev.rescheduleModalError,
          noticeBanner: { type: 'error', message: capMessage },
        }));
        return { blocked: true, reason: 'PENDING_CAPACITY_REACHED' };
      }

      const operation = {
        key: generateIdempotencyKey(cryptoProvider),
        operationType: APPOINTMENT_OPERATION_TYPES.RESCHEDULE,
        action: APPOINTMENT_MUTATION_ACTIONS.RESCHEDULE,
        appointmentId,
        accountScopeId: state.accountScopeId,
        state: APPOINTMENT_RECOVERY_STATES.SUBMITTING,
        substate: null,
        originalPayload: cloneFrozenPayload({
          appointment_date: requestedDate,
          time_slot: requestedSlot,
        }),
        historicalSnapshot: null,
        createdAt: nowFn(),
        retryAfterSeconds: null,
        nextCheckAt: null,
        reconciliationAttempts: 0,
        autoReconciliationAttempts: 0,
        maxAutoReconciliationAttempts: MAX_AUTO_RECONCILIATION_ATTEMPTS,
        replayed: null,
        errorCode: null,
        message: 'Submitting reschedule request...',
        noCommittedResultObserved: false,
        hasAttemptedWrite: false,
        preserveMetadataOnAuthError: false,
        canCheckViaGet: true,
        canRetryOriginal: false,
        needsAuthoritativeRefresh: false,
        isAged: false,
        restoredFromStorage: false,
        storagePersisted: true,
        applied: false,
      };

      return executeKeyedAppointmentWrite(operation);
    }

    // Legacy unkeyed FE-002A path (default while BE-008 is unverified)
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

  async function retryAppointmentOperation(appointmentId) {
    if (!keyedRecoveryEnabled) {
      return { blocked: true, reason: 'KEYED_WORKFLOW_DISABLED' };
    }
    const op = state.operationsByAppointmentId[appointmentId];
    if (
      inFlightKeys.has(appointmentId) ||
      !canRetryAppointmentOperation(op, {
        accountScopeId: state.accountScopeId,
        now: nowFn(),
      })
    ) {
      return { blocked: true, reason: 'RETRY_NOT_ALLOWED' };
    }
    return executeKeyedAppointmentWrite(op);
  }

  async function verifyAuthoritativeAppointmentList(appointmentId) {
    if (!keyedRecoveryEnabled) {
      return loadAppointments();
    }
    const op = state.operationsByAppointmentId[appointmentId];
    if (!op) {
      return loadAppointments();
    }
    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const refreshResult = await loadAppointments();
    if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
      return { stale: true };
    }
    if (refreshResult.stale || refreshResult.error) {
      return refreshResult;
    }

    const currentRow = findAppointment(appointmentId);
    const summary = summarizeHistoricalSnapshot(op.historicalSnapshot, op.operationType);
    const differed = snapshotsDiffer(op.historicalSnapshot, currentRow);
    const updatedMessage = op.historicalSnapshot && currentRow
      ? differed
        ? `Original request result recovered (${summary}). Current appointment status is ${currentRow.status} (${extractDateOnly(currentRow.appointment_date)} at ${currentRow.time_slot}).`
        : `Current appointment status verified: ${currentRow.status} (${extractDateOnly(currentRow.appointment_date)} at ${currentRow.time_slot}).`
      : 'Your appointment list has been refreshed.';

    const updatedOp = {
      ...op,
      needsAuthoritativeRefresh: false,
      message: updatedMessage,
    };
    if (op.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS) {
      updateOperationState(appointmentId, null);
    } else {
      updateOperationState(appointmentId, updatedOp);
    }
    setState((prev) => ({
      ...prev,
      noticeBanner: { type: 'success', message: updatedMessage },
    }));
    return { operation: updatedOp, appointments: refreshResult.appointments };
  }

  async function checkAppointmentOperationStatus(appointmentId, options = {}) {
    if (!keyedRecoveryEnabled) {
      return checkAppointmentStatus(appointmentId);
    }

    const automatic = Boolean(options && typeof options === 'object' && options.automatic === true);
    const op = state.operationsByAppointmentId[appointmentId];

    if (
      op?.needsAuthoritativeRefresh &&
      (op.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS ||
        op.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS)
    ) {
      return verifyAuthoritativeAppointmentList(appointmentId);
    }

    if (
      inFlightKeys.has(appointmentId) ||
      state.checkingStatusByAppointmentId[appointmentId] ||
      !canCheckAppointmentOperationStatus(op, {
        accountScopeId: state.accountScopeId,
        now: nowFn(),
        automatic,
      })
    ) {
      return { blocked: true, reason: 'CHECK_NOT_ALLOWED' };
    }

    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const keyAtStart = op.key;
    inFlightKeys.add(appointmentId);

    const reconcilingOp = {
      ...op,
      state: APPOINTMENT_RECOVERY_STATES.RECONCILING,
      reconciliationAttempts: (op.reconciliationAttempts || 0) + 1,
      autoReconciliationAttempts: automatic
        ? (op.autoReconciliationAttempts || 0) + 1
        : op.autoReconciliationAttempts || 0,
      message: 'Checking server operation status...',
    };

    setState((prev) => ({
      ...prev,
      checkingStatusByAppointmentId: {
        ...prev.checkingStatusByAppointmentId,
        [appointmentId]: true,
      },
    }));
    updateOperationState(appointmentId, reconcilingOp);

    let result = null;
    let caughtError = null;
    try {
      result = await service.reconcileAppointmentOperation(op.operationType, op.key, {
        capabilities: effectiveCapabilities,
      });
    } catch (error) {
      caughtError = error;
    } finally {
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        inFlightKeys.delete(appointmentId);
        setState((prev) => {
          const nextChecking = { ...prev.checkingStatusByAppointmentId };
          delete nextChecking[appointmentId];
          return { ...prev, checkingStatusByAppointmentId: nextChecking };
        });
      }
    }

    if (
      state.sessionEpoch !== epochAtStart ||
      state.accountScopeId !== accountAtStart ||
      state.operationsByAppointmentId[appointmentId]?.key !== keyAtStart ||
      appliedOperationKeys.has(keyAtStart)
    ) {
      return { stale: true };
    }

    const classified = classifyKeyedAppointmentReconcileOutcome({
      expectedAppointmentId: appointmentId,
      expectedOperationType: op.operationType,
      result,
      error: caughtError,
    });

    if (classified.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS) {
      appliedOperationKeys.add(keyAtStart);
      mutationRevision += 1;
      return finalizeHistoricalOutcomeWithRefresh({
        operation: reconcilingOp,
        historicalSnapshot: classified.historicalAppointment,
        nextStateName: APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS,
        outcomeNotice: classified.message,
        epochAtStart,
        accountAtStart,
      });
    }

    if (classified.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION) {
      const rejectedOp = {
        ...reconcilingOp,
        state: APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION,
        substate: null,
        errorCode: classified.code,
        message: classified.message,
        retryAfterSeconds: null,
        nextCheckAt: null,
        canCheckViaGet: false,
        canRetryOriginal: false,
        needsAuthoritativeRefresh: false,
      };
      updateOperationState(appointmentId, rejectedOp);
      if (classified.refreshAppointments) {
        await loadAppointments();
      }
      return { operation: rejectedOp, classified };
    }

    // UNKNOWN_OUTCOME (202 waiting_completion, 404 NO_COMMITTED_RESULT, 503 recovery, 401 auth, network)
    if (classified.substate === APPOINTMENT_UNKNOWN_SUBSTATES.NO_COMMITTED_RESULT) {
      const noResultOp = {
        ...reconcilingOp,
        state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
        substate: APPOINTMENT_UNKNOWN_SUBSTATES.NO_COMMITTED_RESULT,
        errorCode: 'NO_COMMITTED_RESULT',
        message: classified.message,
        noCommittedResultObserved: true,
        preserveMetadataOnAuthError: true,
        retryAfterSeconds: null,
        nextCheckAt: nowFn() + MANUAL_RECONCILE_COOLDOWN_MS,
        canCheckViaGet: true,
        canRetryOriginal: Boolean(reconcilingOp.originalPayload),
        needsAuthoritativeRefresh: false,
      };
      // Preserve unresolved metadata before and after list refresh!
      updateOperationState(appointmentId, noResultOp);

      const refreshResult = await loadAppointments();
      if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
        return { stale: true };
      }

      let contextualMessage = classified.message;
      if (refreshResult.error) {
        contextualMessage =
          'No committed result was found for this operation key yet, and your current appointment list could not be refreshed. Check status again before making further changes.';
      } else {
        const refreshedRow = findAppointment(appointmentId);
        if (!refreshedRow) {
          contextualMessage =
            'No committed result was found for this operation key, and this appointment is no longer present in your refreshed list. This does not prove whether the original request failed.';
        } else {
          const rowElig = deriveAppointmentEligibility(refreshedRow);
          if (!rowElig.canCancel && !rowElig.canReschedule) {
            contextualMessage = `No committed result was found for this operation key. Your refreshed list currently shows status ${refreshedRow.status || 'UNKNOWN'} (self-service changes are unavailable); this does not prove whether your original request failed.`;
          }
        }
      }

      const finalNoResultOp = {
        ...noResultOp,
        message: contextualMessage,
      };
      updateOperationState(appointmentId, finalNoResultOp);
      return { operation: finalNoResultOp, classified };
    }

    const canCheckNext =
      classified.substate === APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION ||
      classified.substate === APPOINTMENT_UNKNOWN_SUBSTATES.NETWORK_OR_SERVER ||
      (classified.substate === APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE &&
        classified.canCheckViaGet !== false);

    const nextCheckAt = classified.retryAfterSeconds
      ? nowFn() + classified.retryAfterSeconds * 1000
      : canCheckNext
      ? nowFn() + MANUAL_RECONCILE_COOLDOWN_MS
      : null;

    const updatedUnknownOp = {
      ...reconcilingOp,
      state: APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME,
      substate: classified.substate,
      errorCode: classified.code,
      message: classified.message,
      retryAfterSeconds: classified.retryAfterSeconds ?? null,
      nextCheckAt,
      preserveMetadataOnAuthError:
        classified.substate === APPOINTMENT_UNKNOWN_SUBSTATES.AUTH_ERROR ||
        reconcilingOp.preserveMetadataOnAuthError,
      canCheckViaGet: classified.canCheckViaGet ?? reconcilingOp.canCheckViaGet,
      canRetryOriginal:
        Boolean(reconcilingOp.originalPayload) &&
        (classified.substate === APPOINTMENT_UNKNOWN_SUBSTATES.NETWORK_OR_SERVER ||
          classified.substate === APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION),
      needsAuthoritativeRefresh: Boolean(classified.refreshAppointments),
    };
    updateOperationState(appointmentId, updatedUnknownOp);
    if (classified.refreshAppointments) {
      await loadAppointments();
    }
    return { operation: updatedUnknownOp, classified, error: caughtError };
  }

  async function checkAppointmentStatus(appointmentId) {
    if (keyedRecoveryEnabled && state.operationsByAppointmentId[appointmentId]) {
      return checkAppointmentOperationStatus(appointmentId);
    }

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

  function dismissAppointmentOperation(appointmentId) {
    const op = state.operationsByAppointmentId[appointmentId];
    if (!op) {
      return { blocked: true, reason: 'NOT_FOUND' };
    }
    if (
      op.state === APPOINTMENT_RECOVERY_STATES.SUBMITTING ||
      op.state === APPOINTMENT_RECOVERY_STATES.RECONCILING
    ) {
      return { blocked: true, reason: 'IN_PROGRESS' };
    }
    if (
      (op.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS ||
        op.state === APPOINTMENT_RECOVERY_STATES.CONFIRMED_SUCCESS) &&
      op.needsAuthoritativeRefresh
    ) {
      return { blocked: true, reason: 'REFRESH_REQUIRED' };
    }
    if (op.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME) {
      const allowedManualAck =
        op.noCommittedResultObserved === true ||
        (op.substate === APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE &&
          op.canCheckViaGet === false &&
          !op.needsAuthoritativeRefresh);
      if (!allowedManualAck) {
        return { blocked: true, reason: 'STILL_UNRESOLVED' };
      }
    }

    updateOperationState(appointmentId, null);
    return { dismissed: true };
  }

  function dismissUnresolvedOutcome(appointmentId) {
    if (keyedRecoveryEnabled && state.operationsByAppointmentId[appointmentId]) {
      return dismissAppointmentOperation(appointmentId);
    }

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
    retryAppointmentOperation,
    checkAppointmentOperationStatus,
    verifyAuthoritativeAppointmentList,
    dismissAppointmentOperation,
    checkAppointmentStatus,
    dismissUnresolvedOutcome,
  };
}
