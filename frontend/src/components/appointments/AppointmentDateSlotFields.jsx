import React from 'react';
import { RefreshCw } from 'lucide-react';

const AppointmentDateSlotFields = ({
  idPrefix,
  dateValue,
  onDateChange,
  minDate = undefined,
  dateLabel = 'Appointment Date',
  slotValue,
  onSlotChange,
  slotLabel = 'Time Slot',
  availability = null,
  availabilityLoading = false,
  availabilityError = '',
  onRetryAvailability = null,
  dateDisabled = false,
  slotDisabled = false,
  currentSlot = null,
}) => {
  const dateInputId = `${idPrefix}-appointment-date`;
  const slotSelectId = `${idPrefix}-time-slot`;
  const slotHelpId = `${idPrefix}-slot-help`;

  const slots = Array.isArray(availability?.slots)
    ? availability.slots
    : Array.isArray(availability?.available_slots)
    ? availability.available_slots
    : [];
  const availableSlots = Array.isArray(availability?.available_slots)
    ? availability.available_slots
    : [];

  const isNonWorkingDay = Boolean(
    availability && availability.success === true && availability.is_working_day === false
  );
  const hasNoAvailableSlots = Boolean(
    availability &&
      availability.success === true &&
      availability.is_working_day !== false &&
      availableSlots.length === 0
  );

  const effectiveSlotDisabled =
    slotDisabled ||
    !dateValue ||
    availabilityLoading ||
    !availability ||
    availability.success !== true ||
    Boolean(availabilityError) ||
    isNonWorkingDay ||
    hasNoAvailableSlots;

  const placeholderText = !dateValue
    ? 'Select a date first'
    : availabilityLoading
    ? 'Loading slots...'
    : availabilityError
    ? 'Availability unavailable'
    : isNonWorkingDay
    ? 'Doctor not scheduled on this date'
    : hasNoAvailableSlots
    ? 'No available slots on this date'
    : 'Choose an available slot';

  return (
    <div className="space-y-4">
      <div>
        <label
          htmlFor={dateInputId}
          className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1"
        >
          {dateLabel}
        </label>
        <input
          id={dateInputId}
          type="date"
          value={dateValue}
          min={minDate || undefined}
          disabled={dateDisabled}
          onChange={(e) => onDateChange(e.target.value)}
          required
          className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0F9D8A] disabled:opacity-50"
        />
      </div>

      <div>
        <label
          htmlFor={slotSelectId}
          className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1"
        >
          {slotLabel}
        </label>
        <select
          id={slotSelectId}
          value={slotValue}
          onChange={(e) => onSlotChange(e.target.value)}
          disabled={effectiveSlotDisabled}
          aria-describedby={slotHelpId}
          className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0F9D8A] disabled:opacity-50"
        >
          <option value="">{placeholderText}</option>
          {slots.map((slot) => {
            const isAvailable = availableSlots.includes(slot);
            const isCurrent =
              currentSlot &&
              currentSlot.dateOnly === dateValue &&
              currentSlot.timeSlot === slot;
            return (
              <option key={slot} value={slot} disabled={!isAvailable}>
                {slot}
                {isCurrent ? ' (current slot)' : isAvailable ? '' : ' — unavailable'}
              </option>
            );
          })}
        </select>

        <div id={slotHelpId} className="mt-1.5 space-y-1">
          {availabilityLoading && (
            <p role="status" className="text-xs text-slate-500 flex items-center gap-1.5">
              <RefreshCw size={12} className="animate-spin text-[#0F9D8A]" />
              <span>Checking live doctor availability...</span>
            </p>
          )}
          {!availabilityLoading && availability?.timezone && (
            <p className="text-xs text-slate-500">
              Times shown in {availability.timezone}
            </p>
          )}
          {!availabilityLoading && isNonWorkingDay && (
            <p className="text-xs font-medium text-amber-700">
              The assigned doctor is not scheduled on this date. Choose another date.
            </p>
          )}
          {!availabilityLoading && hasNoAvailableSlots && (
            <p className="text-xs font-medium text-amber-700">
              No available slots remain on this date. Choose another date.
            </p>
          )}
          {availabilityError && (
            <div role="alert" className="text-xs text-rose-600 flex flex-wrap items-center gap-2">
              <span>{availabilityError}</span>
              {onRetryAvailability && dateValue && (
                <button
                  type="button"
                  onClick={onRetryAvailability}
                  className="font-semibold underline hover:text-rose-800 inline-flex items-center gap-1"
                >
                  <RefreshCw size={11} />
                  Retry availability
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AppointmentDateSlotFields;
