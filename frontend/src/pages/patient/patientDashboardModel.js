/**
 * Pure clinical-display derivation helpers for PatientDashboard and useDashboard.
 * Ensures no fabricated measurements, simulated trends, or artificial confidence
 * scores are ever presented to patients when source data is missing.
 */

const isFiniteNumber = (val) => {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') {
    return false;
  }
  const num = Number(val);
  return Number.isFinite(num);
};

export const formatProvenanceTime = (timestamp, provenance) => {
  const parts = [];
  if (timestamp) {
    const parsed = new Date(timestamp);
    if (!Number.isNaN(parsed.getTime())) {
      parts.push(`Recorded ${parsed.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit'
      })}`);
    }
  }
  if (provenance) {
    parts.push(provenance);
  }
  return parts.length > 0 ? parts.join(' • ') : 'Timestamp unavailable';
};

export const getPercentChange = (current, previous) => {
  if (!isFiniteNumber(current) || !isFiniteNumber(previous)) return null;
  const prevNum = Number(previous);
  if (prevNum === 0) return null;
  return Number((((Number(current) - prevNum) / prevNum) * 100).toFixed(1));
};

/**
 * Derive dashboard vitals, chart series, risk counts, telemetry, and real-only insights
 * from the 4 settled history responses.
 */
