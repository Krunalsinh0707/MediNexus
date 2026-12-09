import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MAX_REPORT_UPLOAD_BYTES,
  MEASUREMENT_PROVENANCE,
  buildMeasurementRows,
  classifyPdfDownloadError,
  classifyUploadError,
  classifyUploadOutcomeOnError,
  computeUploadProgress,
  deriveOriginalDocumentState,
  derivePdfExportEligibility,
  deriveUploadOutcomeState,
  isSignedReportReadOnly,
  serializeParameterCorrections,
  validateReportUploadFile,
  validateReviewAmendmentPayload,
} from './medicalReportWorkflow.js';
import { createMedicalReportsService } from '../services/medicalReportsService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (relPath) => fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

test('invalid uploads: rejects missing, empty, unsupported type, MIME mismatch, and >10MB files while accepting valid PDF/images', () => {
  assert.equal(validateReportUploadFile(null).code, 'NO_FILE');
  assert.equal(validateReportUploadFile({ name: '   ', size: 100, type: 'application/pdf' }).code, 'EMPTY_FILENAME');
  assert.equal(validateReportUploadFile({ name: 'report.exe', size: 100, type: 'application/octet-stream' }).code, 'UNSUPPORTED_TYPE');
  assert.equal(validateReportUploadFile({ name: 'scan.webp', size: 100, type: 'image/webp' }).code, 'UNSUPPORTED_TYPE');
  assert.equal(validateReportUploadFile({ name: 'report.pdf', size: 100, type: 'text/plain' }).code, 'MIME_MISMATCH');
  assert.equal(validateReportUploadFile({ name: 'empty.pdf', size: 0, type: 'application/pdf' }).code, 'EMPTY_FILE');
  assert.equal(
    validateReportUploadFile({
      name: 'oversize.pdf',
      size: MAX_REPORT_UPLOAD_BYTES + 1,
      type: 'application/pdf',
    }).code,
    'FILE_TOO_LARGE'
  );

  const validPdf = validateReportUploadFile({ name: 'C:\\fakepath\\lab.pdf', size: 2048, type: 'application/pdf' });
  assert.equal(validPdf.ok, true);
  assert.equal(validPdf.fileMeta.name, 'lab.pdf');
  assert.equal(validPdf.fileMeta.isPdf, true);

  const validJpg = validateReportUploadFile({ name: 'scan.JPEG', size: 5120, type: 'image/jpeg' });
  assert.equal(validJpg.ok, true);
  assert.equal(validJpg.fileMeta.isImage, true);
});

test('upload progress & duplicate submission prevention: tracks real bytes and guards synchronous double-submit', () => {
  assert.deepEqual(computeUploadProgress({ loaded: 500, total: 1000 }), {
    measurable: true,
    loaded: 500,
    total: 1000,
    percent: 50,
  });
  assert.deepEqual(computeUploadProgress({ loaded: 250, total: 0 }), {
    measurable: false,
    loaded: 250,
    total: null,
    percent: null,
  });

  const ownFlowSrc = readSrc('pages/patient/OwnReportFlow.jsx');
  assert.match(ownFlowSrc, /inFlightRef\.current/);
  assert.doesNotMatch(ownFlowSrc, /stepDelays/);
  assert.match(readSrc('pages/doctor/DoctorReports.jsx'), /submitInFlightRef\.current/);
  assert.match(readSrc('components/PatientDashboard/SubmitReportModal.jsx'), /inFlightRef\.current/);
});

test('failed OCR and partial extraction: handles empty/image/partial results without fabricating values', () => {
  const invalidResp = deriveUploadOutcomeState(null);
  assert.equal(invalidResp.ok, false);
  assert.equal(invalidResp.extractedCount, 0);

  const imageUploadEmpty = deriveUploadOutcomeState(
    { report_id: 42, extracted_parameters: {} },
    { isImage: true, isPdf: false }
  );
  assert.equal(imageUploadEmpty.ok, true);
  assert.equal(imageUploadEmpty.status, 'partial_or_unextracted');
  assert.match(imageUploadEmpty.summary, /image ocr extraction is not yet active/i);

  const partialPdf = deriveUploadOutcomeState(
    { report_id: 43, extracted_parameters: { Glucose: 112, BloodPressure: null } },
    { isImage: false, isPdf: true }
  );
  assert.equal(partialPdf.ok, true);
  assert.equal(partialPdf.status, 'partial_extraction');
  assert.equal(partialPdf.extractedCount, 1);
  assert.equal(partialPdf.missingCount, 1);

  assert.match(classifyUploadError({ response: { status: 413 } }), /10 MB/i);
  assert.match(classifyUploadError({ response: { status: 429 } }), /rate limit/i);
  assert.match(classifyUploadError({ response: { status: 503 } }), /outcome is uncertain/i);

  // Ambiguous response-loss & late cancellation must block blind immediate retry
  const ambiguous500 = classifyUploadOutcomeOnError({ response: { status: 500 } }, { phase: 'processing', hadBytesSent: true });
  assert.equal(ambiguous500.isAmbiguous, true);
  assert.equal(ambiguous500.allowImmediateRetry, false);

  const ambiguousNetwork = classifyUploadOutcomeOnError({ message: 'Network Error' }, { phase: 'uploading', hadBytesSent: true });
  assert.equal(ambiguousNetwork.isAmbiguous, true);
  assert.equal(ambiguousNetwork.allowImmediateRetry, false);

  const lateCancel = classifyUploadOutcomeOnError({ code: 'ERR_CANCELED' }, { phase: 'processing', hadBytesSent: true });
  assert.equal(lateCancel.isAmbiguous, true);
  assert.equal(lateCancel.allowImmediateRetry, false);

  const preSendCancel = classifyUploadOutcomeOnError({ code: 'ERR_CANCELED' }, { phase: 'uploading', hadBytesSent: false });
  assert.equal(preSendCancel.isAmbiguous, false);
  assert.equal(preSendCancel.allowImmediateRetry, true);

  const validation422 = classifyUploadOutcomeOnError({ response: { status: 422 } });
  assert.equal(validation422.isAmbiguous, false);
  assert.equal(validation422.allowImmediateRetry, true);
});

