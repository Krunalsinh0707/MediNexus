import { generateIdempotencyKey } from './chatIdempotencyKey.js';
import {
  clearPendingOperationMetadata,
  isOperationMetadataAged,
  loadPendingOperationMetadata,
  savePendingOperationMetadata,
} from './chatOperationStorage.js';
import {
  extractWriteResponseMessages,
  mergeMessagesWithDeduplication,
  normalizeClinicalMessage,
  upsertConversationList,
} from './chatDeduplication.js';
import {
  canCheckOperationStatus,
  canRetryOriginalRequest,
  classifyReconcileOutcome,
  classifyWriteOutcome,
  isOperationBlockingNewSubmission,
  MANUAL_RECONCILE_COOLDOWN_MS,
  MAX_RECONCILIATION_ATTEMPTS,
  OPERATION_STATUS,
  OPERATION_TYPES,
} from './chatOperationModel.js';

function cloneFrozenPayload(payload) {
  return Object.freeze({ ...payload });
}

function normalizeRestoredOperation(stored, now = Date.now()) {
  if (!stored) return null;
  const status =
    stored.status === OPERATION_STATUS.SENDING ||
    stored.status === OPERATION_STATUS.CHECKING_STATUS
      ? OPERATION_STATUS.UNCERTAIN
      : stored.status;
  const isAged = isOperationMetadataAged(stored, now);

  let errorMessage =
    'Your previous request may have been completed before the page refreshed. Check its status before submitting another request.';
  if (status === OPERATION_STATUS.WAITING_COMPLETION) {
    errorMessage =
      'Your previous request was still processing. Check its status to recover the result.';
  } else if (status === OPERATION_STATUS.RECOVERY_UNAVAILABLE) {
    errorMessage =
      'Your previous request may have completed, but its saved confirmation could not yet be recovered. Check its status or reload your consultations before submitting another request.';
  } else if (isAged) {
    errorMessage =
      'This pending request is over 24 hours old and its outcome is still unconfirmed on this device. Check its status before submitting another request.';
  }

  return {
    key: stored.key,
    operationType: stored.operationType,
    conversationId: stored.conversationId ?? null,
    accountScopeId: stored.accountScopeId,
    status,
    originalPayload: null,
    createdAt: stored.createdAt,
    retryAfterSeconds: null,
    nextCheckAt: null,
    reconciliationAttempts: 0,
    autoReconciliationAttempts: 0,
    maxReconciliationAttempts: MAX_RECONCILIATION_ATTEMPTS,
    maxAutoReconciliationAttempts: MAX_RECONCILIATION_ATTEMPTS,
    replayed: null,
    errorCode: null,
    errorMessage,
    outcomeNotice: null,
    noCommittedResultObserved: false,
    hasAttemptedWrite: true,
    canCheckViaGet: true,
    isCommittedOutcomeUnavailable: status === OPERATION_STATUS.RECOVERY_UNAVAILABLE,
    isPreWriteRejection: false,
    isAged,
    restoredFromStorage: true,
    applied: false,
  };
}

/**
 * Creates a shared, framework-agnostic operation store used by both
 * PatientChatPage and ChatbotDrawer.
 */
