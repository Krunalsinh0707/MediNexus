import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  generateIdempotencyKey,
  isValidUuidV4,
} from './chatIdempotencyKey.js';
import {
  CHAT_OPERATION_STORAGE_KEY,
  PERMITTED_STORAGE_FIELDS,
  UNRESOLVED_AGE_WARNING_MS,
  clearPendingOperationMetadata,
  isOperationMetadataAged,
  loadPendingOperationMetadata,
  pickPermittedOperationMetadata,
  savePendingOperationMetadata,
} from './chatOperationStorage.js';
import {
  mergeMessagesWithDeduplication,
  upsertConversationList,
} from './chatDeduplication.js';
import {
  canCheckOperationStatus,
  canRetryOriginalRequest,
  classifyReconcileOutcome,
  classifyWriteOutcome,
  isOperationBlockingNewSubmission,
  MAX_AUTO_RECONCILIATION_ATTEMPTS,
  OPERATION_STATUS,
  OPERATION_TYPES,
  parseChatApiError,
  parseReplayedHeader,
  parseRetryAfterSeconds,
  UNCERTAIN_OUTCOME_MESSAGE,
} from './chatOperationModel.js';
import { createChatOperationStore } from './chatOperationStore.js';
import { createClinicalChatService } from '../services/clinicalChatService.js';

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => {
      data.set(k, String(v));
    },
    removeItem: (k) => {
      data.delete(k);
    },
    dump: () => Object.fromEntries(data.entries()),
  };
}

function createDeterministicCrypto(sequence) {
  let idx = 0;
  return {
    randomUUID: () => {
      const next = sequence[idx];
      idx += 1;
      if (!next) throw new Error('Test crypto sequence exhausted');
      return next;
    },
  };
}

const UUID_1 = '9fcb2a8e-6b87-4f54-a76f-c7d1eb5bd141';
const UUID_2 = '03ecfda8-46c5-4891-8d33-75a22309297f';

function sampleMessageWriteResponse({
  conversationId = 41,
  patientMsgId = 51,
  assistantMsgId = 52,
  patientBody = 'Book cardiology tomorrow at 10:00 AM',
  assistantBody = 'Appointment confirmed for tomorrow at 10:00 AM.',
  actionResult = { success: true, appointment_id: 901 },
} = {}) {
  return {
    conversation_id: conversationId,
    status: 'OPEN',
    urgency: 'NORMAL',
    escalation_status: 'NONE',
    patient_message: {
      id: patientMsgId,
      body: patientBody,
      created_at: '2026-12-03T10:00:00Z',
    },
    assistant_message: {
      id: assistantMsgId,
      body: assistantBody,
      created_at: '2026-12-03T10:00:01Z',
    },
    intent: 'BOOK_APPOINTMENT',
    workflow_state: null,
    clarification_options: null,
    action_result: actionResult,
  };
}

// ── 1. Operation identity & key generation ────────────────────────────────────

test('generates canonical lowercase UUIDv4 via randomUUID and getRandomValues fallback without Math.random', () => {
  const keyFromRandomUuid = generateIdempotencyKey({
    randomUUID: () => UUID_1.toUpperCase(),
  });
  assert.equal(keyFromRandomUuid, UUID_1);
  assert.equal(isValidUuidV4(keyFromRandomUuid), true);

  const keyFromGetRandomValues = generateIdempotencyKey({
    getRandomValues: (arr) => {
      for (let i = 0; i < arr.length; i += 1) {
        arr[i] = (i * 17 + 5) & 0xff;
      }
      return arr;
    },
  });
  assert.equal(isValidUuidV4(keyFromGetRandomValues), true);

  assert.throws(() => generateIdempotencyKey({}), /unavailable/i);
  assert.equal(isValidUuidV4('not-a-uuid'), false);
  assert.equal(isValidUuidV4(UUID_1.toUpperCase()), false);
});

test('new logical operation gets a new key, while retry preserves exact key and original payload despite composer edits', async () => {
  const storage = createMemoryStorage();
  const sentRequests = [];
  let attempt = 0;

  const mockHttp = {
    post: async (url, body, config) => {
      attempt += 1;
      sentRequests.push({ url, body, headers: config?.headers });
      if (attempt === 1) {
        const timeoutErr = new Error('timeout of 5000ms exceeded');
        timeoutErr.code = 'ECONNABORTED';
        throw timeoutErr;
      }
      return {
        status: 200,
        headers: { 'idempotency-replayed': attempt > 2 ? 'true' : 'false' },
        data: sampleMessageWriteResponse({
          patientBody: body.message,
        }),
      };
    },
    get: async () => ({ status: 200, data: {}, headers: {} }),
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_1, UUID_2]),
    nowFn: () => 1_700_000_000_000,
  });
  store.setAccountScope('7');

  // Simulated composer text initially "Book cardiology"
  let composerDraft = 'Book cardiology';
  const firstOutcome = await store.sendPatientMessage(41, composerDraft);
  assert.equal(firstOutcome.operation.status, OPERATION_STATUS.UNCERTAIN);
  assert.equal(firstOutcome.operation.key, UUID_1);

  // User edits composer text after failure — retry MUST still use original payload & UUID_1
  composerDraft = 'Completely edited different text';
  assert.notEqual(composerDraft, firstOutcome.operation.originalPayload.message);

  const retryOutcome = await store.retryOriginalRequest({ conversationId: 41 });
  assert.equal(retryOutcome.operation.status, OPERATION_STATUS.COMMITTED);
  assert.equal(retryOutcome.operation.key, UUID_1);
  assert.equal(sentRequests.length, 2);
  assert.equal(sentRequests[0].headers['Idempotency-Key'], UUID_1);
  assert.equal(sentRequests[1].headers['Idempotency-Key'], UUID_1);
  assert.equal(sentRequests[1].body.message, 'Book cardiology');

  // Next genuinely new logical operation gets UUID_2
  const secondOp = await store.sendPatientMessage(41, composerDraft);
  assert.equal(secondOp.operation.key, UUID_2);
  assert.equal(sentRequests[2].headers['Idempotency-Key'], UUID_2);
  assert.equal(sentRequests[2].body.message, composerDraft);
});

