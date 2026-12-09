import React, { useEffect, useRef, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { triggerEmergency, getMyEmergencies } from '../../services/emergencyService';
import { extractApiErrorMessage } from '../authFormUtils';

const EmergencyPage = () => {
  const [severity, setSeverity] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [location, setLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const inFlight = useRef(false);

  const loadHistory = async () => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const rows = await getMyEmergencies();
      setHistory(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setHistoryError(extractApiErrorMessage(err, 'Unable to load your requests.'));
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => { loadHistory(); }, []);

  const handleTrigger = async (e) => {
    e.preventDefault();
    if (loading || inFlight.current) return;
    if (!severity) {
      setError('Select your assessment of urgency before submitting.');
      return;
    }
    if (!symptoms.trim()) {
      setError('Describe emergency symptoms before dispatching an alert.');
      return;
    }

    inFlight.current = true;
    setLoading(true);
    setError('');
    try {
      const res = await triggerEmergency({
        severity,
        symptoms: symptoms.trim(),
        location: location.trim(),
        contact_phone: phone.trim()
      });
      setStatus(res);
      setSeverity('');
      setSymptoms('');
      setLocation('');
      setPhone('');
      await loadHistory();
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to dispatch emergency request. Call hospital emergency services directly if urgent.'));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-8">
      {/* Alert Header */}
      <div className="bg-rose-600 rounded-3xl p-8 text-white relative overflow-hidden shadow-xl">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center text-white shrink-0">
            <AlertOctagon size={32} />
          </div>
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-2 py-0.5 rounded">
              PATIENT REQUEST
            </span>
            <h1 className="text-2xl font-black tracking-tight mt-1">EMERGENCY MEDICAL REQUEST</h1>
            <p className="text-xs text-rose-100 mt-1">
              Submit your symptoms for review by the emergency team. If you need immediate help, call local emergency services.
            </p>
          </div>
        </div>
      </div>

      {status ? (
        <div className="bg-white rounded-3xl p-8 border border-emerald-200 text-center space-y-4 shadow-sm">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 size={36} />
          </div>
          <h2 className="text-xl font-black text-slate-900">EMERGENCY REQUEST SUBMITTED</h2>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            {status.message} The queue status will update after authorized staff review.
          </p>
          <div className="p-4 bg-slate-50 rounded-xl text-xs font-bold text-slate-700">
            Request ID: #{status.emergency_id} | Status: <span className="text-rose-600 uppercase">{status.status || 'REQUESTED'}</span>
          </div>
          <button onClick={() => setStatus(null)} className="px-6 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold">
            Submit Another Alert
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-8 border border-slate-200 shadow-sm space-y-6">
          {error && (
            <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-800 text-xs font-bold">
              <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}
          <form onSubmit={handleTrigger} className="space-y-6" noValidate>
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Your assessment of urgency (not a clinical triage score)</span>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    aria-pressed={severity === sev}
                    onClick={() => setSeverity(sev)}
                    className={`py-3 rounded-xl text-xs font-black transition-all border ${
                      severity === sev
                        ? 'bg-rose-600 text-white border-rose-600 shadow-md'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="emergency-symptoms" className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Describe Emergency Symptoms</label>
              <textarea
                id="emergency-symptoms"
                rows="3"
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="Severe chest pain, sudden difficulty breathing, loss of consciousness..."
                required
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:border-rose-600"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="emergency-location" className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Current Location</label>
                <input
                  id="emergency-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="ER Room, Ward 4, or Home Address..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-rose-600"
                />
              </div>

              <div>
                <label htmlFor="emergency-phone" className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Emergency Contact Phone</label>
                <input
                  id="emergency-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Primary phone number..."
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-rose-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-black text-xs uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-rose-900/20"
            >
              {loading ? 'Transmitting Emergency Trigger...' : '🔴 DISPATCH EMERGENCY REQUEST NOW'}
            </button>
          </form>
        </div>
      )}
      <section className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
        <div className="flex justify-between items-center"><h2 className="font-bold text-slate-900">My requests</h2><button type="button" onClick={loadHistory} disabled={historyLoading} className="text-sm font-bold text-teal-700 underline disabled:opacity-50">Refresh</button></div>
        {historyError && <p role="alert" className="text-sm text-rose-700">{historyError} <button type="button" onClick={loadHistory} className="underline">Retry</button></p>}
        {historyLoading && <p className="text-sm text-slate-500">Loading requests…</p>}
        {!historyLoading && !historyError && history.length === 0 && <p className="text-sm text-slate-500">No requests submitted yet.</p>}
        {!historyLoading && history.map(item => <p key={item.id} className="text-sm border-t pt-2">#{item.id} · {item.status} · {item.created_at}</p>)}
      </section>
    </div>
  );
};

export default EmergencyPage;
