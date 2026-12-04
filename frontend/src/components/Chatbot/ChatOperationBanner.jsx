import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  canCheckOperationStatus,
  canRetryOriginalRequest,
  MAX_AUTO_RECONCILIATION_ATTEMPTS,
  OPERATION_STATUS,
  OPERATION_TYPES,
  UNCERTAIN_OUTCOME_MESSAGE,
} from '../../clinicalChat/chatOperationModel';
import { isOperationMetadataAged } from '../../clinicalChat/chatOperationStorage';

export default function ChatOperationBanner({
  operation,
  accountScopeId,
  currentConversationId = null,
  onCheckStatus,
  onRetryOriginal,
  onReloadConsultations,
  onDismiss,
  compact = false,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!operation?.nextCheckAt) return undefined;
    const remaining = operation.nextCheckAt - Date.now();
    if (remaining <= 0) return undefined;

    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= operation.nextCheckAt) {
        clearInterval(timer);
      }
    }, 500);

    return () => clearInterval(timer);
  }, [operation?.nextCheckAt]);

  if (!operation || operation.status === OPERATION_STATUS.IDLE) {
    return null;
  }

  if (
    operation.status === OPERATION_STATUS.COMMITTED &&
    !operation.outcomeNotice
  ) {
    return null;
  }

  const remainingWaitSeconds =
    operation.nextCheckAt && operation.nextCheckAt > nowMs
      ? Math.ceil((operation.nextCheckAt - nowMs) / 1000)
      : 0;

  const canCheck = canCheckOperationStatus(operation, {
    accountScopeId,
    now: nowMs,
  });

  const targetConversationId =
    operation.operationType === OPERATION_TYPES.CONVERSATION_CREATE
      ? null
      : currentConversationId;

  const canRetry = canRetryOriginalRequest(operation, {
    accountScopeId,
    operationType: operation.operationType,
    conversationId: targetConversationId,
    now: nowMs,
  });

  const isRetryUnavailableDueToMissingPayload =
    operation.status === OPERATION_STATUS.UNCERTAIN &&
    operation.originalPayload === null;

  const isRetryMismatchConversation =
    operation.status === OPERATION_STATUS.UNCERTAIN &&
    operation.originalPayload !== null &&
    operation.operationType === OPERATION_TYPES.PATIENT_MESSAGE &&
    operation.conversationId !== currentConversationId;

  const isUrgentOrError =
    operation.status === OPERATION_STATUS.UNCERTAIN ||
    operation.status === OPERATION_STATUS.RECOVERY_UNAVAILABLE ||
    operation.status === OPERATION_STATUS.CONTRACT_ERROR ||
    operation.status === OPERATION_STATUS.AUTH_ERROR ||
    operation.status === OPERATION_STATUS.REJECTED;

  const isAgedOperation =
    Boolean(operation.isAged) || isOperationMetadataAged(operation, nowMs);

  const padding = compact ? 'p-2.5 text-[11px]' : 'p-3.5 text-xs';

  if (operation.status === OPERATION_STATUS.SENDING) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`mx-3 my-2 rounded-xl border border-cyan-200 bg-cyan-50/90 text-cyan-900 flex items-center gap-2 ${padding}`}
      >
        <RefreshCw size={14} className="animate-spin text-cyan-700 shrink-0" />
        <span className="font-medium">
          Sending your request... Do not refresh or submit duplicates.
        </span>
      </div>
    );
  }

  if (operation.status === OPERATION_STATUS.CHECKING_STATUS) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`mx-3 my-2 rounded-xl border border-cyan-200 bg-cyan-50/90 text-cyan-900 flex items-center gap-2 ${padding}`}
      >
        <RefreshCw size={14} className="animate-spin text-cyan-700 shrink-0" />
        <span className="font-medium">Checking request status...</span>
      </div>
    );
  }

  if (operation.status === OPERATION_STATUS.COMMITTED && operation.outcomeNotice) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`mx-3 my-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900 flex items-center justify-between gap-2 ${padding}`}
      >
        <div className="flex items-center gap-2">
          <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />
          <span className="font-semibold">{operation.outcomeNotice}</span>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={() => onDismiss()}
            aria-label="Dismiss status notice"
            className="p-1 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors"
          >
            <X size={14} />
          </button>
        )}
      </div>
    );
  }

  if (operation.status === OPERATION_STATUS.REJECTED) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className={`mx-3 my-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 flex items-start justify-between gap-2 ${padding}`}
      >
        <div className="flex items-start gap-2">
          <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Clinical request was not completed</p>
            <p className="mt-0.5 opacity-90">{operation.errorMessage}</p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={() => onDismiss()}
            aria-label="Dismiss rejection notice"
            className="p-1 text-amber-700 hover:bg-amber-100 rounded-lg transition-colors shrink-0"
          >
            <X size={14} />
          </button>
        )}
      </div>
    );
  }

  if (operation.status === OPERATION_STATUS.AUTH_ERROR) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className={`mx-3 my-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-900 flex items-start justify-between gap-2 ${padding}`}
      >
        <div className="flex items-start gap-2">
          <ShieldAlert size={15} className="text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Authorization required</p>
            <p className="mt-0.5">{operation.errorMessage}</p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={() => onDismiss()}
            aria-label="Dismiss authorization notice"
            className="p-1 text-rose-700 hover:bg-rose-100 rounded-lg transition-colors shrink-0"
          >
            <X size={14} />
          </button>
        )}
      </div>
    );
  }

  if (operation.status === OPERATION_STATUS.RECOVERY_UNAVAILABLE) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className={`mx-3 my-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-2 ${padding}`}
      >
        <div className="flex items-start gap-2">
          <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <p className="font-bold">
              {operation.isCommittedOutcomeUnavailable
                ? 'Request completed — confirmation unavailable'
                : 'Recovery verification temporarily unavailable'}
            </p>
            <p className="leading-relaxed">{operation.errorMessage}</p>
            {isAgedOperation && (
              <p className="text-[11px] text-amber-900/90">
                This pending operation is over 24 hours old. Check your consultations before sending a new request.
              </p>
            )}
            {remainingWaitSeconds > 0 && (
              <p className="text-[11px] font-semibold text-amber-800">
                Please wait {remainingWaitSeconds}s before checking status again.
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {operation.canCheckViaGet !== false && (
            <button
              type="button"
              onClick={onCheckStatus}
              disabled={!canCheck}
              className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <RefreshCw size={12} />
              {remainingWaitSeconds > 0
                ? `Check request status (${remainingWaitSeconds}s)`
                : 'Check request status'}
            </button>
          )}
          {onReloadConsultations && (
            <button
              type="button"
              onClick={onReloadConsultations}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <RefreshCw size={12} />
              Reload consultations
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={() => onDismiss()}
              className="px-2.5 py-1.5 rounded-lg text-amber-900 hover:bg-amber-100 font-medium transition-colors"
            >
              Acknowledge &amp; dismiss
            </button>
          )}
        </div>
      </div>
    );
  }

  if (operation.status === OPERATION_STATUS.CONTRACT_ERROR) {
    const canReconcileConflict =
      operation.errorCode === 'IDEMPOTENCY_KEY_REUSED' && canCheck;

    return (
      <div
        role="alert"
        aria-live="assertive"
        className={`mx-3 my-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-900 space-y-2 ${padding}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <ShieldAlert size={15} className="text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Request could not be submitted</p>
              <p className="mt-0.5">{operation.errorMessage}</p>
            </div>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={() => onDismiss()}
              aria-label="Dismiss error notice"
              className="p-1 text-rose-700 hover:bg-rose-100 rounded-lg transition-colors shrink-0"
            >
              <X size={14} />
            </button>
          )}
        </div>
        {canReconcileConflict && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onCheckStatus}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-900 font-semibold hover:bg-rose-100 transition-colors inline-flex items-center gap-1.5"
            >
              <RefreshCw size={12} />
              Check request status
            </button>
          </div>
        )}
      </div>
    );
  }

  const isWaiting = operation.status === OPERATION_STATUS.WAITING_COMPLETION;
  const maxAutoChecksReached =
    (operation.autoReconciliationAttempts || 0) >=
    (operation.maxAutoReconciliationAttempts || MAX_AUTO_RECONCILIATION_ATTEMPTS);

  return (
    <div
      role={isUrgentOrError ? 'alert' : 'status'}
      aria-live={isUrgentOrError ? 'assertive' : 'polite'}
      className={`mx-3 my-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-2 ${padding}`}
    >
      <div className="flex items-start gap-2">
        {isWaiting ? (
          <Clock size={15} className="text-amber-700 shrink-0 mt-0.5" />
        ) : (
          <AlertTriangle size={15} className="text-amber-700 shrink-0 mt-0.5" />
        )}
        <div className="space-y-1 flex-1">
          <p className="font-bold">
            {isWaiting
              ? 'Waiting for operation completion'
              : 'Request outcome uncertain'}
          </p>
          <p className="leading-relaxed">
            {isWaiting
              ? operation.errorMessage
              : operation.noCommittedResultObserved
              ? operation.errorMessage
              : UNCERTAIN_OUTCOME_MESSAGE}
          </p>
          {isAgedOperation && (
            <p className="text-[11px] text-amber-900/90">
              This pending request is over 24 hours old. Its outcome is still unconfirmed on this device—check its status before submitting a new request.
            </p>
          )}
          {isRetryUnavailableDueToMissingPayload && (
            <p className="text-[11px] text-amber-900/90">
              Retry unavailable: original message text is not saved across page refresh or sign-out.
            </p>
          )}
          {isRetryMismatchConversation && (
            <p className="text-[11px] text-amber-900/90">
              This pending request belongs to Case #{operation.conversationId}. Select that consultation to retry, or check its status now.
            </p>
          )}
          {remainingWaitSeconds > 0 && (
            <p className="text-[11px] font-semibold text-amber-800">
              Please wait {remainingWaitSeconds}s before checking status again.
            </p>
          )}
          {maxAutoChecksReached && (
            <p className="text-[11px] font-semibold text-amber-800">
              Automatic status checks paused after {operation.maxAutoReconciliationAttempts || MAX_AUTO_RECONCILIATION_ATTEMPTS} attempts. You can still check status manually.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCheckStatus}
          disabled={!canCheck}
          className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold transition-colors inline-flex items-center gap-1.5"
        >
          <RefreshCw size={12} />
          {remainingWaitSeconds > 0
            ? `Check request status (${remainingWaitSeconds}s)`
            : 'Check request status'}
        </button>

        <button
          type="button"
          onClick={onRetryOriginal}
          disabled={!canRetry}
          title={
            canRetry
              ? 'Retry the exact original request with the same operation key'
              : 'Original request retry is currently unavailable'
          }
          className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 disabled:opacity-50 disabled:cursor-not-allowed text-amber-950 font-semibold transition-colors inline-flex items-center gap-1.5"
        >
          <RotateCcw size={12} />
          Retry original request
        </button>

        {operation.noCommittedResultObserved && !canRetry && onDismiss && (
          <button
            type="button"
            onClick={() => onDismiss()}
            className="px-2.5 py-1.5 rounded-lg text-amber-900 hover:bg-amber-100 font-medium transition-colors"
          >
            Dismiss notice
          </button>
        )}
      </div>
    </div>
  );
}