export const buildDashboardState = ({
  diabetesReports = [],
  heartReports = [],
  hypertensionReports = [],
  cbcReports = []
} = {}) => {
  const sortDesc = (a, b) => new Date(b?.created_at || 0) - new Date(a?.created_at || 0);

  const dHistory = [...diabetesReports].sort(sortDesc);
  const hHistory = [...heartReports].sort(sortDesc);
  const htnHistory = [...hypertensionReports].sort(sortDesc);
  const cbcHistory = [...cbcReports].sort(sortDesc);

  const dLatest = dHistory[0] || {};
  const dPrev = dHistory[1] || {};
  const hLatest = hHistory[0] || {};
  const htnLatest = htnHistory[0] || {};

  // Glucose
  const hasGlucose = isFiniteNumber(dLatest.glucose);
  const glucoseVal = hasGlucose ? Number(dLatest.glucose) : null;
  const glucosePrev = isFiniteNumber(dPrev.glucose) ? Number(dPrev.glucose) : null;

  // Blood Pressure: pick most recent source that has a systolic reading
  const bpCandidates = [
    isFiniteNumber(hLatest.trestbps)
      ? {
          systolic: Number(hLatest.trestbps),
          diastolic: isFiniteNumber(hLatest.diastolic) ? Number(hLatest.diastolic) : null,
          created_at: hLatest.created_at || null,
          provenance: 'Cardiac Assessment'
        }
      : null,
    isFiniteNumber(dLatest.blood_pressure)
      ? {
          systolic: Number(dLatest.blood_pressure),
          diastolic: isFiniteNumber(dLatest.diastolic) ? Number(dLatest.diastolic) : null,
          created_at: dLatest.created_at || null,
          provenance: 'Diabetes Report'
        }
      : null,
    isFiniteNumber(htnLatest.systolic_bp ?? htnLatest.blood_pressure)
      ? {
          systolic: Number(htnLatest.systolic_bp ?? htnLatest.blood_pressure),
          diastolic: isFiniteNumber(htnLatest.diastolic_bp ?? htnLatest.diastolic)
            ? Number(htnLatest.diastolic_bp ?? htnLatest.diastolic)
            : null,
          created_at: htnLatest.created_at || null,
          provenance: 'Hypertension Assessment'
        }
      : null
  ].filter(Boolean);

  bpCandidates.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const bpLatest = bpCandidates[0] || null;

  // Heart Rate: prefer most recent of Heart Assessment (thalach) or Hypertension (heart_rate)
  const hrCandidates = [
    isFiniteNumber(hLatest.thalach)
      ? {
          value: Number(hLatest.thalach),
          created_at: hLatest.created_at || null,
          provenance: 'Cardiac Assessment'
        }
      : null,
    isFiniteNumber(htnLatest.heart_rate)
      ? {
          value: Number(htnLatest.heart_rate),
          created_at: htnLatest.created_at || null,
          provenance: 'Hypertension Assessment'
        }
      : null
  ].filter(Boolean);

  hrCandidates.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const hrLatest = hrCandidates[0] || null;

  const hPrev = hHistory[1] || {};
  const htnPrev = htnHistory[1] || {};
  const hrPrevCandidates = [
    isFiniteNumber(hPrev.thalach) ? { value: Number(hPrev.thalach), created_at: hPrev.created_at || null } : null,
    isFiniteNumber(htnPrev.heart_rate) ? { value: Number(htnPrev.heart_rate), created_at: htnPrev.created_at || null } : null
  ].filter(Boolean);
  hrPrevCandidates.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const hrPrevVal = hrPrevCandidates[0]?.value ?? null;

  // CBC Flags
  let cbcFlags = null;
  let cbcSeverity = 'unavailable';
  let cbcTimestamp = null;
  if (cbcHistory.length > 0 && cbcHistory[0].interpretation) {
    const interp = cbcHistory[0].interpretation;
    cbcFlags = Object.keys(interp).filter(
      (key) => interp[key] !== 'Normal' && interp[key] !== 'Normal Range'
    ).length;
    cbcSeverity = cbcFlags > 2 ? 'critical' : cbcFlags > 0 ? 'elevated' : 'normal';
    cbcTimestamp = cbcHistory[0].created_at || null;
  }

  const vitals = {
    glucose: {
      value: glucoseVal,
      unit: 'mg/dL',
      change: getPercentChange(glucoseVal, glucosePrev),
      status: !hasGlucose
        ? 'unavailable'
        : glucoseVal >= 126
          ? 'high'
          : glucoseVal >= 100
            ? 'elevated'
            : 'normal',
      timestamp: hasGlucose ? (dLatest.created_at || null) : null,
      provenance: hasGlucose ? 'Diabetes Report' : null
    },
    bloodPressure: {
      systolic: bpLatest ? bpLatest.systolic : null,
      diastolic: bpLatest ? bpLatest.diastolic : null,
      unit: 'mmHg',
      status: !bpLatest
        ? 'unavailable'
        : bpLatest.systolic >= 140 || (bpLatest.diastolic !== null && bpLatest.diastolic >= 90)
          ? 'high'
          : bpLatest.systolic < 90 || (bpLatest.diastolic !== null && bpLatest.diastolic < 60)
            ? 'low'
            : 'normal',
      timestamp: bpLatest ? bpLatest.created_at : null,
      provenance: bpLatest ? bpLatest.provenance : null
    },
    heartRate: {
      value: hrLatest ? hrLatest.value : null,
      unit: 'bpm',
      change: hrLatest ? getPercentChange(hrLatest.value, hrPrevVal) : null,
      status: !hrLatest
        ? 'unavailable'
        : hrLatest.value > 100 || hrLatest.value < 60
          ? 'elevated'
          : 'normal',
      timestamp: hrLatest ? hrLatest.created_at : null,
      provenance: hrLatest ? hrLatest.provenance : null
    },
    cbcFlags: {
      count: cbcFlags,
      severity: cbcSeverity,
      timestamp: cbcTimestamp,
      provenance: cbcFlags !== null ? 'CBC Blood Analysis' : null
    }
  };

  // Composite score: only compute when at least one clinical record exists
  const hasAnyRecord =
    dHistory.length > 0 || hHistory.length > 0 || htnHistory.length > 0 || cbcHistory.length > 0;
  let healthScore = null;
  if (hasAnyRecord) {
    let calcHealthScore = 100;
    if (glucoseVal !== null) {
      if (glucoseVal > 140) calcHealthScore -= 15;
      else if (glucoseVal > 100) calcHealthScore -= 8;
    }
    if (bpLatest !== null) {
      if (bpLatest.systolic > 140) calcHealthScore -= 15;
      else if (bpLatest.systolic > 130) calcHealthScore -= 8;
    }
    if (hLatest.prediction?.toString().toLowerCase().includes('high')) calcHealthScore -= 20;
    if (htnLatest.prediction?.toString().toLowerCase().includes('high')) calcHealthScore -= 15;
    if (cbcFlags !== null) calcHealthScore -= cbcFlags * 8;
    healthScore = Math.max(0, Math.min(100, calcHealthScore));
  }

  // Trajectory chart data: real points only, never inject synthetic fallback points
  const chartData = [...dHistory]
    .slice(0, 7)
    .reverse()
    .filter((r) => isFiniteNumber(r.glucose) || isFiniteNumber(r.blood_pressure))
    .map((r) => ({
      day: r.created_at
        ? new Date(r.created_at).toLocaleDateString('en-US', { weekday: 'short' })
        : 'Recorded',
      created_at: r.created_at || null,
      glucose: isFiniteNumber(r.glucose) ? Number(r.glucose) : null,
      systolic: isFiniteNumber(r.blood_pressure) ? Number(r.blood_pressure) : null,
      diastolic: isFiniteNumber(r.diastolic) ? Number(r.diastolic) : null
    }));

  // Risk distribution
  const riskData = { low: 0, moderate: 0, high: 0 };
  dHistory.forEach((r) => {
    const rl = (r.risk_level || '').toLowerCase();
    if (rl.includes('high')) riskData.high++;
    else if (rl.includes('medium') || rl.includes('moderate')) riskData.moderate++;
    else if (rl) riskData.low++;
  });
  hHistory.forEach((r) => {
    const isHigh = typeof r.prediction === 'string' ? r.prediction.toLowerCase().includes('high') : r.prediction === 1;
    isHigh ? riskData.high++ : riskData.low++;
  });
  htnHistory.forEach((r) => {
    const isHigh = typeof r.prediction === 'string' ? r.prediction.toLowerCase().includes('high') : r.prediction === 1;
    isHigh ? riskData.high++ : riskData.low++;
  });

  // Telemetry ingestion log
  const allTelemetry = [
    ...dHistory.map((r) => ({
      ...r,
      model_type: 'Diabetes AI Scan',
      result_label: r.diabetes_prediction,
      risk_val: r.risk_level?.toLowerCase() || ''
    })),
    ...hHistory.map((r) => ({
      ...r,
      model_type: 'Cardiac Assessment',
      result_label: r.prediction,
      risk_val: r.prediction?.toString().toLowerCase().includes('high') ? 'high' : 'low'
    })),
    ...htnHistory.map((r) => ({
      ...r,
      model_type: 'Hypertension Sync',
      result_label: r.prediction,
      risk_val: r.prediction?.toString().toLowerCase().includes('high') ? 'high' : 'low'
    })),
    ...cbcHistory.map((r) => ({
      ...r,
      model_type: 'CBC Blood Analysis',
      result_label: 'Interpretation Complete',
      risk_val: 'low'
    }))
  ];
  allTelemetry.sort(sortDesc);

  const telemetry = allTelemetry.slice(0, 10).map((r, i) => ({
    id: r.id || `REC-${1000 + i}`,
    scanType: r.model_type,
    timestamp: r.created_at
      ? new Date(r.created_at).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit'
        })
      : 'Timestamp unavailable',
    inferenceResult: r.result_label || 'Recorded',
    status: r.risk_val.includes('high')
      ? 'High Risk'
      : r.risk_val.includes('mod') || r.risk_val.includes('medium')
        ? 'Moderate Risk'
        : r.risk_val
          ? 'Low Risk'
          : 'Unclassified'
  }));

  // Predictive insights: ONLY include real numeric probability provided by backend
  const normalizeProb = (val) => {
    if (!isFiniteNumber(val)) return null;
    const num = Number(val);
    return num > 1 ? num / 100 : num;
  };
  const cardiacConf = normalizeProb(hLatest.probability);
  const glucoseConf = normalizeProb(dLatest.probability);
  const htnConf = normalizeProb(htnLatest.probability);
  const insights =
    cardiacConf !== null || glucoseConf !== null || htnConf !== null
      ? {
          cardiac_confidence: cardiacConf,
          glucose_confidence: glucoseConf,
          hypertension_confidence: htnConf
        }
      : null;

  return {
    vitals,
    healthScore,
    chartData,
    telemetry,
    riskData,
    insights
  };
};