// ── 2. Duplicate prevention, shared page/drawer state, StrictMode & remount ──

test('repeated clicks, simultaneous page/drawer calls, remounts, and StrictMode re-sync do not duplicate submissions', async () => {
  const storage = createMemoryStorage();
  let resolvePost;
  let postCount = 0;

  const mockHttp = {
    post: (url, body) => {
      postCount += 1;
      return new Promise((resolve) => {
        resolvePost = () =>
          resolve({
            status: 200,
            headers: { 'idempotency-replayed': 'false' },
            data: {
              id: 88,
              title: body.title,
              status: 'OPEN',
              urgency: 'NORMAL',
              escalation_status: 'NONE',
              created_at: '2026-12-03T10:00:00Z',
              updated_at: '2026-12-03T10:00:00Z',
              resolved_at: null,
              messages: [
                {
                  id: 101,
                  conversation_id: 88,
                  sender_type: 'patient',
                  body: body.initial_message,
                  created_at: '2026-12-03T10:00:00Z',
                },
                {
                  id: 102,
                  conversation_id: 88,
                  sender_type: 'assistant',
                  body: 'Welcome',
                  created_at: '2026-12-03T10:00:01Z',
                },
              ],
            },
          });
      });
    },
    get: async () => ({ status: 200, data: [], headers: {} }),
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_1, UUID_2]),
    nowFn: () => 1_700_000_000_000,
  });

  // StrictMode repeated effect invocation with same account scope
  store.setAccountScope('7');
  store.setAccountScope('7');

  // Simulate PatientChatPage and ChatbotDrawer subscribing to the same store
  const pageObserved = [];
  const drawerObserved = [];
  const unsubPage = store.subscribe((s) => pageObserved.push(s.activeOperation?.status));
  const unsubDrawer = store.subscribe((s) => drawerObserved.push(s.activeOperation?.status));

  // First click from Page, simultaneous second click from Drawer
  const p1 = store.sendPatientMessage(null, 'Need appointment');
  const p2 = store.sendPatientMessage(null, 'Need appointment');
  const p3 = store.startNewConversation({ title: 'Duplicate click' });

  const [r2, r3] = await Promise.all([p2, p3]);
  assert.equal(r2.blocked, true);
  assert.equal(r3.blocked, true);
  assert.equal(postCount, 1);

  // Drawer unmounts & remounts while request is still in flight — key must not change
  unsubDrawer();
  const drawerReattached = store.getState();
  assert.equal(drawerReattached.activeOperation.key, UUID_1);
  assert.equal(drawerReattached.activeOperation.status, OPERATION_STATUS.SENDING);

  resolvePost();
  const r1 = await p1;
  assert.equal(r1.operation.status, OPERATION_STATUS.COMMITTED);
  assert.equal(postCount, 1);
  assert.equal(store.getState().conversations.length, 1);
  assert.equal(store.getState().selectedConversationId, 88);
  assert.ok(pageObserved.includes(OPERATION_STATUS.SENDING));
  assert.ok(drawerObserved.includes(OPERATION_STATUS.SENDING));
  unsubPage();
});

// ── 3. API integration, headers, error envelopes, no unkeyed fallback ─────────

test('clinicalChatService sends Idempotency-Key, calls reconciliation path, parses headers/errors, and refuses unkeyed fallback', async () => {
  const calls = [];
  const mockHttp = {
    post: async (url, body, config) => {
      calls.push({ method: 'POST', url, body, config });
      return {
        status: 200,
        headers: { 'Idempotency-Replayed': 'true' },
        data: { id: 12 },
      };
    },
    get: async (url) => {
      calls.push({ method: 'GET', url });
      return {
        status: 202,
        headers: { 'Retry-After': '4' },
        data: '',
      };
    },
  };

  const svc = createClinicalChatService(mockHttp);

  const createRes = await svc.createConversation(
    { title: 'Checkup' },
    { idempotencyKey: UUID_1, includeMeta: true }
  );
  assert.equal(createRes.replayed, true);
  assert.equal(calls[0].url, '/clinical-chat/conversations');
  assert.equal(calls[0].config.headers['Idempotency-Key'], UUID_1);

  const msgRes = await svc.sendMessage(12, 'Hello', {
    idempotencyKey: UUID_2,
    includeMeta: true,
  });
  assert.equal(msgRes.replayed, true);
  assert.equal(calls[1].url, '/clinical-chat/conversations/12/messages');
  assert.equal(calls[1].config.headers['Idempotency-Key'], UUID_2);

  const recRes = await svc.reconcileOperation('patient_message', UUID_2);
  assert.equal(recRes.status, 202);
  assert.equal(recRes.retryAfterSeconds, 4);
  assert.equal(calls[2].url, `/clinical-chat/operations/patient_message/${UUID_2}`);

  // Invalid key or operation type fails locally without calling HTTP (no unkeyed fallback)
  const callCountBeforeInvalid = calls.length;
  await assert.rejects(
    () => svc.sendMessage(12, 'Hi', { idempotencyKey: 'bad-key' }),
    (err) => err.code === 'INVALID_IDEMPOTENCY_KEY' && err.isLocalContractError === true
  );
  await assert.rejects(
    () => svc.createConversation({}, { requireIdempotencyKey: true }),
    (err) => err.code === 'INVALID_IDEMPOTENCY_KEY'
  );
  await assert.rejects(
    () => svc.reconcileOperation('doctor_reply', UUID_1),
    (err) => err.code === 'INVALID_OPERATION_TYPE'
  );
  assert.equal(calls.length, callCountBeforeInvalid);

  // Header & error envelope helpers
  assert.equal(parseReplayedHeader({ 'idempotency-replayed': 'FALSE' }), false);
  assert.equal(parseReplayedHeader({}), null);
  assert.equal(parseRetryAfterSeconds({ 'Retry-After': '7' }), 7);
  assert.equal(parseRetryAfterSeconds({}), 2);

  const parsed409 = parseChatApiError({
    response: {
      status: 409,
      headers: { 'retry-after': '3' },
      data: {
        detail: {
          code: 'OPERATION_IN_PROGRESS',
          message: 'Still processing',
        },
      },
    },
  });
  assert.equal(parsed409.code, 'OPERATION_IN_PROGRESS');
  assert.equal(parsed409.retryAfterSeconds, 3);
});

