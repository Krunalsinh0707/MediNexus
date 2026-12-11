import React from 'react';
import { BarChart3, Info } from 'lucide-react';
import {
  formatMetricDecimal,
  formatMetricPercent,
  getVerifiedEvaluationSummary,
} from '../../researchMl/researchMlViewModel.js';

export default function ResearchEvaluationPanel({ modelSlug }) {
  const summary = getVerifiedEvaluationSummary(modelSlug);
  if (!summary) return null;

  const cm = summary.confusionMatrix;
  const primaryMetrics = [
    { label: 'Accuracy', value: formatMetricPercent(summary.accuracy), raw: formatMetricDecimal(summary.accuracy) },
    { label: 'Precision (PPV)', value: formatMetricPercent(summary.precision), raw: formatMetricDecimal(summary.precision) },
    {
      label: 'Recall (Sensitivity)',
      value: formatMetricPercent(summary.recall),
      raw: formatMetricDecimal(summary.recall),
      highlightWarning: modelSlug === 'diabetes' && summary.recall === 0.5,
    },
    { label: 'Specificity (TNR)', value: formatMetricPercent(summary.specificity), raw: formatMetricDecimal(summary.specificity) },
    { label: 'F1 Score', value: formatMetricPercent(summary.f1Score), raw: formatMetricDecimal(summary.f1Score) },
    { label: 'ROC-AUC', value: formatMetricPercent(summary.aucRoc), raw: formatMetricDecimal(summary.aucRoc) },
    { label: 'PR-AUC', value: formatMetricPercent(summary.prAuc), raw: formatMetricDecimal(summary.prAuc) },
  ];

  return (
    <section
      aria-labelledby="research-eval-heading"
      className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 text-[#0F9D8A]">
            <BarChart3 size={18} />
            <span className="text-[11px] font-black uppercase tracking-widest">
              Verified Held-Out Evaluation
            </span>
          </div>
          <h2 id="research-eval-heading" className="text-lg font-extrabold text-slate-900 mt-1">
            Cohort Benchmark Performance ({summary.evaluationScope.replaceAll('_', ' ')})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Held-out sample count:{' '}
            <strong className="text-slate-800">
              {typeof summary.testSampleCount === 'number' ? `n = ${summary.testSampleCount}` : 'Unavailable'}
            </strong>{' '}
            ({typeof summary.testPositiveCount === 'number' ? `${summary.testPositiveCount} positive` : '—'} /{' '}
            {typeof summary.testNegativeCount === 'number' ? `${summary.testNegativeCount} negative` : '—'}) • Threshold:{' '}
            <strong className="text-slate-800">
              {typeof summary.threshold === 'number' ? summary.threshold : 'Unavailable'}
            </strong>
          </p>
        </div>

        <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 self-start">
          Clinically Validated: {summary.clinicallyValidated ? 'Yes' : 'No (Internal Holdout Only)'}
        </span>
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs text-sky-900 flex items-start gap-2.5">
        <Info size={16} className="shrink-0 mt-0.5 text-sky-700" />
        <p className="leading-relaxed">
          <strong>Evaluation Metrics vs. Individual Output Probability:</strong> The metrics below measure aggregate
          separation on the fixed retrospective holdout split. They are <strong>not</strong> the probability or confidence
          for an individual patient input.
        </p>
      </div>

      {/* Primary Held-Out Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {primaryMetrics.map((metric) => (
          <div
            key={metric.label}
            className={`p-3 rounded-xl border ${
              metric.highlightWarning
                ? 'bg-rose-50/70 border-rose-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {metric.label}
            </span>
            <span
              className={`block text-lg font-black mt-1 ${
                metric.highlightWarning ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {metric.value}
            </span>
            <span className="block text-[10px] text-slate-400 font-mono">raw: {metric.raw}</span>
          </div>
        ))}
      </div>

      {/* Confusion Matrix & Calibration Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">
            Held-Out Confusion Matrix (n = {summary.testSampleCount ?? 'Unavailable'})
          </h3>
          {cm ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                    <th className="p-2.5 text-left border border-slate-200">Actual \ Predicted</th>
                    <th className="p-2.5 text-center border border-slate-200">Predicted Negative (0)</th>
                    <th className="p-2.5 text-center border border-slate-200">Predicted Positive (1)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th className="p-2.5 text-left border border-slate-200 bg-slate-50 text-slate-700 font-bold">
                      Actual Negative (0)
                    </th>
                    <td className="p-2.5 text-center border border-slate-200 bg-emerald-50/50 font-bold text-emerald-900">
                      TN: {cm.tn}
                    </td>
                    <td className="p-2.5 text-center border border-slate-200 bg-amber-50/50 font-bold text-amber-900">
                      FP: {cm.fp}
                    </td>
                  </tr>
                  <tr>
                    <th className="p-2.5 text-left border border-slate-200 bg-slate-50 text-slate-700 font-bold">
                      Actual Positive (1)
                    </th>
                    <td className="p-2.5 text-center border border-slate-200 bg-rose-50/70 font-bold text-rose-900">
                      FN: {cm.fn}
                    </td>
                    <td className="p-2.5 text-center border border-slate-200 bg-emerald-50/50 font-bold text-emerald-900">
                      TP: {cm.tp}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Confusion matrix unavailable.</p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">Calibration &amp; Scoring Reliability</h3>
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Calibration Mode</span>
              <span className="font-extrabold text-slate-900 capitalize">{summary.calibrationMode || 'Unavailable'}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Brier Score</span>
              <span className="font-extrabold text-slate-900 font-mono">
                {formatMetricDecimal(summary.brierScore)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <span className="block text-[10px] font-bold uppercase text-slate-500">10-Bin ECE</span>
              <span className="font-extrabold text-slate-900 font-mono">
                {formatMetricDecimal(summary.ece10Bin)}
              </span>
            </div>
          </div>

          {summary.calibrationCvBrier && (
            <p className="text-[11px] text-slate-600">
              CV Brier comparison — Uncalibrated:{' '}
              <span className="font-mono font-semibold">
                {formatMetricDecimal(summary.calibrationCvBrier.uncalibrated_cv_brier)}
              </span>
              {typeof summary.calibrationCvBrier.sigmoid_cv_brier === 'number' && (
                <>
                  {' '}• Sigmoid:{' '}
                  <span className="font-mono font-semibold">
                    {formatMetricDecimal(summary.calibrationCvBrier.sigmoid_cv_brier)}
                  </span>
                </>
              )}
              {typeof summary.calibrationCvBrier.isotonic_cv_brier === 'number' && (
                <>
                  {' '}• Isotonic:{' '}
                  <span className="font-mono font-semibold">
                    {formatMetricDecimal(summary.calibrationCvBrier.isotonic_cv_brier)}
                  </span>
                </>
              )}
            </p>
          )}

          {summary.featureAblation && (
            <p className="text-[11px] text-slate-600">
              7-vs-8 Feature Ablation (omitting Pregnancies for schema alignment) — 7 features ROC-AUC:{' '}
              <span className="font-mono font-semibold">{formatMetricDecimal(summary.featureAblation['7_features'])}</span>{' '}
              vs 8 features:{' '}
              <span className="font-mono font-semibold">{formatMetricDecimal(summary.featureAblation['8_features'])}</span>
            </p>
          )}
        </div>
      </div>

      {/* 5-Bin Calibration Table */}
      {summary.calibrationBins5.length > 0 && (
        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">5-Bin Calibration Breakdown (Held-Out Split)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <th className="p-2 text-left border border-slate-200">Probability Bin</th>
                  <th className="p-2 text-right border border-slate-200">Sample Count</th>
                  <th className="p-2 text-right border border-slate-200">Mean Predicted Prob</th>
                  <th className="p-2 text-right border border-slate-200">Observed Positive Rate</th>
                </tr>
              </thead>
              <tbody>
                {summary.calibrationBins5.map((bin, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    <td className="p-2 border border-slate-200 font-mono">
                      [{bin.bin_lower.toFixed(1)}, {bin.bin_upper.toFixed(1)}]
                    </td>
                    <td className="p-2 border border-slate-200 text-right font-semibold">{bin.count}</td>
                    <td className="p-2 border border-slate-200 text-right font-mono">
                      {formatMetricDecimal(bin.mean_predicted_probability)}
                    </td>
                    <td className="p-2 border border-slate-200 text-right font-mono">
                      {formatMetricDecimal(bin.observed_positive_rate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Training Split Cross-Validation Summary */}
      {summary.crossValidationSplit.length > 0 && (
        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-900">
            Training-Split Cross-Validation Model Selection
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500 uppercase text-[10px]">
                  <th className="p-2 text-left border border-slate-200">Candidate Model</th>
                  <th className="p-2 text-right border border-slate-200">CV ROC-AUC (Mean ± SD)</th>
                  <th className="p-2 text-right border border-slate-200">CV F1 Mean</th>
                  <th className="p-2 text-right border border-slate-200">CV Brier Mean</th>
                </tr>
              </thead>
              <tbody>
                {summary.crossValidationSplit.map((row) => (
                  <tr key={row.model} className="hover:bg-slate-50/70">
                    <td className="p-2 border border-slate-200 font-bold text-slate-800">{row.model}</td>
                    <td className="p-2 border border-slate-200 text-right font-mono">
                      {formatMetricDecimal(row.cv_roc_auc_mean)} ± {formatMetricDecimal(row.cv_roc_auc_std)}
                    </td>
                    <td className="p-2 border border-slate-200 text-right font-mono">
                      {formatMetricDecimal(row.cv_f1_mean)}
                    </td>
                    <td className="p-2 border border-slate-200 text-right font-mono">
                      {formatMetricDecimal(row.cv_brier_mean)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
