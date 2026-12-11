/**
 * Verified research ML metadata, feature schemas, and held-out evaluation records.
 * Source: D:\PROJECTS\MediNexus-ML\medinexus_ml_integration_package.zip
 * Package SHA-256: 898c70afed1d9fb62a274adc6730a780e47040e413a51e68ebf8117ab5c33f3f
 *
 * Notice: No serialized model binaries (.joblib) or training datasets are stored here.
 */

export const INTEGRATION_PACKAGE_PROVENANCE = Object.freeze({
  packageName: 'medinexus_ml_integration_package',
  packageSha256: '898c70afed1d9fb62a274adc6730a780e47040e413a51e68ebf8117ab5c33f3f',
  createdAtUtc: '2026-12-09T11:52:01.713752+00:00',
  clinicalStatus: 'research_only_not_clinically_validated',
  requiredInferenceDependencies: Object.freeze({
    python_trained: '3.13.18',
    python_worker_minor: '3.13',
    numpy: '2.1.3',
    pandas: '2.3.3',
    scipy: '1.16.3',
    scikit_learn: '1.6.1',
    joblib: '1.6.0',
  }),
});

export const RESEARCH_ML_BOUNDARY_DEFAULTS = Object.freeze({
  backendInferenceImplemented: false,
  statusEndpointImplemented: false,
  requiredEnvFlags: Object.freeze([
    'VITE_ENABLE_RESEARCH_ML_INTEGRATION=true (frontend opt-in; defaults to false)',
    'HMS_ENABLE_RESEARCH_ML_INFERENCE=true (backend runtime opt-in; defaults to false)',
    'HMS_RESEARCH_ML_ARTIFACT_ROOT=/private/medinexus-research-ml/artifacts',
    'HMS_RESEARCH_ML_PYTHON=/private/medinexus-research-ml/inference-env/bin/python (isolated Python 3.13)',
  ]),
  researchDisclaimer:
    'RESEARCH PROTOTYPE ONLY. Not clinically validated for screening, diagnosis, reassurance, or treatment decisions. Research outputs are never automatically saved to patient clinical records.',
});

export function resolveResearchMlCapabilities(overrides = null) {
  const envEnabled =
    typeof import.meta !== 'undefined' &&
    import.meta.env?.VITE_ENABLE_RESEARCH_ML_INTEGRATION === 'true';

  const base = envEnabled
    ? { statusEndpointImplemented: true, backendInferenceImplemented: true }
    : {
        statusEndpointImplemented: RESEARCH_ML_BOUNDARY_DEFAULTS.statusEndpointImplemented,
        backendInferenceImplemented: RESEARCH_ML_BOUNDARY_DEFAULTS.backendInferenceImplemented,
      };

  if (!overrides || typeof overrides !== 'object') {
    return Object.freeze({ ...base });
  }

  return Object.freeze({
    statusEndpointImplemented:
      typeof overrides.statusEndpointImplemented === 'boolean'
        ? overrides.statusEndpointImplemented
        : base.statusEndpointImplemented,
    backendInferenceImplemented:
      typeof overrides.backendInferenceImplemented === 'boolean'
        ? overrides.backendInferenceImplemented
        : base.backendInferenceImplemented,
  });
}