// ── 4. Uncertain outcomes, Retry-After, 404 NO_COMMITTED_RESULT ──────────────

test('network timeout, 409 OPERATION_IN_PROGRESS, 202 pending, and 404 NO_COMMITTED_RESULT preserve operation safely', async () => {
  const storage = createMemoryStorage();
  let now = 1_700_000_000_000;
  let postMode = 'timeout';
  let getMode = 'pending_202';

  const mockHttp = {
    post: async () => {
      if (postMode === 'timeout') {
        const err = new Error('Network Error');
        err.code = 'ERR_NETWORK';
        throw err;
      }
      if (postMode === 'in_progress') {
        throw {
          response: {
            status: 409,
            headers: { 'Retry-After': '3' },
            data: { detail: { code: 'OPERATION_IN_PROGRESS', message: 'Locked' } },
          },
        };
      }
      return {
        status: 200,
        headers: { 'idempotency-replayed': 'true' },
        data: sampleMessageWriteResponse(),
      };
    },
    get: async () => {
      if (getMode === 'pending_202') {
        return { status: 202, headers: { 'Retry-After': '2' }, data: '' };
      }
      if (getMode === 'not_found_404') {
        throw {
          response: {
            status: 404,
            headers: {},
            data: { detail: { code: 'NO_COMMITTED_RESULT', message: 'Not found' } },
          },
        };
      }
      return {
        status: 200,
        headers: {},
        data: {
          operation_type: 'patient_message',
          response_status: 200,
          response: sampleMessageWriteResponse(),
        },
      };
    },
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_1]),
    nowFn: () => now,
  });
  store.setAccountScope('7');

  // 1) Network error produces uncertain state, no false success/failure claim
  await store.sendPatientMessage(41, 'Book cardiology');
  let op = store.getState().activeOperation;
  assert.equal(op.status, OPERATION_STATUS.UNCERTAIN);
  assert.equal(op.errorMessage, UNCERTAIN_OUTCOME_MESSAGE);
  assert.equal(op.key, UUID_1);

  // 2) Same-key retry gets 409 OPERATION_IN_PROGRESS with Retry-After: 3
  postMode = 'in_progress';
  await store.retryOriginalRequest({ conversationId: 41 });
  op = store.getState().activeOperation;
  assert.equal(op.status, OPERATION_STATUS.WAITING_COMPLETION);
  assert.equal(op.key, UUID_1);
  assert.equal(op.retryAfterSeconds, 3);
  assert.equal(
    canCheckOperationStatus(op, { accountScopeId: '7', now }),
    false
  );

  // Advance past Retry-After
  now += 3_000;
  assert.equal(
    canCheckOperationStatus(op, { accountScopeId: '7', now }),
    true
  );

  // 3) GET returns 202 with Retry-After: 2
  getMode = 'pending_202';
  await store.checkOperationStatus();
  op = store.getState().activeOperation;
  assert.equal(op.status, OPERATION_STATUS.WAITING_COMPLETION);
  assert.equal(op.key, UUID_1);
  assert.equal(
    canCheckOperationStatus(op, { accountScopeId: '7', now }),
    false
  );

  // 4) Advance and GET returns 404 NO_COMMITTED_RESULT — must NOT clear operation prematurely
  now += 2_000;
  getMode = 'not_found_404';
  await store.checkOperationStatus();
  op = store.getState().activeOperation;
  assert.equal(op.status, OPERATION_STATUS.UNCERTAIN);
  assert.equal(op.noCommittedResultObserved, true);
  assert.equal(op.key, UUID_1);
  assert.equal(
    canRetryOriginalRequest(op, {
      accountScopeId: '7',
      operationType: OPERATION_TYPES.PATIENT_MESSAGE,
      conversationId: 41,
      now,
    }),
    true
  );

  // 5) Same-key retry recovers original outcome
  postMode = 'success';
  await store.retryOriginalRequest({ conversationId: 41 });
  op = store.getState().activeOperation;
  assert.equal(op.status, OPERATION_STATUS.COMMITTED);
  assert.equal(store.getState().messagesByConversation[41].length, 2);
});

// ── 5. Reconciliation & deduplication ────────────────────────────────────────

test('reconciliation applies committed GET once, deduplicates replays and late responses, and preserves distinct messages with identical text', async () => {
  const storage = createMemoryStorage();
  let resolvePost;

  const mockHttp = {
    post: () =>
      new Promise((resolve) => {
        resolvePost = () =>
          resolve({
            status: 200,
            headers: { 'idempotency-replayed': 'false' },
            data: sampleMessageWriteResponse({
              patientMsgId: 51,
              assistantMsgId: 52,
            }),
          });
      }),
    get: async () => ({
      status: 200,
      headers: {},
      data: {
        operation_type: 'patient_message',
        response_status: 200,
        response: sampleMessageWriteResponse({
          patientMsgId: 51,
          assistantMsgId: 52,
        }),
      },
    }),
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_1]),
    nowFn: () => 1_700_000_000_000,
  });
  store.setAccountScope('7');

  // Optimistic message inserted
  const postPromise = store.sendPatientMessage(41, 'Book cardiology tomorrow at 10:00 AM');
  assert.equal(store.getState().messagesByConversation[41].length, 1);
  assert.equal(store.getState().messagesByConversation[41][0].isPending, true);

  resolvePost();
  await postPromise;
  assert.equal(store.getState().messagesByConversation[41].length, 2);
  assert.equal(store.getState().messagesByConversation[41][0].id, 51);
  assert.equal(store.getState().messagesByConversation[41][0].isPending, false);
  assert.equal(store.getState().messagesByConversation[41][1].id, 52);

  // Merge replay + distinct message with identical body text
  const merged = mergeMessagesWithDeduplication(
    store.getState().messagesByConversation[41],
    [
      {
        id: 51,
        conversation_id: 41,
        sender_type: 'patient',
        body: 'Book cardiology tomorrow at 10:00 AM',
        created_at: '2026-12-03T10:00:00Z',
      },
      {
        id: 77,
        conversation_id: 41,
        sender_type: 'patient',
        body: 'Book cardiology tomorrow at 10:00 AM',
        created_at: '2026-12-03T10:05:00Z',
      },
    ]
  );
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((m) => m.id),
    [51, 52, 77]
  );

  // Conversation list deduplication on replay
  const convList = upsertConversationList([{ id: 41, title: 'Old' }], {
    id: 41,
    title: 'Updated',
  });
  assert.equal(convList.length, 1);
  assert.equal(convList[0].title, 'Updated');
});

