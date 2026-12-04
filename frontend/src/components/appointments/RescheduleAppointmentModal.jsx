import React, { useEffect, useRef } from 'react';
import { AlertCircle, Calendar, Clock, RefreshCw, User, X } from 'lucide-react';
import AppointmentDateSlotFields from './AppointmentDateSlotFields';
import {
  extractDateOnly,
  formatAppointmentDateDisplay,
  formatDoctorDisplayName,
  validateRescheduleSelection,
} from '../../pages/patient/appointmentManagementModel';

const RescheduleAppointmentModal = ({
  appointment,
  targetDate = '',
  targetSlot = '',
  availability = null,
  availabilityLoading = false,
  availabilityError = null,
  isSubmitting = false,
  errorMessage = null,
  onDateChange,
  onSlotChange,
  onRetryAvailability,
  onConfirm,
  onClose,
}) => {
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!appointment) return undefined;
    closeButtonRef.current?.focus();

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

  const selectionValidation = validateRescheduleSelection({
    appointment,
    targetDate,
    targetSlot,
    availability,
  });

  const currentDateOnly = extractDateOnly(appointment.appointment_date);
  const canSubmit = !isSubmitting && selectionValidation.valid;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm(appointment.id);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reschedule-appointment-title"
        aria-describedby="reschedule-appointment-desc"
        className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-5 border border-slate-200 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-[#0F9D8A]">
            <Calendar size={20} className="shrink-0" />
            <h2 id="reschedule-appointment-title" className="text-base font-extrabold text-slate-900">
              Reschedule Appointment
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label={isSubmitting ? 'Close dialog without cancelling request' : 'Close dialog'}
            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <p id="reschedule-appointment-desc" className="text-xs text-slate-600 leading-relaxed">
          Select a new date and available slot with your assigned physician. Rescheduled appointments return to{' '}
          <strong className="text-slate-900">REQUESTED</strong> status until reviewed by the clinic.
        </p>

        {/* Current Fixed Appointment Summary */}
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
              Current: {formatAppointmentDateDisplay(appointment.appointment_date)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock size={13} className="text-slate-400" />
              {appointment.time_slot || 'Time unavailable'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <AppointmentDateSlotFields
            idPrefix="reschedule"
            dateValue={targetDate}
            onDateChange={onDateChange}
            minDate={availability?.hospital_date || undefined}
            dateLabel="New Appointment Date"
            slotValue={targetSlot}
            onSlotChange={onSlotChange}
            slotLabel="Available Time Slot"
            availability={availability}
            availabilityLoading={availabilityLoading}
            availabilityError={availabilityError}
            onRetryAvailability={() => onRetryAvailability(targetDate)}
            dateDisabled={isSubmitting}
            slotDisabled={isSubmitting}
            currentSlot={
              currentDateOnly && appointment.time_slot
                ? { dateOnly: currentDateOnly, timeSlot: appointment.time_slot }
                : null
            }
          />

          {isSubmitting && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs flex items-center gap-2"
            >
              <RefreshCw size={14} className="animate-spin text-cyan-700 shrink-0" />
              <span>
                Submitting reschedule request... Closing this dialog does not cancel the request on the server.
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
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors"
            >
              {isSubmitting ? 'Hide dialog' : 'Keep current appointment'}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-4 py-2.5 bg-[#0F9D8A] hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5"
            >
              {isSubmitting && <RefreshCw size={13} className="animate-spin" />}
              <span>{isSubmitting ? 'Rescheduling...' : 'Confirm reschedule'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RescheduleAppointmentModal;
