import api from './api.js';
import { isValidUuidV4 } from '../clinicalChat/chatIdempotencyKey.js';
import {
  OPERATION_TYPES,
  parseReplayedHeader,
  parseRetryAfterSeconds,
} from '../clinicalChat/chatOperationModel.js';

function createLocalContractError(code, message) {
  const err = new Error(message);
  err.isLocalContractError = true;
  err.code = code;
  return err;
}

function buildKeyedRequestConfig(options = {}) {
  const { idempotencyKey, requireIdempotencyKey = false, signal } = options;
  const config = {};

  if (requireIdempotencyKey || idempotencyKey !== undefined) {
    if (!isValidUuidV4(idempotencyKey)) {
      throw createLocalContractError(
        'INVALID_IDEMPOTENCY_KEY',
        'A valid canonical lowercase UUIDv4 Idempotency-Key is required.'
      );
    }
    config.headers = { 'Idempotency-Key': idempotencyKey };
  }

  if (signal) {
    config.signal = signal;
  }

  return config;
}

export function createClinicalChatService(httpClient = api) {
  return {
    // ── Patient Operations ──
    createConversation: async (data = {}, options = {}) => {
      const config = buildKeyedRequestConfig(options);
      const res = await httpClient.post('/clinical-chat/conversations', data, config);
      if (options.includeMeta) {
        return {
          data: res.data,
          status: res.status,
          headers: res.headers,
          replayed: parseReplayedHeader(res.headers),
        };
      }
      return res.data;
    },

    getMyConversations: async () => {
      const res = await httpClient.get('/clinical-chat/conversations/my');
      return res.data;
    },

    getConversation: async (id) => {
      const res = await httpClient.get(`/clinical-chat/conversations/${id}`);
      return res.data;
    },

    getConversationMessages: async (id) => {
      const res = await httpClient.get(`/clinical-chat/conversations/${id}/messages`);
      return res.data;
    },

    sendMessage: async (id, message, options = {}) => {
      const config = buildKeyedRequestConfig(options);
      const res = await httpClient.post(
        `/clinical-chat/conversations/${id}/messages`,
        { message },
        config
      );
      if (options.includeMeta) {
        return {
          data: res.data,
          status: res.status,
          headers: res.headers,
          replayed: parseReplayedHeader(res.headers),
        };
      }
      return res.data;
    },

    reconcileOperation: async (operationType, key, options = {}) => {
      if (
        operationType !== OPERATION_TYPES.CONVERSATION_CREATE &&
        operationType !== OPERATION_TYPES.PATIENT_MESSAGE
      ) {
        throw createLocalContractError(
          'INVALID_OPERATION_TYPE',
          'Unsupported clinical chat operation type.'
        );
      }
      if (!isValidUuidV4(key)) {
        throw createLocalContractError(
          'INVALID_IDEMPOTENCY_KEY',
          'A valid canonical lowercase UUIDv4 key is required for reconciliation.'
        );
      }
      const config = options.signal ? { signal: options.signal } : undefined;
      const res = await httpClient.get(
        `/clinical-chat/operations/${operationType}/${key}`,
        config
      );
      return {
        status: res.status,
        data: res.data,
        headers: res.headers,
        retryAfterSeconds:
          res.status === 202 ? parseRetryAfterSeconds(res.headers) : null,
      };
    },

    deleteConversation: async (id) => {
      const res = await httpClient.delete(`/clinical-chat/conversations/${id}`);
      return res.data;
    },

    getDoctorAvailability: async (doctorId, date) => {
      const res = await httpClient.get(`/clinical-chat/doctors/${doctorId}/availability`, {
        params: date ? { date } : {},
      });
      return res.data;
    },

    // ── Doctor Clinical Console Operations ──
    getDoctorInbox: async (params = {}) => {
      const res = await httpClient.get('/clinical-chat/doctor/inbox', { params });
      return res.data;
    },

    acknowledgeAlert: async (id, notes = '') => {
      const res = await httpClient.post(`/clinical-chat/conversations/${id}/acknowledge`, {
        notes,
      });
      return res.data;
    },

    assignConversation: async (id, { doctorId, departmentId, reason }) => {
      const res = await httpClient.post(`/clinical-chat/conversations/${id}/assign`, {
        doctor_id: doctorId,
        department_id: departmentId,
        reason,
      });
      return res.data;
    },

    escalateConversation: async (id, { urgency, reason, departmentId }) => {
      const res = await httpClient.post(`/clinical-chat/conversations/${id}/escalate`, {
        urgency,
        reason,
        department_id: departmentId,
      });
      return res.data;
    },

    resolveConversation: async (id, { resolutionNotes } = {}) => {
      const res = await httpClient.post(`/clinical-chat/conversations/${id}/resolve`, {
        resolution_notes: resolutionNotes,
      });
      return res.data;
    },

    getConversationEvents: async (id) => {
      const res = await httpClient.get(`/clinical-chat/conversations/${id}/events`);
      return res.data;
    },

    getConversationAIAnalysis: async (id) => {
      const res = await httpClient.get(`/clinical-chat/conversations/${id}/ai-analysis`);
      return res.data;
    },

    // ── Routing & Department Configurations ──
    getRoutingRules: async () => {
      const res = await httpClient.get('/clinical-chat/routing-rules');
      return res.data;
    },

    createRoutingRule: async (data) => {
      const res = await httpClient.post('/clinical-chat/routing-rules', data);
      return res.data;
    },

    updateRoutingRule: async (id, data) => {
      const res = await httpClient.put(`/clinical-chat/routing-rules/${id}`, data);
      return res.data;
    },

    getDoctorMemberships: async (departmentId = null) => {
      const res = await httpClient.get('/clinical-chat/doctor-memberships', {
        params: departmentId ? { department_id: departmentId } : {},
      });
      return res.data;
    },
  };
}

export const clinicalChatService = createClinicalChatService(api);

export default clinicalChatService;
