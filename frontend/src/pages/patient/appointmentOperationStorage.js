import { isValidUuidV4 } from '../../utils/idempotencyKey.js';

export const APPOINTMENT_OPERATION_STORAGE_KEY =
  'medinexus.appointments.pending_operations.v1';

export const MAX_PENDING_APPOINTMENT_OPERATIONS = 20;

export const PERMITTED_APPOINTMENT_STORAGE_FIELDS = Object.freeze([
  'key',
  'operationType',
  'appointmentId',
  'accountScopeId',
  'status',
  'createdAt',
]);

export const APPOINTMENT_OPERATION_TYPES = Object.freeze({
  CANCEL: 'appointment_cancel',
  RESCHEDULE: 'appointment_reschedule',
});

const VALID_OPERATION_TYPES = new Set([
  APPOINTMENT_OPERATION_TYPES.CANCEL,
  APPOINTMENT_OPERATION_TYPES.RESCHEDULE,
]);

export const PERSISTABLE_APPOINTMENT_OPERATION_STATUSES = Object.freeze({
  SUBMITTING: 'submitting',
  UNKNOWN_OUTCOME: 'unknown_outcome',
  WAITING_COMPLETION: 'waiting_completion',
  RECONCILING: 'reconciling',
  RECOVERY_UNAVAILABLE: 'recovery_unavailable',
  REFRESH_REQUIRED: 'refresh_required',
  CONTRACT_BLOCKED: 'contract_blocked',
});

const PERSISTABLE_STATUS_SET = new Set(
  Object.values(PERSISTABLE_APPOINTMENT_OPERATION_STATUSES)
);

export const UNRESOLVED_APPOINTMENT_AGE_WARNING_MS = 24 * 60 * 60 * 1000;

function resolveStorage(storage) {
  if (storage !== undefined) {
    return storage;
  }
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Normalizes and validates only the 6 permitted nonclinical fields for storage.
 * Never persists appointment dates, time slots, doctor details, notes,
 * response snapshots, original payloads, or authentication tokens.
 */
export function pickPermittedAppointmentOperationMetadata(operation) {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    return null;
  }
  if (!isValidUuidV4(operation.key)) {
    return null;
  }
  if (!VALID_OPERATION_TYPES.has(operation.operationType)) {
    return null;
  }
  const appointmentId = operation.appointmentId;
  if (!Number.isInteger(appointmentId) || appointmentId <= 0) {
    return null;
  }
  const accountScopeId =
    typeof operation.accountScopeId === 'string' && operation.accountScopeId.trim()
      ? operation.accountScopeId.trim()
      : null;
  if (!accountScopeId) {
    return null;
  }
  const status = PERSISTABLE_STATUS_SET.has(operation.status)
    ? operation.status
    : null;
  if (!status) {
    return null;
  }
  const createdAt = Number(operation.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0) {
    return null;
  }

  return {
    key: operation.key,
    operationType: operation.operationType,
    appointmentId,
    accountScopeId,
    status,
    createdAt,
  };
}

export function isAppointmentOperationMetadataAged(
  metadata,
  now = Date.now(),
  maxAgeMs = UNRESOLVED_APPOINTMENT_AGE_WARNING_MS
) {
  if (!metadata || typeof metadata !== 'object') return false;
  const createdAt = Number(metadata.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0) return false;
  return now - createdAt > maxAgeMs;
}

