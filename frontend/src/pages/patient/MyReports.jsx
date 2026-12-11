import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText, Upload,
  AlertTriangle, ArrowRight, Search, Download
} from 'lucide-react';
import { exportLegacyReportPdf, getMyReports } from '../../services/medicalReportsService';
import ReportDetailModal from '../../components/ReportDetailModal';
import { useNavigate } from 'react-router-dom';
import { extractApiErrorMessage } from '../authFormUtils';
import { useAuth } from '../../context/AuthContext';
import { useReports } from '../../context/useReports';
import { deriveMlModelDisclaimer, parseModelProbability } from '../../components/clinicalDisplayHelpers';
import {
  classifyPdfDownloadError,
  derivePdfExportEligibility
} from '../../reports/medicalReportWorkflow';

const triggerBlobDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const MyReports = () => {
  const { user } = useAuth();
  const legacyContext = useReports();
  const legacyReports = legacyContext?.reports || [];
  const legacyLoading = Boolean(legacyContext?.loading);
  const legacyError = legacyContext?.error || '';
  const refreshLegacyReports = legacyContext?.refreshReports;

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('ALL'); // ALL, HOSPITAL, UPLOADED, LEGACY
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedReport, setSelectedReport] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('medical_report');
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const navigate = useNavigate();

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getMyReports();
      setReports(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load medical records:', err);
      setReports([]);
      setError(extractApiErrorMessage(err, 'Unable to load medical reports. Please retry.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const filteredReports = reports.filter((r) => {
    const matchesTab =
      activeTab === 'ALL' ||
      (activeTab === 'HOSPITAL' && r.report_source === 'hospital') ||
      (activeTab === 'UPLOADED' && r.report_source === 'existing_upload');

    const q = searchTerm.toLowerCase();
    const matchesSearch =
      !q ||
      r.report_title?.toLowerCase().includes(q) ||
      r.department_name?.toLowerCase().includes(q) ||
      r.doctor_name?.toLowerCase().includes(q);

    return matchesTab && matchesSearch;
  });

  const filteredLegacyReports = legacyReports.filter((r) => {
    const q = searchTerm.toLowerCase();
    if (!q) return true;
    return (
      String(r.category || '').toLowerCase().includes(q) ||
      String(r.type || '').toLowerCase().includes(q) ||
      String(r.diabetes_prediction || r.prediction || '').toLowerCase().includes(q)
    );
  });

  const openReport = (rep, category = 'medical_report') => {
    setSelectedReport(rep);
    setSelectedCategory(category);
    setIsDetailOpen(true);
  };

  const handleLegacyPdfDownload = async (event, rep) => {
    event.stopPropagation();
    const eligibility = derivePdfExportEligibility({
      report: rep,
      reportCategory: 'legacy_screening',
      actorRole: user?.role || 'patient',
      currentUserId: user?.id ?? user?.user_id ?? null,
    });
    if (!eligibility.allowed) {
      setDownloadError(eligibility.reason);
      return;
    }

    const key = `${eligibility.reportType}-${eligibility.reportId}`;
    if (downloadingKey === key) return;
    setDownloadingKey(key);
    setDownloadError('');
    try {
      const { blob, filename } = await exportLegacyReportPdf(
        eligibility.reportType,
        eligibility.reportId
      );
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setDownloadError(await classifyPdfDownloadError(err));
    } finally {
      setDownloadingKey('');
    }
  };

  const isLegacyTab = activeTab === 'LEGACY';

  return (
    <div className="min-h-screen bg-[#F6F9FB] p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F9D8A] bg-teal-50 px-2.5 py-0.5 rounded">
                Electronic Health Records
              </span>
              <span className="text-xs text-slate-400 font-medium">• Diagnostic Vault</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">My Medical Reports & Laboratory Records</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Access hospital-issued diagnostic charts, external report uploads, and recorded screening summaries.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/own-report')}
            className="px-4 py-2 bg-[#0F9D8A] hover:bg-teal-700 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 self-start sm:self-center"
          >
            <Upload size={14} />
            <span>Upload New Report</span>
          </button>
        </div>

        {/* 2 Primary Action Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Hospital Internal Records */}
          <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F9D8A] bg-teal-50 px-2 py-0.5 rounded">
                  Hospital EMR
                </span>
              </div>
              <h2 className="text-base font-bold text-slate-900">Hospital Medical Records</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Official diagnostic tests, pathology analyses, and consultation summaries generated by MediNexus Hospital clinicians.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('HOSPITAL')}
              className="py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors text-center"
            >
              Filter Hospital Records
            </button>
          </div>

          {/* External Report OCR Processing */}
          <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                  External Ingestion Pipeline
                </span>
              </div>
              <h2 className="text-base font-bold text-slate-900">External Report Upload</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Upload a validated PDF, PNG, or JPG/JPEG report from an outside center for text extraction (where supported) and physician clinical review.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/own-report')}
              className="py-2 px-3 bg-[#0F9D8A] hover:bg-teal-700 text-white text-xs font-semibold rounded-lg transition-colors text-center inline-flex items-center justify-center gap-1.5"
            >
              <span>Upload Report File</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>

        {/* Filter & Listing Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              {[
                { key: 'ALL', label: `All Records (${reports.length})` },
                { key: 'HOSPITAL', label: 'Hospital Issued' },
                { key: 'UPLOADED', label: 'External Uploads' },
                { key: 'LEGACY', label: `Legacy Screenings (${legacyReports.length})` },
              ].map((tab) => (
                <button
                  type="button"
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === tab.key
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                type="text"
                aria-label="Search medical reports"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search records by title or department..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-[#0F9D8A]"
              />
            </div>
          </div>

          {downloadError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2"><AlertTriangle size={15} /> {downloadError}</span>
              <button type="button" onClick={() => setDownloadError('')} className="underline shrink-0">Dismiss</button>
            </div>
          )}

          {!isLegacyTab ? (
            <>
              {error && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-800 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2"><AlertTriangle size={16} /> {error}</span>
                  <button type="button" onClick={fetchReports} className="underline shrink-0">Retry</button>
                </div>
              )}

              {loading ? (
                <p className="text-xs text-slate-400 py-10 text-center font-medium">Loading clinical documents...</p>
              ) : error && reports.length === 0 ? null : filteredReports.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-xl bg-slate-50 text-slate-400 flex items-center justify-center mx-auto border border-slate-200">
                    <FileText size={22} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">No medical reports found</h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    No clinical records match this filter. Upload a diagnostic panel for clinician review.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/own-report')}
                    className="px-4 py-2 bg-[#0F9D8A] hover:bg-teal-700 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5"
                  >
                    <Upload size={14} />
                    <span>Upload Report</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredReports.map((report) => (
                    <button
                      type="button"
                      key={report.id}
                      onClick={() => openReport(report, 'medical_report')}
                      className="bg-white p-4 rounded-xl border border-slate-200 hover:border-slate-300 transition-all cursor-pointer shadow-xs space-y-3 flex flex-col justify-between text-left"
                    >
                      <div className="space-y-2 w-full">
                        <div className="flex items-center justify-between">
                          <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                            report.report_source === 'hospital'
                              ? 'bg-teal-50 text-teal-700 border border-teal-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}>
                            {report.report_source === 'hospital' ? 'Hospital Record' : 'External Upload'}
                          </span>
                          <span className="text-[11px] text-slate-400 font-medium">{report.report_date}</span>
                        </div>

                        <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{report.report_title}</h3>
                        <p className="text-xs text-slate-500">{report.department_name || 'General Medicine'}</p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs w-full">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                          {report.status}
                        </span>
                        <span className="text-xs font-semibold text-[#0F9D8A] hover:underline flex items-center gap-1">
                          View Details →
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Legacy screening records below reflect stored research-model outputs only and are not confirmed clinical findings. PDF export uses the verified <code>/reports/pdf/{'{type}'}/{'{id}'}</code> endpoint.
              </div>

              {legacyError && (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-800 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2"><AlertTriangle size={16} /> {legacyError}</span>
                  {refreshLegacyReports && (
                    <button type="button" onClick={refreshLegacyReports} className="underline shrink-0">Retry</button>
                  )}
                </div>
              )}

              {legacyLoading ? (
                <p className="text-xs text-slate-400 py-10 text-center font-medium">Loading legacy screening summaries...</p>
              ) : legacyError && legacyReports.length === 0 ? null : filteredLegacyReports.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No legacy screening assessments stored on your account.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredLegacyReports.map((rep) => {
                    const prob = parseModelProbability(rep.probability);
                    const disclaimer = deriveMlModelDisclaimer({ assessmentType: rep.type || rep.category });
                    const key = `${rep.type}-${rep.id}`;
                    const isDownloading = downloadingKey === key;
                    return (
                      <div
                        key={key}
                        className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                              {disclaimer.badge}
                            </span>
                            <span className="text-[11px] text-slate-400 font-medium">
                              {rep.created_at ? String(rep.created_at).slice(0, 10) : 'Date N/A'}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-slate-900">
                            {rep.category || rep.type} #{rep.id}
                          </h3>
                          <p className="text-xs text-slate-600">
                            Output: {rep.diabetes_prediction || rep.prediction || 'Recorded'} • Probability:{' '}
                            {prob.available ? `${prob.percent}%` : 'Unavailable'}
                          </p>
                          <p className="text-[10px] text-amber-800 leading-snug">{disclaimer.title}</p>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openReport(rep, 'legacy_screening')}
                            className="text-xs font-semibold text-[#0F9D8A] hover:underline"
                          >
                            Inspect Details →
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={(e) => handleLegacyPdfDownload(e, rep)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-semibold"
                          >
                            <Download size={12} />
                            <span>{isDownloading ? 'Exporting...' : 'PDF'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Clinical Report Detail Modal */}
      <ReportDetailModal
        report={selectedReport}
        reportCategory={selectedCategory}
        actorRole={user?.role || 'patient'}
        currentUserId={user?.id ?? user?.user_id ?? null}
        isOpen={isDetailOpen}
        onClose={() => setIsDetailOpen(false)}
      />
    </div>
  );
};

export default MyReports;
