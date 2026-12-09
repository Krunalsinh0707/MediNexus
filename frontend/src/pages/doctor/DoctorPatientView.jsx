import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Calendar, FileText, Activity, ShieldCheck,
  MessageSquare, Send, PlusCircle, AlertTriangle,
  ChevronLeft, Phone, Mail, RefreshCw, Edit3, Eye
} from 'lucide-react';
import { getPatientClinicalSummary, getConversationWithPatient, sendMessageToPatient, getDoctorProfile } from '../../services/hospitalService';
import {
  amendReportReview,
  createHospitalReport,
  getPatientReports
} from '../../services/medicalReportsService';
import AIAnalysisCard from '../../components/AIAnalysisCard';
import ReportDetailModal from '../../components/ReportDetailModal';
import EncounterHistory from './EncounterHistory';
import MedicalHistoryTimeline from '../../components/MedicalHistoryTimeline';
import { clinicalWriteError } from '../clinicalWriteErrors';
import {
  EMPTY_REPORT_PARAMETERS,
  validateAndBuildHospitalReportPayload,
} from './doctorPatientViewModel';
import {
  buildInitialParameterCorrectionRows,
  buildMeasurementRows,
  getProvenanceBadgeMeta,
  serializeParameterCorrections,
  validateReviewAmendmentPayload,
} from '../../reports/medicalReportWorkflow';