export function clearPendingAppointmentOperations(storage) {
  const target = resolveStorage(storage);
  if (!target || typeof target.removeItem !== 'function') {
    return false;
  }
  try {
    target.removeItem(APPOINTMENT_OPERATION_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads validated pending operation metadata for the active patient account.
 * Purges malformed or cross-account records immediately. Preserves aged (>24h)
 * entries so unresolved operations cannot silently unlock replacement writes.
 */
export function loadPendingAppointmentOperations(accountScopeId, storage) {
  const target = resolveStorage(storage);
  if (!target || typeof target.getItem !== 'function') {
    return {
      operationsByAppointmentId: {},
      storageAvailable: false,
      corruptedCleared: false,
    };
  }

  if (typeof accountScopeId !== 'string' || !accountScopeId.trim()) {
    return {
      operationsByAppointmentId: {},
      storageAvailable: true,
      corruptedCleared: false,
    };
  }
  const normalizedAccount = accountScopeId.trim();

  let rawText = null;
  try {
    rawText = target.getItem(APPOINTMENT_OPERATION_STORAGE_KEY);
  } catch {
    return {
      operationsByAppointmentId: {},
      storageAvailable: false,
      corruptedCleared: false,
    };
  }

  if (!rawText) {
    return {
      operationsByAppointmentId: {},
      storageAvailable: true,
      corruptedCleared: false,
    };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    clearPendingAppointmentOperations(target);
    return {
      operationsByAppointmentId: {},
      storageAvailable: true,
      corruptedCleared: true,
    };
  }

  if (!Array.isArray(parsed) || parsed.length > MAX_PENDING_APPOINTMENT_OPERATIONS) {
    clearPendingAppointmentOperations(target);
    return {
      operationsByAppointmentId: {},
      storageAvailable: true,
      corruptedCleared: true,
    };
  }

  const byAppointmentId = {};
  for (const item of parsed) {
    const sanitized = pickPermittedAppointmentOperationMetadata(item);
    if (!sanitized || sanitized.accountScopeId !== normalizedAccount) {
      clearPendingAppointmentOperations(target);
      return {
        operationsByAppointmentId: {},
        storageAvailable: true,
        corruptedCleared: true,
      };
    }
    if (Object.hasOwn(byAppointmentId, sanitized.appointmentId)) {
      clearPendingAppointmentOperations(target);
      return {
        operationsByAppointmentId: {},
        storageAvailable: true,
        corruptedCleared: true,
      };
    }
    byAppointmentId[sanitized.appointmentId] = sanitized;
  }

  return {
    operationsByAppointmentId: byAppointmentId,
    storageAvailable: true,
    corruptedCleared: false,
  };
}

/**
 * Persists up to MAX_PENDING_APPOINTMENT_OPERATIONS (20) unresolved entries.
 * Never silently evicts existing unresolved operations when capacity is reached.
 */
export function savePendingAppointmentOperations(
  operationsByAppointmentId,
  accountScopeId,
  storage
) {
  const target = resolveStorage(storage);
  if (!target || typeof target.setItem !== 'function' || typeof target.removeItem !== 'function') {
    return { ok: false, reason: 'STORAGE_UNAVAILABLE' };
  }

  const normalizedAccount =
    typeof accountScopeId === 'string' && accountScopeId.trim()
      ? accountScopeId.trim()
      : null;
  if (!normalizedAccount) {
    return { ok: false, reason: 'UNAUTHENTICATED' };
  }

  const entries = [];
  const source =
    operationsByAppointmentId && typeof operationsByAppointmentId === 'object'
      ? Object.values(operationsByAppointmentId)
      : [];

  for (const raw of source) {
    const sanitized = pickPermittedAppointmentOperationMetadata(raw);
    if (!sanitized) continue;
    if (sanitized.accountScopeId !== normalizedAccount) {
      return { ok: false, reason: 'ACCOUNT_MISMATCH' };
    }
    entries.push(sanitized);
  }

  if (entries.length > MAX_PENDING_APPOINTMENT_OPERATIONS) {
    return { ok: false, reason: 'CAPACITY_EXCEEDED', count: entries.length };
  }

  if (entries.length === 0) {
    try {
      target.removeItem(APPOINTMENT_OPERATION_STORAGE_KEY);
      return { ok: true, count: 0 };
    } catch {
      return { ok: false, reason: 'STORAGE_UNAVAILABLE' };
    }
  }

  try {
    target.setItem(APPOINTMENT_OPERATION_STORAGE_KEY, JSON.stringify(entries));
    return { ok: true, count: entries.length };
  } catch {
    return { ok: false, reason: 'STORAGE_UNAVAILABLE' };
  }
}