test('reconciliation after refresh recovers committed GET once and late response does not duplicate', async () => {
  const storage = createMemoryStorage();
  savePendingOperationMetadata(
    {
      key: UUID_1,
      operationType: 'conversation_create',
      conversationId: null,
      accountScopeId: '7',
      status: OPERATION_STATUS.UNCERTAIN,
      createdAt: 1_700_000_000_000,
    },
    storage
  );

  let getCalls = 0;
  const createdConv = {
    id: 99,
    title: 'Recovered Consultation',
    status: 'OPEN',
    urgency: 'NORMAL',
    escalation_status: 'NONE',
    created_at: '2026-12-03T10:00:00Z',
    updated_at: '2026-12-03T10:00:01Z',
    resolved_at: null,
    messages: [
      {
        id: 201,
        conversation_id: 99,
        sender_type: 'patient',
        body: 'Recovered question',
        created_at: '2026-12-03T10:00:00Z',
      },
      {
        id: 202,
        conversation_id: 99,
        sender_type: 'assistant',
        body: 'Recovered reply',
        created_at: '2026-12-03T10:00:01Z',
      },
    ],
  };

  const mockHttp = {
    post: async () => ({ status: 200, headers: {}, data: createdConv }),
    get: async () => {
      getCalls += 1;
      return {
        status: 200,
        headers: {},
        data: {
          operation_type: 'conversation_create',
          response_status: 200,
          response: createdConv,
        },
      };
    },
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    nowFn: () => 1_700_000_010_000,
  });
  store.setAccountScope('7');

  // Restored without payload: retry MUST be disabled, status check enabled
  const restored = store.getState().activeOperation;
  assert.equal(restored.status, OPERATION_STATUS.UNCERTAIN);
  assert.equal(restored.originalPayload, null);
  assert.equal(
    canRetryOriginalRequest(restored, {
      accountScopeId: '7',
      operationType: OPERATION_TYPES.CONVERSATION_CREATE,
      now: 1_700_000_010_000,
    }),
    false
  );
  assert.equal(
    canCheckOperationStatus(restored, {
      accountScopeId: '7',
      now: 1_700_000_010_000,
    }),
    true
  );

  // Reconcile via GET
  const outcome = await store.checkOperationStatus();
  assert.equal(getCalls, 1);
  assert.equal(outcome.operation.status, OPERATION_STATUS.COMMITTED);
  assert.equal(outcome.operation.outcomeNotice, 'Original result recovered.');
  assert.equal(store.getState().conversations.length, 1);
  assert.equal(store.getState().messagesByConversation[99].length, 2);

  // Repeated check is blocked once committed; storage cleared
  const secondCheck = await store.checkOperationStatus();
  assert.equal(secondCheck.blocked, true);
  assert.equal(getCalls, 1);
  assert.deepEqual(storage.dump(), {});
});

// ── 6. Storage privacy, malformed data, logout & account isolation ───────────

test('browser storage persists only allowlisted nonclinical metadata and handles malformed records safely', () => {
  const storage = createMemoryStorage();
  const saved = savePendingOperationMetadata(
    {
      key: UUID_1,
      operationType: 'patient_message',
      conversationId: 41,
      accountScopeId: '7',
      status: OPERATION_STATUS.UNCERTAIN,
      createdAt: 1_700_000_000_000,
      originalPayload: { message: 'SENSITIVE PATIENT SYMPTOMS' },
      errorMessage: 'SENSITIVE RESPONSE',
      token: 'secret-jwt',
    },
    storage
  );
  assert.equal(saved, true);

  const rawStored = storage.getItem(CHAT_OPERATION_STORAGE_KEY);
  assert.equal(rawStored.includes('SENSITIVE'), false);
  assert.equal(rawStored.includes('secret-jwt'), false);

  const parsed = JSON.parse(rawStored);
  assert.deepEqual(
    Object.keys(parsed).sort(),
    [...PERMITTED_STORAGE_FIELDS].sort()
  );

  // Malformed JSON is rejected and cleared
  storage.setItem(CHAT_OPERATION_STORAGE_KEY, '{not-valid-json');
  assert.equal(loadPendingOperationMetadata('7', storage, 1_700_000_010_000), null);
  assert.equal(storage.getItem(CHAT_OPERATION_STORAGE_KEY), null);

  // Non-UUIDv4 or missing fields rejected and cleared
  storage.setItem(
    CHAT_OPERATION_STORAGE_KEY,
    JSON.stringify({
      key: 'bad-uuid',
      operationType: 'patient_message',
      conversationId: 41,
      accountScopeId: '7',
      status: 'uncertain',
      createdAt: 1_700_000_000_000,
    })
  );
  assert.equal(loadPendingOperationMetadata('7', storage, 1_700_000_010_000), null);
  assert.equal(storage.getItem(CHAT_OPERATION_STORAGE_KEY), null);

  // Cross-account isolation
  savePendingOperationMetadata(
    {
      key: UUID_1,
      operationType: 'patient_message',
      conversationId: 41,
      accountScopeId: '7',
      status: OPERATION_STATUS.UNCERTAIN,
      createdAt: 1_700_000_000_000,
    },
    storage
  );
  assert.equal(loadPendingOperationMetadata('8', storage, 1_700_000_010_000), null);
  assert.equal(storage.getItem(CHAT_OPERATION_STORAGE_KEY), null);
  assert.equal(pickPermittedOperationMetadata(null), null);
});

