import { isValidUuidV4 } from './chatIdempotencyKey.js';

export const CHAT_OPERATION_STORAGE_KEY = 'medinexus.clinical_chat.pending_operation.v1';
export const PERMITTED_STORAGE_FIELDS = Object.freeze([
  'key',
  'operationType',
  'conversationId',
  'accountScopeId',
  'status',
  'createdAt',
]);

const VALID_OPERATION_TYPES = new Set(['conversation_create', 'patient_message']);
const PERSISTABLE_STATUSES = new Set([
  'sending',
  'waiting_completion',
  'uncertain',
  'checking_status',
  'recovery_unavailable',
  'contract_error',
]);
export const UNRESOLVED_AGE_WARNING_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_MAX_AGE_MS = UNRESOLVED_AGE_WARNING_MS;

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

function isValidConversationId(operationType, conversationId) {
  if (operationType === 'conversation_create') {
    return conversationId === null || conversationId === undefined;
  }
  return Number.isInteger(conversationId) && conversationId > 0;
}

/**
 * Extracts only the approved nonclinical metadata fields for browser sessionStorage.
 * Never stores clinical message text, payloads, responses, tokens, or secrets.
 */
export function pickPermittedOperationMetadata(operation) {
  if (!operation || typeof operation !== 'object') {
    return null;
  }
  if (!isValidUuidV4(operation.key)) {
    return null;
  }
  if (!VALID_OPERATION_TYPES.has(operation.operationType)) {
    return null;
  }
  const accountScopeId =
    typeof operation.accountScopeId === 'string' && operation.accountScopeId.trim()
      ? operation.accountScopeId.trim()
      : null;
  if (!accountScopeId) {
    return null;
  }
  const conversationId =
    operation.operationType === 'conversation_create'
      ? null
      : operation.conversationId;
  if (!isValidConversationId(operation.operationType, conversationId)) {
    return null;
  }
  const status = PERSISTABLE_STATUSES.has(operation.status)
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
    conversationId,
    accountScopeId,
    status,
    createdAt,
  };
}

export function savePendingOperationMetadata(operation, storage) {
  const target = resolveStorage(storage);
  if (!target || typeof target.setItem !== 'function') {
    return false;
  }
  const sanitized = pickPermittedOperationMetadata(operation);
  if (!sanitized) {
    clearPendingOperationMetadata(target);
    return false;
  }
  try {
    target.setItem(CHAT_OPERATION_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

export function clearPendingOperationMetadata(storage) {
  const target = resolveStorage(storage);
  if (!target || typeof target.removeItem !== 'function') {
    return;
  }
  try {
    target.removeItem(CHAT_OPERATION_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability errors
  }
}

/**
 * Returns true if unresolved operation metadata exceeds the advisory age window
 * (24 hours by default). Aged metadata is retained rather than deleted because
 * the backend does not auto-expire committed operation identities.
 */
export function isOperationMetadataAged(
  metadata,
  now = Date.now(),
  maxAgeMs = UNRESOLVED_AGE_WARNING_MS
) {
  if (!metadata || typeof metadata !== 'object') return false;
  const createdAt = Number(metadata.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0) return false;
  return now - createdAt > maxAgeMs;
}

/**
 * Restores and validates nonclinical operation metadata for the active account.
 * Clears malformed or cross-account records automatically, while preserving
 * unresolved metadata older than 24 hours so recovery remains possible and
 * unsafe replacement requests are not silently authorized.
 */
export function loadPendingOperationMetadata(accountScopeId, storage) {
  const target = resolveStorage(storage);
  if (!target || typeof target.getItem !== 'function') {
    return null;
  }
  if (typeof accountScopeId !== 'string' || !accountScopeId.trim()) {
    return null;
  }

  let rawText = null;
  try {
    rawText = target.getItem(CHAT_OPERATION_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!rawText) {
    return null;
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    clearPendingOperationMetadata(target);
    return null;
  }

  const sanitized = pickPermittedOperationMetadata(parsed);
  if (!sanitized) {
    clearPendingOperationMetadata(target);
    return null;
  }

  if (sanitized.accountScopeId !== accountScopeId.trim()) {
    clearPendingOperationMetadata(target);
    return null;
  }

  return sanitized;
}
