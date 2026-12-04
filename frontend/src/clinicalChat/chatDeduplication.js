/**
 * Normalizes a backend or optimistic message into a consistent shape
 * usable by both PatientChatPage and ChatbotDrawer.
 */
export function normalizeClinicalMessage(raw, defaults = {}) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const id = Number.isInteger(raw.id) && raw.id > 0 ? raw.id : null;
  const senderType =
    raw.sender_type ||
    (raw.sender === 'user' ? 'patient' : raw.sender === 'assistant' ? 'assistant' : null) ||
    defaults.sender_type ||
    'assistant';
  const body = typeof raw.body === 'string' ? raw.body : typeof raw.text === 'string' ? raw.text : '';
  const createdAt = raw.created_at ?? defaults.created_at ?? null;
  const senderName =
    raw.sender_name ||
    (senderType === 'patient'
      ? 'You'
      : senderType === 'doctor'
      ? 'Attending Clinician'
      : 'HealthBot AI Assistant');

  return {
    id,
    conversation_id: raw.conversation_id ?? defaults.conversation_id ?? null,
    sender_type: senderType,
    sender_user_id: raw.sender_user_id ?? defaults.sender_user_id ?? null,
    sender_name: senderName,
    body,
    created_at: createdAt,
    clientOperationKey: raw.clientOperationKey ?? defaults.clientOperationKey ?? null,
    isPending: Boolean(raw.isPending ?? defaults.isPending ?? false),
    clarification_options: raw.clarification_options ?? defaults.clarification_options ?? null,
    workflow_state: raw.workflow_state ?? defaults.workflow_state ?? null,
    action_result: raw.action_result ?? defaults.action_result ?? null,
  };
}

function messageSortTimestamp(msg) {
  if (!msg.created_at) return Number.MAX_SAFE_INTEGER;
  const parsed = Date.parse(msg.created_at);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

/**
 * Merges incoming committed backend messages into existing messages while:
 * - Deduplicating committed messages strictly by backend `id`
 * - Preserving distinct legitimate messages even when their body text is identical
 * - Reconciling an optimistic pending message with its committed message
 *   once the corresponding operation finishes
 */
export function mergeMessagesWithDeduplication(
  existingMessages = [],
  incomingMessages = [],
  { resolvedOperationKey = null } = {}
) {
  const byId = new Map();
  const pending = [];
  const pendingSeenKeys = new Set();

  const addExisting = (raw) => {
    const msg = normalizeClinicalMessage(raw);
    if (!msg) return;
    if (msg.id !== null) {
      byId.set(msg.id, msg);
      return;
    }
    if (
      resolvedOperationKey &&
      msg.clientOperationKey &&
      msg.clientOperationKey === resolvedOperationKey
    ) {
      return;
    }
    if (msg.clientOperationKey) {
      if (pendingSeenKeys.has(msg.clientOperationKey)) return;
      pendingSeenKeys.add(msg.clientOperationKey);
    }
    pending.push(msg);
  };

  for (const item of existingMessages) {
    addExisting(item);
  }

  for (const raw of incomingMessages) {
    const msg = normalizeClinicalMessage(raw);
    if (!msg) continue;
    if (msg.id !== null) {
      const prior = byId.get(msg.id);
      byId.set(msg.id, {
        ...(prior || {}),
        ...msg,
        clarification_options: msg.clarification_options ?? prior?.clarification_options ?? null,
        workflow_state: msg.workflow_state ?? prior?.workflow_state ?? null,
        action_result: msg.action_result ?? prior?.action_result ?? null,
        isPending: false,
      });
    } else if (msg.clientOperationKey && !pendingSeenKeys.has(msg.clientOperationKey)) {
      pendingSeenKeys.add(msg.clientOperationKey);
      pending.push(msg);
    }
  }

  const committed = Array.from(byId.values()).sort((a, b) => {
    const tA = messageSortTimestamp(a);
    const tB = messageSortTimestamp(b);
    if (tA !== tB) return tA - tB;
    return (a.id || 0) - (b.id || 0);
  });

  return [...committed, ...pending];
}

/**
 * Extracts normalized committed messages from a PatientMessageWriteResponse.
 */
export function extractWriteResponseMessages(response) {
  if (!response || typeof response !== 'object') {
    return [];
  }
  const conversationId = response.conversation_id ?? null;
  const extracted = [];
  if (response.patient_message) {
    extracted.push(
      normalizeClinicalMessage(response.patient_message, {
        conversation_id: conversationId,
        sender_type: 'patient',
        sender_name: 'You',
        isPending: false,
      })
    );
  }
  if (response.assistant_message) {
    extracted.push(
      normalizeClinicalMessage(response.assistant_message, {
        conversation_id: conversationId,
        sender_type: 'assistant',
        sender_name: 'HealthBot AI Assistant',
        clarification_options: response.clarification_options ?? null,
        workflow_state: response.workflow_state ?? null,
        action_result: response.action_result ?? null,
        isPending: false,
      })
    );
  }
  return extracted.filter(Boolean);
}

/**
 * Upserts a conversation into the list strictly by conversation `id`,
 * preventing duplicate conversation entries on replay or reconciliation.
 */
export function upsertConversationList(existingList = [], incomingConversation) {
  if (!incomingConversation || !Number.isInteger(incomingConversation.id)) {
    return Array.isArray(existingList) ? existingList : [];
  }
  const list = Array.isArray(existingList) ? [...existingList] : [];
  const idx = list.findIndex((c) => c.id === incomingConversation.id);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...incomingConversation };
  } else {
    list.unshift(incomingConversation);
  }
  return list;
}
