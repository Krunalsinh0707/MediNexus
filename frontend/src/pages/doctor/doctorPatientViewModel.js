export const EMPTY_REPORT_PARAMETERS = Object.freeze({
  glucose: '',
  blood_pressure: '',
});

export function validateAndBuildHospitalReportPayload({
  patientId,
  doctorProfile,
  reportTitle,
  reportType,
  reportFindings,
  reportParams,
}) {
  const parsedPatientId = Number.parseInt(patientId, 10);
  if (!Number.isSafeInteger(parsedPatientId) || parsedPatientId <= 0) {
    return { ok: false, error: 'Valid patient identifier is required.' };
  }

  if (!doctorProfile?.id) {
    return {
      ok: false,
      error: 'Doctor profile is unavailable. Reload the patient chart before submitting.',
    };
  }

  if (!Number.isSafeInteger(Number(doctorProfile.department_id)) || Number(doctorProfile.department_id) <= 0) {
    return {
      ok: false,
      error: 'Assigned clinical department is unavailable for your doctor profile.',
    };
  }

  const trimmedTitle = String(reportTitle ?? '').trim();
  const trimmedFindings = String(reportFindings ?? '').trim();
  if (!trimmedTitle || !trimmedFindings) {
    return {
      ok: false,
      error: 'Enter both a report title and clinical findings before authorizing.',
    };
  }

  const parameters = {};
  const rawGlucose = String(reportParams?.glucose ?? '').trim();
  if (rawGlucose) {
    const parsedGlucose = Number(rawGlucose);
    if (!Number.isFinite(parsedGlucose) || parsedGlucose <= 0 || parsedGlucose > 2000) {
      return {
        ok: false,
        error: 'Fasting glucose must be a valid positive measurement in mg/dL (0-2000), or left blank.',
      };
    }
    parameters.glucose = parsedGlucose;
  }

  const rawBloodPressure = String(reportParams?.blood_pressure ?? '').trim();
  if (rawBloodPressure) {
    if (!/^\d{2,3}(\/\d{2,3})?$/.test(rawBloodPressure)) {
      return {
        ok: false,
        error: 'Blood pressure must be formatted as systolic or systolic/diastolic in mmHg (e.g. 120/80), or left blank.',
      };
    }
    parameters.blood_pressure = rawBloodPressure;
  }

  return {
    ok: true,
    payload: {
      patient_id: parsedPatientId,
      department_id: Number(doctorProfile.department_id),
      report_title: trimmedTitle,
      report_type: String(reportType || 'Laboratory & Clinical Report').trim(),
      findings: trimmedFindings,
      parameters,
    },
  };
}
