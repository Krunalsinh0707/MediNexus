import React from 'react';
import { AlertCircle, CheckCircle2, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { VERIFIED_RESEARCH_MODELS } from '../../researchMl/verifiedResearchModels.js';

export default function ResearchModelForm({
  modelSlug,
  formValues,
  fieldErrors,
  validationNotice,
  availability,
  submitting,
  onFieldChange,
  onClearForm,
  onValidateOnly,
  onSubmitPrediction,
}) {
  const model = VERIFIED_RESEARCH_MODELS[modelSlug];
  if (!model) return null;

  const isDisabledForInference = !availability?.canRunInference || submitting;

  return (
    <section
      aria-labelledby="research-form-heading"
      className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 id="research-form-heading" className="text-lg font-extrabold text-slate-900">
            Structured Research Input Schema ({model.features.length} Features)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            All clinical fields start blank (no invented default measurements). Validation follows{' '}
            <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded">
              {modelSlug}_feature_schema.json
            </code>
            .
          </p>
        </div>

        <button
          type="button"
          onClick={onClearForm}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 self-start"
        >
          <RotateCcw size={13} />
          <span>Clear Form</span>
        </button>
      </div>

      {modelSlug === 'diabetes' && (
        <div
          role="note"
          className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-950 space-y-1.5"
        >
          <div className="flex items-center gap-2 font-extrabold text-rose-900">
            <ShieldAlert size={16} className="shrink-0" />
            <span>Mandatory Diastolic Blood Pressure &amp; Population Boundary</span>
          </div>
          <p className="leading-relaxed">
            <strong>Diastolic Only:</strong> Enter strictly <strong>diastolic blood pressure (mmHg, 20–180)</strong>.
            Do not reuse ambiguous historical <code className="font-mono">PatientReport.blood_pressure</code> values
            (labeled systolic in backend clinical context).
          </p>
          <p className="leading-relaxed">
            <strong>Population Limitation:</strong> Trained exclusively on females of Pima Indian heritage aged &ge; 21
            years (<code className="font-mono">n = 768</code>) with <strong>50.0% held-out recall</strong> and no
            established multi-year prediction horizon. Do not extrapolate to general populations or claim clinical
            reassurance.
          </p>
        </div>
      )}

      {modelSlug === 'heart' && (
        <div
          role="note"
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 space-y-1"
        >
          <p className="font-extrabold text-amber-900">
            Cross-Sectional Angiographic CAD Target (NOT Future Heart Attack Probability)
          </p>
          <p className="leading-relaxed">
            This model classifies existing angiographic coronary artery disease (<code className="font-mono">UCI num &gt; 0</code>)
            in the 1988 Cleveland referral cohort (<code className="font-mono">n = 303</code>) — NOT future heart attack
            probability. Canonical UCI integer codes are enforced (<code className="font-mono">cp</code> 1–4,{' '}
            <code className="font-mono">slope</code> 1–3, <code className="font-mono">thal</code> 3/6/7).
          </p>
        </div>
      )}

      <form onSubmit={onSubmitPrediction} noValidate className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {model.features.map((feature) => {
            const inputId = `research-${modelSlug}-${feature.name}`;
            const errorId = `${inputId}-error`;
            const value = formValues?.[feature.name] ?? '';
            const error = fieldErrors?.[feature.name] || '';

            return (
              <div
                key={feature.name}
                className={`rounded-xl border p-3.5 transition-colors ${
                  error ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <label htmlFor={inputId} className="text-xs font-extrabold text-slate-800 leading-snug">
                    {feature.label}
                  </label>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {feature.unit && (
                      <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-bold">
                        {feature.unit}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        feature.nullable
                          ? 'bg-sky-50 text-sky-700 border border-sky-200'
                          : 'bg-teal-50 text-teal-800 border border-teal-200'
                      }`}
                    >
                      {feature.nullable ? 'Optional' : 'Required'}
                    </span>
                  </div>
                </div>

                {feature.kind === 'category' ? (
                  <select
                    id={inputId}
                    name={feature.name}
                    value={value}
                    onChange={(e) => onFieldChange(feature.name, e.target.value)}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? errorId : undefined}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#0F9D8A] focus:outline-none"
                  >
                    <option value="">
                      {feature.nullable ? 'Optional — Leave blank (pipeline imputer)' : 'Select category...'}
                    </option>
                    {feature.options.map((opt) => (
                      <option key={opt.value} value={String(opt.value)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={inputId}
                    name={feature.name}
                    type="number"
                    min={feature.min}
                    max={feature.max}
                    step={feature.step || 'any'}
                    value={value}
                    placeholder={feature.placeholder}
                    onChange={(e) => onFieldChange(feature.name, e.target.value)}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? errorId : undefined}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:border-[#0F9D8A] focus:outline-none"
                  />
                )}

                <p className="text-[11px] text-slate-500 mt-1.5 leading-snug">{feature.helperText}</p>

                {error && (
                  <p id={errorId} role="alert" className="text-[11px] font-bold text-rose-700 mt-1.5 flex items-center gap-1">
                    <AlertCircle size={12} className="shrink-0" />
                    <span>{error}</span>
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {modelSlug === 'diabetes' && (
          <div
            className={`rounded-xl border p-4 ${
              fieldErrors?.diastolicConfirmed ? 'border-rose-300 bg-rose-50/50' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <label className="flex items-start gap-2.5 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(formValues?.diastolicConfirmed)}
                onChange={(e) => onFieldChange('diastolicConfirmed', e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-[#0F9D8A] focus:ring-[#0F9D8A]"
              />
              <span>
                I confirm the entered blood pressure is a verified <strong>diastolic blood pressure (mmHg)</strong>{' '}
                measurement and NOT a systolic or ambiguous historical <code className="font-mono">PatientReport</code> value.
              </span>
            </label>
            {fieldErrors?.diastolicConfirmed && (
              <p role="alert" className="text-[11px] font-bold text-rose-700 mt-1.5 flex items-center gap-1">
                <AlertCircle size={12} className="shrink-0" />
                <span>{fieldErrors.diastolicConfirmed}</span>
              </p>
            )}
          </div>
        )}

        {validationNotice && (
          <div
            role={validationNotice.valid ? 'status' : 'alert'}
            className={`rounded-xl border p-3.5 text-xs font-semibold flex items-start gap-2 ${
              validationNotice.valid
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {validationNotice.valid ? (
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-700" />
            )}
            <span>{validationNotice.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onValidateOnly}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800"
          >
            Validate Inputs Against Schema
          </button>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={isDisabledForInference}
              aria-busy={submitting}
              title={
                availability?.canRunInference
                  ? 'Run research inference'
                  : 'Inference disabled until frontend opt-in and backend readiness are verified'
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F9D8A] hover:bg-teal-700 text-white text-xs font-extrabold disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors"
            >
              <Play size={14} />
              <span>
                {submitting
                  ? 'Running Research Inference...'
                  : availability?.canRunInference
                  ? 'Run Research Prediction'
                  : 'Run Research Prediction (Unavailable)'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