export const VERIFIED_RESEARCH_MODELS = Object.freeze({
  heart: Object.freeze({
    model_slug: 'heart',
    name: 'Angiographic Coronary Disease Classifier (UCI Cleveland)',
    shortTitle: 'Heart Disease (UCI Cleveland)',
    version: '1.0.0',
    algorithm: 'LogisticRegression (uncalibrated)',
    lastTrained: '2026-12-09T11:28:36.634228+00:00',
    validation_status: 'internal_holdout_only_not_clinically_validated',
    intended_use:
      'Informational screening prototype aligned with MediNexus HeartReport schema (existing CAD classification only).',
    not_intended_for: Object.freeze([
      'Autonomous clinical diagnosis',
      'Treatment prescription or medication dosing',
      'Replacing clinician review or physical examination',
    ]),
    targetSummary:
      'Classifies existing angiographic coronary artery disease (UCI num > 0: >50% diameter narrowing at catheterization) in the 1988 Cleveland Clinic research dataset — NOT future heart attack probability.',
    outputLabel: 'Retrospective Angiographic CAD Pattern Score',
    pipeline_filename: 'heart_pipeline.joblib',
    pipeline_sha256: '04b37d4efc79c8c5a7727fbdb3f2b6e9e4af27642335271a35410d364982ac21',
    feature_schema_sha256: '35c2de4617bb63dd19a70671a0a4a79185c3531e879178dd0306bb3f18f05a7a',
    evaluation_sha256: '5a402d5bd5cab150ede84a4f152f694a7bb63837b3ae062129ec6536d90cb42a',
    dataset_provenance: Object.freeze({
      name: 'UCI Heart Disease (Cleveland processed.cleveland.data)',
      url: 'https://archive.ics.uci.edu/dataset/45/heart+disease',
      license: 'CC BY 4.0',
      samples_total: 303,
    }),
    dependencies: Object.freeze({
      python: '3.13.18',
      numpy: '2.1.3',
      pandas: '2.3.3',
      scipy: '1.16.3',
      scikit_learn: '1.6.1',
      joblib: '1.6.0',
    }),
    random_seed: 42,
    limitations: Object.freeze([
      'Classifies existing cross-sectional angiographic CAD status (num > 0) rather than future cardiovascular disease onset.',
      'Trained on n=303 retrospective referral patients from Cleveland Clinic Foundation (1988).',
      'Requires specialist cardiology features (fluoroscopy vessels ca, thallium stress thal).',
      'Internal holdout split only (n=61); NOT externally or clinically validated for diagnosis or treatment.',
    ]),
    target: Object.freeze({
      name: 'target',
      definition:
        'Cross-sectional angiographic presence of coronary disease (UCI num > 0 vs num == 0) at catheterization; NOT future onset prediction.',
    }),
    features: Object.freeze([
      Object.freeze({
        name: 'age',
        label: 'Age',
        kind: 'number',
        integerOnly: false,
        unit: 'years',
        min: 18,
        max: 110,
        step: '1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 54',
        helperText: 'Patient age in years (18–110).',
      }),
      Object.freeze({
        name: 'sex',
        label: 'Biological Sex',
        kind: 'category',
        unit: 'UCI code',
        nullable: false,
        options: Object.freeze([
          Object.freeze({ value: 0, label: '0 — Female' }),
          Object.freeze({ value: 1, label: '1 — Male' }),
        ]),
        helperText: 'Canonical UCI encoding: 0 = female, 1 = male.',
      }),
      Object.freeze({
        name: 'cp',
        label: 'Chest Pain Type (Canonical UCI)',
        kind: 'category',
        unit: 'UCI code (1–4)',
        nullable: false,
        options: Object.freeze([
          Object.freeze({ value: 1, label: '1 — Typical angina' }),
          Object.freeze({ value: 2, label: '2 — Atypical angina' }),
          Object.freeze({ value: 3, label: '3 — Non-anginal pain' }),
          Object.freeze({ value: 4, label: '4 — Asymptomatic' }),
        ]),
        helperText: 'Canonical UCI codes 1–4 only (0 from re-indexed mirrors is rejected).',
      }),
      Object.freeze({
        name: 'trestbps',
        label: 'Resting Blood Pressure on Admission',
        kind: 'number',
        integerOnly: false,
        unit: 'mmHg',
        min: 60,
        max: 260,
        step: '1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 130',
        helperText: 'Admission resting blood pressure in mmHg (60–260).',
      }),
      Object.freeze({
        name: 'chol',
        label: 'Serum Cholesterol',
        kind: 'number',
        integerOnly: false,
        unit: 'mg/dL',
        min: 80,
        max: 700,
        step: '1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 240',
        helperText: 'Total serum cholesterol in mg/dL (80–700).',
      }),
      Object.freeze({
        name: 'fbs',
        label: 'Fasting Blood Sugar > 120 mg/dL',
        kind: 'category',
        unit: 'UCI flag',
        nullable: false,
        options: Object.freeze([
          Object.freeze({ value: 0, label: '0 — False (≤ 120 mg/dL)' }),
          Object.freeze({ value: 1, label: '1 — True (> 120 mg/dL)' }),
        ]),
        helperText: 'Binary fasting blood sugar threshold indicator.',
      }),
      Object.freeze({
        name: 'restecg',
        label: 'Resting Electrocardiographic Results',
        kind: 'category',
        unit: 'UCI code (0–2)',
        nullable: false,
        options: Object.freeze([
          Object.freeze({ value: 0, label: '0 — Normal' }),
          Object.freeze({ value: 1, label: '1 — ST-T wave abnormality' }),
          Object.freeze({ value: 2, label: '2 — Probable or definite LV hypertrophy' }),
        ]),
        helperText: 'Resting ECG classification code (0, 1, or 2).',
      }),
      Object.freeze({
        name: 'thalach',
        label: 'Maximum Heart Rate Achieved',
        kind: 'number',
        integerOnly: false,
        unit: 'bpm',
        min: 50,
        max: 240,
        step: '1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 152',
        helperText: 'Peak exercise heart rate achieved in bpm (50–240).',
      }),
      Object.freeze({
        name: 'exang',
        label: 'Exercise-Induced Angina',
        kind: 'category',
        unit: 'UCI flag',
        nullable: false,
        options: Object.freeze([
          Object.freeze({ value: 0, label: '0 — No' }),
          Object.freeze({ value: 1, label: '1 — Yes' }),
        ]),
        helperText: 'Angina induced during exercise testing.',
      }),
      Object.freeze({
        name: 'oldpeak',
        label: 'ST Depression Induced by Exercise (Oldpeak)',
        kind: 'number',
        integerOnly: false,
        unit: 'ST depression',
        min: 0.0,
        max: 10.0,
        step: '0.1',
        nullable: false,
        allowZero: true,
        placeholder: 'e.g. 0.0 or 1.4',
        helperText: 'Exercise ST depression relative to rest (0.0–10.0; 0.0 is valid).',
      }),
      Object.freeze({
        name: 'slope',
        label: 'Peak Exercise ST Segment Slope (Canonical UCI)',
        kind: 'category',
        unit: 'UCI code (1–3)',
        nullable: false,
        options: Object.freeze([
          Object.freeze({ value: 1, label: '1 — Upsloping' }),
          Object.freeze({ value: 2, label: '2 — Flat' }),
          Object.freeze({ value: 3, label: '3 — Downsloping' }),
        ]),
        helperText: 'Canonical UCI codes 1–3 only (0 from re-indexed mirrors is rejected).',
      }),
      Object.freeze({
        name: 'ca',
        label: 'Major Vessels Colored by Fluoroscopy',
        kind: 'number',
        integerOnly: true,
        unit: 'vessels (0–3)',
        min: 0,
        max: 3,
        step: '1',
        nullable: true,
        allowZero: true,
        placeholder: 'Optional (0, 1, 2, or 3; leave blank if unavailable)',
        helperText: 'Optional integer 0–3. Leave blank if unavailable (pipeline imputes most_frequent).',
      }),
      Object.freeze({
        name: 'thal',
        label: 'Thallium Stress Test Result (Canonical UCI)',
        kind: 'category',
        unit: 'UCI code (3, 6, 7)',
        nullable: true,
        options: Object.freeze([
          Object.freeze({ value: 3, label: '3 — Normal' }),
          Object.freeze({ value: 6, label: '6 — Fixed defect' }),
          Object.freeze({ value: 7, label: '7 — Reversible defect' }),
        ]),
        helperText: 'Optional canonical UCI code (3, 6, or 7; codes 0–2 rejected). Leave blank if unavailable.',
      }),
    ]),
    evaluation: Object.freeze({
      evaluation_scope: 'internal_holdout_split_only',
      clinically_validated: false,
      random_seed: 42,
      calibration_mode: 'uncalibrated',
      calibration_cv_brier: Object.freeze({
        uncalibrated_cv_brier: 0.1203,
        sigmoid_cv_brier: 0.1243,
        isotonic_cv_brier: 0.1251,
      }),
      held_out_test_metrics: Object.freeze({
        threshold: 0.5,
        test_sample_count: 61,
        test_positive_count: 28,
        test_negative_count: 33,
        accuracy: 0.8852,
        precision: 0.8387,
        recall: 0.9286,
        specificity: 0.8485,
        f1_score: 0.8814,
        auc_roc: 0.9675,
        pr_auc: 0.9654,
        brier_score: 0.0794,
        ece_10_bin: 0.0803,
        confusion_matrix: Object.freeze({ tn: 28, fp: 5, fn: 2, tp: 26 }),
        calibration_bins_5: Object.freeze([
          Object.freeze({ bin_lower: 0.0, bin_upper: 0.2, count: 21, mean_predicted_probability: 0.0637, observed_positive_rate: 0.0 }),
          Object.freeze({ bin_lower: 0.2, bin_upper: 0.4, count: 7, mean_predicted_probability: 0.2962, observed_positive_rate: 0.1429 }),
          Object.freeze({ bin_lower: 0.4, bin_upper: 0.6, count: 4, mean_predicted_probability: 0.4883, observed_positive_rate: 0.5 }),
          Object.freeze({ bin_lower: 0.6, bin_upper: 0.8, count: 7, mean_predicted_probability: 0.7004, observed_positive_rate: 0.5714 }),
          Object.freeze({ bin_lower: 0.8, bin_upper: 1.0, count: 22, mean_predicted_probability: 0.9328, observed_positive_rate: 0.9545 }),
        ]),
      }),
      cross_validation_training_split: Object.freeze([
        Object.freeze({ model: 'LogisticRegression', cv_roc_auc_mean: 0.9039, cv_roc_auc_std: 0.0138, cv_f1_mean: 0.8245, cv_brier_mean: 0.1203 }),
        Object.freeze({ model: 'RandomForest', cv_roc_auc_mean: 0.9027, cv_roc_auc_std: 0.0264, cv_f1_mean: 0.8019, cv_brier_mean: 0.1323 }),
        Object.freeze({ model: 'GradientBoosting', cv_roc_auc_mean: 0.8823, cv_roc_auc_std: 0.0318, cv_f1_mean: 0.8076, cv_brier_mean: 0.1411 }),
        Object.freeze({ model: 'SVC_RBF', cv_roc_auc_mean: 0.8942, cv_roc_auc_std: 0.0192, cv_f1_mean: 0.8065, cv_brier_mean: 0.1281 }),
      ]),
    }),
  }),

  diabetes: Object.freeze({
    model_slug: 'diabetes',
    name: 'Diabetes Risk Classifier (NIDDK Pima 7-Feature Restricted Cohort)',
    shortTitle: 'Diabetes (NIDDK Pima)',
    version: '1.0.0',
    algorithm: 'LogisticRegression (sigmoid)',
    lastTrained: '2026-12-09T11:41:39.343615+00:00',
    validation_status: 'internal_holdout_only_not_clinically_validated',
    intended_use:
      'Informational screening prototype aligned with MediNexus PatientReport (diastolic BP required; restricted cohort).',
    not_intended_for: Object.freeze([
      'Autonomous clinical diagnosis',
      'Treatment prescription or medication dosing',
      'Replacing clinician review or physical examination',
    ]),
    targetSummary:
      'Binary diabetes dataset class in the restricted 1988 NIDDK Pima female source cohort (age >= 21, n=768); no verified prediction horizon. Exhibits 50.0% held-out recall (half of positives missed) and has zero validated generalizability outside that cohort — do not claim general future disease onset prediction or clinical reassurance.',
    outputLabel: 'Restricted-Cohort Diabetes Research Score (50% Held-Out Recall)',
    blood_pressure_contract_warning:
      'Requires DIASTOLIC blood pressure (mmHg). Never reuse historical PatientReport.blood_pressure values that may represent systolic readings.',
    population_restriction:
      'Females of Pima Indian heritage aged >= 21 years only; no general-population validity claimed.',
    pipeline_filename: 'diabetes_pipeline.joblib',
    pipeline_sha256: 'bc9e1eb2d486d9033eff302b700f814f842798fc3e69efc022c30d6033b5ff4f',
    feature_schema_sha256: '99972eb9ecd1c979f5147f23f02981c4d27b550a88c691482ecbc9f128024982',
    evaluation_sha256: 'b1b9aedb181e1fb3800ef8a2f8b3d5742eddae4ed10dcf53b086174e26713f57',
    dataset_provenance: Object.freeze({
      name: 'Pima Indians Diabetes (NIDDK Smith et al. 1988; fetched via OpenML 37 / Kaggle mirror)',
      url: 'https://www.openml.org/d/37',
      license_note:
        'Original NIDDK redistribution terms unverified on mirrors; acquired at runtime and not rebundled.',
      samples_total: 768,
    }),
    dependencies: Object.freeze({
      python: '3.13.18',
      numpy: '2.1.3',
      pandas: '2.3.3',
      scipy: '1.16.3',
      scikit_learn: '1.6.1',
      joblib: '1.6.0',
    }),
    random_seed: 42,
    limitations: Object.freeze([
      'Restricted population: all 768 cases are females of Pima Indian heritage aged >= 21 years; no general-population validity.',
      'blood_pressure MUST be diastolic mmHg (do not silently pass systolic values from context_builder.py).',
      'Omits Pregnancies column to align with MediNexus PatientReport schema.',
      'Substantial missingness in insulin and skin_thickness; internal holdout split only, NOT clinically validated.',
      'Held-out recall is 50.0% (27/54 positives detected, 27 missed); negative scores do not provide clinical reassurance.',
      'No external clinical validation; limited generalizability. No ethnicity is collected or inferred.',
      'No verified multi-year onset horizon is established by original source documentation.',
    ]),
    target: Object.freeze({
      name: 'target',
      definition:
        'Binary diabetes dataset class in the restricted NIDDK Pima source cohort; no verified prediction horizon.',
    }),
    features: Object.freeze([
      Object.freeze({
        name: 'glucose',
        label: '2-Hour Plasma Glucose (OGTT)',
        kind: 'number',
        integerOnly: false,
        unit: 'mg/dL (2h OGTT)',
        min: 20,
        max: 600,
        step: '0.1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 124',
        helperText: '2-hour oral glucose tolerance test plasma glucose in mg/dL (20–600; 0 rejected).',
      }),
      Object.freeze({
        name: 'blood_pressure',
        label: 'Diastolic Blood Pressure (mmHg — Diastolic Only)',
        kind: 'number',
        integerOnly: false,
        unit: 'mmHg (DIASTOLIC ONLY; NOT systolic)',
        min: 20,
        max: 180,
        step: '1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 72 (diastolic only)',
        helperText:
          'Strictly DIASTOLIC blood pressure in mmHg (20–180). Do NOT enter systolic or 120/80 values, and do NOT reuse ambiguous historical PatientReport blood_pressure values.',
      }),
      Object.freeze({
        name: 'skin_thickness',
        label: 'Triceps Skin Fold Thickness',
        kind: 'number',
        integerOnly: false,
        unit: 'mm',
        min: 1,
        max: 120,
        step: '0.1',
        nullable: true,
        allowZero: false,
        placeholder: 'Optional (1–120 mm; leave blank if unmeasured)',
        helperText: 'Optional (1–120 mm). Leave blank if unmeasured (0 is rejected as an invalid measurement).',
      }),
      Object.freeze({
        name: 'insulin',
        label: '2-Hour Serum Insulin',
        kind: 'number',
        integerOnly: false,
        unit: 'uU/mL',
        min: 1,
        max: 1200,
        step: '0.1',
        nullable: true,
        allowZero: false,
        placeholder: 'Optional (1–1200 uU/mL; leave blank if unmeasured)',
        helperText: 'Optional (1–1200 uU/mL). Leave blank if unmeasured (0 is rejected as an invalid measurement).',
      }),
      Object.freeze({
        name: 'bmi',
        label: 'Body Mass Index (BMI)',
        kind: 'number',
        integerOnly: false,
        unit: 'kg/m2',
        min: 10,
        max: 80,
        step: '0.1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 29.4',
        helperText: 'Body Mass Index in kg/m2 (10–80; 0 rejected).',
      }),
      Object.freeze({
        name: 'diabetes_pedigree_function',
        label: 'Diabetes Pedigree Function',
        kind: 'number',
        integerOnly: false,
        unit: 'score',
        min: 0.0,
        max: 5.0,
        step: '0.001',
        nullable: false,
        allowZero: true,
        placeholder: 'e.g. 0.472',
        helperText: 'Research genetic pedigree score (0.0–5.0; 0.0 is valid).',
      }),
      Object.freeze({
        name: 'age',
        label: 'Age (Cohort Minimum 21 Years)',
        kind: 'number',
        integerOnly: false,
        unit: 'years',
        min: 21,
        max: 110,
        step: '1',
        nullable: false,
        allowZero: false,
        placeholder: 'e.g. 33',
        helperText: 'Age in years (21–110; original Pima cohort excludes ages < 21).',
      }),
    ]),
    evaluation: Object.freeze({
      evaluation_scope: 'internal_holdout_split_only',
      clinically_validated: false,
      random_seed: 42,
      calibration_mode: 'sigmoid',
      calibration_cv_brier: Object.freeze({
        uncalibrated_cv_brier: 0.164,
        sigmoid_cv_brier: 0.1547,
      }),
      cv_7_vs_8_feature_lr_roc_auc: Object.freeze({
        '7_features': 0.8346,
        '8_features': 0.8385,
      }),
      held_out_test_metrics: Object.freeze({
        threshold: 0.5,
        test_sample_count: 154,
        test_positive_count: 54,
        test_negative_count: 100,
        accuracy: 0.7143,
        precision: 0.6136,
        recall: 0.5,
        specificity: 0.83,
        f1_score: 0.551,
        auc_roc: 0.7998,
        pr_auc: 0.6648,
        brier_score: 0.1743,
        ece_10_bin: 0.1248,
        confusion_matrix: Object.freeze({ tn: 83, fp: 17, fn: 27, tp: 27 }),
        calibration_bins_5: Object.freeze([
          Object.freeze({ bin_lower: 0.0, bin_upper: 0.2, count: 62, mean_predicted_probability: 0.1092, observed_positive_rate: 0.0806 }),
          Object.freeze({ bin_lower: 0.2, bin_upper: 0.4, count: 34, mean_predicted_probability: 0.2906, observed_positive_rate: 0.3824 }),
          Object.freeze({ bin_lower: 0.4, bin_upper: 0.6, count: 25, mean_predicted_probability: 0.4919, observed_positive_rate: 0.48 }),
          Object.freeze({ bin_lower: 0.6, bin_upper: 0.8, count: 18, mean_predicted_probability: 0.6983, observed_positive_rate: 0.7222 }),
          Object.freeze({ bin_lower: 0.8, bin_upper: 1.0, count: 15, mean_predicted_probability: 0.8701, observed_positive_rate: 0.7333 }),
        ]),
      }),
      cross_validation_training_split: Object.freeze([
        Object.freeze({ model: 'LogisticRegression', cv_roc_auc_mean: 0.84, cv_roc_auc_std: 0.0265, cv_f1_mean: 0.6843, cv_brier_mean: 0.164 }),
        Object.freeze({ model: 'RandomForest', cv_roc_auc_mean: 0.8347, cv_roc_auc_std: 0.0213, cv_f1_mean: 0.6228, cv_brier_mean: 0.1586 }),
        Object.freeze({ model: 'GradientBoosting', cv_roc_auc_mean: 0.8318, cv_roc_auc_std: 0.0218, cv_f1_mean: 0.632, cv_brier_mean: 0.1581 }),
        Object.freeze({ model: 'SVC_RBF', cv_roc_auc_mean: 0.835, cv_roc_auc_std: 0.016, cv_f1_mean: 0.6251, cv_brier_mean: 0.1573 }),
      ]),
    }),
  }),
});

export const RESEARCH_MODEL_SLUGS = Object.freeze(['heart', 'diabetes']);
