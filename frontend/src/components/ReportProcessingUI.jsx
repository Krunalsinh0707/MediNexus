import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Cpu, Loader2, Upload } from 'lucide-react';

const MotionDiv = motion.div;

const formatBytes = (bytes) => {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

const ReportProcessingUI = ({
  phase = 'uploading',
  uploadProgress = { measurable: false, loaded: 0, total: null, percent: null },
  fileInfo,
  onCancel,
}) => {
  const isUploading = phase === 'uploading';
  const isWaitingServer = phase === 'processing';
  const hasMeasurableProgress = Boolean(uploadProgress?.measurable && typeof uploadProgress?.percent === 'number');

  return (
    <MotionDiv
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-white rounded-3xl p-8 border border-slate-200 shadow-xl max-w-xl mx-auto space-y-6"
    >
      <div className="text-center space-y-2">
        <div className="w-16 h-16 rounded-2xl bg-teal-50 text-[#0F9D8A] flex items-center justify-center mx-auto shadow-inner">
          {isUploading ? (
            <Upload className="w-8 h-8 animate-pulse" />
          ) : (
            <Cpu className="w-8 h-8 animate-pulse" />
          )}
        </div>
        <h3 className="text-lg font-extrabold text-slate-900 uppercase tracking-tight">
          {isUploading ? 'Uploading Medical Report' : 'Processing Uploaded Report'}
        </h3>
        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          {fileInfo
            ? `${fileInfo.name} (${formatBytes(fileInfo.size)})`
            : 'Sending validated report to MediNexus server'}
        </p>
      </div>

      <div className="space-y-4 bg-slate-50 p-5 rounded-2xl border border-slate-100">
        {/* Step 1: Real Upload Transfer */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-2 text-slate-800">
              {isWaitingServer ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <Loader2 className="w-4 h-4 text-[#0F9D8A] animate-spin" />
              )}
              <span>1. File Transfer to Server</span>
            </span>
            <span className="text-slate-600">
              {isWaitingServer
                ? '100% transferred'
                : hasMeasurableProgress
                  ? `${uploadProgress.percent}%`
                  : uploadProgress?.loaded > 0
                    ? `${formatBytes(uploadProgress.loaded)} sent`
                    : 'Starting...'}
            </span>
          </div>

          {hasMeasurableProgress && (
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden" role="progressbar" aria-valuenow={uploadProgress.percent} aria-valuemin={0} aria-valuemax={100}>
              <div
                className="h-full bg-[#0F9D8A] transition-all duration-150"
                style={{ width: `${uploadProgress.percent}%` }}
              />
            </div>
          )}
        </div>

        {/* Step 2: Server Validation & OCR/PDF Extraction */}
        <div className="flex items-start gap-2.5 pt-2 border-t border-slate-200/70">
          {isWaitingServer ? (
            <Loader2 className="w-4 h-4 text-[#0F9D8A] animate-spin shrink-0 mt-0.5" />
          ) : (
            <div className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0 mt-0.5" />
          )}
          <div>
            <p className={`text-xs font-extrabold ${isWaitingServer ? 'text-[#0F9D8A]' : 'text-slate-500'}`}>
              2. Server File Validation & Extraction
            </p>
            <p className="text-[11px] text-slate-500 font-medium">
              {isWaitingServer
                ? 'Waiting for server response. Extraction status and measurements are shown only after server confirmation.'
                : 'Queued behind file transfer completion.'}
            </p>
          </div>
        </div>
      </div>

      {onCancel && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
          >
            Cancel Upload
          </button>
        </div>
      )}
    </MotionDiv>
  );
};

export default ReportProcessingUI;
