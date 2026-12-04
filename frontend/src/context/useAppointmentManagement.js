import { createContext, useContext } from 'react';

export const AppointmentManagementContext = createContext(null);

export function resolvePatientAccountScope(user) {
  const role = (user?.role || '').toLowerCase();
  const isPatientActor = Boolean(
    user?.id != null && (!role || role === 'patient' || role === 'user')
  );
  return isPatientActor ? String(user.id) : null;
}

export function useAppointmentManagement() {
  const ctx = useContext(AppointmentManagementContext);
  if (!ctx) {
    throw new Error(
      'useAppointmentManagement must be used within AppointmentManagementProvider'
    );
  }
  return ctx;
}