test('logout clears in-memory clinical state, enables same-account nonclinical recovery, and isolates different accounts', async () => {
  const storage = createMemoryStorage();
  let resolveSlowPost;
  let getCalls = 0;

  const mockHttp = {
    post: () =>
      new Promise((resolve) => {
        resolveSlowPost = () =>
          resolve({
            status: 200,
            headers: { 'idempotency-replayed': 'false' },
            data: sampleMessageWriteResponse({
              conversationId: 41,
              patientBody: 'Account 7 secret',
              assistantBody: 'Account 7 diagnosis reply',
            }),
          });
      }),
    get: async () => {
      getCalls += 1;
      return {
        status: 200,
        headers: {},
        data: {
          operation_type: 'patient_message',
          response_status: 200,
          response: sampleMessageWriteResponse({
            conversationId: 41,
            patientBody: 'Account 7 secret',
            assistantBody: 'Account 7 diagnosis reply',
          }),
        },
      };
    },
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_1]),
    nowFn: () => 1_700_000_000_000,
  });

  store.setAccountScope('7');
  const slowWrite = store.sendPatientMessage(41, 'Account 7 secret');
  const rawStoredOnLogout = storage.getItem(CHAT_OPERATION_STORAGE_KEY);
  assert.ok(rawStoredOnLogout);
  assert.equal(rawStoredOnLogout.includes('Account 7 secret'), false);

  // User logs out BEFORE Account 7's HTTP call finishes:
  // in-memory clinical state MUST clear immediately, while strict 6-field nonclinical metadata stays for same-account recovery.
  store.setAccountScope(null);
  assert.equal(store.getState().activeOperation, null);
  assert.deepEqual(store.getState().messagesByConversation, {});
  assert.deepEqual(store.getState().conversations, []);
  const storedAfterLogout = JSON.parse(storage.getItem(CHAT_OPERATION_STORAGE_KEY));
  assert.deepEqual(
    Object.keys(storedAfterLogout).sort(),
    [...PERMITTED_STORAGE_FIELDS].sort()
  );
  assert.equal(storedAfterLogout.accountScopeId, '7');

  // If Account 8 signs in on the same tab, Account 7's metadata MUST be purged and slow response rejected as stale
  store.setAccountScope('8');
  assert.equal(storage.getItem(CHAT_OPERATION_STORAGE_KEY), null);
  assert.equal(store.getState().activeOperation, null);

  resolveSlowPost();
  const staleResult = await slowWrite;
  assert.equal(staleResult.stale, true);

  // Account 8 UI MUST contain zero messages or operations from Account 7
  assert.equal(store.getState().activeOperation, null);
  assert.deepEqual(store.getState().messagesByConversation, {});
  assert.equal(store.getState().conversations.length, 0);

  // Now verify same-account logout & re-login recovery (without payload in storage)
  savePendingOperationMetadata(
    {
      key: UUID_1,
      operationType: 'patient_message',
      conversationId: 41,
      accountScopeId: '7',
      status: OPERATION_STATUS.UNCERTAIN,
      createdAt: 1_700_000_000_000,
    },
    storage
  );
  store.setAccountScope(null);
  assert.equal(store.getState().activeOperation, null);

  store.setAccountScope('7');
  const recoveredOp = store.getState().activeOperation;
  assert.equal(recoveredOp.key, UUID_1);
  assert.equal(recoveredOp.status, OPERATION_STATUS.UNCERTAIN);
  assert.equal(recoveredOp.originalPayload, null);

  const reconciled = await store.checkOperationStatus();
  assert.equal(getCalls, 1);
  assert.equal(reconciled.operation.status, OPERATION_STATUS.COMMITTED);
  assert.equal(store.getState().messagesByConversation[41].length, 2);
  clearPendingOperationMetadata(storage);
});

// ── 7. Authorization, key reuse mismatch, expected clinical rejection ────────

test('expected clinical rejection, key-reuse mismatch, 403 revocation, and 503 config error are classified safely', async () => {
  const rejectedOutcome = classifyWriteOutcome({
    data: sampleMessageWriteResponse({
      actionResult: {
        success: false,
        error: 'SLOT_UNAVAILABLE',
        message: 'That 10:00 AM slot is no longer available.',
      },
      assistantBody: 'That 10:00 AM slot is no longer available.',
    }),
    headers: { 'idempotency-replayed': 'false' },
  });
  assert.equal(rejectedOutcome.status, OPERATION_STATUS.REJECTED);
  assert.equal(rejectedOutcome.errorCode, 'SLOT_UNAVAILABLE');

  const keyReuseOutcome = classifyWriteOutcome({
    error: {
      response: {
        status: 409,
        headers: {},
        data: { detail: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'Mismatch' } },
      },
    },
  });
  assert.equal(keyReuseOutcome.status, OPERATION_STATUS.CONTRACT_ERROR);
  assert.equal(keyReuseOutcome.errorCode, 'IDEMPOTENCY_KEY_REUSED');

  // Key-reuse allows checking original status, NOT retrying changed payload
  const mismatchOp = {
    key: UUID_1,
    operationType: OPERATION_TYPES.PATIENT_MESSAGE,
    conversationId: 41,
    accountScopeId: '7',
    status: OPERATION_STATUS.CONTRACT_ERROR,
    errorCode: 'IDEMPOTENCY_KEY_REUSED',
    originalPayload: { message: 'Changed' },
    reconciliationAttempts: 0,
    maxReconciliationAttempts: 5,
  };
  assert.equal(
    canRetryOriginalRequest(mismatchOp, {
      accountScopeId: '7',
      operationType: OPERATION_TYPES.PATIENT_MESSAGE,
      conversationId: 41,
    }),
    false
  );
  assert.equal(
    canCheckOperationStatus(mismatchOp, { accountScopeId: '7' }),
    true
  );

  // Access revocation (403) blocks disclosure and clears retry
  const authRevoked = classifyReconcileOutcome({
    error: {
      response: {
        status: 403,
        headers: {},
        data: { detail: 'Access denied' },
      },
    },
  });
  assert.equal(authRevoked.status, OPERATION_STATUS.AUTH_ERROR);

  // 503 config unavailable fails closed as contract_error without inventing success
  const configDown = classifyWriteOutcome({
    error: {
      response: {
        status: 503,
        headers: {},
        data: {
          detail: {
            code: 'IDEMPOTENCY_CONFIG_UNAVAILABLE',
            message: 'Config missing',
          },
        },
      },
    },
  });
  assert.equal(configDown.status, OPERATION_STATUS.CONTRACT_ERROR);
  assert.equal(configDown.errorCode, 'IDEMPOTENCY_CONFIG_UNAVAILABLE');
});