test('missing measurement values: distinguishes extracted, missing, manual, and clinician-verified without inventing units or ranges', () => {
  const rows = buildMeasurementRows({
    extractedParameters: {
      Glucose: 115,
      Insulin: null,
      Hemoglobin: { value: 13.8, unit: 'g/dL', reference_range: '13.0-17.0 g/dL', source: 'manual' },
    },
    doctorReview: {
      review_status: 'MODIFIED',
      corrected_parameters: {
        Glucose: { value: 118, unit: 'mg/dL', source: 'clinician_verified' },
      },
    },
    reportSource: 'existing_upload',
  });

  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(byKey.Glucose.provenance, MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED);
  assert.equal(byKey.Glucose.unit, 'mg/dL');
  assert.equal(byKey.Insulin.provenance, MEASUREMENT_PROVENANCE.MISSING);
  assert.equal(byKey.Insulin.displayValue, 'Missing');
  assert.equal(byKey.Insulin.unit, null);
  assert.equal(byKey.Insulin.referenceRange, null);
  assert.equal(byKey.Hemoglobin.provenance, MEASUREMENT_PROVENANCE.MANUAL);

  const unverifiedRows = buildMeasurementRows({
    extractedParameters: { Glucose: 110 },
    reportSource: 'existing_upload',
  });
  assert.equal(unverifiedRows[0].provenance, MEASUREMENT_PROVENANCE.EXTRACTED);
  assert.equal(unverifiedRows[0].unit, null);
  assert.equal(unverifiedRows[0].referenceRange, null);

  // Confirm ReportDetailModal no longer fabricates frontend reference ranges or units
  const modalSrc = readSrc('components/ReportDetailModal.jsx');
  assert.doesNotMatch(modalSrc, /REFERENCE_RANGES/);
});

test('authorized medical downloads use report IDs and never expose storage paths', () => {
  const docState = deriveOriginalDocumentState({
    report_source: 'existing_upload',
    original_filename: 'C:\\secret\\uploads\\reports\\patient_panel.pdf',
    file_path: 'reports/user_1_abc.pdf',
  });
  assert.equal(docState.hasOriginalFile, true);
  assert.equal(docState.displayFilename, 'patient_panel.pdf');
  assert.equal(docState.canPreview, true);
  assert.equal(docState.canDownload, true);
  assert.doesNotMatch(docState.displayFilename, /reports\/|C:\\/);

  // The installed backend authorizes report PDF retrieval per request.
  const medicalPdf = derivePdfExportEligibility({
    report: { id: 10 },
    reportCategory: 'medical_report',
    actorRole: 'patient',
    currentUserId: 1,
  });
  assert.equal(medicalPdf.allowed, true);
  assert.equal(medicalPdf.filename, 'medical-report-10.pdf');

  // Doctor viewing patient's legacy report cannot use patient-scoped /reports/pdf/{type}/{id}
  const doctorPdf = derivePdfExportEligibility({
    report: { id: 10, type: 'diabetes', user_id: 5 },
    reportCategory: 'legacy_screening',
    actorRole: 'doctor',
    currentUserId: 99,
  });
  assert.equal(doctorPdf.allowed, false);

  // Different patient user_id denied
  const otherPatientPdf = derivePdfExportEligibility({
    report: { id: 10, type: 'heart', user_id: 5 },
    reportCategory: 'legacy_screening',
    actorRole: 'patient',
    currentUserId: 6,
  });
  assert.equal(otherPatientPdf.allowed, false);

  // Owning patient for supported legacy screening type is allowed
  const allowedPdf = derivePdfExportEligibility({
    report: { id: 10, type: 'diabetes', user_id: 5 },
    reportCategory: 'legacy_screening',
    actorRole: 'patient',
    currentUserId: 5,
  });
  assert.equal(allowedPdf.allowed, true);
  assert.equal(allowedPdf.filename, 'diabetes_report_10.pdf');
});