const DoctorPatientView = () => {
  const { patientId } = useParams();

  const [patient, setPatient] = useState(null);
  const [doctorProfile, setDoctorProfile] = useState(null);
  const [reports, setReports] = useState([]);
  const [reportsError, setReportsError] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chartError, setChartError] = useState('');
  const [sectionError, setSectionError] = useState('');
  const [activeTab, setActiveTab] = useState('reports'); // 'reports', 'consultations', 'messages', 'new_report'

  // Report Detail Modal
  const [detailReport, setDetailReport] = useState(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  // Signed Review Amendment State
  const [amendingReportId, setAmendingReportId] = useState(null);
  const [amendStatus, setAmendStatus] = useState('MODIFIED');
  const [amendNotes, setAmendNotes] = useState('');
  const [amendAssessment, setAmendAssessment] = useState('');
  const [amendReason, setAmendReason] = useState('');
  const [amendCorrectionRows, setAmendCorrectionRows] = useState([]);
  const [amendSubmitting, setAmendSubmitting] = useState(false);
  const [amendFeedback, setAmendFeedback] = useState(null);
  const amendInFlightRef = useRef(false);

  // Messaging state
  const [newMessage, setNewMessage] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [messageError, setMessageError] = useState('');

  // New Hospital Report state
  const [reportTitle, setReportTitle] = useState('');
  const [reportType, setReportType] = useState('Laboratory & Clinical Report');
  const [reportFindings, setReportFindings] = useState('');
  const [reportParams, setReportParams] = useState(EMPTY_REPORT_PARAMETERS);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportStatusMsg, setReportStatusMsg] = useState(null);
  const tabRedirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (tabRedirectTimerRef.current) {
        clearTimeout(tabRedirectTimerRef.current);
      }
    };
  }, []);

  const loadAllPatientData = useCallback(async () => {
    setLoading(true);
    setChartError('');
    setSectionError('');
    setReportsError('');
    try {
      const patData = await getPatientClinicalSummary(patientId);
      setPatient(patData);
      if (patData.access_scope !== 'clinical') {
        setReports([]);
        setMessages([]);
        setDoctorProfile(null);
        setActiveTab('consultations');
      } else {
        const [repData, msgData, docData] = await Promise.allSettled([
          getPatientReports(patientId), getConversationWithPatient(patientId), getDoctorProfile()
        ]);
        if (repData.status === 'fulfilled') {
          setReports(Array.isArray(repData.value) ? repData.value : []);
        } else {
          setReports([]);
          setReportsError('Unable to load patient medical reports. Refresh to retry.');
        }
        setMessages(msgData.status === 'fulfilled' && Array.isArray(msgData.value) ? msgData.value : []);
        setDoctorProfile(docData.status === 'fulfilled' ? docData.value : null);
        if (repData.status === 'rejected' || msgData.status === 'rejected' || docData.status === 'rejected') {
          setSectionError('Some clinical sections or clinician profile details could not be loaded. Refresh the chart before relying on them.');
        }
      }
    } catch (err) {
      console.error('Error loading patient chart:', err);
      setPatient(null);
      setChartError(err?.response?.status === 403 || err?.response?.status === 404
        ? 'This patient chart is unavailable to your account.'
        : 'Patient chart could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    loadAllPatientData();
  }, [loadAllPatientData]);

  const openAmendmentEditor = (report) => {
    setAmendingReportId(report.id);
    setAmendStatus(report.doctor_review?.review_status || 'MODIFIED');
    setAmendNotes(report.doctor_review?.clinical_notes || '');
    setAmendAssessment(report.doctor_review?.final_assessment || '');
    setAmendReason('');
    setAmendCorrectionRows(
      buildInitialParameterCorrectionRows(
        report.doctor_review?.corrected_parameters || report.extracted_parameters || {}
      )
    );
    setAmendFeedback(null);
  };

  const handleSubmitAmendment = async (e, report) => {
    e.preventDefault();
    if (amendSubmitting || amendInFlightRef.current) return;

    const serialized = serializeParameterCorrections(amendCorrectionRows);
    if (!serialized.ok) {
      setAmendFeedback({ type: 'error', text: serialized.error });
      return;
    }

    const validation = validateReviewAmendmentPayload({
      expectedRevisionNumber: report.doctor_review?.revision_number || 1,
      reviewStatus: amendStatus,
      clinicalNotes: amendNotes,
      finalAssessment: amendAssessment,
      correctedParameters: serialized.correctedParameters,
      amendmentReason: amendReason,
    });
    if (!validation.ok) {
      setAmendFeedback({ type: 'error', text: validation.error });
      return;
    }

    amendInFlightRef.current = true;
    setAmendSubmitting(true);
    setAmendFeedback(null);
    try {
      await amendReportReview(report.id, validation.payload);
      setAmendFeedback({ type: 'success', text: 'Signed review amendment appended successfully.' });
      setAmendingReportId(null);
      const updatedReports = await getPatientReports(patientId);
      setReports(Array.isArray(updatedReports) ? updatedReports : []);
    } catch (err) {
      const status = err?.response?.status;
      setAmendFeedback({
        type: 'error',
        text:
          status === 409
            ? 'This signed review changed concurrently. Reload the chart before signing a new revision.'
            : clinicalWriteError(err, 'review'),
      });
    } finally {
      amendInFlightRef.current = false;
      setAmendSubmitting(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (sendingMessage || !newMessage.trim()) return;
    if (!doctorProfile?.id) {
      setMessageError('Doctor profile unavailable. Reload the chart before sending a message.');
      return;
    }

    setSendingMessage(true);
    setMessageError('');
    try {
      await sendMessageToPatient({
        doctor_id: doctorProfile.id,
        patient_id: Number.parseInt(patientId, 10),
        message: newMessage.trim()
      });
      setNewMessage('');
      const updatedMessages = await getConversationWithPatient(patientId);
      setMessages(updatedMessages || []);
    } catch (err) {
      console.error('Failed to send message:', err);
      setMessageError(clinicalWriteError(err, 'message'));
    } finally {
      setSendingMessage(false);
    }
  };

  const handleCreateHospitalReport = async (e) => {
    e.preventDefault();
    if (submittingReport) return;

    const validation = validateAndBuildHospitalReportPayload({
      patientId,
      doctorProfile,
      reportTitle,
      reportType,
      reportFindings,
      reportParams,
    });
    if (!validation.ok) {
      setReportStatusMsg({ type: 'error', text: validation.error });
      return;
    }

    setSubmittingReport(true);
    setReportStatusMsg(null);
    try {
      await createHospitalReport(validation.payload);

      setReportStatusMsg({ type: 'success', text: 'Hospital medical report generated and signed successfully.' });
      setReportTitle('');
      setReportFindings('');
      setReportParams(EMPTY_REPORT_PARAMETERS);
      const updatedReports = await getPatientReports(patientId);
      setReports(updatedReports || []);
      if (tabRedirectTimerRef.current) {
        clearTimeout(tabRedirectTimerRef.current);
      }
      tabRedirectTimerRef.current = setTimeout(() => setActiveTab('reports'), 1500);
    } catch (err) {
      console.error('Failed to create hospital report:', err);
      setReportStatusMsg({ type: 'error', text: clinicalWriteError(err, 'report') });
    } finally {
      setSubmittingReport(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center">
        <div className="w-8 h-8 border-3 border-[#0F9D8A] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
        <p className="text-xs font-bold text-slate-500">Retrieving patient Electronic Medical Record...</p>
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center space-y-4">
        <AlertTriangle size={36} className="text-amber-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-800">Patient Chart Not Found</h2>
        <p className="text-xs text-slate-500">{chartError || 'Patient chart is unavailable.'}</p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={loadAllPatientData}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F9D8A] text-white rounded-xl text-xs font-bold"
          >
            <RefreshCw size={14} /> Retry
          </button>
          <Link to="/doctor/appointments" className="inline-block px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">
            ← Return to Appointments Roster
          </Link>
        </div>
      </div>
    );
  }

  const hasClinicalAccess = patient.access_scope === 'clinical';
  const profileData = patient.profile_data || {};
  const clinicalInfo = profileData.clinical || {};
  const emergencyInfo = profileData.emergency || {};

  return (
    <div className="p-5 md:p-8 max-w-7xl mx-auto space-y-6">
      {!hasClinicalAccess && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Preparation access for a confirmed appointment. Clinical history and report actions become available only during an assigned active visit.</p>}
      {sectionError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 flex items-center justify-between gap-3">
          <span>{sectionError}</span>
          <button type="button" onClick={loadAllPatientData} className="shrink-0 font-bold underline text-xs">
            Retry Chart
          </button>
        </div>
      )}
      {/* Navigation breadcrumb */}
      <div className="flex items-center justify-between">
        <Link
          to="/doctor/appointments"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ChevronLeft size={16} /> Back to Appointments Roster
        </Link>
        <span className="text-[11px] font-mono text-slate-400">
          EMR UID: #{patient.id} • Registered: {patient.created_at || 'Hospital Database'}
        </span>
      </div>

      {/* Patient Master Demographics Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8 shadow-xs relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 relative z-10">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 rounded-2xl bg-teal-50 border border-teal-200 text-[#0F9D8A] flex items-center justify-center font-black text-2xl shrink-0">
              {patient.full_name ? patient.full_name.charAt(0).toUpperCase() : 'P'}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl md:text-2xl font-black text-slate-900">{patient.full_name}</h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-teal-100 text-teal-800 tracking-wider">
                  Blood Group: {patient.blood_group || 'Unknown'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                  {patient.role || 'Patient'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 pt-1">
                {patient.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail size={13} className="text-slate-400" /> {patient.email}
                  </span>
                )}
                {patient.mobile_no && (
                  <span className="inline-flex items-center gap-1">
                    <Phone size={13} className="text-slate-400" /> {patient.mobile_no}
                  </span>
                )}
                {emergencyInfo.contact_name && (
                  <span className="text-slate-500">
                    Emergency: <strong className="text-slate-700">{emergencyInfo.contact_name}</strong> ({emergencyInfo.contact_phone || 'N/A'})
                  </span>
                )}
              </div>
            </div>
          </div>

          {hasClinicalAccess && <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('new_report')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0F9D8A] hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
            >
              <PlusCircle size={15} />
              <span>Issue Hospital Report</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
            >
              <MessageSquare size={15} />
              <span>Clinical Chat ({messages.length})</span>
            </button>
          </div>}
        </div>

        {/* Clinical Alerts / Chronic Conditions row if recorded */}
        {hasClinicalAccess && <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-6 pt-5 border-t border-slate-100">
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">Legacy allergy text (unverified)</span>
            <p className="text-xs font-semibold text-slate-800">{clinicalInfo.allergies || 'Not verified in this chart'}</p>
          </div>
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">Legacy conditions (unverified)</span>
            <p className="text-xs font-semibold text-slate-800">{clinicalInfo.chronic_conditions || 'No legacy text recorded'}</p>
          </div>
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-100">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">Legacy medication text (unverified)</span>
            <p className="text-xs font-semibold text-slate-800">{clinicalInfo.current_medications || 'No legacy text recorded'}</p>
          </div>
        </div>}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto custom-scrollbar">
        {[
          ...(hasClinicalAccess ? [{ id: 'reports', label: 'Medical Reports & AI Analysis', count: reports.length, icon: <FileText size={15} /> }] : []),
          { id: 'consultations', label: 'Consultation Roster', count: patient.appointments?.length || 0, icon: <Calendar size={15} /> },
          ...(hasClinicalAccess ? [
            { id: 'history', label: 'Medical History', icon: <FileText size={15} /> },
            { id: 'encounters', label: 'Encounter History', icon: <Activity size={15} /> },
            { id: 'messages', label: 'Clinical Messaging', count: messages.length, icon: <MessageSquare size={15} /> },
            { id: 'new_report', label: 'Issue Official Report', icon: <PlusCircle size={15} /> }
          ] : [])
        ].map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              type="button"
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                isSelected
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                  isSelected ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Medical Reports & AI Analysis */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          {amendFeedback && (
            <div
              role={amendFeedback.type === 'error' ? 'alert' : 'status'}
              className={`p-3 rounded-xl text-xs font-bold border ${
                amendFeedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {amendFeedback.text}
            </div>
          )}

          {reportsError ? (
            <div role="alert" className="bg-rose-50 p-6 rounded-3xl border border-rose-200 text-center space-y-2 text-rose-800">
              <AlertTriangle size={28} className="mx-auto" />
              <h3 className="text-sm font-bold">Unable to Load Patient Medical Reports</h3>
              <p className="text-xs">{reportsError}</p>
              <button
                type="button"
                onClick={loadAllPatientData}
                className="px-4 py-2 bg-white border border-rose-200 rounded-xl text-xs font-bold"
              >
                Retry Chart
              </button>
            </div>
          ) : reports.length === 0 ? (
            <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center text-slate-400">
              <FileText size={40} className="mx-auto mb-2 opacity-30 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-700">No Medical Reports on File</h3>
              <p className="text-xs text-slate-400 mt-1">This patient has no uploaded or hospital diagnostic reports yet.</p>
              <button
                type="button"
                onClick={() => setActiveTab('new_report')}
                className="mt-4 px-4 py-2 bg-[#0F9D8A] text-white rounded-xl text-xs font-bold"
              >
                Create First Hospital Report
              </button>
            </div>
          ) : (
            reports.map((r) => {
              const rows = buildMeasurementRows({
                extractedParameters: r.extracted_parameters || {},
                doctorReview: r.doctor_review,
                reportSource: r.report_source || 'existing_upload',
              });
              const isAmendingThis = amendingReportId === r.id;

              return (
                <div key={r.id} className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#0F9D8A]">
                          {r.report_source === 'hospital' ? 'Hospital Issued Report' : 'External Diagnostic Upload'}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="text-[11px] font-medium text-slate-400">Date: {r.report_date || r.created_at}</span>
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900 mt-0.5">{r.report_title}</h3>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-700 uppercase tracking-wider">
                        Status: {r.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDetailReport(r);
                          setIsDetailOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold bg-slate-900 text-white hover:bg-slate-800"
                      >
                        <Eye size={12} />
                        <span>View Details</span>
                      </button>
                    </div>
                  </div>

                  {/* Extracted / Verified Parameters */}
                  {rows.length > 0 && (
                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                      <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                        Diagnostic Parameters & Provenance
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                        {rows.map((row) => {
                          const badge = getProvenanceBadgeMeta(row.provenance);
                          return (
                            <div key={row.key} className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="block text-[9px] uppercase font-bold text-slate-500 truncate">{row.label}</span>
                                <span className={`text-[8px] font-bold px-1 py-0.5 rounded border ${badge.badgeClass}`}>
                                  {badge.label}
                                </span>
                              </div>
                              <span className={`text-xs font-extrabold block ${row.isMissing ? 'text-amber-700' : 'text-slate-900'}`}>
                                {row.displayValue}{row.unit ? ` ${row.unit}` : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* AI Pre-Analysis Card */}
                  {r.ai_analysis && (
                    <AIAnalysisCard analysis={r.ai_analysis} reportType={r.report_type} />
                  )}

                  {/* Signed Doctor Clinical Review (Read-only + Append-only Amendment) */}
                  {r.doctor_review && (
                    <div className="bg-teal-50/70 p-4 rounded-2xl border border-teal-200 space-y-2.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          <ShieldCheck size={16} className="text-[#0F9D8A]" />
                          <h4 className="text-xs font-black uppercase tracking-wider text-teal-900">
                            Signed Review (Read-Only): {r.doctor_review.review_status}
                            {r.doctor_review.revision_number ? ` • Rev #${r.doctor_review.revision_number}` : ''}
                          </h4>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[10px] text-teal-700 font-semibold">{r.doctor_review.reviewed_at}</span>
                          <button
                            type="button"
                            onClick={() => (isAmendingThis ? setAmendingReportId(null) : openAmendmentEditor(r))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-teal-300 text-teal-900 text-[11px] font-bold hover:bg-teal-100"
                          >
                            <Edit3 size={11} />
                            <span>{isAmendingThis ? 'Cancel Amendment' : 'Amend Signed Review'}</span>
                          </button>
                        </div>
                      </div>

                      {r.doctor_review.final_assessment && (
                        <p className="text-xs font-bold text-teal-950">
                          Assessment: {r.doctor_review.final_assessment}
                        </p>
                      )}
                      {r.doctor_review.clinical_notes && (
                        <p className="text-xs text-teal-800">
                          Clinical Observation: {r.doctor_review.clinical_notes}
                        </p>
                      )}

                      {isAmendingThis && (
                        <form onSubmit={(e) => handleSubmitAmendment(e, r)} className="mt-3 pt-3 border-t border-teal-200 space-y-3 bg-white p-4 rounded-xl">
                          <p className="text-[11px] font-bold text-slate-700">
                            Append Signed Amendment (Expected Base Revision #{r.doctor_review.revision_number || 1}; original record remains immutable)
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">Amended Status</label>
                              <select
                                value={amendStatus}
                                onChange={(e) => setAmendStatus(e.target.value)}
                                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
                              >
                                <option value="APPROVED">APPROVED</option>
                                <option value="MODIFIED">MODIFIED</option>
                                <option value="REJECTED">REJECTED</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">Amendment Reason *</label>
                              <input
                                type="text"
                                required
                                value={amendReason}
                                onChange={(e) => setAmendReason(e.target.value)}
                                placeholder="Reason for signed revision..."
                                className="w-full p-2 border border-slate-200 rounded-lg text-xs"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">Final Assessment Snapshot</label>
                            <input
                              type="text"
                              value={amendAssessment}
                              onChange={(e) => setAmendAssessment(e.target.value)}
                              className="w-full p-2 border border-slate-200 rounded-lg text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">Clinical Notes Snapshot</label>
                            <textarea
                              rows={2}
                              value={amendNotes}
                              onChange={(e) => setAmendNotes(e.target.value)}
                              className="w-full p-2 border border-slate-200 rounded-lg text-xs"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setAmendingReportId(null)}
                              className="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={amendSubmitting}
                              className="px-4 py-1.5 bg-[#0F9D8A] text-white rounded-lg text-xs font-bold disabled:opacity-50"
                            >
                              {amendSubmitting ? 'Signing Amendment...' : 'Sign Revision'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: Consultations Roster */}
      {activeTab === 'consultations' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-tight border-b border-slate-100 pb-3">
            Appointment Records with this Patient ({patient.appointments?.length || 0})
          </h3>

          {!patient.appointments || patient.appointments.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No consultations recorded with this patient.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {patient.appointments.map((app) => (
                <div key={app.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{app.appointment_date}</span>
                      <span className="text-xs text-slate-500">({app.time_slot || 'Standard'})</span>
                    </div>
                    {app.reason && <p className="text-xs text-slate-600">Complaint: {app.reason}</p>}
                    {app.notes && <p className="text-xs text-slate-500 italic">Doctor notes: {app.notes}</p>}
                  </div>

                  <span className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-full ${
                    app.status === 'CONFIRMED' ? 'bg-teal-100 text-teal-800' :
                    app.status === 'COMPLETED' ? 'bg-emerald-100 text-emerald-800' :
                    app.status === 'REJECTED' ? 'bg-rose-100 text-rose-800' :
                    'bg-slate-100 text-slate-700'
                  }`}>
                    {app.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Encounter history is distinct from appointment records and reports. */}
      {hasClinicalAccess && activeTab === 'history' && <MedicalHistoryTimeline key={patientId} patientId={patientId} />}
      {activeTab === 'encounters' && <EncounterHistory key={patientId} patientId={patientId} />}

      {/* TAB 3: Clinical Messaging */}
      {activeTab === 'messages' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden flex flex-col h-[520px]">
          <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare size={16} className="text-[#0F9D8A]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Direct Consultation Thread with {patient.full_name}
              </h3>
            </div>
            <span className="text-[10px] text-slate-400 font-semibold">
              Messages are stored in patient EHR communication audit
            </span>
          </div>

          <div className="flex-1 p-4 overflow-y-auto space-y-3 custom-scrollbar bg-slate-50/50">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 text-center">
                <MessageSquare size={32} className="opacity-30 mb-2" />
                <p className="text-xs font-semibold">No direct messages yet.</p>
                <p className="text-[10px] text-slate-400">Send clinical instructions, prescription guidance, or follow-up notes below.</p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.is_me ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[75%] p-3.5 rounded-2xl text-xs leading-relaxed ${
                      m.is_me
                        ? 'bg-slate-900 text-white rounded-br-xs shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-800 rounded-bl-xs shadow-xs'
                    }`}
                  >
                    <span className="text-[9px] block opacity-70 mb-1 font-bold">
                      {m.is_me ? 'You (Doctor)' : m.sender_name} • {m.created_at}
                    </span>
                    <p className="whitespace-pre-wrap">{m.message}</p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Input */}
          {messageError && <p role="alert" className="px-4 py-2 text-xs text-rose-800 bg-rose-50">{messageError}</p>}
          <form onSubmit={handleSendMessage} className="p-3 border-t border-slate-100 bg-white flex items-center gap-2">
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Type clinical instruction or response to patient..."
              className="flex-1 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0F9D8A]"
            />
            <button
              type="submit"
              disabled={sendingMessage || !newMessage.trim()}
              className="px-4 py-2.5 bg-[#0F9D8A] hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs disabled:opacity-50 flex items-center gap-1.5 shrink-0"
            >
              <Send size={13} />
              <span>{sendingMessage ? 'Sending...' : 'Send'}</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 4: Issue Hospital Report */}
      {activeTab === 'new_report' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 md:p-8 shadow-xs max-w-2xl space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-black text-slate-900 uppercase tracking-tight">
              Issue Official Hospital Diagnostic Report
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Draft an authorized clinical report with diagnostic parameters and clinical impression.
            </p>
          </div>

          {reportStatusMsg && (
            <div
              role={reportStatusMsg.type === 'error' ? 'alert' : 'status'}
              className={`p-3 rounded-xl text-xs font-bold ${
                reportStatusMsg.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {reportStatusMsg.text}
            </div>
          )}

          <form onSubmit={handleCreateHospitalReport} className="space-y-4">
            <div>
              <label htmlFor="hospital-report-title" className="block text-xs font-bold text-slate-700 mb-1">Report Title</label>
              <input
                id="hospital-report-title"
                type="text"
                required
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder="e.g. Comprehensive Metabolic & Fasting Glucose Evaluation"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0F9D8A]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="hospital-report-type" className="block text-xs font-bold text-slate-700 mb-1">Report Category</label>
                <select
                  id="hospital-report-type"
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-[#0F9D8A]"
                >
                  <option value="Laboratory & Clinical Report">Laboratory & Clinical Report</option>
                  <option value="Cardiology Diagnostics">Cardiology Diagnostics</option>
                  <option value="Endocrine & Diabetes Panel">Endocrine & Diabetes Panel</option>
                  <option value="General Health Evaluation">General Health Evaluation</option>
                </select>
              </div>

              <div>
                <label htmlFor="hospital-report-glucose" className="block text-xs font-bold text-slate-700 mb-1">Fasting Glucose (mg/dL, optional)</label>
                <input
                  id="hospital-report-glucose"
                  type="text"
                  inputMode="decimal"
                  value={reportParams.glucose}
                  onChange={(e) => setReportParams({ ...reportParams, glucose: e.target.value })}
                  placeholder="Enter measured value or leave blank"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0F9D8A]"
                />
              </div>

              <div>
                <label htmlFor="hospital-report-bp" className="block text-xs font-bold text-slate-700 mb-1">Blood Pressure (mmHg, optional)</label>
                <input
                  id="hospital-report-bp"
                  type="text"
                  value={reportParams.blood_pressure}
                  onChange={(e) => setReportParams({ ...reportParams, blood_pressure: e.target.value })}
                  placeholder="e.g. 120/80 or leave blank"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0F9D8A]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="hospital-report-findings" className="block text-xs font-bold text-slate-700 mb-1">
                Clinical Findings & Medical Impression
              </label>
              <textarea
                id="hospital-report-findings"
                rows="4"
                required
                value={reportFindings}
                onChange={(e) => setReportFindings(e.target.value)}
                placeholder="Enter clinical examination notes, diagnostic assessment, patient recommendations, and prescribed plan..."
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#0F9D8A]"
              />
            </div>

            <button
              type="submit"
              disabled={submittingReport}
              className="w-full py-3 bg-[#0F9D8A] hover:bg-teal-700 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition-all shadow-xs disabled:opacity-50"
            >
              {submittingReport ? 'Generating & Signing Report...' : 'Sign and Authorize Official Report'}
            </button>
          </form>
        </div>
      )}

      <ReportDetailModal
        report={detailReport}
        reportCategory="medical_report"
        actorRole="doctor"
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
      />
    </div>
  );
};

export default DoctorPatientView;