test('UI components and contexts wire shared ClinicalChatOperationProvider and non-patient storage isolation', () => {
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  const auth = readFileSync(new URL('../context/AuthContext.jsx', import.meta.url), 'utf8');
  const opCtx = readFileSync(
    new URL('../context/ClinicalChatOperationContext.jsx', import.meta.url),
    'utf8'
  );
  const page = readFileSync(new URL('../pages/patient/PatientChatPage.jsx', import.meta.url), 'utf8');
  const drawer = readFileSync(new URL('../components/Chatbot/ChatbotDrawer.jsx', import.meta.url), 'utf8');

  assert.match(app, /ClinicalChatOperationProvider/);
  assert.match(auth, /setUser\(null\)/);
  assert.match(opCtx, /clearPendingOperationMetadata/);
  assert.match(page, /useClinicalChatOperations/);
  assert.match(page, /ChatOperationBanner/);
  assert.match(drawer, /useClinicalChatOperations/);
  assert.match(drawer, /ChatOperationBanner/);
});

// ── 8. FE-006A Safety Review Regressions ──────────────────────────────────────

test('unresolved metadata exceeding 24 hours is preserved for recovery and blocks unsafe replacement submission', async () => {
  const storage = createMemoryStorage();
  const createdAt = 1_700_000_000_000;
  const over24HoursNow = createdAt + UNRESOLVED_AGE_WARNING_MS + 60_000;

  savePendingOperationMetadata(
    {
      key: UUID_1,
      operationType: 'patient_message',
      conversationId: 41,
      accountScopeId: '7',
      status: OPERATION_STATUS.UNCERTAIN,
      createdAt,
    },
    storage
  );

  // Must NOT silently delete or imply failure after 24 hours
  const loaded = loadPendingOperationMetadata('7', storage);
  assert.ok(loaded);
  assert.equal(loaded.key, UUID_1);
  assert.equal(isOperationMetadataAged(loaded, over24HoursNow), true);
  assert.ok(storage.getItem(CHAT_OPERATION_STORAGE_KEY));

  let postCalls = 0;
  let getCalls = 0;
  const mockHttp = {
    post: async () => {
      postCalls += 1;
      return { status: 200, headers: {}, data: sampleMessageWriteResponse() };
    },
    get: async () => {
      getCalls += 1;
      return {
        status: 200,
        headers: {},
        data: {
          operation_type: 'patient_message',
          response_status: 200,
          response: sampleMessageWriteResponse(),
        },
      };
    },
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_2]),
    nowFn: () => over24HoursNow,
  });
  store.setAccountScope('7');

  const restored = store.getState().activeOperation;
  assert.equal(restored.key, UUID_1);
  assert.equal(restored.isAged, true);
  assert.equal(isOperationBlockingNewSubmission(restored), true);

  // Unsafe replacement submission MUST be blocked
  const blockedSend = await store.sendPatientMessage(41, 'Replacement message');
  assert.equal(blockedSend.blocked, true);
  assert.equal(blockedSend.reason, 'OPERATION_PENDING');
  assert.equal(postCalls, 0);

  // Patient can still manually check status and recover the >24h committed outcome
  const reconciled = await store.checkOperationStatus();
  assert.equal(getCalls, 1);
  assert.equal(reconciled.operation.status, OPERATION_STATUS.COMMITTED);
  assert.equal(store.getState().messagesByConversation[41].length, 2);
});

test('automatic reconciliation polling stays bounded at 5 and respects Retry-After without blocking manual checks', async () => {
  const storage = createMemoryStorage();
  let now = 1_700_000_000_000;
  let getMode = 'pending_202';
  const observedKeys = [];

  const mockHttp = {
    post: async () => {
      throw {
        response: {
          status: 409,
          headers: { 'Retry-After': '3' },
          data: { detail: { code: 'OPERATION_IN_PROGRESS', message: 'Locked' } },
        },
      };
    },
    get: async (url) => {
      observedKeys.push(url);
      if (getMode === 'pending_202') {
        return { status: 202, headers: { 'Retry-After': '2' }, data: '' };
      }
      return {
        status: 200,
        headers: {},
        data: {
          operation_type: 'patient_message',
          response_status: 200,
          response: sampleMessageWriteResponse(),
        },
      };
    },
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_1, UUID_2]),
    nowFn: () => now,
  });
  store.setAccountScope('7');

  await store.sendPatientMessage(41, 'Book cardiology');
  assert.equal(store.getState().activeOperation.status, OPERATION_STATUS.WAITING_COMPLETION);

  // Rapid check before Retry-After elapses MUST be blocked
  const rapidBlocked = await store.checkOperationStatus({ automatic: true });
  assert.equal(rapidBlocked.blocked, true);

  // Exhaust all 5 automatic reconciliation attempts respecting Retry-After
  now += 3_000;
  for (let i = 0; i < MAX_AUTO_RECONCILIATION_ATTEMPTS; i += 1) {
    const autoOutcome = await store.checkOperationStatus({ automatic: true });
    assert.equal(autoOutcome.operation.status, OPERATION_STATUS.WAITING_COMPLETION);
    assert.equal(autoOutcome.operation.autoReconciliationAttempts, i + 1);
    now += 2_000;
  }

  // 6th automatic check MUST be blocked by the bounded automatic budget
  const autoBlocked = await store.checkOperationStatus({ automatic: true });
  assert.equal(autoBlocked.blocked, true);

  // Rapid manual check within Retry-After window (before advancing) is prevented,
  // but once Retry-After elapses, manual check MUST succeed with the SAME key
  getMode = 'committed';
  const manualOutcome = await store.checkOperationStatus();
  assert.equal(manualOutcome.operation.status, OPERATION_STATUS.COMMITTED);
  assert.equal(manualOutcome.operation.key, UUID_1);
  assert.ok(observedKeys.every((url) => url.endsWith(`/${UUID_1}`)));
});

