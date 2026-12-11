import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import {
  APPOINTMENT_MUTATION_ACTIONS,
  APPOINTMENT_RECOVERY_STATES,
  APPOINTMENT_UNKNOWN_SUBSTATES,
  MAX_AUTO_RECONCILIATION_ATTEMPTS,
  UNRESOLVED_PHASES,
  canCheckAppointmentOperationStatus,
  canRetryAppointmentOperation,
  deriveAppointmentEligibility,
  formatAppointmentDateDisplay,
  formatDoctorDisplayName,
} from '../../pages/patient/appointmentManagementModel';
import { isAppointmentOperationMetadataAged } from '../../pages/patient/appointmentOperationStorage';

function statusBadgeClasses(status) {
  switch (status) {
    case 'CONFIRMED':
      return 'bg-emerald-100 text-emerald-800';
    case 'COMPLETED':
      return 'bg-teal-100 text-teal-800';
    case 'CANCELLED':
      return 'bg-slate-200 text-slate-700';
    case 'REJECTED':
      return 'bg-rose-100 text-rose-800';
    case 'NO_SHOW':
      return 'bg-orange-100 text-orange-800';
    case 'REQUESTED':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

function getRecoveryHeading(recoveryOperation) {
  if (!recoveryOperation) return '';
  if (recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS) {
    return recoveryOperation.needsAuthoritativeRefresh
      ? 'Original result recovered — verify current list'
      : 'Original appointment update recovered';
  }
  if (recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION) {
    return 'Operation lookup denied';
  }
  switch (recoveryOperation.substate) {
    case APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION:
      return 'Update still processing on server';
    case APPOINTMENT_UNKNOWN_SUBSTATES.NO_COMMITTED_RESULT:
      return 'No committed result observed yet';
    case APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE:
      return 'Operation recovery unavailable';
    case APPOINTMENT_UNKNOWN_SUBSTATES.LOOKUP_DENIED:
      return 'Operation status lookup denied';
    case APPOINTMENT_UNKNOWN_SUBSTATES.CONTRACT_BLOCKED:
      return recoveryOperation.code === 'IDEMPOTENCY_KEY_REUSED'
        ? 'Operation key conflict'
        : 'Operation status lookup failed';
    case APPOINTMENT_UNKNOWN_SUBSTATES.AUTH_ERROR:
      return 'Session expired during appointment update';
    default:
      return 'Appointment update outcome uncertain';
  }
}

const AppointmentCard = ({
  appointment,
  accountScopeId = null,
  inFlightAction = null,
  unresolvedOutcome = null,
  recoveryOperation = null,
  isCheckingStatus = false,
  onOpenCancel,
  onOpenReschedule,
  onCheckStatus,
  onRetryOperation,
  onDismissUnresolved,
  onDismissOperation,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const nextCheckAt = recoveryOperation?.nextCheckAt;
    if (!nextCheckAt) return undefined;
    if (nextCheckAt <= Date.now()) return undefined;

    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= nextCheckAt) {
        clearInterval(timer);
      }
    }, 500);

    return () => clearInterval(timer);
  }, [recoveryOperation?.nextCheckAt]);

  const underlyingEligibility = deriveAppointmentEligibility(appointment);
  const eligibility = deriveAppointmentEligibility(appointment, {
    isMutationInFlight: Boolean(inFlightAction),
    unresolvedOutcome,
    recoveryOperation,
  });

  const showActionButtons =
    underlyingEligibility.canCancel ||
    underlyingEligibility.canReschedule ||
    underlyingEligibility.rescheduleDoctorUnavailable;

  const isMatchedUnresolved =
    unresolvedOutcome?.phase === UNRESOLVED_PHASES.OBSERVED_MATCHING;
  const isDifferingUnresolved =
    unresolvedOutcome?.phase === UNRESOLVED_PHASES.OBSERVED_DIFFERING;
  const isRefreshFailed =
    unresolvedOutcome?.phase === UNRESOLVED_PHASES.REFRESH_FAILED;
  const isMatchedWithPausedActions = isMatchedUnresolved && eligibility.blockedByUnresolved;

  const canDismiss =
    isMatchedUnresolved &&
    unresolvedOutcome?.action === APPOINTMENT_MUTATION_ACTIONS.CANCEL &&
    !underlyingEligibility.canCancel &&
    !underlyingEligibility.canReschedule;

  const showKeyedRecoveryInFlight = Boolean(
    recoveryOperation &&
      (recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.SUBMITTING ||
        recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.RECONCILING)
  );

  const showKeyedRecoveryPanel = Boolean(
    recoveryOperation &&
      (recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME ||
        recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS ||
        recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION)
  );

  const remainingWaitSeconds =
    recoveryOperation?.nextCheckAt && recoveryOperation.nextCheckAt > nowMs
      ? Math.ceil((recoveryOperation.nextCheckAt - nowMs) / 1000)
      : 0;

  const canCheckRecovery = recoveryOperation
    ? canCheckAppointmentOperationStatus(recoveryOperation, {
        accountScopeId,
        now: nowMs,
      })
    : false;

  const canRetryRecovery = recoveryOperation
    ? canRetryAppointmentOperation(recoveryOperation, {
        accountScopeId,
        now: nowMs,
      }) && typeof onRetryOperation === 'function'
    : false;

  const canDismissRecovery = Boolean(
    recoveryOperation &&
      typeof onDismissOperation === 'function' &&
      ((recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS &&
        !recoveryOperation.needsAuthoritativeRefresh) ||
        recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION ||
        (recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME &&
          (recoveryOperation.noCommittedResultObserved === true ||
            (recoveryOperation.substate ===
              APPOINTMENT_UNKNOWN_SUBSTATES.RECOVERY_UNAVAILABLE &&
              recoveryOperation.canCheckViaGet === false &&
              !recoveryOperation.needsAuthoritativeRefresh))))
  );

  const isAgedRecovery = Boolean(
    recoveryOperation &&
      (recoveryOperation.isAged ||
        isAppointmentOperationMetadataAged(recoveryOperation, nowMs))
  );

  const isReconciledSuccessReady =
    recoveryOperation?.state === APPOINTMENT_RECOVERY_STATES.RECONCILED_SUCCESS &&
    !recoveryOperation?.needsAuthoritativeRefresh;

  return (
    <article
      className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
      aria-label={`Appointment #${appointment.id} with ${formatDoctorDisplayName(appointment.doctor_name)}`}
    >
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#0F9D8A]">
              {appointment.department_name || 'Department unavailable'}
            </span>
            <span className="text-[10px] text-slate-400" aria-hidden="true">•</span>
            <span className="text-xs font-medium text-slate-600 inline-flex items-center gap-1">
              <Calendar size={12} className="text-slate-400" />
              {formatAppointmentDateDisplay(appointment.appointment_date)}
            </span>
            <span className="text-xs font-medium text-slate-600 inline-flex items-center gap-1">
              <Clock size={12} className="text-slate-400" />
              {appointment.time_slot || 'Slot unavailable'}
            </span>
          </div>

          <h3 className="text-sm font-extrabold text-slate-900">
            {formatDoctorDisplayName(appointment.doctor_name)}{' '}
            {appointment.specialization && (
              <span className="text-xs font-normal text-slate-500">
                ({appointment.specialization})
              </span>
            )}
          </h3>

          {appointment.reason && (
            <p className="text-xs text-slate-600">Reason: {appointment.reason}</p>
          )}
          {appointment.notes && (
            <p className="text-xs text-slate-500 italic">Note: {appointment.notes}</p>
          )}
        </div>

        <div className="flex flex-col items-start md:items-end gap-2 shrink-0">
          <span
            className={`text-[10px] font-black px-3 py-1 rounded-full uppercase ${statusBadgeClasses(
              appointment.status
            )}`}
          >
            {appointment.status || 'UNKNOWN'}
          </span>

          {showActionButtons && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenReschedule(appointment.id)}
                disabled={!eligibility.canReschedule}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 text-xs font-bold transition-colors inline-flex items-center gap-1.5"
              >
                <Calendar size={13} />
                <span>Reschedule</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCancel(appointment.id)}
                disabled={!eligibility.canCancel}
                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 disabled:cursor-not-allowed text-rose-700 text-xs font-bold transition-colors inline-flex items-center gap-1.5"
              >
                <XCircle size={13} />
                <span>Cancel</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* In-flight status indicator (remains visible even if dialog was hidden) */}
      {(inFlightAction || showKeyedRecoveryInFlight) && (
        <div
          role="status"
          aria-live="polite"
          className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs flex items-center gap-2"
        >
          <RefreshCw size={14} className="animate-spin text-cyan-700 shrink-0" />
          <span>
            {recoveryOperation?.state === APPOINTMENT_RECOVERY_STATES.RECONCILING
              ? 'Checking server status for your pending appointment operation...'
              : (inFlightAction || recoveryOperation?.action) ===
                APPOINTMENT_MUTATION_ACTIONS.CANCEL
              ? 'Cancellation request is in progress on the server.'
              : 'Reschedule request is in progress on the server.'}{' '}
            Do not close this tab before completion.
          </span>
        </div>
      )}

      {/* Keyed BE-008/FE-008 recovery panel */}
      {showKeyedRecoveryPanel && (
        <div
          role={isReconciledSuccessReady ? 'status' : 'alert'}
          aria-live={isReconciledSuccessReady ? 'polite' : 'assertive'}
          className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
            isReconciledSuccessReady
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {isReconciledSuccessReady ? (
              <CheckCircle2 size={15} className="text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 flex-1">
              <p className="font-bold">{getRecoveryHeading(recoveryOperation)}</p>
              <p className="leading-relaxed">{recoveryOperation.message}</p>
              {isAgedRecovery && (
                <p className="text-[11px] text-amber-900/90 font-medium">
                  Notice: This pending operation is over 24 hours old. Age alone does not establish failure; check status before taking new action.
                </p>
              )}
              {recoveryOperation.storagePersisted === false && (
                <p className="text-[11px] text-rose-800 font-medium">
                  Browser storage is unavailable on this session, so recovery tracking will not survive a page reload.
                </p>
              )}
              {recoveryOperation.substate === APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION &&
                (recoveryOperation.autoReconciliationAttempts ?? 0) >=
                  (recoveryOperation.maxAutoReconciliationAttempts ??
                    MAX_AUTO_RECONCILIATION_ATTEMPTS) && (
                  <p className="text-[11px] text-amber-900/85">
                    Automatic status checks paused after {MAX_AUTO_RECONCILIATION_ATTEMPTS} attempts. Use Check appointment status manually when ready.
                  </p>
                )}
              {recoveryOperation.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME && (
                <p className="text-[11px] text-amber-900/80">
                  Recovery tracking is scoped to this browser tab and does not coordinate across separate tabs.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(canCheckRecovery || remainingWaitSeconds > 0) &&
              recoveryOperation.state !== APPOINTMENT_RECOVERY_STATES.RECONCILED_REJECTION &&
              !isReconciledSuccessReady && (
                <button
                  type="button"
                  onClick={() => onCheckStatus(appointment.id)}
                  disabled={!canCheckRecovery || isCheckingStatus}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold transition-colors inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={12} className={isCheckingStatus ? 'animate-spin' : ''} />
                  <span>
                    {isCheckingStatus
                      ? 'Checking status...'
                      : recoveryOperation.needsAuthoritativeRefresh
                      ? 'Verify current status'
                      : remainingWaitSeconds > 0
                      ? `Check status (${remainingWaitSeconds}s)`
                      : 'Check appointment status'}
                  </span>
                </button>
              )}

            {canRetryRecovery && (
              <button
                type="button"
                onClick={() => onRetryOperation(appointment.id)}
                disabled={Boolean(inFlightAction) || isCheckingStatus}
                className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed text-amber-950 font-semibold transition-colors inline-flex items-center gap-1.5"
              >
                <RotateCcw size={12} />
                <span>Retry original request</span>
              </button>
            )}

            {canDismissRecovery && (
              <button
                type="button"
                onClick={() => onDismissOperation(appointment.id)}
                className="px-2.5 py-1.5 rounded-lg hover:bg-black/5 font-semibold transition-colors"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unkeyed FE-002A uncertain-outcome recovery panel (when BE-008 keyed mode is disabled) */}
      {!showKeyedRecoveryPanel && unresolvedOutcome && (
        <div
          role={isMatchedUnresolved && !isMatchedWithPausedActions ? 'status' : 'alert'}
          aria-live={isMatchedUnresolved && !isMatchedWithPausedActions ? 'polite' : 'assertive'}
          className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
            isMatchedUnresolved && !isMatchedWithPausedActions
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2">
            {isMatchedUnresolved && !isMatchedWithPausedActions ? (
              <CheckCircle2 size={15} className="text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 flex-1">
              <p className="font-bold">
                {isMatchedWithPausedActions
                  ? 'Appointment status refreshed — actions still paused'
                  : isMatchedUnresolved
                  ? 'Appointment status refreshed'
                  : isRefreshFailed
                  ? 'Status verification failed'
                  : isDifferingUnresolved
                  ? 'Appointment update still unconfirmed'
                  : 'Appointment update outcome uncertain'}
              </p>
              <p className="leading-relaxed">{unresolvedOutcome.message}</p>
              {isDifferingUnresolved && (
                <p className="text-[11px] text-amber-900/90">
                  Direct appointment requests do not have automatic retry, idempotency keys, or operation reconciliation. Actions stay paused while a prior request outcome remains unconfirmed.
                </p>
              )}
              {isMatchedWithPausedActions && (
                <p className="text-[11px] text-amber-900/90">
                  Because direct reschedule requests lack idempotency keys or operation tracking, observing the current schedule cannot rule out a delayed request completing later.
                </p>
              )}
              {(!isMatchedUnresolved || isMatchedWithPausedActions) && (
                <p className="text-[11px] text-amber-900/80">
                  Note: Tracking stays active across in-app navigation during this session and clears on page reload, browser tab closure, or sign-out.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(!isMatchedUnresolved || isMatchedWithPausedActions) && (
              <button
                type="button"
                onClick={() => onCheckStatus(appointment.id)}
                disabled={isCheckingStatus || Boolean(inFlightAction)}
                className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold transition-colors inline-flex items-center gap-1.5"
              >
                <RefreshCw size={12} className={isCheckingStatus ? 'animate-spin' : ''} />
                <span>{isCheckingStatus ? 'Checking status...' : 'Check appointment status'}</span>
              </button>
            )}

            {canDismiss && (
              <button
                type="button"
                onClick={() => onDismissUnresolved(appointment.id)}
                className="px-2.5 py-1.5 rounded-lg hover:bg-black/5 font-semibold transition-colors"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unavailable / eligibility explanation */}
      {!inFlightAction &&
        !showKeyedRecoveryInFlight &&
        !showKeyedRecoveryPanel &&
        !unresolvedOutcome &&
        eligibility.reasonText && (
          <p className="text-xs text-slate-500 flex items-start gap-1.5">
            <Info size={13} className="text-slate-400 shrink-0 mt-0.5" />
            <span>{eligibility.reasonText}</span>
          </p>
        )}
    </article>
  );
};

export default AppointmentCard;
