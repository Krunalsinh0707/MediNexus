import React, { useEffect, useRef } from 'react';
import { AlertCircle, Calendar, Clock, RefreshCw, User, X, XCircle } from 'lucide-react';
import {
  formatAppointmentDateDisplay,
  formatDoctorDisplayName,
} from '../../pages/patient/appointmentManagementModel';

const CancelAppointmentModal = ({
  appointment,
  isSubmitting = false,
  errorMessage = null,
  onConfirm,
  onClose,
}) => {
  const keepButtonRef = useRef(null);

  useEffect(() => {
    if (!appointment) return undefined;
    keepButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [appointment, onClose]);

  if (!appointment) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-appointment-title"
        aria-describedby="cancel-appointment-desc"
        className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-rose-700">
            <XCircle size={20} className="shrink-0" />
            <h2 id="cancel-appointment-title" className="text-base font-extrabold text-slate-900">
              Confirm Appointment Cancellation
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isSubmitting ? 'Close dialog without cancelling request' : 'Close dialog'}
            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <p id="cancel-appointment-desc" className="text-xs text-slate-600 leading-relaxed">
          Review the appointment details below before cancelling. Cancelled appointments cannot be restored directly.
        </p>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <User size={14} className="text-slate-400 shrink-0" />
              {formatDoctorDisplayName(appointment.doctor_name)}
            </span>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full uppercase bg-amber-100 text-amber-800">
              {appointment.status || 'UNKNOWN'}
            </span>
          </div>
          {(appointment.department_name || appointment.specialization) && (
            <p className="text-slate-500">
              {[appointment.department_name, appointment.specialization].filter(Boolean).join(' • ')}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 font-semibold pt-1">
            <span className="inline-flex items-center gap-1">
              <Calendar size={13} className="text-slate-400" />
              {formatAppointmentDateDisplay(appointment.appointment_date)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock size={13} className="text-slate-400" />
              {appointment.time_slot || 'Time unavailable'}
            </span>
          </div>
        </div>

        {isSubmitting && (
          <div
            role="status"
            aria-live="polite"
            className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs flex items-center gap-2"
          >
            <RefreshCw size={14} className="animate-spin text-cyan-700 shrink-0" />
            <span>
              Submitting cancellation request... Closing this dialog does not cancel the request on the server.
            </span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            aria-live="assertive"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2"
          >
            <AlertCircle size={15} className="text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            ref={keepButtonRef}
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors"
          >
            {isSubmitting ? 'Hide dialog' : 'Keep appointment'}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(appointment.id)}
            disabled={isSubmitting}
            className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5"
          >
            {isSubmitting && <RefreshCw size={13} className="animate-spin" />}
            <span>{isSubmitting ? 'Cancelling appointment...' : 'Cancel appointment'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default CancelAppointmentModal;