test('HTTP 503 recovery errors and 409 IDEMPOTENCY_KEY_REUSED do not imply rollback or enable duplicate operations', async () => {
  const storage = createMemoryStorage();
  let now = 1_700_000_000_000;
  let postErrorCode = 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE';
  let getMode = 'error_503_schema';

  // 1) Historical key unavailable on POST retry -> committed outcome exists, GET still works
  const histClassified = classifyWriteOutcome({
    error: {
      response: {
        status: 503,
        headers: {},
        data: { detail: { code: 'IDEMPOTENCY_HISTORICAL_KEY_UNAVAILABLE', message: 'Key missing' } },
      },
    },
    isRetryAttempt: true,
  });
  assert.equal(histClassified.status, OPERATION_STATUS.RECOVERY_UNAVAILABLE);
  assert.equal(histClassified.isCommittedOutcomeUnavailable, true);
  assert.equal(histClassified.canCheckViaGet, true);
  assert.equal(isOperationBlockingNewSubmission({ status: histClassified.status }), true);

  // 2) Config unavailable on RETRY (after prior ambiguous write) preserves recovery, unlike initial pre-write refusal
  const retryConfigDown = classifyWriteOutcome({
    error: {
      response: {
        status: 503,
        headers: {},
        data: { detail: { code: 'IDEMPOTENCY_CONFIG_UNAVAILABLE', message: 'Config missing' } },
      },
    },
    isRetryAttempt: true,
  });
  assert.equal(retryConfigDown.status, OPERATION_STATUS.RECOVERY_UNAVAILABLE);
  assert.equal(retryConfigDown.canCheckViaGet, true);

  // 3) UNSUPPORTED_RESPONSE_SCHEMA & RESPONSE_UNAVAILABLE on GET fail as RECOVERY_UNAVAILABLE (not rollback)
  const schemaUnsupported = classifyReconcileOutcome({
    error: {
      response: {
        status: 503,
        headers: {},
        data: { detail: { code: 'UNSUPPORTED_RESPONSE_SCHEMA', message: 'Unsupported version' } },
      },
    },
  });
  assert.equal(schemaUnsupported.status, OPERATION_STATUS.RECOVERY_UNAVAILABLE);
  assert.equal(schemaUnsupported.isCommittedOutcomeUnavailable, true);
  assert.equal(schemaUnsupported.canCheckViaGet, false);

  const responseUnavailable = classifyReconcileOutcome({
    error: {
      response: {
        status: 503,
        headers: {},
        data: { detail: { code: 'RESPONSE_UNAVAILABLE', message: 'Snapshot invalid' } },
      },
    },
  });
  assert.equal(responseUnavailable.status, OPERATION_STATUS.RECOVERY_UNAVAILABLE);
  assert.equal(responseUnavailable.isCommittedOutcomeUnavailable, true);

  // 4) Full store flow: 503 on POST retry preserves optimistic message & blocks duplicate submission;
  //    GET recovers once snapshot becomes readable, or blocks unsafe duplicates while unavailable.
  const mockHttp = {
    post: async () => {
      throw {
        response: {
          status: 503,
          headers: {},
          data: { detail: { code: postErrorCode, message: 'Historical key unavailable' } },
        },
      };
    },
    get: async () => {
      if (getMode === 'error_503_schema') {
        throw {
          response: {
            status: 503,
            headers: {},
            data: { detail: { code: 'UNSUPPORTED_RESPONSE_SCHEMA', message: 'Unsupported' } },
          },
        };
      }
      return {
        status: 200,
        headers: {},
        data: {
          operation_type: 'patient_message',
          response_status: 200,
          response: sampleMessageWriteResponse(),
        },
      };
    },
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_1, UUID_2]),
    nowFn: () => now,
  });
  store.setAccountScope('7');

  const firstRes = await store.sendPatientMessage(41, 'Book cardiology');
  assert.equal(firstRes.operation.status, OPERATION_STATUS.RECOVERY_UNAVAILABLE);
  assert.equal(store.getState().messagesByConversation[41].length, 1); // Optimistic message NOT falsely removed
  assert.ok(storage.getItem(CHAT_OPERATION_STORAGE_KEY));

  // Duplicate submission is blocked while committed outcome is unavailable
  const dupBlocked = await store.sendPatientMessage(41, 'Book cardiology again');
  assert.equal(dupBlocked.blocked, true);

  // Checking via GET hits 503 UNSUPPORTED_RESPONSE_SCHEMA — still blocks duplicates and keeps optimistic message
  const getUnavailable = await store.checkOperationStatus();
  assert.equal(getUnavailable.operation.status, OPERATION_STATUS.RECOVERY_UNAVAILABLE);
  assert.equal(store.getState().messagesByConversation[41].length, 1);
  assert.equal(
    isOperationBlockingNewSubmission(store.getState().activeOperation),
    true
  );

  // Key-reuse mismatch (409 IDEMPOTENCY_KEY_REUSED) also blocks new submission until resolved/dismissed
  assert.equal(
    isOperationBlockingNewSubmission({
      status: OPERATION_STATUS.CONTRACT_ERROR,
      errorCode: 'IDEMPOTENCY_KEY_REUSED',
    }),
    true
  );
  clearPendingOperationMetadata(storage);
});

