/**
 * Pure derivation helpers for Profile.jsx.
 * Ensures no fabricated clinical fields (blood group, allergies, DOB, doctor
 * assignments, assessment/doctor counts, or fake activity logs) are shown when
 * backend data is missing or failed to load.
 */

const isFiniteNumber = (val) => {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') {
    return false;
  }
  const num = Number(val);
  return Number.isFinite(num);
};

export const parseProfileData = (rawProfileData) => {
  if (typeof rawProfileData === 'object' && rawProfileData !== null) {
    return rawProfileData;
  }
  if (typeof rawProfileData === 'string' && rawProfileData.trim()) {
    try {
      const parsed = JSON.parse(rawProfileData);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

export const buildInitialProfileForm = (userRecord = {}) => {
  const u = userRecord || {};
  const ext = parseProfileData(u.profile_data);

  const legacyEmergencyParts =
    typeof ext.emergencyContact === 'string' && ext.emergencyContact.includes('—')
      ? ext.emergencyContact.split('—')
      : [];

  return {
    fullName: u.full_name || '',
    email: u.email || '',
    mobileNo: u.mobile_no || '',
    bloodGroup: u.blood_group || '',
    dob: ext.dob || '',
    gender: ext.gender || '',
    alternatePhone: ext.alternatePhone || '',
    address: ext.address || '',
    city: ext.city || '',
    state: ext.state || '',
    postalCode: ext.postalCode || '',
    emergencyName: ext.emergencyName || legacyEmergencyParts[0]?.trim() || '',
    emergencyRelation: ext.emergencyRelation || '',
    emergencyPhone: ext.emergencyPhone || legacyEmergencyParts[1]?.trim() || '',
    emergencyAltPhone: ext.emergencyAltPhone || '',
    allergies: ext.allergies || '',
    medications: ext.medications || '',
    conditions: ext.conditions || '',
    surgeries: ext.surgeries || '',
    familyHistory: ext.familyHistory || '',
    preferredHospital: ext.preferredHospital || 'MediNexus Hospital',
    primaryDoctor: ext.primaryDoctor || '',
    primaryDepartment: ext.primaryDepartment || ''
  };
};

export const formatPatientId = (userId) => {
  if (userId === null || userId === undefined || userId === '') {
    return 'ID Unavailable';
  }
  return `PAT-${String(userId).padStart(6, '0')}`;
};

export const deriveProfileSummary = ({
  reports = [],
  reportsOk = false,
  appointments = [],
  appointmentsOk = false,
  analytics = null,
  analyticsOk = false,
  activityLogs = [],
  activityOk = false
} = {}) => {
  const validReports = reportsOk && Array.isArray(reports) ? reports : null;
  const validApps = appointmentsOk && Array.isArray(appointments) ? appointments : null;

  const reportsCount =
    validReports !== null
      ? validReports.length
      : analyticsOk && isFiniteNumber(analytics?.total_reports)
        ? Number(analytics.total_reports)
        : null;

  const appointmentsCount =
    validApps !== null
      ? validApps.length
      : analyticsOk && isFiniteNumber(analytics?.total_appointments)
        ? Number(analytics.total_appointments)
        : null;

  const aiAssessmentsCount =
    validReports !== null
      ? validReports.filter(
          (r) =>
            r?.status === 'AI_PRE_ANALYZED' ||
            r?.status === 'DOCTOR_REVIEWED' ||
            r?.status === 'FINALIZED'
        ).length
      : null;

  const doctorsCount =
    validApps !== null
      ? new Set(validApps.map((a) => a?.doctor_name).filter(Boolean)).size
      : null;

  let primaryDoctorInfo = null;
  if (validApps !== null && validApps.length > 0 && validApps[0]?.doctor_name) {
    const latestApp = validApps[0];
    primaryDoctorInfo = {
      name: latestApp.doctor_name,
      specialization: latestApp.specialization || null,
      department: latestApp.department_name || null,
      status: latestApp.status || null,
      date: latestApp.appointment_date || null
    };
  }

  return {
    summaryStats: {
      reportsCount,
      appointmentsCount,
      aiAssessmentsCount,
      doctorsCount
    },
    primaryDoctorInfo,
    activityState: {
      available: Boolean(activityOk),
      items: activityOk && Array.isArray(activityLogs) ? activityLogs : []
    },
    partialError: Boolean(!reportsOk || !appointmentsOk || !analyticsOk || !activityOk)
  };
};

export const deriveCareTeamDisplay = ({
  primaryDoctorInfo = null,
  formPrimaryDoctor = '',
  formPrimaryDepartment = '',
  preferredHospital = '',
  appointmentsOk = true
} = {}) => {
  const hospital = preferredHospital?.trim() || 'MediNexus Hospital';

  if (primaryDoctorInfo?.name) {
    return {
      status: 'assigned',
      badgeText: 'Assigned',
      name: primaryDoctorInfo.name,
      roleLabel:
        primaryDoctorInfo.specialization ||
        primaryDoctorInfo.department ||
        'Attending Clinician',
      hospital
    };
  }

  if (formPrimaryDoctor?.trim()) {
    return {
      status: 'assigned',
      badgeText: 'Saved',
      name: formPrimaryDoctor.trim(),
      roleLabel: formPrimaryDepartment?.trim() || 'Department not specified',
      hospital
    };
  }

  return {
    status: appointmentsOk ? 'unassigned' : 'unavailable',
    badgeText: appointmentsOk ? 'Unassigned' : 'Unavailable',
    name: null,
    roleLabel: appointmentsOk
      ? 'No primary doctor assigned yet.'
      : 'Unable to verify care team assignments.',
    hospital
  };
};
