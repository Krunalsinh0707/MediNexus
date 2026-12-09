import api from './api.js';
import { LEGACY_PDF_REPORT_TYPES } from '../reports/medicalReportWorkflow.js';

export const createMedicalReportsService = (httpClient = api) => ({
  async downloadMedicalReportDocument(reportId, format = 'file') {
    const id = Number(reportId);
    if (!Number.isSafeInteger(id) || id <= 0 || !['file', 'pdf'].includes(format)) {
      const error = new Error('A valid report and document format are required.');
      error.code = 'INVALID_DOCUMENT_REQUEST';
      throw error;
    }
    const response = await httpClient.get(`/medical-reports/${id}/${format}`, { responseType: 'blob' });
    const blob = response?.data;
    const type = String(blob?.type || response?.headers?.['content-type'] || '').toLowerCase();
    const allowed = format === 'pdf'
      ? ['application/pdf']
      : ['application/pdf', 'image/png', 'image/jpeg'];
    if (!(blob instanceof Blob) || blob.size === 0 || !allowed.some((item) => type.startsWith(item))) {
      const error = new Error('The server returned an invalid report document.');
      error.code = 'INVALID_DOCUMENT_RESPONSE';
      throw error;
    }
    return { blob, filename: `medical-report-${id}.${format === 'pdf' ? 'pdf' :
      type.startsWith('application/pdf') ? 'pdf' : type.startsWith('image/png') ? 'png' : 'jpg'}` };
  },
  async getMyReports() {
    const response = await httpClient.get('/medical-reports/my');
    return response.data;
  },

  async uploadReportFile(file, reportTitle = '', options = {}) {
    const formData = new FormData();
    formData.append('file', file);
    if (reportTitle) formData.append('report_title', reportTitle);

    const config = {
      headers: { 'Content-Type': 'multipart/form-data' },
    };
    if (typeof options.onUploadProgress === 'function') {
      config.onUploadProgress = options.onUploadProgress;
    }
    if (options.signal) {
      config.signal = options.signal;
    }

    const response = await httpClient.post('/medical-reports/upload', formData, config);
    return response.data;
  },

  async createHospitalReport(reportData) {
    const response = await httpClient.post('/medical-reports/hospital', reportData);
    return response.data;
  },

  async getReportsPendingReview() {
    const response = await httpClient.get('/medical-reports/doctor/queue');
    return response.data;
  },

  async submitDoctorReview(reportId, reviewData) {
    const response = await httpClient.post(`/medical-reports/${reportId}/review`, reviewData);
    return response.data;
  },

  async getReportReviewRevisions(reportId) {
    const response = await httpClient.get(`/medical-reports/${reportId}/review/revisions`);
    return response.data;
  },

  async amendReportReview(reportId, amendmentPayload) {
    const response = await httpClient.post(
      `/medical-reports/${reportId}/review/revisions`,
      amendmentPayload
    );
    return response.data;
  },

  async getPatientReports(patientId) {
    const response = await httpClient.get(`/medical-reports/patient/${patientId}`);
    return response.data;
  },

  async submitReportForReview(reportId, doctorId = null, notes = '') {
    const response = await httpClient.post(`/medical-reports/${reportId}/request-review`, {
      doctor_id: doctorId,
      notes,
    });
    return response.data;
  },

  async exportLegacyReportPdf(reportType, reportId) {
    const normalizedType = String(reportType || '').trim().toLowerCase();
    const numericId = Number(reportId);
    if (!LEGACY_PDF_REPORT_TYPES.includes(normalizedType)) {
      const error = new Error(
        `PDF export is only supported for ${LEGACY_PDF_REPORT_TYPES.join(', ')} reports.`
      );
      error.code = 'INVALID_PDF_REQUEST';
      throw error;
    }
    if (!Number.isSafeInteger(numericId) || numericId <= 0) {
      const error = new Error('A valid positive report ID is required to export a PDF.');
      error.code = 'INVALID_PDF_REQUEST';
      throw error;
    }

    const response = await httpClient.get(
      `/reports/pdf/${encodeURIComponent(normalizedType)}/${encodeURIComponent(numericId)}`,
      { responseType: 'blob' }
    );

    const blob = response?.data;
    const contentType = String(
      blob?.type || response?.headers?.['content-type'] || ''
    ).toLowerCase();

    if (!blob || (typeof blob.size === 'number' && blob.size === 0)) {
      const error = new Error('The server returned an empty PDF document.');
      error.code = 'INVALID_PDF_RESPONSE';
      throw error;
    }
    if (contentType && !contentType.includes('application/pdf')) {
      const error = new Error('Server did not return a valid PDF payload.');
      error.code = 'INVALID_PDF_RESPONSE';
      throw error;
    }

    return {
      blob,
      filename: `${normalizedType}_report_${numericId}.pdf`,
    };
  },
});

const defaultService = createMedicalReportsService(api);

export const getMyReports = (...args) => defaultService.getMyReports(...args);
export const uploadReportFile = (...args) => defaultService.uploadReportFile(...args);
export const createHospitalReport = (...args) => defaultService.createHospitalReport(...args);
export const getReportsPendingReview = (...args) => defaultService.getReportsPendingReview(...args);
export const submitDoctorReview = (...args) => defaultService.submitDoctorReview(...args);
export const getReportReviewRevisions = (...args) => defaultService.getReportReviewRevisions(...args);
export const amendReportReview = (...args) => defaultService.amendReportReview(...args);
export const getPatientReports = (...args) => defaultService.getPatientReports(...args);
export const submitReportForReview = (...args) => defaultService.submitReportForReview(...args);
export const exportLegacyReportPdf = (...args) => defaultService.exportLegacyReportPdf(...args);
export const downloadMedicalReportDocument = (...args) => defaultService.downloadMedicalReportDocument(...args);
