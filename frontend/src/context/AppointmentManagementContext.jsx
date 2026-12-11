import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from './AuthContext';
import {
  AppointmentManagementContext,
  resolvePatientAccountScope,
} from './useAppointmentManagement';
import { createAppointmentManagementStore } from '../pages/patient/appointmentManagementStore';
import {
  APPOINTMENT_RECOVERY_STATES,
  APPOINTMENT_UNKNOWN_SUBSTATES,
  DEFAULT_RETRY_AFTER_SECONDS,
  canCheckAppointmentOperationStatus,
  resolveAppointmentRecoveryCapabilities,
} from '../pages/patient/appointmentManagementModel';
import { clearPendingAppointmentOperations } from '../pages/patient/appointmentOperationStorage';
import hospitalService from '../services/hospitalService';

export function AppointmentManagementProvider({
  children,
  service = hospitalService,
  capabilities = null,
  storage,
}) {
  const { user } = useAuth();
  const [store] = useState(() =>
    createAppointmentManagementStore({
      service,
      capabilities:
        capabilities ??
        (typeof service?.getCapabilities === 'function'
          ? service.getCapabilities()
          : resolveAppointmentRecoveryCapabilities()),
      storage,
    })
  );
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const accountScopeId = resolvePatientAccountScope(user);

  useEffect(() => {
    if (state.keyedRecoveryEnabled && user != null && !accountScopeId) {
      // Non-patient actor authenticated in this tab: clear any leftover patient operation keys.
      clearPendingAppointmentOperations(storage);
    }
    store.setAccountScope(accountScopeId);
  }, [store, user, accountScopeId, state.keyedRecoveryEnabled, storage]);

  const waitingPollTargets = useMemo(() => {
    if (!state.keyedRecoveryEnabled || !accountScopeId) return [];
    return Object.values(state.operationsByAppointmentId || {})
      .filter(
        (op) =>
          op &&
          op.state === APPOINTMENT_RECOVERY_STATES.UNKNOWN_OUTCOME &&
          op.substate === APPOINTMENT_UNKNOWN_SUBSTATES.WAITING_COMPLETION &&
          canCheckAppointmentOperationStatus(op, {
            accountScopeId,
            now: op.nextCheckAt ?? 0,
            automatic: true,
          })
      )
      .map((op) => ({
        appointmentId: op.appointmentId,
        key: op.key,
        nextCheckAt: op.nextCheckAt,
        autoAttempts: op.autoReconciliationAttempts ?? 0,
      }));
  }, [state.keyedRecoveryEnabled, state.operationsByAppointmentId, accountScopeId]);

  const pollSignature = waitingPollTargets
    .map((item) => `${item.appointmentId}:${item.key}:${item.nextCheckAt ?? 0}:${item.autoAttempts}`)
    .join('|');

  useEffect(() => {
    if (!pollSignature) return undefined;
    const timers = waitingPollTargets.map((target) => {
      const targetTime =
        target.nextCheckAt ?? Date.now() + DEFAULT_RETRY_AFTER_SECONDS * 1000;
      const delayMs = Math.max(0, targetTime - Date.now());
      return setTimeout(() => {
        store.checkAppointmentOperationStatus(target.appointmentId, { automatic: true });
      }, delayMs);
    });

    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [store, pollSignature, waitingPollTargets]);

  const contextValue = useMemo(
    () => ({
      store,
      state,
      accountScopeId,
    }),
    [store, state, accountScopeId]
  );

  return (
    <AppointmentManagementContext.Provider value={contextValue}>
      {children}
    </AppointmentManagementContext.Provider>
  );
}
