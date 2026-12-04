import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from './AuthContext';
import {
  AppointmentManagementContext,
  resolvePatientAccountScope,
} from './useAppointmentManagement';
import { createAppointmentManagementStore } from '../pages/patient/appointmentManagementStore';
import hospitalService from '../services/hospitalService';

export function AppointmentManagementProvider({
  children,
  service = hospitalService,
}) {
  const { user } = useAuth();
  const [store] = useState(() =>
    createAppointmentManagementStore({
      service,
    })
  );
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const accountScopeId = resolvePatientAccountScope(user);

  useEffect(() => {
    store.setAccountScope(accountScopeId);
  }, [store, accountScopeId]);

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
