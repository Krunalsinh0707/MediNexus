/**
 * Pure workflow, validation, provenance, and export-eligibility helpers for
 * MediNexus medical reports, OCR extraction, clinician review amendments,
 * and legacy screening PDF export.
 */

export const MAX_REPORT_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_REPORT_EXTENSIONS = Object.freeze(['.pdf', '.png', '.jpg', '.jpeg']);

export const ALLOWED_REPORT_MIME_TYPES = Object.freeze({
  '.pdf': Object.freeze(['application/pdf']),
  '.png': Object.freeze(['image/png']),
  '.jpg': Object.freeze(['image/jpeg']),
  '.jpeg': Object.freeze(['image/jpeg']),
});

export const REPORT_FILE_ACCEPT_ATTR =
  '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';

export const LEGACY_PDF_REPORT_TYPES = Object.freeze([
  'diabetes',
  'heart',
  'hypertension',
  'cbc',
]);

export const REVIEW_DECISION_STATUSES = Object.freeze([
  'APPROVED',
  'MODIFIED',
  'REJECTED',
]);

export const MEASUREMENT_PROVENANCE = Object.freeze({
  EXTRACTED: 'extracted',
  MANUAL: 'manual',
  CLINICIAN_VERIFIED: 'clinician_verified',
  MISSING: 'missing',
});

export const BACKEND_REPORT_CAPABILITIES = Object.freeze({
  originalDocumentEndpointAvailable: true,
  medicalReportPdfEndpointAvailable: true,
  imageOcrActiveInUploadRoute: true,
});

const isFiniteNumber = (val) => {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') {
    return false;
  }
  const num = Number(val);
  return Number.isFinite(num);
};

export const getFileExtension = (filename = '') => {
  const clean = String(filename || '').trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot).toLowerCase();
};

export const sanitizeDisplayFilename = (filename) => {
  if (typeof filename !== 'string') return '';
  const trimmed = filename.trim();
  if (!trimmed) return '';
  // Strip any accidental path segments so raw filesystem paths are never exposed.
  const segments = trimmed.split(/[/\\]+/).filter(Boolean);
  return segments.length > 0 ? segments[segments.length - 1] : '';
};

export const validateReportUploadFile = (file) => {
  if (!file || typeof file !== 'object') {
    return {
      ok: false,
      code: 'NO_FILE',
      error: 'Select a PDF, PNG, or JPG/JPEG medical report file before uploading.',
    };
  }

  const displayName = sanitizeDisplayFilename(file.name);
  if (!displayName) {
    return {
      ok: false,
      code: 'EMPTY_FILENAME',
      error: 'Selected file must have a valid filename.',
    };
  }

  const ext = getFileExtension(displayName);
  if (!ALLOWED_REPORT_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_TYPE',
      error: `Unsupported file type "${ext || 'unknown'}". Allowed formats: PDF, PNG, JPG, JPEG.`,
    };
  }

  const rawMime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  const allowedMimes = ALLOWED_REPORT_MIME_TYPES[ext] || [];
  if (rawMime && !allowedMimes.includes(rawMime)) {
    return {
      ok: false,
      code: 'MIME_MISMATCH',
      error: `File MIME type "${rawMime}" does not match "${ext}" (${allowedMimes.join(', ')}).`,
    };
  }

  if (!isFiniteNumber(file.size) || Number(file.size) <= 0) {
    return {
      ok: false,
      code: 'EMPTY_FILE',
      error: 'Selected file is empty (0 bytes). Choose a non-empty PDF, PNG, or JPG/JPEG file.',
    };
  }

  if (Number(file.size) > MAX_REPORT_UPLOAD_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      error: 'File size exceeds the 10 MB upload limit.',
    };
  }

  return {
    ok: true,
    fileMeta: {
      name: displayName,
      size: Number(file.size),
      extension: ext,
      mimeType: rawMime || allowedMimes[0] || '',
      isPdf: ext === '.pdf',
      isImage: ext === '.png' || ext === '.jpg' || ext === '.jpeg',
    },
  };
};

export const computeUploadProgress = (progressEvent) => {
  const loaded = isFiniteNumber(progressEvent?.loaded) ? Math.max(0, Number(progressEvent.loaded)) : 0;
  const total = isFiniteNumber(progressEvent?.total) && Number(progressEvent.total) > 0
    ? Number(progressEvent.total)
    : null;

  if (total === null) {
    return {
      measurable: false,
      loaded,
      total: null,
      percent: null,
    };
  }

  const pct = Math.min(100, Math.max(0, Math.round((loaded / total) * 100)));
  return {
    measurable: true,
    loaded,
    total,
    percent: pct,
  };
};