/**
 * Derive PatientDashboard Section 6 healthMetrics from real vitals only.
 * Missing measurements are explicitly marked unavailable (hasData: false).
 */
export const deriveHealthMetrics = (vitals) => {
  // 1. Blood Pressure
  const bpSys = vitals?.bloodPressure?.systolic;
  const bpDia = vitals?.bloodPressure?.diastolic;
  const hasBP = isFiniteNumber(bpSys);
  let bp = {
    value: null,
    unit: 'mmHg',
    badgeText: 'UNAVAILABLE',
    badgeType: 'unavailable',
    infoText: 'No recent blood pressure reading',
    timestamp: null,
    provenance: null,
    hasData: false
  };
  if (hasBP) {
    const sys = Number(bpSys);
    const hasDia = isFiniteNumber(bpDia);
    const dia = hasDia ? Number(bpDia) : null;
    let badgeText = 'NORMAL';
    let badgeType = 'normal';
    if (sys < 90 || (dia !== null && dia < 60)) {
      badgeText = 'LOW';
      badgeType = 'low';
    } else if (sys >= 140 || (dia !== null && dia >= 90)) {
      badgeText = 'ELEVATED';
      badgeType = 'high';
    }
    bp = {
      value: hasDia ? `${sys} / ${dia}` : `${sys}`,
      unit: hasDia ? (vitals.bloodPressure.unit || 'mmHg') : `${vitals.bloodPressure.unit || 'mmHg'} (systolic)`,
      badgeText,
      badgeType,
      infoText: formatProvenanceTime(vitals.bloodPressure.timestamp, vitals.bloodPressure.provenance),
      timestamp: vitals.bloodPressure.timestamp || null,
      provenance: vitals.bloodPressure.provenance || null,
      hasData: true
    };
  }

  // 2. Fasting Glucose
  const gRaw = vitals?.glucose?.value;
  const hasGlucose = isFiniteNumber(gRaw);
  let glucose = {
    value: null,
    unit: 'mg/dL',
    badgeText: 'UNAVAILABLE',
    badgeType: 'unavailable',
    infoText: 'No recent glucose reading',
    timestamp: null,
    provenance: null,
    hasData: false
  };
  if (hasGlucose) {
    const g = Number(gRaw);
    let badgeText = 'NORMAL';
    let badgeType = 'normal';
    if (g < 70) {
      badgeText = g <= 50 ? 'CRITICAL LOW' : 'LOW';
      badgeType = 'critical_low';
    } else if (g >= 126) {
      badgeText = 'CRITICAL';
      badgeType = 'critical';
    } else if (g >= 100) {
      badgeText = 'ELEVATED';
      badgeType = 'elevated';
    }
    glucose = {
      value: `${g}`,
      unit: vitals.glucose.unit || 'mg/dL',
      badgeText,
      badgeType,
      infoText: formatProvenanceTime(vitals.glucose.timestamp, vitals.glucose.provenance),
      timestamp: vitals.glucose.timestamp || null,
      provenance: vitals.glucose.provenance || null,
      hasData: true
    };
  }

  // 3. Resting Heart Rate
  const hrRaw = vitals?.heartRate?.value;
  const hasHR = isFiniteNumber(hrRaw);
  let heartRate = {
    value: null,
    unit: 'bpm',
    badgeText: 'UNAVAILABLE',
    badgeType: 'unavailable',
    infoText: 'No recent heart rate reading',
    timestamp: null,
    provenance: null,
    hasData: false
  };
  if (hasHR) {
    const h = Number(hrRaw);
    const isAbnormal = h > 100 || h < 60;
    heartRate = {
      value: `${h}`,
      unit: vitals.heartRate.unit || 'bpm',
      badgeText: isAbnormal ? 'ELEVATED' : 'NORMAL',
      badgeType: isAbnormal ? 'elevated' : 'normal',
      infoText: formatProvenanceTime(vitals.heartRate.timestamp, vitals.heartRate.provenance),
      timestamp: vitals.heartRate.timestamp || null,
      provenance: vitals.heartRate.provenance || null,
      hasData: true
    };
  }

  // 4. BMI (only if actually provided by backend)
  const bmiRaw = vitals?.bmi?.value;
  const hasBMI = isFiniteNumber(bmiRaw);
  let bmi = {
    value: null,
    unit: 'kg/m²',
    badgeText: 'UNAVAILABLE',
    badgeType: 'unavailable',
    infoText: 'No recent BMI measurement',
    timestamp: null,
    provenance: null,
    hasData: false
  };
  if (hasBMI) {
    const b = Number(bmiRaw);
    let badgeText = 'HEALTHY';
    let badgeType = 'healthy';
    if (b < 18.5) {
      badgeText = 'LOW';
      badgeType = 'low';
    } else if (b >= 25) {
      badgeText = 'ELEVATED';
      badgeType = 'elevated';
    }
    bmi = {
      value: `${b}`,
      unit: vitals.bmi.unit || 'kg/m²',
      badgeText,
      badgeType,
      infoText: formatProvenanceTime(vitals.bmi.timestamp, vitals.bmi.provenance),
      timestamp: vitals.bmi.timestamp || null,
      provenance: vitals.bmi.provenance || null,
      hasData: true
    };
  }

  return { bp, glucose, heartRate, bmi };
};