test('stale history refresh and late POST response cannot remove or duplicate reconciled messages or conversations', async () => {
  const storage = createMemoryStorage();
  let resolveStaleHistory;
  let resolveStaleList;
  let resolveLatePost;

  const mockHttp = {
    post: (url) => {
      if (url === '/clinical-chat/conversations') {
        return new Promise((resolve) => {
          resolveLatePost = () =>
            resolve({
              status: 200,
              headers: { 'idempotency-replayed': 'false' },
              data: {
                id: 99,
                title: 'Created Consultation',
                status: 'OPEN',
                urgency: 'NORMAL',
                escalation_status: 'NONE',
                created_at: '2026-12-03T10:00:00Z',
                updated_at: '2026-12-03T10:00:01Z',
                resolved_at: null,
                messages: [
                  { id: 201, conversation_id: 99, sender_type: 'patient', body: 'Hello', created_at: '2026-12-03T10:00:00Z' },
                ],
              },
            });
        });
      }
      return Promise.resolve({
        status: 200,
        headers: { 'idempotency-replayed': 'false' },
        data: sampleMessageWriteResponse(),
      });
    },
    get: (url) => {
      if (url === '/clinical-chat/conversations/my') {
        return new Promise((resolve) => {
          resolveStaleList = () =>
            resolve({
              status: 200,
              headers: {},
              data: [{ id: 41, title: 'Older Consultation', status: 'OPEN', urgency: 'NORMAL', escalation_status: 'NONE' }],
            });
        });
      }
      if (url === '/clinical-chat/conversations/41') {
        return new Promise((resolve) => {
          resolveStaleHistory = () =>
            resolve({
              status: 200,
              headers: {},
              data: {
                id: 41,
                title: 'Older Consultation',
                status: 'OPEN',
                urgency: 'NORMAL',
                escalation_status: 'NONE',
                messages: [
                  { id: 10, conversation_id: 41, sender_type: 'patient', body: 'Earlier msg', created_at: '2026-12-03T09:00:00Z' },
                ],
              },
            });
        });
      }
      if (url === `/clinical-chat/operations/patient_message/${UUID_1}`) {
        return Promise.resolve({
          status: 200,
          headers: {},
          data: {
            operation_type: 'patient_message',
            response_status: 200,
            response: sampleMessageWriteResponse({
              conversationId: 41,
              patientMsgId: 51,
              assistantMsgId: 52,
            }),
          },
        });
      }
      return Promise.resolve({
        status: 200,
        headers: {},
        data: {
          operation_type: 'conversation_create',
          response_status: 200,
          response: {
            id: 99,
            title: 'Created Consultation',
            status: 'OPEN',
            urgency: 'NORMAL',
            escalation_status: 'NONE',
            messages: [
              { id: 201, conversation_id: 99, sender_type: 'patient', body: 'Hello', created_at: '2026-12-03T10:00:00Z' },
            ],
          },
        },
      });
    },
  };

  const store = createChatOperationStore({
    service: createClinicalChatService(mockHttp),
    storage,
    cryptoProvider: createDeterministicCrypto([UUID_2]),
    nowFn: () => 1_700_000_000_000,
  });

  // Case A: Stale message history response resolves AFTER GET reconciliation
  savePendingOperationMetadata(
    {
      key: UUID_1,
      operationType: 'patient_message',
      conversationId: 41,
      accountScopeId: '7',
      status: OPERATION_STATUS.UNCERTAIN,
      createdAt: 1_700_000_000_000,
    },
    storage
  );
  store.setAccountScope('7');

  const staleHistoryPromise = store.loadConversationMessages(41, { silent: true });
  await store.checkOperationStatus();
  assert.deepEqual(
    store.getState().messagesByConversation[41].map((m) => m.id),
    [51, 52]
  );

  resolveStaleHistory();
  await staleHistoryPromise;
  // Reconciled messages 51 & 52 MUST still be present alongside historical message 10
  assert.deepEqual(
    store.getState().messagesByConversation[41].map((m) => m.id),
    [10, 51, 52]
  );

  // Case B: Stale getMyConversations() response resolves AFTER new conversation committed
  const staleListPromise = store.loadConversations();
  const latePostPromise = store.startNewConversation({ title: 'Created Consultation' });
  resolveLatePost();
  await latePostPromise;
  assert.equal(store.getState().conversations.some((c) => c.id === 99), true);

  resolveStaleList();
  await staleListPromise;
  // Newly committed conversation 99 MUST NOT be dropped by the stale list snapshot
  assert.equal(store.getState().conversations.some((c) => c.id === 99), true);
  assert.equal(store.getState().conversations.some((c) => c.id === 41), true);

  // Case C: Late POST replay/payload after reconciliation cannot duplicate messages or conversations
  const dedupedLatePost = mergeMessagesWithDeduplication(
    store.getState().messagesByConversation[41],
    [
      sampleMessageWriteResponse({
        conversationId: 41,
        patientMsgId: 51,
        assistantMsgId: 52,
      }).patient_message,
      sampleMessageWriteResponse({
        conversationId: 41,
        patientMsgId: 51,
        assistantMsgId: 52,
      }).assistant_message,
    ]
  );
  assert.deepEqual(
    dedupedLatePost.map((m) => m.id),
    [10, 51, 52]
  );
  clearPendingOperationMetadata(storage);
});

test('shared HTTP client compatibility preserves non-patient/unkeyed behavior and enforces no unkeyed fallback for keyed store writes', async () => {
  const apiSource = readFileSync(new URL('../services/api.js', import.meta.url), 'utf8');
  assert.match(apiSource, /import\.meta\.env\?\.VITE_API_BASE_URL/);
  assert.match(apiSource, /Authorization/);
  assert.match(apiSource, /status === 401/);

  // Clinician/unrelated consumers calling clinicalChatService directly without options retain legacy unkeyed behavior
  const calls = [];
  const mockHttp = {
    post: async (url, body, config) => {
      calls.push({ url, body, config });
      return { status: 200, headers: {}, data: { conversation_id: 41 } };
    },
    get: async (url) => {
      calls.push({ url });
      return { status: 200, headers: {}, data: [] };
    },
  };

  const svc = createClinicalChatService(mockHttp);
  await svc.sendMessage(41, 'Clinician reply');
  assert.equal(calls[0].url, '/clinical-chat/conversations/41/messages');
  assert.equal(calls[0].config?.headers, undefined);

  // Store-driven patient writes MUST fail closed with no unkeyed fallback if key generation fails
  const store = createChatOperationStore({
    service: svc,
    storage: createMemoryStorage(),
    cryptoProvider: {}, // unavailable crypto
  });
  store.setAccountScope('7');
  await assert.rejects(() => store.sendPatientMessage(41, 'Patient message'), /unavailable/i);
  assert.equal(calls.length, 1);
});
