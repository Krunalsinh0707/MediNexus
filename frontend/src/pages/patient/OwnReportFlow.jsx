import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Upload,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Info,
} from 'lucide-react';
import DepartmentSelectDrawer from '../../components/DepartmentSelectDrawer';
import ReportProcessingUI from '../../components/ReportProcessingUI';
import { uploadReportFile } from '../../services/medicalReportsService';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  REPORT_FILE_ACCEPT_ATTR,
  buildMeasurementRows,
  classifyUploadOutcomeOnError,
  computeUploadProgress,
  deriveUploadOutcomeState,
  getProvenanceBadgeMeta,
  validateReportUploadFile,
} from '../../reports/medicalReportWorkflow';

function initialDepartmentFromState(state) {
  if (!state?.departmentSlug) return null;
  const slug = state.departmentSlug;
  const name = state.departmentName || (slug.charAt(0).toUpperCase() + slug.slice(1));
  return { slug, name };
}

const OwnReportFlow = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const initialDept = initialDepartmentFromState(location.state);
  const requestedManualMode = location.state?.mode === 'MANUAL';

  // Workflow states: 'SELECT_DEPT' -> 'UPLOAD_UI' -> 'PROCESSING' -> 'RESULT'
  const [step, setStep] = useState(initialDept ? 'UPLOAD_UI' : 'SELECT_DEPT');
  const [isDrawerOpen, setIsDrawerOpen] = useState(!initialDept);
  const [selectedDept, setSelectedDept] = useState(initialDept);

  // File upload state
  const [file, setFile] = useState(null);
  const [fileMeta, setFileMeta] = useState(null);
  const [reportTitle, setReportTitle] = useState('');
  const [processingPhase, setProcessingPhase] = useState('uploading');
  const [uploadProgress, setUploadProgress] = useState({
    measurable: false,
    loaded: 0,
    total: null,
    percent: null,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Extraction Result state
  const [uploadOutcome, setUploadOutcome] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [uploadErrorState, setUploadErrorState] = useState({ isAmbiguous: false, allowImmediateRetry: true });
  const inFlightRef = useRef(false);
  const phaseRef = useRef('uploading');
  const hadBytesSentRef = useRef(false);
  const abortControllerRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleDepartmentSelected = (dept) => {
    setSelectedDept(dept);
    setStep('UPLOAD_UI');
  };

  const handleFileChange = (selectedFile) => {
    if (inFlightRef.current) return;
    if (!selectedFile) {
      setFile(null);
      setFileMeta(null);
      return;
    }
    const validation = validateReportUploadFile(selectedFile);
    if (!validation.ok) {
      setFile(null);
      setFileMeta(null);
      setErrorMessage(validation.error);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }
    setErrorMessage('');
    setUploadErrorState({ isAmbiguous: false, allowImmediateRetry: true });
    setFile(selectedFile);
    setFileMeta(validation.fileMeta);
  };

  const runUpload = async () => {
    if (inFlightRef.current) return;
    const validation = validateReportUploadFile(file);
    if (!validation.ok) {
      setErrorMessage(validation.error);
      return;
    }

    inFlightRef.current = true;
    phaseRef.current = 'uploading';
    hadBytesSentRef.current = false;
    setIsSubmitting(true);
    setErrorMessage('');
    setUploadErrorState({ isAmbiguous: false, allowImmediateRetry: true });
    setUploadOutcome(null);
    setProcessingPhase('uploading');
    setUploadProgress({ measurable: false, loaded: 0, total: file.size || null, percent: null });
    setStep('PROCESSING');

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortControllerRef.current = controller;

    const cleanTitle = (reportTitle.trim() || `External ${selectedDept?.name || 'Medical'} Report`).slice(0, 150);

    try {
      const response = await uploadReportFile(file, cleanTitle, {
        signal: controller?.signal,
        onUploadProgress: (progressEvent) => {
          const next = computeUploadProgress(progressEvent);
          if (next.loaded > 0) {
            hadBytesSentRef.current = true;
          }
          setUploadProgress(next);
          if (next.measurable && next.percent >= 100) {
            phaseRef.current = 'processing';
            setProcessingPhase('processing');
          }
        },
      });

      const outcome = deriveUploadOutcomeState(response, validation.fileMeta);
      if (!outcome.ok) {
        setUploadErrorState({ isAmbiguous: true, allowImmediateRetry: false });
        setErrorMessage(outcome.summary);
        setStep('UPLOAD_UI');
        return;
      }

      setUploadOutcome(outcome);
      setStep('RESULT');
    } catch (err) {
      console.error('Upload error:', err);
      setUploadOutcome(null);
      const classified = classifyUploadOutcomeOnError(err, {
        phase: phaseRef.current,
        hadBytesSent: hadBytesSentRef.current,
      });
      setUploadErrorState({
        isAmbiguous: classified.isAmbiguous,
        allowImmediateRetry: classified.allowImmediateRetry,
      });
      setErrorMessage(classified.message);
      setStep('UPLOAD_UI');
    } finally {
      inFlightRef.current = false;
      abortControllerRef.current = null;
      setIsSubmitting(false);
    }
  };

  const handleFileUpload = async (e) => {
    e.preventDefault();
    await runUpload();
  };

  const handleCancelUpload = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const resetForAnotherUpload = () => {
    if (inFlightRef.current) return;
    setFile(null);
    setFileMeta(null);
    setReportTitle('');
    setUploadOutcome(null);
    setErrorMessage('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setStep('UPLOAD_UI');
  };

  const resultRows = uploadOutcome?.measurements || buildMeasurementRows();

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-8">
      {/* Header Navigation */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => {
            if (isSubmitting) return;
            if (step === 'RESULT' || step === 'UPLOAD_UI') {
              setStep('SELECT_DEPT');
              setIsDrawerOpen(true);
            } else {
              navigate('/my-reports');
            }
          }}
          className="flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-slate-900 transition-colors disabled:opacity-50"
        >
          <ArrowLeft size={16} />
          <span>Back to My Reports</span>
        </button>

        {selectedDept && (
          <div className="flex items-center gap-2 bg-teal-50 px-3 py-1 rounded-full border border-teal-100">
            <span className="text-[10px] font-black text-[#0F9D8A] uppercase tracking-wider">
              Department: {selectedDept.name}
            </span>
          </div>
        )}
      </div>

      {/* STEP 1: Department Selection Drawer */}
      <DepartmentSelectDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onSelectDepartment={handleDepartmentSelected}
      />

      {/* Main Flow Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 rounded-3xl p-8 text-white relative overflow-hidden shadow-xl">
        <div className="absolute right-0 top-0 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 text-xs font-black uppercase tracking-wider">
            <Sparkles size={14} /> Medical Report Ingestion
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
            UPLOAD EXTERNAL MEDICAL REPORT
          </h1>
          <p className="text-slate-300 text-xs max-w-xl leading-relaxed">
            Upload a PDF, PNG, or JPG/JPEG diagnostic report for validated storage, automated text extraction where supported, and physician clinical review.
          </p>
        </div>
      </div>

      {requestedManualMode && (
        <div role="status" className="p-4 bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium rounded-2xl flex items-start gap-2.5">
          <Info size={16} className="shrink-0 mt-0.5 text-amber-700" />
          <span>
            Standalone patient manual measurement entry and automated patient-facing ML inference are disabled. Upload your report file below so a clinician can review and record verified values.
          </span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className={`p-4 border text-xs font-bold rounded-2xl flex items-center justify-between gap-3 ${
            uploadErrorState.isAmbiguous
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMessage}</span>
          </span>
          {uploadErrorState.isAmbiguous ? (
            <button
              type="button"
              onClick={() => navigate('/my-reports')}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-amber-300 rounded-xl text-amber-900 hover:bg-amber-100 shrink-0"
            >
              <span>Check My Reports</span>
            </button>
          ) : file && !isSubmitting && step === 'UPLOAD_UI' && uploadErrorState.allowImmediateRetry ? (
            <button
              type="button"
              onClick={runUpload}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-rose-200 rounded-xl text-rose-800 hover:bg-rose-100 shrink-0"
            >
              <RefreshCw size={12} />
              <span>Retry Upload</span>
            </button>
          ) : null}
        </div>
      )}

      {/* STEP 2: UPLOAD REPORT UI */}
      {step === 'UPLOAD_UI' && (
        <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm space-y-6 max-w-2xl mx-auto">
          <div className="text-center space-y-1">
            <h2 className="text-xl font-extrabold text-slate-900 uppercase tracking-tight">
              UPLOAD MEDICAL REPORT FILE
            </h2>
            <p className="text-xs text-slate-500">
              Department: <strong className="text-[#0F9D8A]">{selectedDept?.name || 'General Medicine'}</strong> &bull; Formats: PDF, PNG, JPG, JPEG (Max 10 MB, non-empty)
            </p>
          </div>

          <form onSubmit={handleFileUpload} className="space-y-5">
            <div>
              <label htmlFor="own-report-title" className="block text-xs font-bold text-slate-700 mb-1.5">
                Report Title <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <input
                id="own-report-title"
                type="text"
                maxLength={150}
                disabled={isSubmitting}
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder={`External ${selectedDept?.name || 'Medical'} Report`}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:border-[#0F9D8A] disabled:opacity-60"
              />
            </div>

            <div className="border-2 border-dashed border-slate-300 hover:border-[#0F9D8A] rounded-3xl p-8 text-center bg-slate-50/50 hover:bg-teal-50/20 transition-all">
              <Upload size={40} className="mx-auto text-slate-400 mb-3" />
              <p className="text-xs font-bold text-slate-700">Select PDF or Image Scan (PNG / JPG / JPEG)</p>
              <input
                ref={fileInputRef}
                type="file"
                aria-label="Select medical report file"
                accept={REPORT_FILE_ACCEPT_ATTR}
                disabled={isSubmitting}
                onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                className="mt-4 block w-full text-xs text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-teal-50 file:text-[#0F9D8A] hover:file:bg-teal-100 disabled:opacity-60"
                required
              />
            </div>

            {file && fileMeta && (
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="text-[#0F9D8A] shrink-0" size={20} />
                  <div className="min-w-0">
                    <p className="font-extrabold text-slate-900 truncate">{fileMeta.name}</p>
                    <p className="text-[10px] text-slate-500 font-medium">
                      {(fileMeta.size / 1024).toFixed(1)} KB • {fileMeta.extension.toUpperCase()}
                      {fileMeta.isImage ? ' • Queued for clinician review (image OCR pending backend support)' : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setFile(null);
                    setFileMeta(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="text-xs font-bold text-rose-500 hover:underline disabled:opacity-50 shrink-0"
                >
                  Remove
                </button>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setStep('SELECT_DEPT');
                  setIsDrawerOpen(true);
                }}
                className="px-5 py-3 bg-slate-100 text-slate-700 font-bold text-xs rounded-xl disabled:opacity-50"
              >
                Change Department
              </button>
              <button
                type="submit"
                disabled={!file || isSubmitting}
                className="px-6 py-3.5 bg-[#0F9D8A] hover:bg-teal-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg disabled:opacity-50"
              >
                {isSubmitting ? 'Uploading...' : 'Upload & Process Report'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* STEP 3: PROCESSING STATUS */}
      {step === 'PROCESSING' && (
        <ReportProcessingUI
          phase={processingPhase}
          uploadProgress={uploadProgress}
          fileInfo={fileMeta || file}
          onCancel={processingPhase === 'uploading' ? handleCancelUpload : undefined}
        />
      )}

      {/* STEP 4: FINAL RESULT */}
      {step === 'RESULT' && uploadOutcome && (
        <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm space-y-6 max-w-2xl mx-auto">
          <div className="text-center space-y-2">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-inner ${
              uploadOutcome.status === 'extracted'
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-amber-50 text-amber-600'
            }`}>
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight">
              {uploadOutcome.title}
            </h2>
            <p className="text-xs text-slate-600 font-medium max-w-lg mx-auto leading-relaxed">
              {uploadOutcome.summary}
            </p>
            <p className="text-[11px] text-slate-400 font-semibold">
              Saved Record #{uploadOutcome.reportId} • Department: {selectedDept?.name || 'General Medicine'}
            </p>
          </div>

          {resultRows.length > 0 ? (
            <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                  Extracted Measurements (Unverified OCR)
                </h4>
                <span className="text-[10px] font-bold text-slate-500">
                  Units & ranges omitted when not supplied by server
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {resultRows.map((row) => {
                  const badge = getProvenanceBadgeMeta(row.provenance);
                  return (
                    <div key={row.key} className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-slate-500 uppercase truncate">{row.label}</span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${badge.badgeClass}`}>
                          {badge.label}
                        </span>
                      </div>
                      <p className={`text-sm font-extrabold ${row.isMissing ? 'text-amber-700' : 'text-slate-900'}`}>
                        {row.displayValue}
                        {row.unit ? <span className="text-xs font-normal text-slate-500 ml-1">{row.unit}</span> : null}
                      </p>
                      {!row.unit && !row.isMissing && (
                        <p className="text-[10px] text-slate-400">Unit not provided by extraction</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl text-xs text-amber-900">
              No structured parameters were extracted from this upload. A clinician can inspect and review this report manually from your report queue.
            </div>
          )}

          <div className="flex items-center justify-center gap-4 pt-2 flex-wrap">
            <button
              type="button"
              onClick={() => navigate('/my-reports')}
              className="px-6 py-3.5 bg-[#0F9D8A] hover:bg-teal-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all"
            >
              View My Reports
            </button>
            <button
              type="button"
              onClick={resetForAnotherUpload}
              className="px-6 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider rounded-xl transition-all"
            >
              Upload Another
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default OwnReportFlow;
