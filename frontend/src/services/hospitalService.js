import api from './api.js';
import { isValidUuidV4 } from '../utils/idempotencyKey.js';
import {
  APPOINTMENT_RECOVERY_CAPABILITIES_DEFAULTS,
  KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS,
  parseReplayedHeader,
  parseRetryAfterSeconds,
  resolveAppointmentRecoveryCapabilities,
} from '../pages/patient/appointmentManagementModel.js';
import { APPOINTMENT_OPERATION_TYPES } from '../pages/patient/appointmentOperationStorage.js';

export const PROPOSED_BE008_APPOINTMENT_CONTRACT = Object.freeze({
  cancelPath: '/appointments/{appointment_id}/cancel',
  reschedulePath: '/appointments/{appointment_id}/reschedule',
  reconcilePath: '/appointments/operations/{operation_type}/{key}',
  operationTypes: Object.freeze([
    APPOINTMENT_OPERATION_TYPES.CANCEL,
    APPOINTMENT_OPERATION_TYPES.RESCHEDULE,
  ]),
  keyedMutationTimeoutMs: KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS,
});

function createLocalAppointmentContractError(code, message, status = 400) {
  const err = new Error(message);
  err.isLocalContractError = true;
  err.code = code;
  err.status = status;
  return err;
}

function assertPositiveIntegerId(value, fieldLabel) {
  if (!Number.isInteger(value) || value <= 0) {
    throw createLocalAppointmentContractError(
      'INVALID_APPOINTMENT_ID',
      `A valid ${fieldLabel} is required.`
    );
  }
}

function assertStrictDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createLocalAppointmentContractError(
      'INVALID_DATE',
      'Select a valid date in YYYY-MM-DD format.'
    );
  }
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw createLocalAppointmentContractError(
      'INVALID_DATE',
      'Select a valid calendar date.'
    );
  }
}

function buildKeyedMutationConfig(options = {}, effectiveCapabilities) {
  const {
    idempotencyKey,
    requireIdempotencyKey = false,
    signal,
    timeoutMs,
  } = options || {};

  const wantsKeyed = requireIdempotencyKey || idempotencyKey !== undefined;
  if (!wantsKeyed && !signal && timeoutMs === undefined) {
    return { config: undefined, keyed: false };
  }

  const config = {};

  if (wantsKeyed) {
    if (effectiveCapabilities.keyedMutationsEnabled !== true) {
      throw createLocalAppointmentContractError(
        'KEYED_APPOINTMENT_WORKFLOW_DISABLED',
        'Durable keyed appointment recovery is disabled until backend support is verified.',
        503
      );
    }
    if (!isValidUuidV4(idempotencyKey)) {
      throw createLocalAppointmentContractError(
        'INVALID_IDEMPOTENCY_KEY',
        'A valid canonical lowercase UUIDv4 Idempotency-Key is required.'
      );
    }
    config.headers = { 'Idempotency-Key': idempotencyKey };
    config.timeout =
      Number.isInteger(timeoutMs) && timeoutMs > 0
        ? timeoutMs
        : KEYED_APPOINTMENT_MUTATION_TIMEOUT_MS;
  } else if (Number.isInteger(timeoutMs) && timeoutMs > 0) {
    config.timeout = timeoutMs;
  }

  if (signal) {
    config.signal = signal;
  }

  return { config, keyed: wantsKeyed };
}