export const classifyUploadOutcomeOnError = (
  err,
  { phase = 'uploading', hadBytesSent = false } = {}
) => {
  if (!err) {
    return {
      message: 'Failed to upload report. Check My Reports before retrying if the request may have reached the server.',
      isAmbiguous: true,
      allowImmediateRetry: false,
    };
  }
  if (err.code === 'ERR_CANCELED' || err.name === 'CanceledError') {
    const ambiguousCancel = phase === 'processing' || Boolean(hadBytesSent);
    return {
      message: ambiguousCancel
        ? 'Upload was canceled after file data was sent. Check My Reports to confirm whether the server already saved it before re-uploading.'
        : 'Upload was canceled before transfer started.',
      isAmbiguous: ambiguousCancel,
      allowImmediateRetry: !ambiguousCancel,
    };
  }

  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  const serverDetail =
    typeof detail === 'string' && detail.trim()
      ? detail.trim()
      : detail && typeof detail.message === 'string' && detail.message.trim()
        ? detail.message.trim()
        : '';

  if (status === 401) {
    return {
      message: 'Your session has expired. Sign in again before uploading.',
      isAmbiguous: false,
      allowImmediateRetry: false,
    };
  }
  if (status === 403) {
    return {
      message: serverDetail || 'You are not authorized to upload reports for this account.',
      isAmbiguous: false,
      allowImmediateRetry: false,
    };
  }
  if (status === 413) {
    return {
      message: serverDetail || 'File size exceeds the 10 MB server limit.',
      isAmbiguous: false,
      allowImmediateRetry: true,
    };
  }
  if (status === 400 || status === 422) {
    return {
      message: serverDetail || 'The selected file was rejected by server validation. Verify format and contents.',
      isAmbiguous: false,
      allowImmediateRetry: true,
    };
  }
  if (status === 429) {
    return {
      message: 'Upload rate limit reached (max 10 reports per minute). Wait briefly before retrying.',
      isAmbiguous: false,
      allowImmediateRetry: true,
    };
  }
  if (status === 503 || status >= 500 || err?.code === 'ECONNABORTED' || (err?.message && err.message.includes('Network Error'))) {
    return {
      message:
        'The server response was interrupted or unavailable, so the upload outcome is uncertain. Check My Reports before uploading again to avoid duplicates.',
      isAmbiguous: true,
      allowImmediateRetry: false,
    };
  }

  const ambiguousFallback = phase === 'processing' || Boolean(hadBytesSent);
  return {
    message: serverDetail || 'Failed to confirm upload completion. Check My Reports before retrying.',
    isAmbiguous: ambiguousFallback,
    allowImmediateRetry: !ambiguousFallback,
  };
};

export const classifyUploadError = (err) => classifyUploadOutcomeOnError(err).message;

export const deriveUploadOutcomeState = (response, fileMeta = null) => {
  if (!response || typeof response !== 'object' || !isFiniteNumber(response.report_id)) {
    return {
      ok: false,
      status: 'invalid_response',
      reportId: null,
      extractedCount: 0,
      missingCount: 0,
      measurements: [],
      title: 'Upload Response Unconfirmed',
      summary: 'Server response did not confirm a saved report record. No extraction results are shown.',
    };
  }

  const rawParams =
    response.extracted_parameters && typeof response.extracted_parameters === 'object' && !Array.isArray(response.extracted_parameters)
      ? response.extracted_parameters
      : {};

  const measurements = buildMeasurementRows({
    extractedParameters: rawParams,
    reportSource: 'existing_upload',
  });

  const extractedCount = measurements.filter((m) => !m.isMissing).length;
  const missingCount = measurements.filter((m) => m.isMissing).length;

  if (extractedCount === 0) {
    const imageNote = fileMeta?.isImage
      ? 'Image OCR extraction is not yet active on the upload endpoint, so image uploads are queued directly for clinician review.'
      : 'Automated text extraction did not find structured measurements (for example, a scanned or non-standard layout).';

    return {
      ok: true,
      status: 'partial_or_unextracted',
      reportId: Number(response.report_id),
      extractedCount: 0,
      missingCount,
      measurements,
      title: 'Report Uploaded — Manual Review Required',
      summary: `${imageNote} No measurement values, units, or reference ranges were fabricated.`,
    };
  }

  if (missingCount > 0) {
    return {
      ok: true,
      status: 'partial_extraction',
      reportId: Number(response.report_id),
      extractedCount,
      missingCount,
      measurements,
      title: 'Report Uploaded — Partial Extraction',
      summary: `Extracted ${extractedCount} value(s); ${missingCount} field(s) were missing or unreadable. Missing fields remain blank for clinician review.`,
    };
  }

  return {
    ok: true,
    status: 'extracted',
    reportId: Number(response.report_id),
    extractedCount,
    missingCount: 0,
    measurements,
    title: 'Report Uploaded & Queued for Review',
    summary: `Extracted ${extractedCount} unverified value(s) from the document. Clinician review is required to verify values.`,
  };
};

