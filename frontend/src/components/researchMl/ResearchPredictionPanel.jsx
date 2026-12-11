import React from 'react';
import { AlertTriangle, Cpu, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import { VERIFIED_RESEARCH_MODELS } from '../../researchMl/verifiedResearchModels.js';

export default function ResearchPredictionPanel({
  modelSlug,
  availability,
  submitting,
  predictionError,
  predictionResult,
  onRetryPrediction,
}) {
  const model = VERIFIED_RESEARCH_MODELS[modelSlug];
  if (!model) return null;

  return (
    <section
      aria-labelledby="research-prediction-heading"
      className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Cpu size={18} className="text-[#0F9D8A]" />
          <h2 id="research-prediction-heading" className="text-base font-extrabold text-slate-900">
            {model.outputLabel}
          </h2>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-black uppercase tracking-wider">
          Research Output • Not Saved to Patient Chart
        </span>
      </div>

      {submitting && (
        <div
          role="status"
          aria-busy="true"
          className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs font-semibold text-teal-900"
        >
          Executing research inference against verified backend model artifact in isolated Python 3.13 worker...
        </div>
      )}

      {predictionError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-extrabold flex items-center gap-1.5">
              <AlertTriangle size={15} className="shrink-0" />
              <span>Inference Blocked / Failed</span>
            </p>
            {availability?.canRunInference && !submitting && onRetryPrediction && (
              <button
                type="button"
                onClick={onRetryPrediction}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 font-bold hover:bg-rose-100"
              >
                <RefreshCw size={12} />
                <span>Retry Prediction</span>
              </button>
            )}
          </div>
          <p>{predictionError}</p>
        </div>
      )}

      {!submitting && !predictionResult && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-600 space-y-2">
          <div className="flex items-center gap-2 font-extrabold text-slate-800">
            <Lock size={15} className="text-amber-600 shrink-0" />
            <span>
              {availability?.canRunInference
                ? 'No inference executed yet'
                : 'Research Inference Unavailable / Disabled'}
            </span>
          </div>
          <p className="leading-relaxed">
            {availability?.canRunInference
              ? 'Complete the validated input schema and click Run Research Prediction to request a server-computed research score.'
              : availability?.statusMessage ||
                'Inference controls remain disabled until explicit integration opt-in and backend status readiness are verified. No simulated probabilities or placeholder predictions are generated.'}
          </p>
        </div>
      )}

      {predictionResult && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <span className="block text-[10px] font-bold uppercase text-slate-500">
                Individual Output Probability
              </span>
              <span className="block text-2xl font-black text-slate-900 mt-1">
                {predictionResult.probabilityPercent}%
              </span>
              <span className="block text-[11px] font-mono text-slate-500">
                p = {predictionResult.probability.toFixed(4)}
              </span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <span className="block text-[10px] font-bold uppercase text-slate-500">
                Binary Class (Threshold {predictionResult.threshold_used})
              </span>
              <span className="block text-lg font-black text-slate-900 mt-1">
                Class {predictionResult.predicted_class} (
                {predictionResult.predicted_class === 1 ? 'Pattern Positive' : 'Pattern Negative'})
              </span>
              <span className="block text-[11px] text-slate-500">
                Model v{predictionResult.model_version}
              </span>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <span className="block text-[10px] font-bold uppercase text-slate-500">
                Record Persistence &amp; Validation
              </span>
              <span className="block text-sm font-black text-slate-900 mt-1">
                Not Saved to Patient Chart
              </span>
              <span className="block text-[11px] text-slate-500">
                Doctor review required: {predictionResult.requires_doctor_review ? 'Yes' : 'No'} • Clinically validated:{' '}
                {predictionResult.clinically_validated ? 'Yes' : 'No'}
              </span>
            </div>
          </div>

          <div className="text-xs text-slate-700 space-y-2 bg-slate-50 rounded-xl p-4 border border-slate-200">
            <p>
              <strong>Target Semantics:</strong> {predictionResult.target_definition}
            </p>
            <p>
              <strong>Imputed Optional Features:</strong>{' '}
              {predictionResult.imputed_optional_features.length > 0 ? (
                <span>
                  <span className="font-bold text-amber-800">
                    {predictionResult.imputed_optional_features.join(', ')}
                  </span>{' '}
                  (omitted/null inputs were imputed by the verified backend pipeline)
                </span>
              ) : (
                'None (all optional features provided)'
              )}
            </p>
            {predictionResult.artifact_sha256 && (
              <p className="font-mono text-[11px] text-slate-500 break-all">
                Artifact SHA-256: {predictionResult.artifact_sha256}
              </p>
            )}
          </div>

          {Array.isArray(predictionResult.limitations) && predictionResult.limitations.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Backend Response Limitations
              </p>
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                {predictionResult.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {modelSlug === 'diabetes' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 flex items-start gap-2">
              <ShieldAlert size={16} className="shrink-0 mt-0.5 text-rose-700" />
              <p>
                <strong>50.0% Held-Out Recall Warning:</strong> Half of positive diabetes cases in the internal test
                split were missed. A low score does not rule out diabetes and must not provide clinical reassurance.
              </p>
            </div>
          )}

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 font-medium">
            <strong>Disclaimer:</strong> {predictionResult.disclaimer} Individual output probability above is specific
            to the submitted feature vector and is distinct from cohort-level ROC-AUC/Accuracy evaluation metrics.
          </div>
        </div>
      )}
    </section>
  );
}
