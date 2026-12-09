import React, { useEffect, useState } from 'react';
import {
  X, Calendar, Building, User, FileText, Download, Eye,
  AlertTriangle, ShieldCheck, Activity, Clock, History, Info
} from 'lucide-react';
import {
  deriveMlModelDisclaimer,
  deriveRiskBadgeState,
  parseExtractionConfidence,
  parseModelProbability
} from './clinicalDisplayHelpers';
import {
  buildMeasurementRows,
  classifyPdfDownloadError,
  deriveOriginalDocumentState,
  derivePdfExportEligibility,
  getProvenanceBadgeMeta
} from '../reports/medicalReportWorkflow';
import {
  downloadMedicalReportDocument,
  exportLegacyReportPdf,
  getReportReviewRevisions
} from '../services/medicalReportsService';
import { extractApiErrorMessage } from '../pages/authFormUtils';

const triggerBlobDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

const ReportDetailModal = ({
  report,
  isOpen,
  onClose,
  reportCategory = 'medical_report',
  actorRole = 'patient',
  currentUserId = null,
}) => {
  const [revisions, setRevisions] = useState([]);
  const [loadingRevisions, setLoadingRevisions] = useState(false);
  const [revisionsError, setRevisionsError] = useState('');
  const [showRevisions, setShowRevisions] = useState(false);

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [documentBusy, setDocumentBusy] = useState(false);
  const [documentError, setDocumentError] = useState('');

  useEffect(() => {
    setRevisions([]);
    setRevisionsError('');
    setShowRevisions(false);
    setPdfError('');
    setDownloadingPdf(false);
    setDocumentError('');
  }, [report?.id, isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !report) return null;

  const isLegacyScreening = reportCategory === 'legacy_screening';
  const rawParams =
    report.extracted_parameters ||
    report.extracted_json ||
    report.parameters ||
    report.cbc ||
    {};

  const measurementRows = buildMeasurementRows({
    extractedParameters: rawParams,
    doctorReview: report.doctor_review,
    reportSource: isLegacyScreening ? 'legacy_screening' : report.report_source || 'existing_upload',
  });

  const extractionConfidence = parseExtractionConfidence(
    report.extraction_confidence ?? report.confidence_score
  );
  const originalDoc = deriveOriginalDocumentState(report);
  const pdfEligibility = derivePdfExportEligibility({
    report,
    reportCategory,
    actorRole,
    currentUserId,
  });

  const aiBlock = report.ai_analysis || (isLegacyScreening
    ? {
        model_name: `${report.category || report.type || 'Screening'} Model`,
        prediction:
          report.diabetes_prediction ||
          report.prediction ||
          report.interpretation?.summary ||
          'Screening Record',
        probability: report.probability,
        risk_level: report.risk_level,
      }
    : null);

  const riskBadge = deriveRiskBadgeState(aiBlock?.risk_level);
  const aiProb = parseModelProbability(aiBlock?.probability);
  const mlDisclaimer = deriveMlModelDisclaimer({
    modelName: aiBlock?.model_name,
    departmentSlug: aiBlock?.department_slug,
    reportType: report.report_type,
    assessmentType: report.type || report.category,
  });

  const handleLoadRevisions = async () => {
    if (showRevisions) {
      setShowRevisions(false);
      return;
    }
    if (loadingRevisions || !report.id) return;
    setShowRevisions(true);
    setLoadingRevisions(true);
    setRevisionsError('');
    try {
      const data = await getReportReviewRevisions(report.id);
      setRevisions(Array.isArray(data) ? data : []);
    } catch (err) {
      setRevisions([]);
      setRevisionsError(extractApiErrorMessage(err, 'Unable to load signed review revision history.'));
    } finally {
      setLoadingRevisions(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!pdfEligibility.allowed || downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError('');
    try {
      const { blob, filename } = isLegacyScreening
        ? await exportLegacyReportPdf(pdfEligibility.reportType, pdfEligibility.reportId)
        : await downloadMedicalReportDocument(pdfEligibility.reportId, 'pdf');
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setPdfError(await classifyPdfDownloadError(err));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleOriginalDocument = async (preview = false) => {
    if (!originalDoc.canDownload || documentBusy) return;
    const tab = preview ? window.open('', '_blank') : null;
    if (preview && !tab) {
      setDocumentError('Preview was blocked by the browser. Download the original instead.');
      return;
    }
    if (tab) tab.opener = null;
    setDocumentBusy(true);
    setDocumentError('');
    try {
      const { blob, filename } = await downloadMedicalReportDocument(report.report_id ?? report.id);
      if (preview) {
        const url = URL.createObjectURL(blob);
        tab.location.replace(url);
        setTimeout(() => URL.revokeObjectURL(url), 300000);
      } else {
        triggerBlobDownload(blob, filename);
      }
    } catch (err) {
      if (tab) tab.close();
      setDocumentError(err?.response
        ? await classifyPdfDownloadError(err)
        : err?.message || 'Unable to open the original document.');
    } finally {
      setDocumentBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-detail-modal-title"
        className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-3xl w-full my-8 overflow-hidden transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="bg-[#F8FAFC] px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                {isLegacyScreening
                  ? 'Legacy Screening Record (Research / Unverified)'
                  : report.report_source === 'hospital'
                    ? 'Hospital Medical Record'
                    : 'External Diagnostic Upload'}
              </span>
              {aiBlock && (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${riskBadge.badgeClass}`}>
                  {riskBadge.label}
                </span>
              )}
              {report.status && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 uppercase">
                  {report.status}
                </span>
              )}
            </div>
            <h2 id="report-detail-modal-title" className="text-xl font-bold text-slate-900">
              {report.report_title || `${report.category || report.type || 'Clinical'} Report`}
            </h2>
            <p className="text-xs text-slate-500 font-medium flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1">
                <Building size={13} className="text-slate-400" />
                {report.department_name || report.category || 'General Medicine'}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Calendar size={13} className="text-slate-400" />
                {report.report_date || report.created_at || 'Date unavailable'}
              </span>
              {!isLegacyScreening && (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <User size={13} className="text-slate-400" />
                    {report.doctor_name || 'Unassigned'}
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close report details"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            title="Close"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Original Document & PDF Export Status Bar */}
          {!isLegacyScreening && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <FileText size={14} className="text-[#0F9D8A]" />
                  <span>Original Uploaded Document</span>
                </p>
                <p className="text-xs font-semibold text-slate-800 truncate">
                  {originalDoc.displayFilename || 'No external file attached'}
                </p>
                <p className="text-[11px] text-slate-500">{originalDoc.statusMessage}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!originalDoc.canPreview}
                  onClick={() => handleOriginalDocument(true)}
                  title={originalDoc.statusMessage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Eye size={13} />
                  <span>Preview</span>
                </button>
                <button
                  type="button"
                  disabled={!originalDoc.canDownload}
                  onClick={() => handleOriginalDocument(false)}
                  title={originalDoc.statusMessage}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-600 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Download size={13} />
                  <span>Download Original</span>
                </button>
              </div>
            </div>
          )}

          {documentError && <p role="alert" className="text-xs text-rose-700">{documentError}</p>}

          {/* Extracted / Recorded Parameters Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-tight flex items-center gap-2">
                <Activity size={16} className="text-[#0F9D8A]" />
                Measurements & Provenance
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium">
                <span>
                  OCR Extraction Confidence:{' '}
                  <strong className={extractionConfidence.available ? 'text-slate-800' : 'text-slate-400'}>
                    {extractionConfidence.available ? `${extractionConfidence.percent}%` : 'Unavailable'}
                  </strong>
                </span>
                <span>•</span>
                <span>
                  {measurementRows.length} parameter{measurementRows.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            {measurementRows.length === 0 ? (
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-center text-xs text-slate-600">
                No individual measurements extracted or recorded on this report. Missing values are not fabricated.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <th className="py-2.5 px-4">Parameter</th>
                      <th className="py-2.5 px-4">Value</th>
                      <th className="py-2.5 px-4 hidden sm:table-cell">Reference Range</th>
                      <th className="py-2.5 px-4 text-right">Provenance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {measurementRows.map((row) => {
                      const badge = getProvenanceBadgeMeta(row.provenance);
                      return (
                        <tr key={row.key} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3 px-4 font-semibold text-slate-800">
                            {row.label}
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900">
                            <span className={row.isMissing ? 'text-amber-700' : ''}>{row.displayValue}</span>
                            {row.unit ? (
                              <span className="text-slate-500 font-normal text-[11px] ml-1">{row.unit}</span>
                            ) : !row.isMissing ? (
                              <span className="text-slate-400 font-normal text-[10px] block">Unit not provided</span>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 text-slate-500 hidden sm:table-cell font-mono text-[11px]">
                            {row.referenceRange || 'Not provided by report'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${badge.badgeClass}`}>
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Research ML Model Output Section */}
          {aiBlock && (
            <div className="p-4 bg-teal-50/40 border border-teal-100 rounded-xl space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 rounded">
                    {mlDisclaimer.badge}
                  </span>
                  <span className="text-xs font-bold text-slate-700">
                    {aiBlock.model_name || 'Decision-Support Model'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                  <span>Model Output Probability:</span>
                  <span className={aiProb.available ? 'text-teal-700' : 'text-slate-400'}>
                    {aiProb.available ? `${aiProb.percent}%` : 'Unavailable'}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-700 leading-relaxed font-medium">
                <span className="font-bold text-slate-900">Recorded Output: </span>
                {aiBlock.prediction || 'Unavailable'}
              </div>

              {aiBlock.explanation && (
                <p className="text-xs text-slate-600 bg-white p-3 rounded-lg border border-teal-100/70 leading-relaxed">
                  {aiBlock.explanation}
                </p>
              )}

              {aiBlock.important_factors && aiBlock.important_factors.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    Model Feature Factors:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {aiBlock.important_factors.map((f, i) => (
                      <span key={i} className="text-[11px] bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-700">
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                <p className="font-extrabold flex items-center gap-1.5">
                  <Info size={13} className="shrink-0 text-amber-700" />
                  <span>{mlDisclaimer.title}</span>
                </p>
                <p>{mlDisclaimer.scopeNotice}</p>
              </div>
            </div>
          )}

          {/* Signed Doctor Clinical Review Section (Read-only) */}
          {!isLegacyScreening && (
            report.doctor_review ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck size={16} className="text-emerald-600" />
                    Signed Clinician Review (Read-Only)
                  </h4>
                  <div className="flex items-center gap-2">
                    {report.doctor_review.revision_number && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                        Rev #{report.doctor_review.revision_number}
                      </span>
                    )}
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 uppercase">
                      {report.doctor_review.review_status || 'APPROVED'}
                    </span>
                  </div>
                </div>

                {report.doctor_review.final_assessment && (
                  <p className="text-xs font-bold text-slate-900">
                    Assessment: {report.doctor_review.final_assessment}
                  </p>
                )}

                <p className="text-xs text-slate-700 font-medium leading-relaxed bg-white p-3 rounded-lg border border-slate-200">
                  {report.doctor_review.clinical_notes || report.doctor_review.final_assessment || 'Record approved and filed into patient chart.'}
                </p>

                <div className="flex items-center justify-between flex-wrap gap-2">
                  <p className="text-[11px] text-slate-500 font-medium">
                    {report.doctor_review.reviewed_at
                      ? `Signed: ${report.doctor_review.reviewed_at}`
                      : 'Signed record'}
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadRevisions}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0F9D8A] hover:underline"
                  >
                    <History size={13} />
                    <span>{showRevisions ? 'Hide Revision History' : 'View Revision History'}</span>
                  </button>
                </div>

                {showRevisions && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    {loadingRevisions ? (
                      <p className="text-xs text-slate-500">Loading signed revision history...</p>
                    ) : revisionsError ? (
                      <div role="alert" className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                        {revisionsError}
                      </div>
                    ) : revisions.length === 0 ? (
                      <p className="text-xs text-slate-500">No revision entries returned.</p>
                    ) : (
                      <ol className="space-y-2">
                        {revisions.map((rev) => (
                          <li key={`${rev.revision_number}-${rev.id}`} className="bg-white p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-800">
                                Revision #{rev.revision_number} • {rev.review_status}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {rev.signed_at ? String(rev.signed_at) : ''}
                              </span>
                            </div>
                            {rev.amendment_reason && (
                              <p className="text-[11px] text-slate-600">
                                <strong>Amendment reason:</strong> {rev.amendment_reason}
                              </p>
                            )}
                            {rev.final_assessment && (
                              <p className="text-slate-700">
                                <strong>Assessment:</strong> {rev.final_assessment}
                              </p>
                            )}
                            {rev.clinical_notes && (
                              <p className="text-slate-600">{rev.clinical_notes}</p>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 bg-amber-50/60 border border-amber-200/60 rounded-xl flex items-center gap-2 text-xs text-amber-800 font-medium">
                <Clock size={15} className="shrink-0 text-amber-600" />
                <span>
                  Status: <strong className="uppercase">Awaiting Clinician Review</strong> — Medical staff must verify extracted values before clinical sign-off.
                </span>
              </div>
            )
          )}

          {pdfError && (
            <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-800 flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{pdfError}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="bg-[#F8FAFC] px-6 py-3.5 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3">
          <div className="space-y-0.5">
            <span className="text-xs text-slate-500 font-medium block">
              Medical Record ID: #{report.id}
            </span>
            {!pdfEligibility.allowed && (
              <span className="text-[10px] text-slate-400 block">
                {pdfEligibility.reason}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {pdfEligibility.allowed && (
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F9D8A] hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-colors"
              >
                <Download size={14} />
                <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded-lg transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReportDetailModal;
