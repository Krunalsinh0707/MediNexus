import api from './api.js';

function createLocalAppointmentContractError(code, message) {
  const err = new Error(message);
  err.isLocalContractError = true;
  err.code = code;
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

export function createHospitalService(httpClient = api) {
  return {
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

    cancelPatientAppointment: async (appointmentId) => {
      assertPositiveIntegerId(appointmentId, 'appointment identifier');
      // BE-002 expects an empty POST body and derives patient ownership from bearer auth.
      const response = await httpClient.post(`/appointments/${appointmentId}/cancel`);
      return response.data;
    },

    reschedulePatientAppointment: async (appointmentId, payload = {}) => {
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
      const response = await httpClient.post(`/appointments/${appointmentId}/reschedule`, {
        appointment_date: appointmentDate,
        time_slot: timeSlot,
      });
      return response.data;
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

const defaultHospitalService = createHospitalService(api);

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
export const getDoctorAppointments = defaultHospitalService.getDoctorAppointments;
export const updateAppointmentStatus = defaultHospitalService.updateAppointmentStatus;
export const getPatientClinicalSummary = defaultHospitalService.getPatientClinicalSummary;
export const getConversationWithPatient = defaultHospitalService.getConversationWithPatient;
export const sendMessageToPatient = defaultHospitalService.sendMessageToPatient;

export default defaultHospitalService;