const formatKeyLabel = (rawKey) => {
  const clean = String(rawKey || '').trim();
  if (!clean) return 'Parameter';
  return clean.replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
};

const normalizeRawMeasurementEntry = (key, rawEntry, defaultProvenance) => {
  // Structured measurement object contract (existing or proposed backend schema)
  if (rawEntry && typeof rawEntry === 'object' && !Array.isArray(rawEntry)) {
    const val = rawEntry.value;
    const isMissing = val === null || val === undefined || String(val).trim() === '';
    const rawSource = typeof rawEntry.source === 'string' ? rawEntry.source.trim().toLowerCase() : '';
    let provenance = defaultProvenance;
    if (isMissing) {
      provenance = MEASUREMENT_PROVENANCE.MISSING;
    } else if (rawSource === 'clinician_verified' || rawSource === 'verified') {
      provenance = MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED;
    } else if (rawSource === 'manual' || rawSource === 'clinician_entered' || rawSource === 'corrected') {
      provenance = MEASUREMENT_PROVENANCE.MANUAL;
    } else if (rawSource === 'extracted' || rawSource === 'ocr') {
      provenance = MEASUREMENT_PROVENANCE.EXTRACTED;
    }

    const unit = typeof rawEntry.unit === 'string' && rawEntry.unit.trim() ? rawEntry.unit.trim() : null;
    const referenceRange =
      typeof rawEntry.reference_range === 'string' && rawEntry.reference_range.trim()
        ? rawEntry.reference_range.trim()
        : null;
    const evaluation =
      typeof rawEntry.status === 'string' && rawEntry.status.trim()
        ? rawEntry.status.trim()
        : typeof rawEntry.evaluation === 'string' && rawEntry.evaluation.trim()
          ? rawEntry.evaluation.trim()
          : null;

    return {
      key,
      label: typeof rawEntry.label === 'string' && rawEntry.label.trim() ? rawEntry.label.trim() : formatKeyLabel(key),
      value: isMissing ? null : val,
      displayValue: isMissing ? 'Missing' : String(val),
      unit,
      referenceRange,
      evaluation: evaluation || (isMissing ? 'Missing' : provenance === MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED ? 'Verified' : 'Unverified'),
      provenance,
      isMissing,
    };
  }

  // Flat primitive value (current backend schema: { glucose: 110, ... })
  const isMissing = rawEntry === null || rawEntry === undefined || String(rawEntry).trim() === '';
  return {
    key,
    label: formatKeyLabel(key),
    value: isMissing ? null : rawEntry,
    displayValue: isMissing ? 'Missing' : String(rawEntry),
    unit: null,
    referenceRange: null,
    evaluation: isMissing
      ? 'Missing'
      : defaultProvenance === MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED
        ? 'Verified'
        : defaultProvenance === MEASUREMENT_PROVENANCE.MANUAL
          ? 'Clinician entered'
          : 'Unverified',
    provenance: isMissing ? MEASUREMENT_PROVENANCE.MISSING : defaultProvenance,
    isMissing,
  };
};