/**
 * Derive Priority Focus alert state from verified metrics and reports only.
 */
export const deriveAlertData = (healthMetrics, reports = []) => {
  if (healthMetrics?.glucose?.hasData) {
    const gVal = Number(healthMetrics.glucose.value);
    if (gVal < 70) {
      return {
        hasAlert: true,
        hasClinicalData: true,
        title: gVal <= 50 ? 'Your glucose is critically low' : 'Your glucose is low',
        actionPill: 'ACT NOW',
        description: `A fasting glucose result of ${gVal} ${healthMetrics.glucose.unit || 'mg/dL'} needs prompt attention. If you feel confused, faint, or unable to swallow, request emergency help now.`,
        actionLink: gVal <= 50 ? '/emergency' : '/appointments'
      };
    }
    if (gVal >= 126) {
      return {
        hasAlert: true,
        hasClinicalData: true,
        title: 'Your blood glucose is elevated',
        actionPill: 'ATTENTION',
        description: `Your fasting glucose reading of ${gVal} ${healthMetrics.glucose.unit || 'mg/dL'} indicates hyperglycemia. Review your parameters and contact your care team for clinical management.`,
        actionLink: '/appointments'
      };
    }
  }

  if (healthMetrics?.bp?.hasData && healthMetrics.bp.badgeType === 'high') {
    return {
      hasAlert: true,
      hasClinicalData: true,
      title: 'Your blood pressure is elevated',
      actionPill: 'ATTENTION',
      description: `Your blood pressure reading of ${healthMetrics.bp.value} ${healthMetrics.bp.unit || 'mmHg'} is above standard reference limits. Clinical evaluation is recommended.`,
      actionLink: '/appointments'
    };
  }

  if (healthMetrics?.bp?.hasData && healthMetrics.bp.badgeType === 'low') {
    return {
      hasAlert: true,
      hasClinicalData: true,
      title: 'Your blood pressure is low',
      actionPill: 'ATTENTION',
      description: `Your blood pressure reading of ${healthMetrics.bp.value} ${healthMetrics.bp.unit || 'mmHg'} is below the standard baseline. Stay hydrated and monitor for lightheadedness.`,
      actionLink: '/appointments'
    };
  }

  const highRiskRep = reports.find(
    (r) => r.ai_analysis?.risk_level === 'HIGH' || r.ai_analysis?.risk_level === 'CRITICAL'
  );
  if (highRiskRep) {
    return {
      hasAlert: true,
      hasClinicalData: true,
      title: `${highRiskRep.report_title || 'Medical report'} requires clinician review`,
      actionPill: 'ACT NOW',
      description:
        highRiskRep.ai_analysis?.explanation ||
        'Clinical parameter anomalies flagged during automated diagnostic review.',
      actionLink: '/my-reports'
    };
  }

  const hasClinicalData = Boolean(
    healthMetrics?.bp?.hasData ||
      healthMetrics?.glucose?.hasData ||
      healthMetrics?.heartRate?.hasData ||
      healthMetrics?.bmi?.hasData ||
      reports.length > 0
  );

  return {
    hasAlert: false,
    hasClinicalData
  };
};

