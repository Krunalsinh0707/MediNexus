import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { useAppointmentManagement } from '../../context/useAppointmentManagement';
import {
  bookAppointment,
  getAppointmentAvailability,
  getDepartmentDoctors,
  getDepartments,
} from '../../services/hospitalService';
import {
  formatAvailabilityErrorMessage,
  parseAppointmentErrorEnvelope,
  sanitizeAvailabilityResult,
} from './appointmentManagementModel';
import { clinicalWriteError } from '../clinicalWriteErrors';
import AppointmentDateSlotFields from '../../components/appointments/AppointmentDateSlotFields';
import AppointmentCard from '../../components/appointments/AppointmentCard';
import CancelAppointmentModal from '../../components/appointments/CancelAppointmentModal';
import RescheduleAppointmentModal from '../../components/appointments/RescheduleAppointmentModal';

const AppointmentsWorkspace = ({ accountScopeId, store }) => {
  const location = useLocation();
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [doctorError, setDoctorError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [selectedDept, setSelectedDept] = useState('');
  const [selectedDoc, setSelectedDoc] = useState('');
  const [appDate, setAppDate] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [availability, setAvailability] = useState(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const bookingAvailSeqRef = useRef(0);
  const bookingSubmittingRef = useRef(false);
  const deptDoctorsSeqRef = useRef(0);
  const activeAccountRef = useRef(accountScopeId);

  const todayStr = availability?.hospital_date || undefined;

  const loadBookingAvailability = useCallback(
    (docId, dateValue) => {
      if (!docId || !activeAccountRef.current) {
        bookingAvailSeqRef.current += 1;
        setAvailability(null);
        setTimeSlot('');
        setAvailabilityLoading(false);
        setAvailabilityError('');
        return;
      }

      const seq = ++bookingAvailSeqRef.current;
      const accountAtStart = activeAccountRef.current;
      setAvailabilityLoading(true);
      setAvailabilityError('');
      setAvailability(null);
      setTimeSlot('');

      getAppointmentAvailability(docId, dateValue || undefined)
        .then((result) => {
          if (
            seq !== bookingAvailSeqRef.current ||
            accountAtStart !== activeAccountRef.current
          ) {
            return;
          }
          const sanitized = sanitizeAvailabilityResult(result, {
            expectedDoctorId: Number(docId),
            expectedDate: dateValue || null,
          });
          if (!sanitized.ok) {
            setAvailability(null);
            setAvailabilityError(sanitized.message);
            return;
          }
          setAvailability(sanitized.availability);
        })
        .catch((err) => {
          if (
            seq !== bookingAvailSeqRef.current ||
            accountAtStart !== activeAccountRef.current
          ) {
            return;
          }
          setAvailability(null);
          setAvailabilityError(formatAvailabilityErrorMessage(err));
        })
        .finally(() => {
          if (
            seq === bookingAvailSeqRef.current &&
            accountAtStart === activeAccountRef.current
          ) {
            setAvailabilityLoading(false);
          }
        });
    },
    []
  );

  useEffect(() => {
    activeAccountRef.current = accountScopeId;
    store.setAccountScope(accountScopeId);
    if (!accountScopeId) return undefined;

    let cancelled = false;
    store.loadAppointments();

    getDepartments()
      .then((depts) => {
        if (cancelled || activeAccountRef.current !== accountScopeId) return;
        const safeDepts = Array.isArray(depts) ? depts : [];
        setDepartments(safeDepts);

        const stateDeptId = location.state?.departmentId;
        const stateDeptSlug = location.state?.departmentSlug;
        const stateDocId = location.state?.doctorId;

        let targetDept = null;
        if (safeDepts.length > 0) {
          if (stateDeptId) {
            targetDept = safeDepts.find((d) => String(d.id) === String(stateDeptId));
          }
          if (!targetDept && stateDeptSlug) {
            targetDept = safeDepts.find(
              (d) =>
                d.slug === stateDeptSlug ||
                d.name?.toLowerCase().includes(String(stateDeptSlug).toLowerCase())
            );
          }
        }

        if (targetDept) {
          const deptIdStr = String(targetDept.id);
          const docReqSeq = ++deptDoctorsSeqRef.current;
          setSelectedDept(deptIdStr);
          setLoadingDoctors(true);
          setDoctorError(null);
          getDepartmentDoctors(targetDept.id)
            .then((docs) => {
              if (
                cancelled ||
                docReqSeq !== deptDoctorsSeqRef.current ||
                activeAccountRef.current !== accountScopeId
              ) {
                return;
              }
              const safeDocs = Array.isArray(docs) ? docs : [];
              setDoctors(safeDocs);
              if (stateDocId && safeDocs.some((d) => String(d.id) === String(stateDocId))) {
                setSelectedDoc(String(stateDocId));
              }
            })
            .catch(() => {
              if (
                cancelled ||
                docReqSeq !== deptDoctorsSeqRef.current ||
                activeAccountRef.current !== accountScopeId
              ) {
                return;
              }
              setDoctorError('Unable to load doctors.');
              setDoctors([]);
            })
            .finally(() => {
              if (!cancelled && docReqSeq === deptDoctorsSeqRef.current) {
                setLoadingDoctors(false);
              }
            });
        }
      })
      .catch(() => {
        if (!cancelled && activeAccountRef.current === accountScopeId) {
          setDepartments([]);
        }
      });

    return () => {
      cancelled = true;
      activeAccountRef.current = null;
    };
  }, [accountScopeId, store, location.state]);

  useEffect(() => {
    loadBookingAvailability(selectedDoc, appDate);
  }, [selectedDoc, appDate, loadBookingAvailability]);

  const handleDeptChange = async (deptId) => {
    const docReqSeq = ++deptDoctorsSeqRef.current;
    const accountAtStart = activeAccountRef.current;

    setSelectedDept(deptId);
    setSelectedDoc('');
    setDoctorError(null);
    setAvailability(null);
    setTimeSlot('');
    setAvailabilityError('');

    if (!deptId) {
      setDoctors([]);
      setLoadingDoctors(false);
      return;
    }

    setLoadingDoctors(true);
    try {
      const docs = await getDepartmentDoctors(deptId);
      if (
        docReqSeq !== deptDoctorsSeqRef.current ||
        accountAtStart !== activeAccountRef.current
      ) {
        return;
      }
      setDoctors(Array.isArray(docs) ? docs : []);
    } catch (err) {
      if (
        docReqSeq !== deptDoctorsSeqRef.current ||
        accountAtStart !== activeAccountRef.current
      ) {
        return;
      }
      console.error('Failed to fetch department doctors:', err);
      setDoctorError('Unable to load doctors.');
      setDoctors([]);
    } finally {
      if (
        docReqSeq === deptDoctorsSeqRef.current &&
        accountAtStart === activeAccountRef.current
      ) {
        setLoadingDoctors(false);
      }
    }
  };

  const handleBookingDateChange = (nextDate) => {
    setAppDate(nextDate);
    setTimeSlot('');
    setAvailability(null);
    setAvailabilityError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (
      bookingSubmittingRef.current ||
      !selectedDoc ||
      !appDate ||
      !availability?.available_slots?.includes(timeSlot)
    ) {
      return;
    }

    const accountAtStart = activeAccountRef.current;
    bookingSubmittingRef.current = true;
    setSubmitting(true);
    setMessage('');
    setErrorMessage('');

    try {
      await bookAppointment({
        doctor_id: parseInt(selectedDoc, 10),
        department_id: parseInt(selectedDept, 10) || null,
        appointment_date: appDate,
        time_slot: timeSlot,
        reason,
      });

      if (accountAtStart !== activeAccountRef.current) return;

      setMessage('Appointment requested successfully!');
      setSelectedDept('');
      setSelectedDoc('');
      setDoctors([]);
      setAppDate('');
      setTimeSlot('');
      setAvailability(null);
      setAvailabilityError('');
      setReason('');

      await store.loadAppointments();
    } catch (err) {
      if (accountAtStart !== activeAccountRef.current) return;
      console.error('Appointment booking error:', err);
      const parsed = parseAppointmentErrorEnvelope(err);
      const safeMsg =
        parsed.status === 401
          ? clinicalWriteError(err, 'appointment')
          : parsed.message || 'Failed to book appointment. Please try again.';
      setErrorMessage(safeMsg);
      loadBookingAvailability(selectedDoc, appDate);
    } finally {
      bookingSubmittingRef.current = false;
      if (accountAtStart === activeAccountRef.current) {
        setSubmitting(false);
      }
    }
  };

  const activeCancelAppointment =
    state.appointments.find((app) => app.id === state.activeCancelAppointmentId) || null;
  const activeRescheduleAppointment =
    state.appointments.find((app) => app.id === state.activeRescheduleAppointmentId) || null;

  const visibleAppointmentIds = new Set(state.appointments.map((app) => app.id));
  const orphanUnresolvedOutcomes = Object.values(state.unresolvedByAppointmentId).filter(
    (item) => item && !visibleAppointmentIds.has(item.appointmentId)
  );
  const orphanRecoveryOperations = Object.values(state.operationsByAppointmentId || {}).filter(
    (item) => item && !visibleAppointmentIds.has(item.appointmentId)
  );

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase">
          DOCTOR CONSULTATIONS &amp; APPOINTMENTS
        </h1>
        <p className="text-xs font-semibold text-slate-500 mt-1">
          Book consultations, review status, reschedule open slots, or cancel eligible appointments.
        </p>
      </div>

      {message && (
        <div
          role="status"
          aria-live="polite"
          className="p-4 bg-teal-50 border border-teal-200 text-teal-800 font-bold text-xs rounded-xl flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-[#0F9D8A] shrink-0" /> {message}
          </span>
          <button
            type="button"
            onClick={() => setMessage('')}
            aria-label="Dismiss booking confirmation"
            className="text-teal-600 font-bold hover:text-teal-900"
          >
            ✕
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="p-4 bg-rose-50 border border-rose-200 text-rose-800 font-bold text-xs rounded-xl flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <AlertCircle size={16} className="text-rose-600 shrink-0" /> {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => setErrorMessage('')}
            aria-label="Dismiss booking error"
            className="text-rose-600 font-bold hover:text-rose-900"
          >
            ✕
          </button>
        </div>
      )}

      {state.noticeBanner && (
        <div
          role={state.noticeBanner.type === 'success' || state.noticeBanner.type === 'info' ? 'status' : 'alert'}
          aria-live={state.noticeBanner.type === 'success' || state.noticeBanner.type === 'info' ? 'polite' : 'assertive'}
          className={`p-4 border font-bold text-xs rounded-xl flex items-center justify-between gap-2 ${
            state.noticeBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : state.noticeBanner.type === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : state.noticeBanner.type === 'info'
              ? 'bg-cyan-50 border-cyan-200 text-cyan-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {state.noticeBanner.type === 'success' || state.noticeBanner.type === 'info' ? (
              <CheckCircle2 size={16} className="shrink-0" />
            ) : state.noticeBanner.type === 'warning' ? (
              <AlertTriangle size={16} className="shrink-0 text-amber-700" />
            ) : (
              <AlertCircle size={16} className="shrink-0 text-rose-600" />
            )}
            <span>{state.noticeBanner.message}</span>
          </span>
          <button
            type="button"
            onClick={store.dismissNoticeBanner}
            aria-label="Dismiss appointment status message"
            className="font-bold opacity-75 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Book Appointment Form */}
        <div className="lg:col-span-1 bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <h2 className="text-base font-extrabold text-slate-900 uppercase tracking-tight flex items-center gap-2">
            <Calendar size={18} className="text-[#0F9D8A]" /> Book New Appointment
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* 1. SELECT DEPARTMENT */}
            <div>
              <label
                htmlFor="book-department"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1"
              >
                1. Select Department
              </label>
              <select
                id="book-department"
                value={selectedDept}
                onChange={(e) => handleDeptChange(e.target.value)}
                required
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0F9D8A]"
              >
                <option value="">-- Choose Department --</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>

            {/* 2. SELECT SPECIALIST DOCTOR */}
            <div>
              <label
                htmlFor="book-doctor"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1"
              >
                2. Select Specialist Doctor
              </label>
              <select
                id="book-doctor"
                value={selectedDoc}
                onChange={(e) => setSelectedDoc(e.target.value)}
                disabled={!selectedDept || loadingDoctors || Boolean(doctorError) || doctors.length === 0}
                required
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0F9D8A] disabled:opacity-50"
              >
                {!selectedDept && <option value="">-- Select Department First --</option>}
                {selectedDept && loadingDoctors && <option value="">Loading doctors...</option>}
                {selectedDept && !loadingDoctors && doctorError && (
                  <option value="">Unable to load doctors</option>
                )}
                {selectedDept && !loadingDoctors && !doctorError && doctors.length === 0 && (
                  <option value="">No doctors available for this department</option>
                )}
                {selectedDept && !loadingDoctors && !doctorError && doctors.length > 0 && (
                  <>
                    <option value="">-- Choose Doctor --</option>
                    {doctors.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.full_name} ({doc.specialization})
                      </option>
                    ))}
                  </>
                )}
              </select>

              {selectedDept && doctorError && (
                <button
                  type="button"
                  onClick={() => handleDeptChange(selectedDept)}
                  className="mt-1 text-xs text-rose-600 font-semibold hover:underline flex items-center gap-1"
                >
                  <RefreshCw size={12} /> Unable to load doctors. Click to retry.
                </button>
              )}
            </div>

            {/* 3 & 4. APPOINTMENT DATE & CANONICAL SLOT */}
            <AppointmentDateSlotFields
              idPrefix="book"
              dateValue={appDate}
              onDateChange={handleBookingDateChange}
              minDate={todayStr}
              dateLabel="3. Appointment Date"
              slotValue={timeSlot}
              onSlotChange={setTimeSlot}
              slotLabel="4. Time Slot"
              availability={availability}
              availabilityLoading={availabilityLoading}
              availabilityError={availabilityError}
              onRetryAvailability={() => loadBookingAvailability(selectedDoc, appDate)}
              dateDisabled={submitting}
              slotDisabled={submitting || !selectedDoc}
            />

            {/* REASON FOR VISIT */}
            <div>
              <label
                htmlFor="book-reason"
                className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1"
              >
                Reason for Visit
              </label>
              <textarea
                id="book-reason"
                rows="3"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe symptoms or routine checkup..."
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:border-[#0F9D8A]"
              />
            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                !selectedDoc ||
                !appDate ||
                !availability?.available_slots?.includes(timeSlot)
              }
              className="w-full py-3.5 bg-[#0F9D8A] hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md shadow-teal-600/20 flex items-center justify-center gap-2"
            >
              {submitting ? 'Requesting Appointment...' : 'Request Appointment'}
            </button>
          </form>
        </div>

        {/* Right Column: Appointment History & Self-Service Management */}
        <div className="lg:col-span-2 bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900 uppercase tracking-tight">
              My Appointments
            </h2>
            <button
              type="button"
              onClick={() => store.loadAppointments()}
              disabled={state.loadingAppointments}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={13} className={state.loadingAppointments ? 'animate-spin' : ''} />
              <span>{state.loadingAppointments ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>

          {state.appointmentsError && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-wrap items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2 font-semibold">
                <AlertCircle size={15} className="text-rose-600 shrink-0" />
                {state.appointmentsError}
              </span>
              <button
                type="button"
                onClick={() => store.loadAppointments()}
                className="px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-800 font-bold hover:bg-rose-100 transition-colors"
              >
                Retry
              </button>
            </div>
          )}

          {state.storageWarning && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold flex items-start gap-2"
            >
              <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
              <span>{state.storageWarning}</span>
            </div>
          )}

          {orphanRecoveryOperations.map((op) => (
            <div
              key={`orphan-op-${op.appointmentId}`}
              role="alert"
              className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2"
            >
              <p className="font-bold">
                Appointment #{op.appointmentId} — pending operation status check
              </p>
              <p>{op.message}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => store.checkAppointmentOperationStatus(op.appointmentId)}
                  disabled={Boolean(state.checkingStatusByAppointmentId[op.appointmentId])}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={12} />
                  Check appointment status
                </button>
              </div>
            </div>
          ))}

          {orphanUnresolvedOutcomes.map((unresolved) => (
            <div
              key={`orphan-${unresolved.appointmentId}`}
              role="alert"
              className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2"
            >
              <p className="font-bold">
                Appointment #{unresolved.appointmentId} — status verification needed
              </p>
              <p>{unresolved.message}</p>
              <p className="text-[11px] text-amber-900/80">
                Note: Unconfirmed status tracking stays active across in-app navigation during this session and clears on page reload, browser tab closure, or sign-out.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => store.checkAppointmentStatus(unresolved.appointmentId)}
                  disabled={Boolean(state.checkingStatusByAppointmentId[unresolved.appointmentId])}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={12} />
                  Check appointment status
                </button>
              </div>
            </div>
          ))}

          {state.loadingAppointments && state.appointments.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">Loading appointments...</p>
          ) : !state.appointmentsError && state.appointments.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <Calendar size={40} className="mx-auto mb-2 opacity-40" />
              <p className="text-xs font-bold">No appointment requests found.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {state.appointments.map((app) => (
                <AppointmentCard
                  key={app.id}
                  appointment={app}
                  accountScopeId={accountScopeId}
                  inFlightAction={state.inFlightByAppointmentId[app.id] || null}
                  unresolvedOutcome={state.unresolvedByAppointmentId[app.id] || null}
                  recoveryOperation={state.operationsByAppointmentId?.[app.id] || null}
                  isCheckingStatus={Boolean(state.checkingStatusByAppointmentId[app.id])}
                  onOpenCancel={store.openCancelDialog}
                  onOpenReschedule={store.openRescheduleDialog}
                  onCheckStatus={store.checkAppointmentStatus}
                  onRetryOperation={store.retryAppointmentOperation}
                  onDismissUnresolved={store.dismissUnresolvedOutcome}
                  onDismissOperation={store.dismissAppointmentOperation}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <CancelAppointmentModal
        appointment={activeCancelAppointment}
        isSubmitting={Boolean(
          activeCancelAppointment &&
            state.inFlightByAppointmentId[activeCancelAppointment.id] === 'cancel'
        )}
        errorMessage={state.cancelModalError}
        onConfirm={store.submitCancel}
        onClose={store.closeCancelDialog}
      />

      <RescheduleAppointmentModal
        appointment={activeRescheduleAppointment}
        targetDate={state.rescheduleDraft.targetDate}
        targetSlot={state.rescheduleDraft.targetSlot}
        availability={state.rescheduleAvailability}
        availabilityLoading={state.rescheduleAvailabilityLoading}
        availabilityError={state.rescheduleAvailabilityError}
        isSubmitting={Boolean(
          activeRescheduleAppointment &&
            state.inFlightByAppointmentId[activeRescheduleAppointment.id] === 'reschedule'
        )}
        errorMessage={state.rescheduleModalError}
        onDateChange={store.setRescheduleDate}
        onSlotChange={store.setRescheduleSlot}
        onRetryAvailability={store.loadRescheduleAvailability}
        onConfirm={store.submitReschedule}
        onClose={store.closeRescheduleDialog}
      />
    </div>
  );
};

const Appointments = () => {
  const { store, accountScopeId } = useAppointmentManagement();

  return (
    <AppointmentsWorkspace
      key={accountScopeId || 'anon'}
      accountScopeId={accountScopeId}
      store={store}
    />
  );
};

export default Appointments;