export const getProvenanceBadgeMeta = (provenance) => {
  switch (provenance) {
    case MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED:
      return {
        label: 'Clinician Verified',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case MEASUREMENT_PROVENANCE.MANUAL:
      return {
        label: 'Clinician Entered',
        badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      };
    case MEASUREMENT_PROVENANCE.MISSING:
      return {
        label: 'Missing / Not Extracted',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case MEASUREMENT_PROVENANCE.EXTRACTED:
    default:
      return {
        label: 'OCR Extracted (Unverified)',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
};

/**
 * Build display rows for extracted, missing, manually entered, and clinician-verified
 * report measurements without inventing units, reference ranges, or missing values.
 */
export const buildMeasurementRows = ({
  extractedParameters = null,
  doctorReview = null,
  reportSource = 'existing_upload',
} = {}) => {
  const baseParams =
    extractedParameters && typeof extractedParameters === 'object' && !Array.isArray(extractedParameters)
      ? extractedParameters
      : {};

  const correctedParams =
    doctorReview?.corrected_parameters &&
    typeof doctorReview.corrected_parameters === 'object' &&
    !Array.isArray(doctorReview.corrected_parameters)
      ? doctorReview.corrected_parameters
      : {};

  const reviewSigned = Boolean(doctorReview);
  const reviewApproved =
    reviewSigned && ['APPROVED', 'MODIFIED'].includes(String(doctorReview.review_status || '').toUpperCase());

  const defaultBaseProvenance =
    reportSource === 'hospital'
      ? MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED
      : reviewApproved
        ? MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED
        : MEASUREMENT_PROVENANCE.EXTRACTED;

  const allKeys = Array.from(new Set([...Object.keys(baseParams), ...Object.keys(correctedParams)]));
  return allKeys.map((key) => {
    if (Object.prototype.hasOwnProperty.call(correctedParams, key)) {
      return normalizeRawMeasurementEntry(
        key,
        correctedParams[key],
        MEASUREMENT_PROVENANCE.CLINICIAN_VERIFIED
      );
    }
    return normalizeRawMeasurementEntry(key, baseParams[key], defaultBaseProvenance);
  });
};

export const deriveOriginalDocumentState = (
  report,
  capabilities = BACKEND_REPORT_CAPABILITIES
) => {
  const safeFilename = sanitizeDisplayFilename(report?.original_filename);
  const isHospitalIssued = report?.report_source === 'hospital';

  if (isHospitalIssued && !safeFilename) {
    return {
      hasOriginalFile: false,
      displayFilename: null,
      canPreview: false,
      canDownload: false,
      statusMessage: 'Hospital-authored digital record (no external uploaded document).',
    };
  }

  if (!safeFilename) {
    return {
      hasOriginalFile: false,
      displayFilename: null,
      canPreview: false,
      canDownload: false,
      statusMessage: 'Original uploaded filename is unavailable on this record.',
    };
  }

  const endpointEnabled = Boolean(capabilities?.originalDocumentEndpointAvailable);
  return {
    hasOriginalFile: true,
    displayFilename: safeFilename,
    canPreview: endpointEnabled,
    canDownload: endpointEnabled,
    statusMessage: endpointEnabled
      ? `Original file ready: ${safeFilename}`
      : 'Original document preview/download is unavailable until the authorized backend retrieval endpoint is implemented.',
  };
};

export const derivePdfExportEligibility = ({
  report,
  reportCategory = 'medical_report',
  actorRole = 'patient',
  currentUserId = null,
} = {}) => {
  if (!report || typeof report !== 'object') {
    return { allowed: false, reason: 'No report selected.' };
  }

  if (reportCategory !== 'legacy_screening') {
    const reportId = Number(report.report_id ?? report.id);
    if (!Number.isSafeInteger(reportId) || reportId <= 0) {
      return { allowed: false, reason: 'Valid medical report ID is required for PDF export.' };
    }
    return { allowed: true, reportId, reportType: 'medical_report',
      filename: `medical-report-${reportId}.pdf`, reason: null };
  }

  const reportType = String(report.type || report.report_type || '').trim().toLowerCase();
  if (!LEGACY_PDF_REPORT_TYPES.includes(reportType)) {
    return {
      allowed: false,
      reason: `PDF export is only supported for ${LEGACY_PDF_REPORT_TYPES.join(', ')} screening records.`,
    };
  }

  const parsedId = Number(report.id);
  if (!Number.isSafeInteger(parsedId) || parsedId <= 0) {
    return {
      allowed: false,
      reason: 'Valid numeric report identifier is required for PDF export.',
    };
  }

  const normalizedRole = String(actorRole || '').trim().toLowerCase();
  if (!['patient', 'user'].includes(normalizedRole)) {
    return {
      allowed: false,
      reason: 'Verified /reports/pdf/{type}/{id} export is restricted to the owning patient account.',
    };
  }

  if (report.user_id != null && currentUserId != null && Number(report.user_id) !== Number(currentUserId)) {
    return {
      allowed: false,
      reason: 'You are not authorized to export another patient’s report PDF.',
    };
  }

  return {
    allowed: true,
    reportType,
    reportId: parsedId,
    filename: `${reportType}_report_${parsedId}.pdf`,
    reason: null,
  };
};

export const classifyPdfDownloadError = async (err) => {
  if (!err) return 'Failed to download PDF report.';
  if (err.code === 'INVALID_PDF_REQUEST') {
    return err.message || 'PDF export is unavailable for this report.';
  }
  if (err.code === 'INVALID_PDF_RESPONSE') {
    return err.message || 'Server returned an empty or invalid PDF document.';
  }

  const status = err?.response?.status;
  let serverDetail = '';
  const data = err?.response?.data;

  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text();
      if (text) {
        const parsed = JSON.parse(text);
        if (typeof parsed?.detail === 'string') serverDetail = parsed.detail;
        else if (typeof parsed?.detail?.message === 'string') serverDetail = parsed.detail.message;
      }
    } catch {
      // Ignore non-JSON error blob
    }
  } else if (typeof data?.detail === 'string') {
    serverDetail = data.detail;
  } else if (typeof data?.detail?.message === 'string') {
    serverDetail = data.detail.message;
  }

  if (status === 401) {
    return 'Your session has expired. Sign in again to download this PDF.';
  }
  if (status === 403 || status === 404) {
    return serverDetail || 'This report PDF is unavailable or not authorized for your account.';
  }
  if (status === 400) {
    return serverDetail || 'Unsupported report type for PDF export.';
  }
  if (status >= 500) {
    return 'Server failed to generate the PDF report. Please retry later.';
  }
  if (err?.message && err.message.includes('Network Error')) {
    return 'Network error while downloading the PDF report. Check your connection and retry.';
  }
  return serverDetail || 'Unable to download PDF report. Please try again.';
};

export const isSignedReportReadOnly = (report) => Boolean(report?.doctor_review);

export const buildInitialParameterCorrectionRows = (rawParams = {}) => {
  if (!rawParams || typeof rawParams !== 'object' || Array.isArray(rawParams)) {
    return [];
  }
  return Object.entries(rawParams).map(([key, value]) => ({
    key,
    value:
      value && typeof value === 'object' && !Array.isArray(value)
        ? value.value ?? ''
        : value ?? '',
    unit:
      value && typeof value === 'object' && !Array.isArray(value) && typeof value.unit === 'string'
        ? value.unit
        : '',
  }));
};

export const serializeParameterCorrections = (rows = []) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: true, correctedParameters: null };
  }
  const result = {};
  for (const row of rows) {
    const cleanKey = String(row?.key ?? '').trim();
    const rawVal = String(row?.value ?? '').trim();
    if (!cleanKey && !rawVal) continue;
    if (!cleanKey) {
      return { ok: false, error: 'Parameter name cannot be blank when a value is entered.' };
    }
    if (!rawVal) {
      result[cleanKey] = null;
      continue;
    }
    const asNumber = Number(rawVal);
    const cleanUnit = String(row?.unit ?? '').trim();
    const parsedVal = Number.isFinite(asNumber) && !/^0\d+$/.test(rawVal) ? asNumber : rawVal;
    result[cleanKey] = cleanUnit ? { value: parsedVal, unit: cleanUnit, source: 'clinician_verified' } : parsedVal;
  }
  return {
    ok: true,
    correctedParameters: Object.keys(result).length > 0 ? result : null,
  };
};