/**
 * Derive historical chart series from real chartData only.
 * Returns empty arrays when real multi-point history is absent.
 */
export const deriveHistoricalData = (chartData = []) => {
  const validPoints = Array.isArray(chartData) ? chartData : [];

  const bp = validPoints
    .filter((pt) => isFiniteNumber(pt.systolic))
    .map((pt) => {
      const point = {
        label: pt.day || 'Recorded',
        dateObj: pt.created_at ? new Date(pt.created_at) : null,
        systolic: Number(pt.systolic)
      };
      if (isFiniteNumber(pt.diastolic)) {
        point.diastolic = Number(pt.diastolic);
      }
      return point;
    });

  const glucose = validPoints
    .filter((pt) => isFiniteNumber(pt.glucose))
    .map((pt) => ({
      label: pt.day || 'Recorded',
      dateObj: pt.created_at ? new Date(pt.created_at) : null,
      value: Number(pt.glucose)
    }));

  return {
    bp,
    glucose,
    hr: [],
    weight: []
  };
};

/**
 * Derive recent activity strictly from real reports and appointments.
 */
export const deriveActivities = (reports = [], appointments = []) => {
  const list = [];

  reports.forEach((r) => {
    const dateStr = r.report_date || r.created_at;
    const parsed = dateStr ? new Date(dateStr) : null;
    const hasValidDate = parsed && !Number.isNaN(parsed.getTime());
    const formattedDate = hasValidDate
      ? parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      : 'Date N/A';

    list.push({
      dateObj: hasValidDate ? parsed : new Date(0),
      date: formattedDate,
      title: `${r.report_title || 'Medical report'} uploaded`,
      sub: `${r.department_name || 'General Diagnostics'} • Status: ${(r.status || 'UPLOADED').replace(/_/g, ' ')}`
    });

    if (r.doctor_review) {
      const revStr = r.doctor_review.reviewed_at || dateStr;
      const revParsed = revStr ? new Date(revStr) : null;
      const hasRevDate = revParsed && !Number.isNaN(revParsed.getTime());
      list.push({
        dateObj: hasRevDate ? revParsed : new Date(0),
        date: hasRevDate
          ? revParsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
          : formattedDate,
        title: 'Doctor reviewed report',
        sub: r.doctor_review.clinical_notes || r.doctor_review.final_assessment || 'Physician review verified'
      });
    }
  });

  appointments.forEach((a) => {
    const dateStr = a.created_at || a.appointment_date;
    const parsed = dateStr ? new Date(dateStr) : null;
    const hasValidDate = parsed && !Number.isNaN(parsed.getTime());
    const formattedDate = hasValidDate
      ? parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      : 'Date N/A';

    list.push({
      dateObj: hasValidDate ? parsed : new Date(0),
      date: formattedDate,
      title: `Appointment ${a.status ? a.status.toLowerCase() : 'requested'}${a.department_name ? ` with ${a.department_name}` : ''}`,
      sub: `${a.doctor_name || 'Assigned clinician'} • Scheduled consultation`
    });
  });

  list.sort((a, b) => b.dateObj - a.dateObj);
  return list.slice(0, 4);
};
