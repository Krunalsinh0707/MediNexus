import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  FlaskConical,
  HeartPulse,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { RESEARCH_ML_API_CONTRACT } from '../../services/researchMlService';
import {
  INTEGRATION_PACKAGE_PROVENANCE,
  RESEARCH_ML_BOUNDARY_DEFAULTS,
  VERIFIED_RESEARCH_MODELS,
} from '../../researchMl/verifiedResearchModels';
import { createResearchMlWorkspaceStore } from '../../researchMl/researchMlWorkspaceController';
import { deriveModelAvailabilityState } from '../../researchMl/researchMlViewModel';
import ResearchModelForm from '../../components/researchMl/ResearchModelForm';
import ResearchPredictionPanel from '../../components/researchMl/ResearchPredictionPanel';
import ResearchEvaluationPanel from '../../components/researchMl/ResearchEvaluationPanel';

const TONE_CLASSES = {
  teal: 'bg-teal-50 text-teal-800 border-teal-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-rose-50 text-rose-800 border-rose-200',
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function ResearchMlWorkspace() {
  const { user } = useAuth();
  const userId = user?.id ?? user?.user_id ?? null;
  const userRole = user?.role || '';

  const [store] = useState(() => createResearchMlWorkspaceStore());
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    store.syncActor({ userId, userRole });
    store.refreshStatus();
  }, [store, userId, userRole]);

  const model = VERIFIED_RESEARCH_MODELS[state.selectedModel];
  const availability = useMemo(
    () =>
      deriveModelAvailabilityState({
        userRole: state.userRole,
        modelSlug: state.selectedModel,
        runtimeStatus: state.runtimeStatus,
        statusLoading: state.statusLoading,
        statusError: state.statusError,
      }),
    [state.userRole, state.selectedModel, state.runtimeStatus, state.statusLoading, state.statusError]
  );

  const handleSubmitPrediction = (event) => {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    return store.submitPrediction();
  };

  const backendModelsStatus =
    state.runtimeStatus?.source === 'backend_status_api' ? state.runtimeStatus.models : null;

  return (
    <div className="p-5 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Workspace Header */}
      <header className="bg-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-md space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[11px] font-black uppercase tracking-wider">
              <FlaskConical size={14} />
              <span>Research Prototype Only • Not Clinically Validated</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
              Research Machine Learning Workspace
            </h1>
            <p className="text-xs md:text-sm text-slate-300 max-w-3xl leading-relaxed">
              Dedicated non-clinical research workbench for inspecting verified model artifacts, held-out cohort
              evaluations, schema validation rules, and gated inference readiness. Restricted to approved doctor and
              hospital administrator roles; never exposed to patients or saved automatically to patient records.
            </p>
          </div>

          <button
            type="button"
            onClick={() => store.refreshStatus()}
            disabled={state.statusLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white disabled:opacity-50 self-start"
          >
            <RefreshCw size={14} className={state.statusLoading ? 'animate-spin' : ''} />
            <span>{state.statusLoading ? 'Checking Status...' : 'Refresh Availability'}</span>
          </button>
        </div>

        {/* Availability Status Bar */}
        <div className="rounded-2xl bg-slate-800/80 border border-slate-700 p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-slate-200">
              <Lock size={16} className="shrink-0 mt-0.5 text-amber-300" />
              <div>
                <p className="font-bold text-white">Model Availability Status</p>
                <p className="text-slate-300 mt-0.5 leading-relaxed">{availability.statusMessage}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-start md:self-center">
              {availability.canRetryStatus && state.statusError && (
                <button
                  type="button"
                  onClick={() => store.refreshStatus()}
                  disabled={state.statusLoading}
                  className="px-3 py-1.5 rounded-full bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-bold"
                >
                  Retry Status Check
                </button>
              )}
              <span
                className={`px-3 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider border ${
                  TONE_CLASSES[availability.badgeTone] || TONE_CLASSES.neutral
                }`}
              >
                {availability.badgeLabel}
              </span>
            </div>
          </div>

          {backendModelsStatus && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-700/80 text-[11px]">
              {(['heart', 'diabetes']).map((slug) => {
                const entry = backendModelsStatus[slug];
                return (
                  <div
                    key={slug}
                    className="rounded-xl bg-slate-900/60 border border-slate-700 px-3 py-2 flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold uppercase tracking-wider text-slate-200">{slug}</span>
                      <span className="font-mono font-bold text-amber-300">{entry?.status || 'UNKNOWN'}</span>
                    </div>
                    <p className="text-slate-400">
                      Artifact verified: {entry?.artifact_verified ? 'Yes' : 'No'} • Inference enabled:{' '}
                      {entry?.enabled ? 'Yes' : 'No'}
                    </p>
                    {entry?.reason && <p className="text-slate-300">{entry.reason}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* Non-Clinical Safety Banner */}
      <div
        role="note"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-3"
      >
        <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-700" />
        <p className="leading-relaxed font-medium">
          <strong>Clinical Safety Boundary:</strong> {RESEARCH_ML_BOUNDARY_DEFAULTS.researchDisclaimer}
        </p>
      </div>

      {/* Model Selector Tabs */}
      <div role="tablist" aria-label="Verified research ML models" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          role="tab"
          aria-selected={state.selectedModel === 'heart'}
          onClick={() => store.selectModel('heart')}
          className={`text-left p-5 rounded-2xl border transition-all cursor-pointer ${
            state.selectedModel === 'heart'
              ? 'bg-white border-[#0F9D8A] ring-2 ring-[#0F9D8A]/20 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <HeartPulse size={18} />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-900">Heart Disease Model</h2>
                <p className="text-[11px] text-slate-500">UCI Cleveland (n=303) • 13 Features</p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
              v{VERIFIED_RESEARCH_MODELS.heart.version}
            </span>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={state.selectedModel === 'diabetes'}
          onClick={() => store.selectModel('diabetes')}
          className={`text-left p-5 rounded-2xl border transition-all cursor-pointer ${
            state.selectedModel === 'diabetes'
              ? 'bg-white border-[#0F9D8A] ring-2 ring-[#0F9D8A]/20 shadow-sm'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-50 text-[#0F9D8A] flex items-center justify-center">
                <Activity size={18} />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-900">Diabetes Model</h2>
                <p className="text-[11px] text-slate-500">NIDDK Pima Female Cohort (n=768) • 7 Features</p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
              50% Recall • v{VERIFIED_RESEARCH_MODELS.diabetes.version}
            </span>
          </div>
        </button>
      </div>

      {/* Model Metadata & Limitations Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section
          aria-labelledby="research-metadata-heading"
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-[#0F9D8A]">
                Verified Artifact Metadata
              </span>
              <h2 id="research-metadata-heading" className="text-base font-extrabold text-slate-900 mt-0.5">
                {model.name}
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
              {model.validation_status}
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <dt className="text-[10px] font-bold uppercase text-slate-500">Algorithm &amp; Version</dt>
              <dd className="font-bold text-slate-900 mt-0.5">
                {model.algorithm} • v{model.version}
              </dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
              <dt className="text-[10px] font-bold uppercase text-slate-500">Artifact Trained (UTC)</dt>
              <dd className="font-mono text-[11px] font-semibold text-slate-800 mt-0.5">{model.lastTrained}</dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 sm:col-span-2">
              <dt className="text-[10px] font-bold uppercase text-slate-500">Dataset Provenance</dt>
              <dd className="text-slate-800 mt-0.5 space-y-0.5">
                <p className="font-bold">{model.dataset_provenance.name}</p>
                <p className="text-[11px] text-slate-500">
                  Total cohort samples: {model.dataset_provenance.samples_total} •{' '}
                  {model.dataset_provenance.license || model.dataset_provenance.license_note}
                </p>
              </dd>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 sm:col-span-2 space-y-1">
              <dt className="text-[10px] font-bold uppercase text-slate-500">
                Artifact SHA-256 &amp; Runtime Dependencies
              </dt>
              <dd className="font-mono text-[11px] text-slate-600 break-all">
                {model.pipeline_filename}: {model.pipeline_sha256}
              </dd>
              <dd className="text-[11px] text-slate-500">
                Required inference stack: Python 3.13 worker (trained {model.dependencies.python}), scikit-learn{' '}
                {model.dependencies.scikit_learn}, numpy {model.dependencies.numpy}, pandas{' '}
                {model.dependencies.pandas}, scipy {model.dependencies.scipy}, joblib {model.dependencies.joblib}.
              </dd>
            </div>
          </dl>
        </section>

        <section
          aria-labelledby="research-limitations-heading"
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-rose-700">
            <ShieldAlert size={18} />
            <h2 id="research-limitations-heading" className="text-base font-extrabold text-slate-900">
              Research Limitations &amp; Clinical Boundaries
            </h2>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-800 space-y-1">
            <p className="font-bold text-slate-900">Verified Target Definition</p>
            <p className="leading-relaxed">{model.targetSummary}</p>
          </div>

          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
              Documented Model Limitations
            </h3>
            <ul className="space-y-2 text-xs text-slate-700">
              {model.limitations.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 rounded-xl bg-amber-50/50 border border-amber-200/70 p-2.5"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600 mt-1.5 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
              Explicitly Not Intended For
            </h3>
            <ul className="flex flex-wrap gap-2">
              {model.not_intended_for.map((item) => (
                <li
                  key={item}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-800"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Input Form */}
      <ResearchModelForm
        modelSlug={state.selectedModel}
        formValues={state.formStateByModel[state.selectedModel]}
        fieldErrors={state.errorsByModel[state.selectedModel]}
        validationNotice={state.validationNotice}
        availability={availability}
        submitting={state.submitting}
        onFieldChange={(name, value) => store.updateField(name, value)}
        onClearForm={() => store.clearForm()}
        onValidateOnly={() => store.validateOnly()}
        onSubmitPrediction={handleSubmitPrediction}
      />

      {/* Prediction Output Panel */}
      <ResearchPredictionPanel
        modelSlug={state.selectedModel}
        availability={availability}
        submitting={state.submitting}
        predictionError={state.predictionError}
        predictionResult={state.predictionResult}
        onRetryPrediction={() => store.submitPrediction()}
      />

      {/* Genuine Model Evaluation */}
      <ResearchEvaluationPanel modelSlug={state.selectedModel} />

      {/* Backend Integration & Activation Requirements */}
      <section
        aria-labelledby="research-boundary-heading"
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3"
      >
        <div className="flex items-center gap-2 text-slate-800">
          <Cpu size={17} className="text-[#0F9D8A]" />
          <h2 id="research-boundary-heading" className="text-sm font-extrabold uppercase tracking-wider">
            Backend Integration &amp; Activation Requirements
          </h2>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Aligned endpoints:{' '}
          <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
            GET {RESEARCH_ML_API_CONTRACT.statusEndpoint}
          </code>
          ,{' '}
          <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
            POST {RESEARCH_ML_API_CONTRACT.predictEndpoints.heart}
          </code>
          ,{' '}
          <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
            POST {RESEARCH_ML_API_CONTRACT.predictEndpoints.diabetes}
          </code>
          , and{' '}
          <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
            GET {RESEARCH_ML_API_CONTRACT.adminModelsEndpoint}
          </code>
          . Approved roles: <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">doctor</code>,{' '}
          <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">emergency_doctor</code>,{' '}
          <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">admin</code>,{' '}
          <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">hospital_admin</code>. Inference remains
          disabled by default until <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">VITE_ENABLE_RESEARCH_ML_INTEGRATION=true</code>{' '}
          and backend <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">HMS_ENABLE_RESEARCH_ML_INFERENCE=true</code>{' '}
          with private artifacts and isolated Python 3.13 (<code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">scikit-learn==1.6.1</code>)
          are active. Package SHA-256:{' '}
          <code className="font-mono text-[11px]">{INTEGRATION_PACKAGE_PROVENANCE.packageSha256}</code>.
        </p>
      </section>
    </div>
  );
}
