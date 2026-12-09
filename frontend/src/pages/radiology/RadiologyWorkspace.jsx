import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ScanLine, Search, TriangleAlert } from 'lucide-react';
import {
  createRadiologyReport,
  getRadiologyOrder,
  listRadiologyOrders,
  transitionRadiologyOrder,
  transitionRadiologyReport,
} from '../../services/radiologyService';
import {
  canSubmit,
  radiologyError,
  radiologyErrorIsRetryable,
  radiologyLabel,
  transitionPayload,
} from '../radiologyUi';

const field = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none';
const button = 'rounded-xl bg-[#0F9D8A] px-3 py-2 text-sm font-bold text-white disabled:opacity-50';
const blank = { reason: '', scheduled_at: '', study_identifier: '' };
const blankReport = { study_id: '', findings: '', impression: '', amendment_reason: '' };
const filterLabels = {
  order_id: 'Order ID',
  encounter_id: 'Encounter ID',
  modality: 'Modality',
  body_region: 'Body region',
};

export default function RadiologyWorkspace() {
  const [filters, setFilters] = useState({
    search: '',
    order_id: '',
    encounter_id: '',
    modality: '',
    body_region: '',
    priority: '',
    status: '',
  });
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState('');
  const [form, setForm] = useState(blank);
  const [report, setReport] = useState(blankReport);
  const [showReport, setShowReport] = useState(false);
  const [rejectingReport, setRejectingReport] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retryable, setRetryable] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setRetryable(false);
    try {
      const params = Object.fromEntries(
        Object.entries(filters).filter(([, v]) => String(v).trim())
      );
      const data = await listRadiologyOrders(params);
      const next = Array.isArray(data?.items) ? data.items : [];
      setItems(next);
      setSelected((c) => next.find((x) => x.order_id === c?.order_id) || next[0] || null);
    } catch (e) {
      const p = radiologyError(e);
      setItems([]);
      setSelected(null);
      setError(p.message);
      setRetryable(radiologyErrorIsRetryable(e));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    load();
  }, [load]);

  const choose = async (id) => {
    setBusy(true);
    setError('');
    setMessage('');
    setRetryable(false);
    setRejectingReport(null);
    setRejectReason('');
    try {
      setSelected(await getRadiologyOrder(id));
    } catch (e) {
      const p = radiologyError(e);
      setError(p.message);
      setRetryable(radiologyErrorIsRetryable(e));
    } finally {
      setBusy(false);
    }
  };

  const act = async (e) => {
    e.preventDefault();
    if (!selected || !canSubmit(action, form)) return;
    setBusy(true);
    setError('');
    setMessage('');
    setRetryable(false);
    try {
      const x = await transitionRadiologyOrder(
        selected.order_id,
        transitionPayload(selected, action, form)
      );
      setSelected(x);
      setAction('');
      setForm(blank);
      setMessage(`Workflow updated to ${x.radiology_status.replaceAll('_', ' ').toLowerCase()}.`);
      await load();
    } catch (err) {
      const p = radiologyError(err);
      setError(p.message);
      setRetryable(radiologyErrorIsRetryable(err));
    } finally {
      setBusy(false);
    }
  };

  const draft = async (e) => {
    e.preventDefault();
    if (!selected || !report.findings.trim() || !report.impression.trim()) return;
    setBusy(true);
    setError('');
    setMessage('');
    setRetryable(false);
    try {
      const x = await createRadiologyReport(selected.order_id, {
        expected_workflow_version: selected.version,
        study_id: Number(report.study_id),
        findings: report.findings.trim(),
        impression: report.impression.trim(),
        amendment_reason: report.amendment_reason.trim() || null,
      });
      setSelected(x);
      setShowReport(false);
      setReport(blankReport);
      setMessage('Report draft saved. Verification and finalization remain separate.');
      await load();
    } catch (err) {
      const p = radiologyError(err);
      setError(p.message);
      setRetryable(radiologyErrorIsRetryable(err));
    } finally {
      setBusy(false);
    }
  };

  const reportAction = async (r, status, explicitComment = null) => {
    if (status === 'REJECTED' && !explicitComment) {
      setRejectingReport(r);
      setRejectReason('');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    setRetryable(false);
    try {
      const x = await transitionRadiologyReport(selected.order_id, r.id, {
        expected_workflow_version: selected.version,
        expected_report_version: r.version,
        status,
        comment: explicitComment,
      });
      setSelected(x);
      setRejectingReport(null);
      setRejectReason('');
      setMessage(`Report ${status.toLowerCase()}.`);
      await load();
    } catch (e) {
      const p = radiologyError(e);
      setError(p.message);
      setRetryable(radiologyErrorIsRetryable(e));
    } finally {
      setBusy(false);
    }
  };

  const change = (n, v) => setFilters((x) => ({ ...x, [n]: v }));
  const reason = ['CLARIFICATION_REQUESTED', 'REJECTED', 'CANCELLED'].includes(action);
  const study = selected?.studies?.find((s) => s.status === 'ACQUISITION_COMPLETED');
  const canReport =
    ['INTERPRETATION_IN_PROGRESS', 'REPORT_FINALIZED', 'REPORT_REJECTED'].includes(
      selected?.radiology_status
    ) && study;

  return (
    <div className="min-h-full bg-[#F6F9FB] p-4 md:p-8 space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <ScanLine className="text-teal-600" />
          Radiology workspace
        </h1>
        <p className="text-sm text-slate-600">
          Manage imaging acquisition and versioned reports. DICOM and PACS integration are unavailable.
        </p>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <label className="sm:col-span-2 text-xs font-semibold">
            MRN, procedure, or code
            <div className="relative">
              <Search size={16} className="absolute left-3 top-3 text-slate-400" />
              <input
                className={`${field} pl-9`}
                value={filters.search}
                onChange={(e) => change('search', e.target.value)}
              />
            </div>
          </label>
          {['order_id', 'encounter_id', 'modality', 'body_region'].map((n) => (
            <label className="text-xs font-semibold" key={n}>
              {filterLabels[n]}
              <input
                type={n.endsWith('_id') ? 'number' : 'text'}
                min={n.endsWith('_id') ? '1' : undefined}
                className={field}
                value={filters[n]}
                onChange={(e) => change(n, e.target.value)}
              />
            </label>
          ))}
          <label className="text-xs font-semibold">
            Priority
            <select
              className={field}
              value={filters.priority}
              onChange={(e) => change('priority', e.target.value)}
            >
              <option value="">All</option>
              {['ROUTINE', 'URGENT', 'STAT'].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Status
            <select
              className={field}
              value={filters.status}
              onChange={(e) => change('status', e.target.value)}
            >
              <option value="">All</option>
              {[
                'AWAITING_REVIEW',
                'ACCEPTED',
                'CLARIFICATION_REQUESTED',
                'REJECTED',
                'SCHEDULED',
                'READY_FOR_IMAGING',
                'ACQUISITION_IN_PROGRESS',
                'ACQUISITION_COMPLETED',
                'INTERPRETATION_IN_PROGRESS',
                'REPORT_DRAFT',
                'REPORT_VERIFIED',
                'REPORT_FINALIZED',
                'REPORT_REJECTED',
                'CANCELLED',
                'ORDER_CANCELLED',
              ].map((v) => (
                <option key={v} value={v}>{v.replaceAll('_',' ')}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <TriangleAlert size={16} className="inline mr-2" />
          {error}
          {retryable && (
            <button type="button" className="ml-2 font-bold underline" onClick={load}>
              Reload
            </button>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900">
          {message}
        </p>
      )}

      {loading ? (
        <p role="status" className="text-sm text-slate-500">Loading imaging orders…</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(280px,.8fr)_minmax(0,1.5fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">Imaging queue</h2>
              <button type="button" aria-label="Refresh queue" disabled={busy || loading} onClick={load}>
                <RefreshCw size={17} />
              </button>
            </div>
            {!items.length ? (
              <p className="text-sm text-slate-500">No signed imaging orders match.</p>
            ) : (
              items.map((x) => (
                <button
                  type="button"
                  key={x.order_id}
                  onClick={() => choose(x.order_id)}
                  className={`mb-2 w-full rounded-xl border p-3 text-left text-sm ${
                    selected?.order_id === x.order_id ? 'border-teal-400 bg-teal-50' : 'border-slate-200'
                  }`}
                >
                  <strong>{x.requested_procedure}</strong>
                  <span className="block text-slate-600">
                    {x.patient.mrn} · {x.modality} · {x.body_region}
                  </span>
                  <span className="text-xs font-bold text-teal-800">
                    {x.radiology_status.replaceAll('_', ' ')}
                  </span>
                </button>
              ))
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            {!selected ? (
              <p className="text-sm text-slate-500">Select an order.</p>
            ) : (
              <>
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">{selected.requested_procedure}</h2>
                    <p className="text-sm text-slate-600">
                      Order #{selected.order_id} · {selected.patient.mrn} · Encounter #{selected.encounter.id}
                    </p>
                    <p className="text-sm text-slate-600">
                      {selected.modality} · {selected.body_region} · {selected.priority}
                    </p>
                  </div>
                  <span className="h-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">
                    {selected.radiology_status.replaceAll('_', ' ')}
                  </span>
                </div>

                <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
                  PACS/DICOM viewer unavailable. No imaging objects are displayed.
                </p>

                <div className="flex flex-wrap gap-2">
                  {selected.allowed_actions?.map((v) => (
                    <button
                      type="button"
                      key={v}
                      disabled={busy}
                      className={
                        v === 'REJECTED' || v === 'CANCELLED'
                          ? 'rounded-xl border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-50'
                          : button
                      }
                      onClick={() => {
                        setAction(v);
                        setForm(blank);
                      }}
                    >
                      {radiologyLabel(v)}
                    </button>
                  ))}
                </div>

                {action && (
                  <form onSubmit={act} className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="font-bold">{radiologyLabel(action)}</h3>
                    {reason && (
                      <label className="block text-xs font-semibold">
                        Reason
                        <textarea
                          required
                          maxLength={4000}
                          className={field}
                          value={form.reason}
                          onChange={(e) => setForm((x) => ({ ...x, reason: e.target.value }))}
                        />
                      </label>
                    )}
                    {action === 'SCHEDULED' && (
                      <label className="block text-xs font-semibold">
                        Scheduled date &amp; time
                        <input
                          required
                          type="datetime-local"
                          className={field}
                          value={form.scheduled_at}
                          onChange={(e) => setForm((x) => ({ ...x, scheduled_at: e.target.value }))}
                        />
                      </label>
                    )}
                    {action === 'ACQUISITION_IN_PROGRESS' && (
                      <label className="block text-xs font-semibold">
                        Study identifier
                        <input
                          required
                          maxLength={128}
                          className={field}
                          value={form.study_identifier}
                          onChange={(e) => setForm((x) => ({ ...x, study_identifier: e.target.value }))}
                        />
                      </label>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="submit" className={button} disabled={busy || !canSubmit(action, form)}>
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
                        onClick={() => setAction('')}
                      >
                        Cancel
                      </button>
                      {!canSubmit(action, form) && (
                        <span className="text-xs text-slate-500">Complete required fields to confirm.</span>
                      )}
                    </div>
                  </form>
                )}

                <div>
                  <h3 className="font-bold">Studies</h3>
                  {!selected.studies?.length ? (
                    <p className="text-sm text-slate-500">No acquisition recorded.</p>
                  ) : (
                    selected.studies.map((s) => (
                      <p className="rounded-xl bg-slate-50 p-3 text-sm mt-2" key={s.id}>
                        {s.study_identifier} · {s.modality} · {s.body_region} · {s.status}
                      </p>
                    ))
                  )}
                </div>

                {canReport && (
                  <button
                    type="button"
                    disabled={busy}
                    className={button}
                    onClick={() => {
                      setReport({ ...blankReport, study_id: String(study.id) });
                      setShowReport(true);
                    }}
                  >
                    Draft report or amendment
                  </button>
                )}

                {showReport && (
                  <form onSubmit={draft} className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <h3 className="font-bold">Radiology report draft</h3>
                    <label className="block text-xs font-semibold">
                      Findings
                      <textarea
                        required
                        className={field}
                        value={report.findings}
                        onChange={(e) => setReport((x) => ({ ...x, findings: e.target.value }))}
                      />
                    </label>
                    <label className="block text-xs font-semibold">
                      Impression
                      <textarea
                        required
                        className={field}
                        value={report.impression}
                        onChange={(e) => setReport((x) => ({ ...x, impression: e.target.value }))}
                      />
                    </label>
                    <label className="block text-xs font-semibold">
                      Amendment reason (required after finalization or rejection)
                      <textarea
                        className={field}
                        value={report.amendment_reason}
                        onChange={(e) => setReport((x) => ({ ...x, amendment_reason: e.target.value }))}
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        className={button}
                        disabled={busy || !report.findings.trim() || !report.impression.trim()}
                      >
                        Save draft
                      </button>
                      <button
                        type="button"
                        className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold"
                        onClick={() => setShowReport(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div>
                  <h3 className="font-bold">Reports</h3>
                  {!selected.reports?.length ? (
                    <p className="text-sm text-slate-500">No report drafted.</p>
                  ) : (
                    selected.reports.map((r) => (
                      <article className="rounded-xl border border-slate-200 p-3 text-sm mt-2" key={r.id}>
                        <strong>
                          Revision {r.revision_number} · {r.status}
                        </strong>
                        <p>
                          <b>Findings:</b> {r.findings}
                        </p>
                        <p>
                          <b>Impression:</b> {r.impression}
                        </p>
                        {r.amendment_reason && (
                          <p>
                            <b>Amendment:</b> {r.amendment_reason}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap gap-2">
                          {r.allowed_actions?.map((v) => (
                            <button
                              type="button"
                              disabled={busy}
                              className={
                                v === 'REJECTED'
                                  ? 'rounded-xl border border-rose-200 px-3 py-2 font-bold text-rose-700 disabled:opacity-50'
                                  : button
                              }
                              key={v}
                              onClick={() => reportAction(r, v)}
                            >
                              {v === 'REJECTED' ? 'Reject report' : radiologyLabel(v)}
                            </button>
                          ))}
                        </div>
                        {rejectingReport?.id === r.id && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (rejectReason.trim()) reportAction(r, 'REJECTED', rejectReason.trim());
                            }}
                            className="mt-3 rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-2"
                          >
                            <label className="block text-xs font-semibold text-rose-900">
                              Reason for rejecting report
                              <textarea
                                required
                                maxLength={4000}
                                className={field}
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                              />
                            </label>
                            <div className="flex gap-2">
                              <button
                                type="submit"
                                disabled={busy || !rejectReason.trim()}
                                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                              >
                                Confirm rejection
                              </button>
                              <button
                                type="button"
                                className="rounded-xl border px-3 py-1.5 text-xs font-bold"
                                onClick={() => {
                                  setRejectingReport(null);
                                  setRejectReason('');
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </article>
                    ))
                  )}
                </div>

                <div>
                  <h3 className="font-bold">History</h3>
                  {!selected.events?.length ? (
                    <p className="text-sm text-slate-500">No radiology actions recorded.</p>
                  ) : (
                    selected.events.map((e) => (
                      <p className="text-sm" key={e.sequence}>
                        #{e.sequence} {e.from_status || 'AWAITING REVIEW'} → {e.to_status}
                        {e.reason ? ` · ${e.reason}` : ''}
                      </p>
                    ))
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