export function createHospitalService(
  httpClient = api,
  baseCapabilities = APPOINTMENT_RECOVERY_CAPABILITIES_DEFAULTS
) {
  const normalizedBaseCapabilities =
    resolveAppointmentRecoveryCapabilities(baseCapabilities);

  return {
    getCapabilities: () => normalizedBaseCapabilities,

    getDepartments: async () => {
      const response = await httpClient.get('/departments');
      return response.data;
    },

    getDepartmentDetails: async (deptIdOrSlug) => {
      const response = await httpClient.get(`/departments/${deptIdOrSlug}`);
      return response.data;
    },

    getDepartmentDoctors: async (deptId) => {
      const response = await httpClient.get(`/departments/${deptId}/doctors`);
      return response.data;
    },

    getAllDoctors: async (departmentId = null) => {
      const url = departmentId ? `/doctors?department_id=${departmentId}` : '/doctors';
      const response = await httpClient.get(url);
      return response.data;
    },

    createDoctor: async (doctorData) => {
      const response = await httpClient.post('/doctors', doctorData);
      return response.data;
    },

    getDoctorProfile: async () => {
      const response = await httpClient.get('/doctors/me');
      return response.data;
    },

    bookAppointment: async (appointmentData) => {
      const response = await httpClient.post('/appointments', appointmentData);
      return response.data;
    },

    getAppointmentAvailability: async (doctorId, date) => {
      const parsedDoctorId =
        typeof doctorId === 'string' && /^\d+$/.test(doctorId.trim())
          ? Number(doctorId.trim())
          : doctorId;
      assertPositiveIntegerId(parsedDoctorId, 'doctor identifier');
      if (date !== undefined && date !== null && date !== '') {
        assertStrictDateOnly(date);
      }
      const response = await httpClient.get(
        `/appointments/doctor/${parsedDoctorId}/availability`,
        {
          params: date ? { date_str: date } : {},
        }
      );
      return response.data;
    },

    getMyAppointments: async () => {
      const response = await httpClient.get('/appointments/my');
      return response.data;
    },

    cancelPatientAppointment: async (appointmentId, options = {}) => {
      assertPositiveIntegerId(appointmentId, 'appointment identifier');
      const effectiveCapabilities = options?.capabilities
        ? resolveAppointmentRecoveryCapabilities({
            ...normalizedBaseCapabilities,
            ...options.capabilities,
          })
        : normalizedBaseCapabilities;
      const { config } = buildKeyedMutationConfig(options, effectiveCapabilities);

      // BE-002 expects an empty POST body and derives patient ownership from bearer auth.
      const response = config
        ? await httpClient.post(`/appointments/${appointmentId}/cancel`, undefined, config)
        : await httpClient.post(`/appointments/${appointmentId}/cancel`);

      if (options?.includeMeta) {
        return {
          data: response.data,
          status: response.status,
          headers: response.headers,
          replayed: parseReplayedHeader(response.headers),
        };
      }
      return response.data;
    },

    reschedulePatientAppointment: async (appointmentId, payload = {}, options = {}) => {
      assertPositiveIntegerId(appointmentId, 'appointment identifier');
      const appointmentDate = payload?.appointment_date;
      const timeSlot = payload?.time_slot;
      assertStrictDateOnly(appointmentDate);
      if (typeof timeSlot !== 'string' || !timeSlot.trim()) {
        throw createLocalAppointmentContractError(
          'INVALID_SLOT',
          'Select an available canonical time slot.'
        );
      }
      const effectiveCapabilities = options?.capabilities
        ? resolveAppointmentRecoveryCapabilities({
            ...normalizedBaseCapabilities,
            ...options.capabilities,
          })
        : normalizedBaseCapabilities;
      const { config } = buildKeyedMutationConfig(options, effectiveCapabilities);

      const body = {
        appointment_date: appointmentDate,
        time_slot: timeSlot,
      };
      const response = config
        ? await httpClient.post(`/appointments/${appointmentId}/reschedule`, body, config)
        : await httpClient.post(`/appointments/${appointmentId}/reschedule`, body);

      if (options?.includeMeta) {
        return {
          data: response.data,
          status: response.status,
          headers: response.headers,
          replayed: parseReplayedHeader(response.headers),
        };
      }
      return response.data;
    },

    reconcileAppointmentOperation: async (operationType, key, options = {}) => {
      if (
        operationType !== APPOINTMENT_OPERATION_TYPES.CANCEL &&
        operationType !== APPOINTMENT_OPERATION_TYPES.RESCHEDULE
      ) {
        throw createLocalAppointmentContractError(
          'INVALID_OPERATION_TYPE',
          'Unsupported appointment operation type.'
        );
      }
      if (!isValidUuidV4(key)) {
        throw createLocalAppointmentContractError(
          'INVALID_IDEMPOTENCY_KEY',
          'A valid canonical lowercase UUIDv4 key is required for reconciliation.'
        );
      }

      const effectiveCapabilities = options?.capabilities
        ? resolveAppointmentRecoveryCapabilities({
            ...normalizedBaseCapabilities,
            ...options.capabilities,
          })
        : normalizedBaseCapabilities;

      if (effectiveCapabilities.reconciliationEndpointEnabled !== true) {
        throw createLocalAppointmentContractError(
          'RECONCILIATION_ENDPOINT_DISABLED',
          'Appointment operation status lookup is disabled until backend support is verified.',
          503
        );
      }

      const config = options?.signal ? { signal: options.signal } : undefined;
      const response = config
        ? await httpClient.get(`/appointments/operations/${operationType}/${key}`, config)
        : await httpClient.get(`/appointments/operations/${operationType}/${key}`);

      return {
        status: response.status,
        data: response.data,
        headers: response.headers,
        retryAfterSeconds:
          response.status === 202 ? parseRetryAfterSeconds(response.headers) : null,
      };
    },

    getDoctorAppointments: async () => {
      const response = await httpClient.get('/appointments/doctor');
      return response.data;
    },

    updateAppointmentStatus: async (id, status, notes = '') => {
      const response = await httpClient.put(`/appointments/${id}/status`, { status, notes });
      return response.data;
    },

    getPatientClinicalSummary: async (patientId) => {
      const response = await httpClient.get(`/doctors/patient/${patientId}`);
      return response.data;
    },

    getConversationWithPatient: async (patientId) => {
      const response = await httpClient.get(`/communications/patient/${patientId}`);
      return response.data;
    },

    sendMessageToPatient: async (messageData) => {
      const response = await httpClient.post('/communications', messageData);
      return response.data;
    },
  };
}

const defaultHospitalService = createHospitalService(
  api,
  resolveAppointmentRecoveryCapabilities()
);

export const getDepartments = defaultHospitalService.getDepartments;
export const getDepartmentDetails = defaultHospitalService.getDepartmentDetails;
export const getDepartmentDoctors = defaultHospitalService.getDepartmentDoctors;
export const getAllDoctors = defaultHospitalService.getAllDoctors;
export const createDoctor = defaultHospitalService.createDoctor;
export const getDoctorProfile = defaultHospitalService.getDoctorProfile;
export const bookAppointment = defaultHospitalService.bookAppointment;
export const getAppointmentAvailability = defaultHospitalService.getAppointmentAvailability;
export const getMyAppointments = defaultHospitalService.getMyAppointments;
export const cancelPatientAppointment = defaultHospitalService.cancelPatientAppointment;
export const reschedulePatientAppointment = defaultHospitalService.reschedulePatientAppointment;
export const reconcileAppointmentOperation = defaultHospitalService.reconcileAppointmentOperation;
export const getDoctorAppointments = defaultHospitalService.getDoctorAppointments;
export const updateAppointmentStatus = defaultHospitalService.updateAppointmentStatus;
export const getPatientClinicalSummary = defaultHospitalService.getPatientClinicalSummary;
export const getConversationWithPatient = defaultHospitalService.getConversationWithPatient;
export const sendMessageToPatient = defaultHospitalService.sendMessageToPatient;

export default defaultHospitalService;