test('PDF download failures: rejects invalid inputs, non-PDF/empty blobs, and classifies server errors', async () => {
  let called = false;
  const service = createMedicalReportsService({
    get: async () => {
      called = true;
      return { data: new Blob([], { type: 'application/pdf' }), headers: { 'content-type': 'application/pdf' } };
    },
  });

  await assert.rejects(() => service.exportLegacyReportPdf('medical', 1), { code: 'INVALID_PDF_REQUEST' });
  await assert.rejects(() => service.exportLegacyReportPdf('diabetes', -3), { code: 'INVALID_PDF_REQUEST' });
  assert.equal(called, false);

  await assert.rejects(() => service.exportLegacyReportPdf('diabetes', 1), { code: 'INVALID_PDF_RESPONSE' });
  assert.equal(called, true);

  const jsonTypeService = createMedicalReportsService({
    get: async () => ({
      data: new Blob(['{"detail":"Not found"}'], { type: 'application/json' }),
      headers: { 'content-type': 'application/json' },
    }),
  });
  await assert.rejects(() => jsonTypeService.exportLegacyReportPdf('heart', 2), { code: 'INVALID_PDF_RESPONSE' });

  assert.match(await classifyPdfDownloadError({ response: { status: 401 } }), /session has expired/i);
  assert.match(await classifyPdfDownloadError({ response: { status: 404 } }), /unavailable or not authorized/i);
  assert.match(await classifyPdfDownloadError({ response: { status: 500 } }), /failed to generate/i);
});

test('medical document retrieval requires a safe ID and verified blob media type', async () => {
  const requests = [];
  const service = createMedicalReportsService({
    get: async (path, config) => {
      requests.push([path, config]);
      return { data: new Blob(['%PDF-test'], { type: 'application/pdf' }) };
    },
  });
  await assert.rejects(() => service.downloadMedicalReportDocument('../1'), { code: 'INVALID_DOCUMENT_REQUEST' });
  assert.equal(requests.length, 0);
  const document = await service.downloadMedicalReportDocument(7, 'file');
  assert.equal(document.filename, 'medical-report-7.pdf');
  assert.deepEqual(requests[0], ['/medical-reports/7/file', { responseType: 'blob' }]);
  const pdf = await service.downloadMedicalReportDocument(7, 'pdf');
  assert.equal(pdf.filename, 'medical-report-7.pdf');
  assert.deepEqual(requests[1], ['/medical-reports/7/pdf', { responseType: 'blob' }]);
  const invalid = createMedicalReportsService({ get: async () => ({ data: new Blob(['<html>'], { type: 'text/html' }) }) });
  await assert.rejects(() => invalid.downloadMedicalReportDocument(7), { code: 'INVALID_DOCUMENT_RESPONSE' });
});

test('signed records read-only & amendment validation + research-only ML restrictions', () => {
  assert.equal(isSignedReportReadOnly({ doctor_review: { review_status: 'APPROVED' } }), true);
  assert.equal(isSignedReportReadOnly({ doctor_review: null }), false);

  const missingReason = validateReviewAmendmentPayload({
    expectedRevisionNumber: 1,
    reviewStatus: 'MODIFIED',
    clinicalNotes: 'Updated',
    finalAssessment: 'Updated assessment',
    amendmentReason: '   ',
  });
  assert.equal(missingReason.ok, false);

  const validAmendment = validateReviewAmendmentPayload({
    expectedRevisionNumber: 2,
    reviewStatus: 'MODIFIED',
    clinicalNotes: 'Corrected glucose note',
    finalAssessment: 'Fasting glucose amended',
    correctedParameters: { glucose: 108 },
    amendmentReason: 'Lab unit clarification',
  });
  assert.equal(validAmendment.ok, true);
  assert.equal(validAmendment.payload.expected_revision_number, 2);

  const serialized = serializeParameterCorrections([
    { key: 'glucose', value: '108', unit: 'mg/dL' },
    { key: 'insulin', value: '', unit: '' },
  ]);
  assert.equal(serialized.ok, true);
  assert.deepEqual(serialized.correctedParameters, {
    glucose: { value: 108, unit: 'mg/dL', source: 'clinician_verified' },
    insulin: null,
  });

  // Verify routine patient-facing ML inference endpoints are not invoked by patient upload/report views
  for (const rel of ['pages/patient/OwnReportFlow.jsx', 'pages/patient/MyReports.jsx', 'components/ReportDetailModal.jsx']) {
    const src = readSrc(rel);
    assert.doesNotMatch(src, /\/ml\/train-custom|\/predict/i);
  }
});
