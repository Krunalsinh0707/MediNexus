export function deriveHealthStatusBadge(healthState) {
  if (!healthState || healthState.status === 'checking') {
    return {
      tone: 'neutral',
      label: 'Checking status…',
      dotClass: 'bg-slate-400',
      pillClass: 'bg-slate-100 border-slate-200 text-slate-600',
    };
  }
  if (healthState.status === 'healthy' && healthState.connected === true) {
    return {
      tone: 'healthy',
      label: 'System Healthy',
      dotClass: 'bg-emerald-500',
      pillClass: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    };
  }
  if (healthState.status === 'degraded' || healthState.connected === false) {
    return {
      tone: 'degraded',
      label: 'Database Degraded',
      dotClass: 'bg-amber-500',
      pillClass: 'bg-amber-50 border-amber-200 text-amber-800',
    };
  }
  return {
    tone: 'unavailable',
    label: 'Status Unavailable',
    dotClass: 'bg-slate-400',
    pillClass: 'bg-slate-100 border-slate-200 text-slate-600',
  };
}

export function deriveUserDisplayName(user) {
  const fullName = typeof user?.full_name === 'string' ? user.full_name.trim() : '';
  if (fullName) return fullName;

  const role = (user?.role || '').toLowerCase();
  if (role === 'doctor' || role === 'emergency_doctor') return 'Clinician';
  if (role === 'admin' || role === 'hospital_admin' || role === 'department_admin') {
    return 'Administrator';
  }
  if (role === 'patient' || role === 'user') return 'Patient';
  return 'Guest User';
}

export function getUserInitials(user) {
  const fullName = typeof user?.full_name === 'string' ? user.full_name.trim() : '';
  if (fullName) {
    const parts = fullName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return fullName.slice(0, 2).toUpperCase();
  }

  const role = (user?.role || '').toLowerCase();
  if (role === 'doctor' || role === 'emergency_doctor') return 'DR';
  if (role === 'admin' || role === 'hospital_admin' || role === 'department_admin') return 'AD';
  if (role === 'patient' || role === 'user') return 'PT';
  return 'GU';
}

export function getRoleQuickLinks(roleRaw) {
  const role = (roleRaw || '').toLowerCase();

  if (role === 'doctor' || role === 'emergency_doctor') {
    return [
      { label: 'Clinical Overview', path: '/doctor/dashboard', keywords: 'dashboard home overview' },
      { label: 'Consultations & Triage', path: '/doctor/appointments', keywords: 'appointments schedule' },
      { label: 'Clinical Review Queue', path: '/doctor/reports', keywords: 'reports review ai' },
      { label: 'Clinical Chat Console', path: '/doctor/clinical-chat', keywords: 'messages chat' },
      { label: 'Research ML (Prototype)', path: '/doctor/research-ml', keywords: 'research ml heart diabetes' },
      { label: 'Emergency Queue', path: '/emergency/queue', keywords: 'emergency triage' },
      { label: 'Inpatient Care', path: '/inpatient', keywords: 'wards beds adt' },
      { label: 'My Shifts', path: '/workforce', keywords: 'workforce shifts attendance' },
      { label: 'Hospital Departments', path: '/departments', keywords: 'departments specialties' },
      { label: 'Profile', path: '/profile', keywords: 'account profile' },
      { label: 'Settings', path: '/settings', keywords: 'password security settings' },
    ];
  }

  if (role === 'admin' || role === 'hospital_admin' || role === 'department_admin') {
    const links = [
      { label: 'Hospital Overview', path: '/admin/dashboard', keywords: 'overview kpi' },
      { label: 'System Control', path: '/admin', keywords: 'admin console' },
      { label: 'Medical Records', path: '/admin/patients', keywords: 'patients directory records' },
      { label: 'AI Model Monitoring', path: '/admin/models', keywords: 'models metrics' },
      { label: 'Risk Alerts', path: '/admin/alerts', keywords: 'alerts risk' },
      { label: 'Audit Logs', path: '/admin/logs', keywords: 'logs audit' },
      { label: 'Inpatient Operations', path: '/inpatient', keywords: 'wards beds' },
      { label: 'Workforce', path: '/workforce', keywords: 'staff shifts' },
      { label: 'Departments', path: '/departments', keywords: 'departments' },
      { label: 'Profile', path: '/profile', keywords: 'account profile' },
      { label: 'Settings', path: '/settings', keywords: 'password security settings' },
    ];
    if (role === 'department_admin') {
      links.push(
        { label: 'Pharmacy Queue', path: '/pharmacy', keywords: 'pharmacy prescriptions' },
        { label: 'Laboratory Queue', path: '/laboratory', keywords: 'lab specimens results' },
        { label: 'Radiology Queue', path: '/radiology', keywords: 'imaging radiology' },
        { label: 'Nursing Station', path: '/nursing', keywords: 'nursing vitals' },
        { label: 'Billing', path: '/billing', keywords: 'invoices payments' },
        { label: 'Insurance & Claims', path: '/insurance', keywords: 'policies claims' },
        { label: 'Inventory', path: '/inventory', keywords: 'stock batches' },
      );
    } else {
      links.push(
        { label: 'Patient Registry', path: '/admin/registry', keywords: 'mrn register patient' },
        { label: 'Encounter Queue', path: '/admin/encounters', keywords: 'encounters checkin' },
        { label: 'Research ML Workspace', path: '/admin/research-ml', keywords: 'research ml heart diabetes' },
        { label: 'Emergency Queue', path: '/emergency/queue', keywords: 'emergency' },
      );
    }
    return links;
  }

  return [
    { label: 'Overview', path: '/dashboard', keywords: 'dashboard home' },
    { label: 'My Health Analytics', path: '/analytics', keywords: 'analytics vitals trajectory' },
    { label: 'Clinical Telemetry', path: '/clinical-telemetry', keywords: 'telemetry records' },
    { label: 'Medical Reports', path: '/reports', keywords: 'reports lab history' },
    { label: 'Upload & Analyze Report', path: '/own-report', keywords: 'upload pdf image' },
    { label: 'Appointments', path: '/appointments', keywords: 'book reschedule cancel' },
    { label: 'Visit Summaries', path: '/my-visits', keywords: 'visits encounters' },
    { label: 'My Billing', path: '/my-billing', keywords: 'billing invoices' },
    { label: 'My Insurance', path: '/my-insurance', keywords: 'insurance claims' },
    { label: 'Emergency Request', path: '/emergency', keywords: 'emergency urgent' },
    { label: 'Care Team & Doctors', path: '/doctors', keywords: 'doctors specialists' },
    { label: 'Departments', path: '/departments', keywords: 'departments specialties' },
    { label: 'Clinical Consultation', path: '/patient/chat', keywords: 'chat healthbot' },
    { label: 'Profile & Medical Record', path: '/profile', keywords: 'profile emr' },
    { label: 'Portal Settings & Security', path: '/settings', keywords: 'settings password' },
  ];
}

export function filterQuickLinks(links, query) {
  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!q) return links;
  return links.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      (item.keywords && item.keywords.toLowerCase().includes(q)) ||
      item.path.toLowerCase().includes(q)
  );
}
