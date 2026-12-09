import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  Plus,
  Trash2,
} from 'lucide-react';
import { downloadMedicalReportDocument, getReportsPendingReview, submitDoctorReview } from '../../services/medicalReportsService';
import AIAnalysisCard from '../../components/AIAnalysisCard';
import { clinicalWriteError } from '../clinicalWriteErrors';
import { parseExtractionConfidence } from '../../components/clinicalDisplayHelpers';
import {
  buildInitialParameterCorrectionRows,
  buildMeasurementRows,
  deriveOriginalDocumentState,
  getProvenanceBadgeMeta,
  serializeParameterCorrections,
} from '../../reports/medicalReportWorkflow';

const DoctorReports = () => {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [queueError, setQueueError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedReport, setSelectedReport] = useState(null);
  const [reviewStatus, setReviewStatus] = useState('APPROVED');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [finalAssessment, setFinalAssessment] = useState('');
  const [correctionRows, setCorrectionRows] = useState([]);
  const [enableCorrections, setEnableCorrections] = useState(false);
  const [banner, setBanner] = useState(null);
  const [documentBusy, setDocumentBusy] = useState(false);
  const submitInFlightRef = useRef(false);

  useEffect(() => {
    fetchQueue();
  }, []);

  const fetchQueue = async () => {
    setLoading(true);
    setQueueError('');
    try {
      const data = await getReportsPendingReview();
      setReports(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
      const message = clinicalWriteError(err, 'review');
      setQueueError(message);
      setBanner({ type: 'error', text: message });
      setReports([]);
    } finally {
      setLoading(false);
    }
  };

  const selectQueueReport = (r) => {
    setSelectedReport(r);
    setReviewStatus('APPROVED');
    setClinicalNotes('');
    setFinalAssessment(r.ai_analysis?.prediction ? `Reviewed: ${r.ai_analysis.prediction}` : '');
    const initialRows = buildInitialParameterCorrectionRows(r.extracted_json || r.extracted_parameters || {});
    setCorrectionRows(initialRows);
    setEnableCorrections(false);
    setBanner(null);
  };

  const handleAddCorrectionRow = () => {
    setCorrectionRows((prev) => [...prev, { key: '', value: '', unit: '' }]);
  };

  const handleUpdateCorrectionRow = (idx, field, val) => {
    setCorrectionRows((prev) =>
      prev.map((row, index) => (index === idx ? { ...row, [field]: val } : row))
    );
  };

  const handleRemoveCorrectionRow = (idx) => {
    setCorrectionRows((prev) => prev.filter((_, index) => index !== idx));
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!selectedReport || submitting || submitInFlightRef.current) return;

    let correctedParameters = null;
    if (enableCorrections) {
      const serialized = serializeParameterCorrections(correctionRows);
      if (!serialized.ok) {
        setBanner({ type: 'error', text: serialized.error });
        return;
      }
      correctedParameters = serialized.correctedParameters;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    setBanner(null);
    try {
      await submitDoctorReview(selectedReport.id, {
        review_status: reviewStatus,
        clinical_notes: clinicalNotes.trim(),
        final_assessment: finalAssessment.trim(),
        ...(correctedParameters ? { corrected_parameters: correctedParameters } : {}),
      });

      setBanner({
        type: 'success',
        text: `Report #${selectedReport.id} successfully finalized with status: ${reviewStatus}`,
      });
      setSelectedReport(null);
      setClinicalNotes('');
      setFinalAssessment('');
      setCorrectionRows([]);
      setEnableCorrections(false);
      fetchQueue();
    } catch (err) {
      console.error(err);
      setBanner({ type: 'error', text: clinicalWriteError(err, 'review') });
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const selectedMeasurements = selectedReport
    ? buildMeasurementRows({
        extractedParameters: selectedReport.extracted_json || selectedReport.extracted_parameters || {},
        reportSource: selectedReport.report_source || 'existing_upload',
      })
    : [];
  const selectedConfidence = parseExtractionConfidence(
    selectedReport?.extraction_confidence ?? selectedReport?.confidence_score
  );
  const selectedOriginalDoc = selectedReport
    ? deriveOriginalDocumentState(selectedReport)
    : null;

  const downloadDocument = async (format) => {
    if (!selectedReport || documentBusy) return;
    setDocumentBusy(true);
    try {
      const { blob, filename } = await downloadMedicalReportDocument(
        selectedReport.report_id ?? selectedReport.id, format
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setBanner({ type: 'error', text: clinicalWriteError(err, 'review') });
    } finally {
      setDocumentBusy(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase">DOCTOR CLINICAL DECISION SUPPORT & REVIEW</h1>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Review OCR-extracted parameters and research decision-support outputs. Correct unverified values or reject findings before signing the medical record.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchQueue}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold disabled:opacity-50 self-start"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>{loading ? 'Refreshing...' : 'Refresh Queue'}</span>
        </button>
      </div>

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`p-4 font-bold text-xs rounded-xl flex items-center justify-between border ${
            banner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-teal-50 border-teal-200 text-teal-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss banner" className="opacity-70 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Reports Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <h2 className="text-base font-extrabold text-slate-900 uppercase tracking-tight">Reports Pending Review ({reports.length})</h2>

          {loading ? (
            <p className="text-xs text-slate-400 py-6 text-center">Loading queue...</p>
          ) : queueError ? (
            <div className="text-center py-8 space-y-2 text-rose-700">
              <AlertTriangle size={28} className="mx-auto" />
              <p className="text-xs font-bold">Pending queue unavailable</p>
              <p className="text-[11px] text-rose-600">{queueError}</p>
              <button
                type="button"
                onClick={fetchQueue}
                className="px-3 py-1.5 bg-rose-50 border border-rose-200 rounded-lg text-xs font-bold"
              >
                Retry Queue
              </button>
            </div>
          ) : reports.length === 0 ? (
            <div className="text-center py-10 text-slate-400">
              <CheckCircle2 size={36} className="mx-auto mb-2 opacity-40 text-teal-600" />
              <p className="text-xs font-bold text-slate-600">Queue Clean!</p>
              <p className="text-[10px] text-slate-400 mt-0.5">All pending reports have been reviewed.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {reports.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  onClick={() => selectQueueReport(r)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                    selectedReport?.id === r.id
                      ? 'bg-teal-50/60 border-teal-500 shadow-sm'
                      : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black text-slate-500 uppercase">{r.report_type || 'Diagnostic Report'}</span>
                    <span className="text-[10px] font-bold text-slate-400">{r.created_at}</span>
                  </div>
                  <h3 className="text-xs font-extrabold text-slate-900 mt-1">{r.report_title}</h3>
                  <p className="text-[10px] font-medium text-slate-500">
                    Patient: {r.patient_name} • {r.status}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Selected Report Workspace & Doctor Form */}
        <div className="lg:col-span-2 space-y-6">
          {selectedReport ? (
            <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-sm space-y-6">
              <div className="border-b border-slate-100 pb-4 flex items-center justify-between flex-wrap gap-3">
                <div>
                  <span className="text-[10px] font-black text-[#0F9D8A] uppercase tracking-widest">
                    PATIENT REPORT #{selectedReport.id} • {selectedReport.status}
                  </span>
                  <h2 className="text-xl font-black text-slate-900">{selectedReport.report_title}</h2>
                  <p className="text-xs text-slate-500 font-medium">Patient: {selectedReport.patient_name} ({selectedReport.patient_email})</p>
                </div>
                {selectedReport.patient_id && (
                  <Link
                    to={`/doctor/patients/${selectedReport.patient_id}`}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors"
                  >
                    Open Patient Chart →
                  </Link>
                )}
              </div>

              {selectedOriginalDoc && (
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-xs flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <span className="font-bold text-slate-700 block">
                      Original Document: {selectedOriginalDoc.displayFilename || 'Filename not exposed in queue'}
                    </span>
                    <span className="text-[11px] text-slate-500">{selectedOriginalDoc.statusMessage}</span>
                    {selectedOriginalDoc.canDownload && (
                      <button type="button" disabled={documentBusy} onClick={() => downloadDocument('file')}
                        className="mt-2 text-teal-700 font-semibold disabled:opacity-50">Download original</button>
                    )}
                    <button type="button" disabled={documentBusy} onClick={() => downloadDocument('pdf')}
                      className="mt-2 ml-3 text-teal-700 font-semibold disabled:opacity-50">Download PDF</button>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    OCR Extraction Confidence:{' '}
                    <strong className={selectedConfidence.available ? 'text-slate-800' : 'text-slate-400'}>
                      {selectedConfidence.available ? `${selectedConfidence.percent}%` : 'Unavailable'}
                    </strong>
                  </span>
                </div>
              )}

              {/* Extracted Parameters with Provenance */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Extracted Lab Parameters
                  </h4>
                  <button
                    type="button"
                    onClick={() => setEnableCorrections((prev) => !prev)}
                    className="text-xs font-bold text-[#0F9D8A] hover:underline"
                  >
                    {enableCorrections ? 'Hide Parameter Editor' : 'Correct / Enter Parameter Values'}
                  </button>
                </div>

                {selectedMeasurements.length === 0 ? (
                  <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200">
                    No structured parameters were extracted from this document (unreadable PDF, image upload, or unparsed layout). Review manually or enter verified values below.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {selectedMeasurements.map((row) => {
                      const badge = getProvenanceBadgeMeta(row.provenance);
                      return (
                        <div key={row.key} className="bg-white p-2.5 rounded-xl border border-slate-200 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-slate-500 text-[10px] uppercase font-bold truncate">{row.label}</span>
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${badge.badgeClass}`}>
                              {badge.label}
                            </span>
                          </div>
                          <span className={`font-extrabold block ${row.isMissing ? 'text-amber-700' : 'text-slate-900'}`}>
                            {row.displayValue}
                            {row.unit ? ` ${row.unit}` : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {enableCorrections && (
                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-slate-600">
                        Clinician Parameter Corrections (sent with review)
                      </p>
                      <button
                        type="button"
                        onClick={handleAddCorrectionRow}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#0F9D8A] hover:underline"
                      >
                        <Plus size={13} /> Add Parameter
                      </button>
                    </div>
                    {correctionRows.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          aria-label={`Parameter name ${idx + 1}`}
                          value={row.key}
                          onChange={(e) => handleUpdateCorrectionRow(idx, 'key', e.target.value)}
                          placeholder="Parameter (e.g. glucose)"
                          className="col-span-5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                        <input
                          type="text"
                          aria-label={`Parameter value ${idx + 1}`}
                          value={row.value}
                          onChange={(e) => handleUpdateCorrectionRow(idx, 'value', e.target.value)}
                          placeholder="Value (blank if missing)"
                          className="col-span-4 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                        <input
                          type="text"
                          aria-label={`Parameter unit ${idx + 1}`}
                          value={row.unit}
                          onChange={(e) => handleUpdateCorrectionRow(idx, 'unit', e.target.value)}
                          placeholder="Unit"
                          className="col-span-2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs"
                        />
                        <button
                          type="button"
                          aria-label={`Remove parameter ${idx + 1}`}
                          onClick={() => handleRemoveCorrectionRow(idx)}
                          className="col-span-1 text-rose-500 hover:text-rose-700 flex justify-center"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* AI Pre-analysis display */}
              {selectedReport.ai_analysis && (
                <AIAnalysisCard
                  analysis={selectedReport.ai_analysis}
                  reportType={selectedReport.report_type}
                />
              )}

              {/* Doctor Review Form */}
              <form onSubmit={handleReviewSubmit} className="bg-slate-900 text-white p-6 rounded-2xl space-y-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={20} className="text-teal-400" />
                  <h3 className="text-sm font-black uppercase tracking-wider text-white">Authorized Doctor Decision & Signing</h3>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Review Decision</label>
                  <div className="grid grid-cols-3 gap-3">
                    {[
                      { status: 'APPROVED', label: 'Approve', color: 'bg-emerald-600' },
                      { status: 'MODIFIED', label: 'Modify Assessment', color: 'bg-amber-600' },
                      { status: 'REJECTED', label: 'Reject Model Output', color: 'bg-rose-600' }
                    ].map((opt) => (
                      <button
                        key={opt.status}
                        type="button"
                        onClick={() => setReviewStatus(opt.status)}
                        className={`py-2.5 rounded-xl text-xs font-black transition-all border ${
                          reviewStatus === opt.status
                            ? `${opt.color} text-white border-transparent shadow-md`
                            : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="doctor-review-notes" className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Doctor Clinical Notes</label>
                  <textarea
                    id="doctor-review-notes"
                    rows="3"
                    value={clinicalNotes}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    placeholder="Enter formal clinical observation, diagnostic notes, and patient advice..."
                    required
                    className="w-full p-3 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-teal-400"
                  />
                </div>

                <div>
                  <label htmlFor="doctor-final-assessment" className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">Final Medical Assessment</label>
                  <input
                    id="doctor-final-assessment"
                    type="text"
                    value={finalAssessment}
                    onChange={(e) => setFinalAssessment(e.target.value)}
                    placeholder="Final medical diagnostic statement..."
                    required
                    className="w-full p-3 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-teal-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 bg-[#0F9D8A] hover:bg-teal-600 disabled:opacity-50 text-white font-black text-xs uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-teal-900/40"
                >
                  {submitting ? 'Finalizing Digital Record...' : 'Finalize Digital Medical Record'}
                </button>
              </form>
            </div>
          ) : (
            <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center text-slate-400">
              <FileText size={48} className="mx-auto mb-3 opacity-30" />
              <h3 className="text-sm font-bold text-slate-700">No Report Selected</h3>
              <p className="text-xs text-slate-400 mt-1">Select a pending report from the left queue to inspect extracted values and finalize patient medical records.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DoctorReports;