export const validateReviewAmendmentPayload = ({
  expectedRevisionNumber,
  reviewStatus,
  clinicalNotes,
  finalAssessment,
  correctedParameters = null,
  amendmentReason,
} = {}) => {
  const revNum = Number(expectedRevisionNumber);
  if (!Number.isSafeInteger(revNum) || revNum < 1) {
    return { ok: false, error: 'Valid existing revision number is required before amending.' };
  }

  const status = String(reviewStatus || '').trim().toUpperCase();
  if (!REVIEW_DECISION_STATUSES.includes(status)) {
    return { ok: false, error: 'Select a valid review decision (APPROVED, MODIFIED, or REJECTED).' };
  }

  const reason = String(amendmentReason ?? '').trim();
  if (!reason) {
    return { ok: false, error: 'An explicit amendment reason is required to sign a revision.' };
  }

  const notes = String(clinicalNotes ?? '').trim();
  const assessment = String(finalAssessment ?? '').trim();
  if (!notes && !assessment) {
    return { ok: false, error: 'Clinical notes or final assessment must be provided for a signed amendment.' };
  }

  return {
    ok: true,
    payload: {
      expected_revision_number: revNum,
      review_status: status,
      clinical_notes: notes || null,
      final_assessment: assessment || null,
      corrected_parameters: correctedParameters ?? null,
      amendment_reason: reason,
    },
  };
};
