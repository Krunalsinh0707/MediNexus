import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getEmergencyQueue, getEmergencyClinicians, updateEmergencyStatus } from '../../services/emergencyService';
import { extractApiErrorMessage } from '../authFormUtils';
import { emergencyActions } from './emergencyWorkflow';

export default function EmergencyQueue() {
  const { user } = useAuth();
  const canAssign = ['admin', 'hospital_admin', 'emergency_doctor'].includes((user?.role || '').toLowerCase());
  const [requests, setRequests] = useState([]);
  const [clinicians, setClinicians] = useState([]);
  const [selectedDoctors, setSelectedDoctors] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const pending = useRef(new Set());
  const loadGeneration = useRef(0);

  const load = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setError('');
    try {
      const [queue, doctors] = await Promise.all([
        getEmergencyQueue(), canAssign ? getEmergencyClinicians() : Promise.resolve([]),
      ]);
      if (generation !== loadGeneration.current) return;
      setRequests(Array.isArray(queue) ? queue : []);
      setClinicians(Array.isArray(doctors) ? doctors : []);
    } catch (err) {
      if (generation !== loadGeneration.current) return;
      setError(extractApiErrorMessage(err, 'Unable to load emergency requests. Retry to refresh the queue.'));
    } finally {
      if (generation === loadGeneration.current) setLoading(false);
    }
  }, [canAssign]);

  useEffect(() => {
    load();
    return () => { loadGeneration.current += 1; };
  }, [load]);

  const changeStatus = async (request, status) => {
    if (pending.current.has(request.id)) return;
    const doctorId = Number(selectedDoctors[request.id]);
    if (status === 'ASSIGNED' && (!canAssign || !Number.isInteger(doctorId) || doctorId <= 0)) {
      setError('Select an active emergency clinician before assigning the request.');
      return;
    }
    pending.current.add(request.id);
    setBusyId(request.id);
    setError('');
    setNotice('');
    try {
      await updateEmergencyStatus(request.id, {
        status,
        ...(status === 'ASSIGNED' ? { doctor_id: doctorId } : {}),
      });
      setNotice(`Request #${request.id} updated to ${status}.`);
      await load();
    } catch (err) {
      setError(err?.response?.status === 409
        ? 'This request changed. Refresh the queue before choosing another action.'
        : extractApiErrorMessage(err, 'Status update failed or its result is uncertain. Refresh before acting again.'));
    } finally {
      pending.current.delete(request.id);
      setBusyId(null);
    }
  };

  return <div className="max-w-6xl mx-auto p-6 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-black text-slate-900">Emergency request queue</h1>
        <p className="text-sm text-slate-600">Patient-reported urgency requires clinician review. Status changes are recorded by the server.</p></div>
      <button type="button" onClick={load} disabled={loading || busyId !== null} className="rounded-xl bg-slate-900 px-4 py-2 text-white text-sm disabled:opacity-50">{loading ? 'Loading…' : 'Refresh queue'}</button>
    </div>
    {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800">{error} <button type="button" onClick={load} className="underline font-bold">Retry</button></p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-emerald-800">{notice}</p>}
    {loading && requests.length === 0 ? <p>Loading emergency requests…</p> : !loading && requests.length === 0 && !error ? <p className="rounded-xl bg-white border p-6 text-slate-600">No active emergency requests are visible to your account.</p> : <div className="space-y-3">
      {requests.map(request => <article key={request.id} className="rounded-xl bg-white border p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-2"><h2 className="font-bold text-slate-900">Request #{request.id} · {request.patient_name}</h2><span className="text-sm font-bold">{request.status}</span></div>
        <p className="text-sm text-slate-700">Patient-reported urgency: {request.severity}</p>
        <p className="text-sm text-slate-700">Symptoms: {request.symptoms || 'Not provided'}</p>
        <p className="text-sm text-slate-600">Location: {request.location || 'Not provided'} · Assigned: {request.assigned_doctor || 'Unassigned'}</p>
        {canAssign && emergencyActions(request.status, canAssign).includes('ASSIGNED') && <label className="block text-sm font-semibold">Assign emergency clinician
          <select value={selectedDoctors[request.id] || ''} onChange={event => setSelectedDoctors(current => ({ ...current, [request.id]: event.target.value }))} className="block mt-1 rounded-lg border p-2">
            <option value="">Select clinician</option>{clinicians.map(doctor => <option key={doctor.id} value={doctor.id}>{doctor.full_name}</option>)}
          </select>
        </label>}
        <div className="flex flex-wrap gap-2">{emergencyActions(request.status, canAssign).map(status =>
          <button key={status} type="button" onClick={() => changeStatus(request, status)} disabled={busyId !== null || loading || Boolean(error)} className="rounded-lg bg-teal-700 px-3 py-2 text-white text-xs font-bold disabled:opacity-50">{busyId === request.id ? 'Updating…' : status.replace('_', ' ')}</button>
        )}</div>
      </article>)}
    </div>}
  </div>;
}