export function createChatOperationStore({
  service,
  storage,
  cryptoProvider,
  nowFn = () => Date.now(),
} = {}) {
  let state = {
    accountScopeId: null,
    sessionEpoch: 0,
    activeOperation: null,
    conversations: [],
    messagesByConversation: {},
    selectedConversationId: null,
    loadingConversations: false,
    loadingMessages: false,
  };

  let inFlightOperationKey = null;
  let conversationsMutationSeq = 0;
  const conversationMutationSeqById = new Map();
  const deletedConversationIds = new Set();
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

  function persistOperation(op) {
    if (!op) {
      clearPendingOperationMetadata(storage);
      return;
    }
    if (
      op.status === OPERATION_STATUS.SENDING ||
      op.status === OPERATION_STATUS.WAITING_COMPLETION ||
      op.status === OPERATION_STATUS.UNCERTAIN ||
      op.status === OPERATION_STATUS.CHECKING_STATUS ||
      op.status === OPERATION_STATUS.RECOVERY_UNAVAILABLE ||
      (op.status === OPERATION_STATUS.CONTRACT_ERROR &&
        op.errorCode === 'IDEMPOTENCY_KEY_REUSED')
    ) {
      savePendingOperationMetadata(op, storage);
    } else {
      clearPendingOperationMetadata(storage);
    }
  }

  function markConversationMutated(convId) {
    conversationsMutationSeq += 1;
    if (convId !== null && convId !== undefined) {
      conversationMutationSeqById.set(
        convId,
        (conversationMutationSeqById.get(convId) || 0) + 1
      );
    }
  }

  function applyCommittedSnapshot(operation, responsePayload, replayed, outcomeNotice = null) {
    if (!operation || !responsePayload) return null;
    if (appliedOperationKeys.has(operation.key)) {
      return state.selectedConversationId;
    }
    appliedOperationKeys.add(operation.key);

    if (operation.operationType === OPERATION_TYPES.CONVERSATION_CREATE) {
      const conv = responsePayload;
      markConversationMutated(conv.id);
      const incomingMessages = Array.isArray(conv.messages) ? conv.messages : [];
      setState((prev) => {
        const existingMsgs = prev.messagesByConversation[conv.id] || [];
        const mergedMsgs = mergeMessagesWithDeduplication(existingMsgs, incomingMessages, {
          resolvedOperationKey: operation.key,
        });
        return {
          ...prev,
          conversations: upsertConversationList(prev.conversations, conv),
          messagesByConversation: {
            ...prev.messagesByConversation,
            [conv.id]: mergedMsgs,
          },
          selectedConversationId: conv.id,
        };
      });
      return conv.id;
    }

    const convId = responsePayload.conversation_id ?? operation.conversationId;
    markConversationMutated(convId);
    const incomingMessages = extractWriteResponseMessages(responsePayload);

    setState((prev) => {
      const existingMsgs = prev.messagesByConversation[convId] || [];
      const mergedMsgs = mergeMessagesWithDeduplication(existingMsgs, incomingMessages, {
        resolvedOperationKey: operation.key,
      });
      const updatedConversations = prev.conversations.map((c) =>
        c.id === convId
          ? {
              ...c,
              status: responsePayload.status ?? c.status,
              urgency: responsePayload.urgency ?? c.urgency,
              escalation_status: responsePayload.escalation_status ?? c.escalation_status,
            }
          : c
      );
      return {
        ...prev,
        conversations: updatedConversations,
        messagesByConversation: {
          ...prev.messagesByConversation,
          [convId]: mergedMsgs,
        },
        selectedConversationId: prev.selectedConversationId ?? convId,
      };
    });

    if (outcomeNotice) {
      setState((prev) => ({
        ...prev,
        activeOperation:
          prev.activeOperation && prev.activeOperation.key === operation.key
            ? { ...prev.activeOperation, outcomeNotice, replayed }
            : prev.activeOperation,
      }));
    }

    return convId;
  }

  function addOptimisticPatientMessage(conversationId, text, operationKey) {
    if (!text || !text.trim() || !conversationId) return;
    const optimistic = normalizeClinicalMessage({
      id: null,
      conversation_id: conversationId,
      sender_type: 'patient',
      sender_name: 'You',
      body: text,
      created_at: new Date(nowFn()).toISOString(),
      clientOperationKey: operationKey,
      isPending: true,
    });
    setState((prev) => {
      const existing = prev.messagesByConversation[conversationId] || [];
      return {
        ...prev,
        messagesByConversation: {
          ...prev.messagesByConversation,
          [conversationId]: mergeMessagesWithDeduplication(existing, [optimistic]),
        },
      };
    });
  }

  function removeOptimisticMessage(conversationId, operationKey) {
    if (!conversationId || !operationKey) return;
    setState((prev) => {
      const existing = prev.messagesByConversation[conversationId];
      if (!existing) return prev;
      return {
        ...prev,
        messagesByConversation: {
          ...prev.messagesByConversation,
          [conversationId]: existing.filter((m) => m.clientOperationKey !== operationKey),
        },
      };
    });
  }

  function setAccountScope(nextAccountScopeId) {
    const normalized =
      typeof nextAccountScopeId === 'string' && nextAccountScopeId.trim()
        ? nextAccountScopeId.trim()
        : null;

    if (state.accountScopeId === normalized) {
      return;
    }

    const previousAccount = state.accountScopeId;
    inFlightOperationKey = null;
    conversationsMutationSeq = 0;
    conversationMutationSeqById.clear();
    deletedConversationIds.clear();
    appliedOperationKeys.clear();

    if (!normalized) {
      // Clear all in-memory clinical state & messages on logout while retaining
      // strict account-scoped nonclinical metadata so signing back into the same
      // account in this tab can still reconcile an unresolved operation.
      setState((prev) => ({
        accountScopeId: null,
        sessionEpoch: prev.sessionEpoch + 1,
        activeOperation: null,
        conversations: [],
        messagesByConversation: {},
        selectedConversationId: null,
        loadingConversations: false,
        loadingMessages: false,
      }));
      return;
    }

    if (previousAccount && previousAccount !== normalized) {
      clearPendingOperationMetadata(storage);
    }

    const restored = normalizeRestoredOperation(
      loadPendingOperationMetadata(normalized, storage),
      nowFn()
    );

    setState((prev) => ({
      accountScopeId: normalized,
      sessionEpoch: prev.sessionEpoch + 1,
      activeOperation: restored,
      conversations: [],
      messagesByConversation: {},
      selectedConversationId: restored?.conversationId ?? null,
      loadingConversations: false,
      loadingMessages: false,
    }));
  }

  async function executeWriteOperation(operation) {
    if (inFlightOperationKey) {
      return { blocked: true, reason: 'IN_FLIGHT' };
    }
    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    if (!accountAtStart || operation.accountScopeId !== accountAtStart) {
      return { blocked: true, reason: 'ACCOUNT_MISMATCH' };
    }

    const isRetryAttempt = Boolean(operation.hasAttemptedWrite);
    inFlightOperationKey = operation.key;
    const sendingOp = {
      ...operation,
      status: OPERATION_STATUS.SENDING,
      hasAttemptedWrite: true,
      errorCode: null,
      errorMessage: null,
      outcomeNotice: null,
    };
    persistOperation(sendingOp);
    setState((prev) => ({
      ...prev,
      activeOperation: sendingOp,
    }));

    try {
      const result =
        sendingOp.operationType === OPERATION_TYPES.CONVERSATION_CREATE
          ? await service.createConversation(sendingOp.originalPayload, {
              idempotencyKey: sendingOp.key,
              requireIdempotencyKey: true,
              includeMeta: true,
            })
          : await service.sendMessage(
              sendingOp.conversationId,
              sendingOp.originalPayload.message,
              {
                idempotencyKey: sendingOp.key,
                requireIdempotencyKey: true,
                includeMeta: true,
              }
            );

      // Ignore stale responses if account/session changed or operation already reconciled
      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        appliedOperationKeys.has(operation.key)
      ) {
        return { stale: true };
      }

      const classified = classifyWriteOutcome({
        data: result.data,
        headers: result.headers,
        isRetryAttempt,
      });

      const resolvedOp = {
        ...sendingOp,
        status: classified.status,
        replayed: classified.replayed,
        errorCode: classified.errorCode,
        errorMessage: classified.errorMessage,
        outcomeNotice: classified.outcomeNotice,
        isPreWriteRejection: false,
        isCommittedOutcomeUnavailable: false,
        applied: true,
      };

      applyCommittedSnapshot(resolvedOp, result.data, classified.replayed);
      persistOperation(resolvedOp);
      setState((prev) => ({
        ...prev,
        activeOperation:
          prev.activeOperation && prev.activeOperation.key === resolvedOp.key
            ? resolvedOp
            : prev.activeOperation,
      }));
      return { operation: resolvedOp, data: result.data };
    } catch (error) {
      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        appliedOperationKeys.has(operation.key)
      ) {
        return { stale: true };
      }

      const classified = classifyWriteOutcome({ error, isRetryAttempt });
      const nextCheckAt = classified.retryAfterSeconds
        ? nowFn() + classified.retryAfterSeconds * 1000
        : null;

      if (
        classified.status === OPERATION_STATUS.AUTH_ERROR ||
        (classified.status === OPERATION_STATUS.CONTRACT_ERROR &&
          classified.isPreWriteRejection)
      ) {
        removeOptimisticMessage(sendingOp.conversationId, sendingOp.key);
      }

      const nextOp = {
        ...sendingOp,
        status: classified.status,
        errorCode: classified.errorCode,
        errorMessage: classified.errorMessage,
        retryAfterSeconds: classified.retryAfterSeconds ?? null,
        nextCheckAt,
        canCheckViaGet: classified.canCheckViaGet ?? true,
        isPreWriteRejection: Boolean(classified.isPreWriteRejection),
        isCommittedOutcomeUnavailable: Boolean(classified.isCommittedOutcomeUnavailable),
      };
      persistOperation(nextOp);
      setState((prev) => ({
        ...prev,
        activeOperation: nextOp,
      }));
      return { operation: nextOp, error };
    } finally {
      if (inFlightOperationKey === operation.key) {
        inFlightOperationKey = null;
      }
    }
  }

  async function startNewConversation({ title, initialMessage } = {}) {
    if (!state.accountScopeId) {
      return { blocked: true, reason: 'UNAUTHENTICATED' };
    }
    if (inFlightOperationKey || isOperationBlockingNewSubmission(state.activeOperation)) {
      return { blocked: true, reason: 'OPERATION_PENDING' };
    }

    const payload = {
      title: title || 'Clinical Consultation',
      ...(initialMessage && initialMessage.trim()
        ? { initial_message: initialMessage.trim() }
        : {}),
    };

    const operation = {
      key: generateIdempotencyKey(cryptoProvider),
      operationType: OPERATION_TYPES.CONVERSATION_CREATE,
      conversationId: null,
      accountScopeId: state.accountScopeId,
      status: OPERATION_STATUS.SENDING,
      originalPayload: cloneFrozenPayload(payload),
      createdAt: nowFn(),
      retryAfterSeconds: null,
      nextCheckAt: null,
      reconciliationAttempts: 0,
      autoReconciliationAttempts: 0,
      maxReconciliationAttempts: MAX_RECONCILIATION_ATTEMPTS,
      maxAutoReconciliationAttempts: MAX_RECONCILIATION_ATTEMPTS,
      replayed: null,
      errorCode: null,
      errorMessage: null,
      outcomeNotice: null,
      noCommittedResultObserved: false,
      hasAttemptedWrite: false,
      canCheckViaGet: true,
      isCommittedOutcomeUnavailable: false,
      isPreWriteRejection: false,
      isAged: false,
      restoredFromStorage: false,
      applied: false,
    };

    return executeWriteOperation(operation);
  }

  async function sendPatientMessage(conversationId, messageText) {
    const trimmed = typeof messageText === 'string' ? messageText.trim() : '';
    if (!trimmed) {
      return { blocked: true, reason: 'EMPTY_MESSAGE' };
    }
    if (!state.accountScopeId) {
      return { blocked: true, reason: 'UNAUTHENTICATED' };
    }
    if (inFlightOperationKey || isOperationBlockingNewSubmission(state.activeOperation)) {
      return { blocked: true, reason: 'OPERATION_PENDING' };
    }

    if (!conversationId) {
      const title = trimmed.length > 35 ? `${trimmed.substring(0, 35)}...` : trimmed;
      return startNewConversation({ title, initialMessage: trimmed });
    }

    const key = generateIdempotencyKey(cryptoProvider);
    addOptimisticPatientMessage(conversationId, trimmed, key);

    const operation = {
      key,
      operationType: OPERATION_TYPES.PATIENT_MESSAGE,
      conversationId,
      accountScopeId: state.accountScopeId,
      status: OPERATION_STATUS.SENDING,
      originalPayload: cloneFrozenPayload({ message: trimmed }),
      createdAt: nowFn(),
      retryAfterSeconds: null,
      nextCheckAt: null,
      reconciliationAttempts: 0,
      autoReconciliationAttempts: 0,
      maxReconciliationAttempts: MAX_RECONCILIATION_ATTEMPTS,
      maxAutoReconciliationAttempts: MAX_RECONCILIATION_ATTEMPTS,
      replayed: null,
      errorCode: null,
      errorMessage: null,
      outcomeNotice: null,
      noCommittedResultObserved: false,
      hasAttemptedWrite: false,
      canCheckViaGet: true,
      isCommittedOutcomeUnavailable: false,
      isPreWriteRejection: false,
      isAged: false,
      restoredFromStorage: false,
      applied: false,
    };

    return executeWriteOperation(operation);
  }

  async function retryOriginalRequest({ conversationId = null } = {}) {
    const op = state.activeOperation;
    if (!op) {
      return { blocked: true, reason: 'NO_OPERATION' };
    }
    const targetConvId =
      op.operationType === OPERATION_TYPES.CONVERSATION_CREATE
        ? null
        : conversationId ?? op.conversationId;

    if (
      inFlightOperationKey ||
      !canRetryOriginalRequest(op, {
        accountScopeId: state.accountScopeId,
        operationType: op.operationType,
        conversationId: targetConvId,
        now: nowFn(),
      })
    ) {
      return { blocked: true, reason: 'RETRY_NOT_ALLOWED' };
    }

    return executeWriteOperation(op);
  }

  async function checkOperationStatus(options = {}) {
    const automatic = Boolean(options && typeof options === 'object' && options.automatic === true);
    const op = state.activeOperation;
    if (
      inFlightOperationKey ||
      !canCheckOperationStatus(op, {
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
    inFlightOperationKey = op.key;

    const checkingOp = {
      ...op,
      status: OPERATION_STATUS.CHECKING_STATUS,
      reconciliationAttempts: (op.reconciliationAttempts || 0) + 1,
      autoReconciliationAttempts: automatic
        ? (op.autoReconciliationAttempts || 0) + 1
        : op.autoReconciliationAttempts || 0,
    };
    persistOperation(checkingOp);
    setState((prev) => ({
      ...prev,
      activeOperation: checkingOp,
    }));

    try {
      const result = await service.reconcileOperation(checkingOp.operationType, checkingOp.key);

      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        state.activeOperation?.key !== keyAtStart ||
        appliedOperationKeys.has(keyAtStart)
      ) {
        return { stale: true };
      }

      const classified = classifyReconcileOutcome({ result });

      if (
        (classified.status === OPERATION_STATUS.COMMITTED ||
          classified.status === OPERATION_STATUS.REJECTED) &&
        classified.responsePayload
      ) {
        const resolvedOp = {
          ...checkingOp,
          status: classified.status,
          errorCode: classified.errorCode,
          errorMessage: classified.errorMessage,
          outcomeNotice: classified.outcomeNotice,
          retryAfterSeconds: null,
          nextCheckAt: null,
          isCommittedOutcomeUnavailable: false,
          applied: true,
        };
        applyCommittedSnapshot(
          resolvedOp,
          classified.responsePayload,
          true,
          classified.outcomeNotice
        );
        persistOperation(resolvedOp);
        setState((prev) => ({
          ...prev,
          activeOperation: resolvedOp,
        }));
        return { operation: resolvedOp, data: classified.responsePayload };
      }

      const nextCheckAt = classified.retryAfterSeconds
        ? nowFn() + classified.retryAfterSeconds * 1000
        : classified.status === OPERATION_STATUS.RECOVERY_UNAVAILABLE &&
          classified.canCheckViaGet !== false
        ? nowFn() + MANUAL_RECONCILE_COOLDOWN_MS
        : null;

      const updatedOp = {
        ...checkingOp,
        status: classified.status,
        errorCode: classified.errorCode,
        errorMessage: classified.errorMessage,
        retryAfterSeconds: classified.retryAfterSeconds ?? null,
        nextCheckAt,
        canCheckViaGet: classified.canCheckViaGet ?? checkingOp.canCheckViaGet,
        isCommittedOutcomeUnavailable: Boolean(classified.isCommittedOutcomeUnavailable),
      };
      persistOperation(updatedOp);
      setState((prev) => ({
        ...prev,
        activeOperation: updatedOp,
      }));
      return { operation: updatedOp };
    } catch (error) {
      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        state.activeOperation?.key !== keyAtStart ||
        appliedOperationKeys.has(keyAtStart)
      ) {
        return { stale: true };
      }

      const classified = classifyReconcileOutcome({ error });
      if (classified.status === OPERATION_STATUS.AUTH_ERROR) {
        removeOptimisticMessage(checkingOp.conversationId, checkingOp.key);
      }

      const canCheckNext =
        classified.status === OPERATION_STATUS.UNCERTAIN ||
        (classified.status === OPERATION_STATUS.RECOVERY_UNAVAILABLE &&
          classified.canCheckViaGet !== false);

      const updatedOp = {
        ...checkingOp,
        status: classified.status,
        errorCode: classified.errorCode,
        errorMessage: classified.errorMessage,
        noCommittedResultObserved: Boolean(classified.noCommittedResultObserved),
        retryAfterSeconds: null,
        nextCheckAt: canCheckNext ? nowFn() + MANUAL_RECONCILE_COOLDOWN_MS : null,
        canCheckViaGet: classified.canCheckViaGet ?? checkingOp.canCheckViaGet,
        isCommittedOutcomeUnavailable: Boolean(classified.isCommittedOutcomeUnavailable),
        isPreWriteRejection: Boolean(classified.isPreWriteRejection),
      };
      persistOperation(updatedOp);
      setState((prev) => ({
        ...prev,
        activeOperation: updatedOp,
      }));
      return { operation: updatedOp, error };
    } finally {
      if (inFlightOperationKey === keyAtStart) {
        inFlightOperationKey = null;
      }
    }
  }

  function dismissOperationNotice({ force = false } = {}) {
    const op = state.activeOperation;
    if (!op) return;
    if (
      !force &&
      (op.status === OPERATION_STATUS.SENDING ||
        op.status === OPERATION_STATUS.CHECKING_STATUS ||
        op.status === OPERATION_STATUS.WAITING_COMPLETION)
    ) {
      return;
    }
    if (
      !force &&
      op.status === OPERATION_STATUS.UNCERTAIN &&
      !op.noCommittedResultObserved
    ) {
      return;
    }
    if (op.conversationId) {
      removeOptimisticMessage(op.conversationId, op.key);
    }
    clearPendingOperationMetadata(storage);
    setState((prev) => ({
      ...prev,
      activeOperation: null,
    }));
  }

  function selectConversation(conversationId) {
    setState((prev) => ({
      ...prev,
      selectedConversationId: conversationId ?? null,
    }));
  }

  async function loadConversations() {
    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const mutationSeqAtStart = conversationsMutationSeq;
    if (!accountAtStart) return [];

    setState((prev) => ({ ...prev, loadingConversations: true }));
    try {
      const list = await service.getMyConversations();
      if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
        return [];
      }
      const rawList = Array.isArray(list) ? list : [];
      const nextList = rawList.filter((c) => c && !deletedConversationIds.has(c.id));
      setState((prev) => {
        let mergedConversations = nextList;
        if (conversationsMutationSeq !== mutationSeqAtStart) {
          // A commit, reconciliation, or hide occurred while getMyConversations was in flight;
          // preserve newer local conversations/fields without letting stale history drop them.
          mergedConversations = [...nextList];
          for (const localConv of prev.conversations) {
            if (!localConv || deletedConversationIds.has(localConv.id)) continue;
            mergedConversations = upsertConversationList(mergedConversations, localConv);
          }
        }
        return {
          ...prev,
          conversations: mergedConversations,
          selectedConversationId:
            prev.selectedConversationId &&
            mergedConversations.some((c) => c.id === prev.selectedConversationId)
              ? prev.selectedConversationId
              : prev.selectedConversationId,
          loadingConversations: false,
        };
      });
      return nextList;
    } catch (error) {
      if (state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        setState((prev) => ({ ...prev, loadingConversations: false }));
      }
      throw error;
    }
  }

  async function loadConversationMessages(conversationId, { silent = false } = {}) {
    if (!conversationId) return null;
    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const convMutationSeqAtStart = conversationMutationSeqById.get(conversationId) || 0;
    if (!accountAtStart) return null;

    if (!silent) {
      setState((prev) => ({ ...prev, loadingMessages: true }));
    }
    try {
      const conv = await service.getConversation(conversationId);
      if (
        state.sessionEpoch !== epochAtStart ||
        state.accountScopeId !== accountAtStart ||
        deletedConversationIds.has(conversationId)
      ) {
        return null;
      }
      const incoming = Array.isArray(conv?.messages) ? conv.messages : [];
      const hasNewerCommit =
        (conversationMutationSeqById.get(conversationId) || 0) !== convMutationSeqAtStart;
      setState((prev) => {
        const existing = prev.messagesByConversation[conversationId] || [];
        return {
          ...prev,
          conversations: hasNewerCommit
            ? prev.conversations
            : upsertConversationList(prev.conversations, conv),
          messagesByConversation: {
            ...prev.messagesByConversation,
            [conversationId]: mergeMessagesWithDeduplication(existing, incoming),
          },
          loadingMessages: silent ? prev.loadingMessages : false,
        };
      });
      return conv;
    } catch (error) {
      if (!silent && state.sessionEpoch === epochAtStart && state.accountScopeId === accountAtStart) {
        setState((prev) => ({ ...prev, loadingMessages: false }));
      }
      throw error;
    }
  }

  async function deleteConversation(conversationId) {
    const epochAtStart = state.sessionEpoch;
    const accountAtStart = state.accountScopeId;
    const res = await service.deleteConversation(conversationId);
    if (state.sessionEpoch !== epochAtStart || state.accountScopeId !== accountAtStart) {
      return res;
    }
    deletedConversationIds.add(conversationId);
    markConversationMutated(conversationId);
    setState((prev) => {
      const nextMessages = { ...prev.messagesByConversation };
      delete nextMessages[conversationId];
      return {
        ...prev,
        conversations: prev.conversations.filter((c) => c.id !== conversationId),
        messagesByConversation: nextMessages,
        selectedConversationId:
          prev.selectedConversationId === conversationId ? null : prev.selectedConversationId,
      };
    });
    return res;
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setAccountScope,
    selectConversation,
    loadConversations,
    loadConversationMessages,
    deleteConversation,
    startNewConversation,
    sendPatientMessage,
    retryOriginalRequest,
    checkOperationStatus,
    dismissOperationNotice,
  };
}
