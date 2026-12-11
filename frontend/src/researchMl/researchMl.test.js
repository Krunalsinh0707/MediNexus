import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  INTEGRATION_PACKAGE_PROVENANCE,
  RESEARCH_ML_BOUNDARY_DEFAULTS,
  VERIFIED_RESEARCH_MODELS,
  resolveResearchMlCapabilities,
} from './verifiedResearchModels.js';
import {
  assessHistoricalBloodPressureReuse,
  createEmptyFormValues,
  validateResearchForm,
} from './researchMlValidation.js';
import {
  APPROVED_RESEARCH_ML_ROLES,
  deriveModelAvailabilityState,
  getVerifiedEvaluationSummary,
  isResearchMlAuthorizedRole,
  mapResearchMlHttpError,
  parseResearchPredictionResponse,
  parseResearchStatusResponse,
} from './researchMlViewModel.js';
import {
  PROPOSED_RESEARCH_ML_API_CONTRACT,
  RESEARCH_ML_API_CONTRACT,
  createResearchMlService,
} from '../services/researchMlService.js';
import { createResearchMlWorkspaceStore } from './researchMlWorkspaceController.js';

const HEART_SHA = '04b37d4efc79c8c5a7727fbdb3f2b6e9e4af27642335271a35410d364982ac21';
const DIABETES_SHA = 'bc9e1eb2d486d9033eff302b700f814f842798fc3e69efc022c30d6033b5ff4f';

function makeValidHeartForm() {
  return {
    age: '63',
    sex: '1',
    cp: '1',
    trestbps: '145',
    chol: '233',
    fbs: '1',
    restecg: '2',
    thalach: '150',
    exang: '0',
    oldpeak: '2.3',
    slope: '3',
    ca: '0',
    thal: '6',
  };
}

function makeValidDiabetesForm() {
  return {
    glucose: '148',
    blood_pressure: '72',
    skin_thickness: '35',
    insulin: '',
    bmi: '33.6',
    diabetes_pedigree_function: '0.627',
    age: '50',
    diastolicConfirmed: true,
  };
}

function makeBackendStatus({
  researchInferenceEnabled = false,
  heart = {
    enabled: false,
    status: 'RESEARCH_INFERENCE_DISABLED',
    reason: 'Research inference disabled',
    artifact_verified: true,
  },
  diabetes = {
    enabled: false,
    status: 'RESEARCH_INFERENCE_DISABLED',
    reason: 'Research inference disabled',
    artifact_verified: true,
  },
} = {}) {
  return {
    backend_implemented: true,
    research_inference_enabled: researchInferenceEnabled,
    research_only: true,
    clinically_validated: false,
    inference_available: Boolean(heart.enabled || diabetes.enabled),
    reason: 'Research inference is gated; inspect per-model status.',
    models: { heart, diabetes },
  };
}

function makeHeartPredictionResponse(overrides = {}) {
  const probability = overrides.probability ?? 0.1746287558789704;
  return {
    model_slug: 'heart',
    model_version: '1.0.0',
    probability,
    predicted_class: probability >= 0.5 ? 1 : 0,
    threshold_used: 0.5,
    imputed_optional_features: [],
    artifact_sha256: HEART_SHA,
    research_only: true,
    clinically_validated: false,
    requires_doctor_review: true,
    target_definition:
      'Cross-sectional angiographic presence of coronary disease (UCI num > 0 vs num == 0) at catheterization; NOT future onset prediction.',
    limitations: [...VERIFIED_RESEARCH_MODELS.heart.limitations],
    disclaimer: RESEARCH_ML_BOUNDARY_DEFAULTS.researchDisclaimer,
    ...overrides,
  };
}

function makeDiabetesPredictionResponse(overrides = {}) {
  const probability = overrides.probability ?? 0.6978439610151341;
  return {
    model_slug: 'diabetes',
    model_version: '1.0.0',
    probability,
    predicted_class: probability >= 0.5 ? 1 : 0,
    threshold_used: 0.5,
    imputed_optional_features: ['insulin'],
    artifact_sha256: DIABETES_SHA,
    research_only: true,
    clinically_validated: false,
    requires_doctor_review: true,
    target_definition:
      'Binary diabetes dataset class in the restricted NIDDK Pima source cohort; no verified prediction horizon.',
    limitations: [...VERIFIED_RESEARCH_MODELS.diabetes.limitations],
    disclaimer: RESEARCH_ML_BOUNDARY_DEFAULTS.researchDisclaimer,
    ...overrides,
  };
}

test('empty research forms invent zero clinical defaults and enforce required inputs', () => {
  const emptyHeart = createEmptyFormValues('heart');
  for (const val of Object.values(emptyHeart)) {
    assert.equal(val, '');
  }
  const heartCheck = validateResearchForm('heart', emptyHeart);
  assert.equal(heartCheck.valid, false);
  assert.equal(Object.keys(heartCheck.errors).length, 11);
  assert.equal(heartCheck.errors.ca, undefined);
  assert.equal(heartCheck.errors.thal, undefined);

  const emptyDiabetes = createEmptyFormValues('diabetes');
  assert.equal(emptyDiabetes.diastolicConfirmed, false);
  const diabetesCheck = validateResearchForm('diabetes', emptyDiabetes);
  assert.equal(diabetesCheck.valid, false);
  assert.equal(Object.keys(diabetesCheck.errors).length, 6);
  assert.equal(diabetesCheck.errors.skin_thickness, undefined);
  assert.equal(diabetesCheck.errors.insulin, undefined);
  assert.ok(diabetesCheck.errors.diastolicConfirmed);
});

test('heart request contract enforces exact 13 UCI fields, categories, and finite bounds', () => {
  const invalid = makeValidHeartForm();
  invalid.cp = '0';
  invalid.slope = '0';
  invalid.thal = '2';
  invalid.age = '17';
  invalid.trestbps = '59';
  invalid.chol = '701';
  invalid.thalach = '241';
  invalid.ca = '1.5';

  const res = validateResearchForm('heart', invalid);
  assert.equal(res.valid, false);
  assert.match(res.errors.cp, /0 is rejected/i);
  assert.match(res.errors.slope, /0 is rejected/i);
  assert.match(res.errors.thal, /0–2 rejected/i);
  assert.ok(res.errors.age);
  assert.ok(res.errors.trestbps);
  assert.ok(res.errors.chol);
  assert.ok(res.errors.thalach);
  assert.ok(res.errors.ca);

  const nonFinite = makeValidHeartForm();
  nonFinite.chol = 'NaN';
  nonFinite.oldpeak = 'Infinity';
  const nonFiniteRes = validateResearchForm('heart', nonFinite);
  assert.equal(nonFiniteRes.valid, false);
  assert.ok(nonFiniteRes.errors.chol);
  assert.ok(nonFiniteRes.errors.oldpeak);

  const valid = validateResearchForm('heart', makeValidHeartForm());
  assert.equal(valid.valid, true);
  assert.deepEqual(Object.keys(valid.payload), [
    'age',
    'sex',
    'cp',
    'trestbps',
    'chol',
    'fbs',
    'restecg',
    'thalach',
    'exang',
    'oldpeak',
    'slope',
    'ca',
    'thal',
  ]);
  assert.deepEqual(valid.payload, {
    age: 63,
    sex: 1,
    cp: 1,
    trestbps: 145,
    chol: 233,
    fbs: 1,
    restecg: 2,
    thalach: 150,
    exang: 0,
    oldpeak: 2.3,
    slope: 3,
    ca: 0,
    thal: 6,
  });
});

test('diabetes request contract enforces explicit diastolic BP, age >= 21, and no five-year claim', () => {
  const bad = makeValidDiabetesForm();
  bad.blood_pressure = '120/80';
  bad.age = '20';
  bad.diastolicConfirmed = false;

  const check = validateResearchForm('diabetes', bad);
  assert.equal(check.valid, false);
  assert.match(check.errors.blood_pressure, /diastolic blood pressure only/i);
  assert.match(check.errors.age, /21/);
  assert.ok(check.errors.diastolicConfirmed);

  const ambiguousReuse = assessHistoricalBloodPressureReuse({ blood_pressure: 120 });
  assert.equal(ambiguousReuse.allowed, false);
  assert.match(ambiguousReuse.reason, /systolic/i);

  const valid = validateResearchForm('diabetes', makeValidDiabetesForm());
  assert.equal(valid.valid, true);
  assert.deepEqual(Object.keys(valid.payload), [
    'glucose',
    'diastolic_blood_pressure_mmhg',
    'blood_pressure_type',
    'skin_thickness',
    'insulin',
    'bmi',
    'diabetes_pedigree_function',
    'age',
  ]);
  assert.deepEqual(valid.payload, {
    glucose: 148,
    diastolic_blood_pressure_mmhg: 72,
    blood_pressure_type: 'diastolic',
    skin_thickness: 35,
    insulin: null,
    bmi: 33.6,
    diabetes_pedigree_function: 0.627,
    age: 50,
  });
  assert.equal(valid.payload.blood_pressure, undefined);
  assert.equal(valid.payload.diastolicConfirmed, undefined);

  assert.equal(
    /5-year|five-year/i.test(VERIFIED_RESEARCH_MODELS.diabetes.target.definition),
    false
  );
  assert.equal(
    /5-year|five-year/i.test(VERIFIED_RESEARCH_MODELS.diabetes.targetSummary),
    false
  );
  assert.match(VERIFIED_RESEARCH_MODELS.diabetes.targetSummary, /no verified prediction horizon/i);
});

test('optional feature handling maps blank to null while preserving zero ca and rejecting zero physiological inputs', () => {
  const heart = makeValidHeartForm();
  heart.ca = '';
  heart.thal = '';
  heart.oldpeak = '0';
  heart.sex = '0';
  heart.fbs = '0';
  heart.restecg = '0';
  heart.exang = '0';
  const heartCheck = validateResearchForm('heart', heart);
  assert.equal(heartCheck.valid, true);
  assert.equal(heartCheck.payload.ca, null);
  assert.equal(heartCheck.payload.thal, null);
  assert.equal(heartCheck.payload.oldpeak, 0);
  assert.deepEqual(heartCheck.imputedCandidates, ['ca', 'thal']);

  const heartZeroCa = makeValidHeartForm();
  heartZeroCa.ca = '0';
  const heartZeroCaCheck = validateResearchForm('heart', heartZeroCa);
  assert.equal(heartZeroCaCheck.valid, true);
  assert.equal(heartZeroCaCheck.payload.ca, 0);

  const diabetesBlankOptional = makeValidDiabetesForm();
  diabetesBlankOptional.skin_thickness = '';
  diabetesBlankOptional.insulin = '';
  diabetesBlankOptional.diabetes_pedigree_function = '0';
  const diabetesBlankCheck = validateResearchForm('diabetes', diabetesBlankOptional);
  assert.equal(diabetesBlankCheck.valid, true);
  assert.equal(diabetesBlankCheck.payload.skin_thickness, null);
  assert.equal(diabetesBlankCheck.payload.insulin, null);
  assert.equal(diabetesBlankCheck.payload.diabetes_pedigree_function, 0);
  assert.deepEqual(diabetesBlankCheck.imputedCandidates, ['skin_thickness', 'insulin']);

  const diabetesZeros = makeValidDiabetesForm();
  diabetesZeros.glucose = '0';
  diabetesZeros.blood_pressure = '0';
  diabetesZeros.bmi = '0';
  diabetesZeros.skin_thickness = '0';
  diabetesZeros.insulin = '0';
  const diabetesZeroCheck = validateResearchForm('diabetes', diabetesZeros);
  assert.equal(diabetesZeroCheck.valid, false);
  assert.ok(diabetesZeroCheck.errors.glucose);
  assert.ok(diabetesZeroCheck.errors.blood_pressure);
  assert.ok(diabetesZeroCheck.errors.bmi);
  assert.ok(diabetesZeroCheck.errors.skin_thickness);
  assert.ok(diabetesZeroCheck.errors.insulin);
});

test('verified metadata and genuine evaluation summaries match source artifacts without invented values', () => {
  assert.equal(
    INTEGRATION_PACKAGE_PROVENANCE.packageSha256,
    '898c70afed1d9fb62a274adc6730a780e47040e413a51e68ebf8117ab5c33f3f'
  );
  assert.equal(VERIFIED_RESEARCH_MODELS.heart.pipeline_sha256, HEART_SHA);
  assert.equal(VERIFIED_RESEARCH_MODELS.diabetes.pipeline_sha256, DIABETES_SHA);

  const heartEval = getVerifiedEvaluationSummary('heart');
  assert.equal(heartEval.testSampleCount, 61);
  assert.equal(heartEval.accuracy, 0.8852);
  assert.equal(heartEval.aucRoc, 0.9675);
  assert.deepEqual(heartEval.confusionMatrix, { tn: 28, fp: 5, fn: 2, tp: 26 });

  const diabetesEval = getVerifiedEvaluationSummary('diabetes');
  assert.equal(diabetesEval.testSampleCount, 154);
  assert.equal(diabetesEval.accuracy, 0.7143);
  assert.equal(diabetesEval.recall, 0.5);
  assert.equal(diabetesEval.aucRoc, 0.7998);
  assert.deepEqual(diabetesEval.confusionMatrix, { tn: 83, fp: 17, fn: 27, tp: 27 });
});

test('authorization restricts access strictly to doctor, emergency_doctor, admin, and hospital_admin', () => {
  assert.deepEqual(APPROVED_RESEARCH_ML_ROLES, ['doctor', 'emergency_doctor', 'admin', 'hospital_admin']);
  assert.deepEqual(RESEARCH_ML_API_CONTRACT.allowedRoles, APPROVED_RESEARCH_ML_ROLES);
  assert.equal(PROPOSED_RESEARCH_ML_API_CONTRACT, RESEARCH_ML_API_CONTRACT);

  for (const allowed of ['doctor', 'emergency_doctor', 'admin', 'hospital_admin']) {
    assert.equal(isResearchMlAuthorizedRole(allowed), true, `Expected ${allowed} to be authorized`);
  }
  for (const denied of ['patient', 'user', 'department_admin', 'research', 'nurse', 'pharmacist', '', null]) {
    assert.equal(isResearchMlAuthorizedRole(denied), false, `Expected ${String(denied)} to be denied`);
  }
});

test('disabled-by-default capability guard sends zero requests and blocks prediction', async () => {
  const defaultCaps = resolveResearchMlCapabilities();
  assert.equal(defaultCaps.statusEndpointImplemented, false);
  assert.equal(defaultCaps.backendInferenceImplemented, false);

  let networkCalls = 0;
  const strictFailHttp = {
    get: async () => {
      networkCalls += 1;
      throw new Error('Unexpected GET');
    },
    post: async () => {
      networkCalls += 1;
      throw new Error('Unexpected POST');
    },
  };

  const service = createResearchMlService(strictFailHttp);
  const status = await service.getStatus({ userRole: 'doctor' });
  assert.equal(status.authorized, true);
  assert.equal(status.integrationEnabled, false);
  assert.equal(status.inferenceAvailable, false);
  assert.equal(status.statusCode, 'CLIENT_INTEGRATION_DISABLED');
  assert.equal(networkCalls, 0);

  const avail = deriveModelAvailabilityState({
    userRole: 'doctor',
    modelSlug: 'heart',
    runtimeStatus: status,
  });
  assert.equal(avail.canRunInference, false);
  assert.equal(avail.badgeLabel, 'Inference Disabled by Default');

  await assert.rejects(
    () => service.runPrediction('heart', makeValidHeartForm(), { userRole: 'doctor' }),
    (err) => err?.code === 'RESEARCH_INFERENCE_DISABLED' && err?.status === 503
  );
  assert.equal(networkCalls, 0);

  await assert.rejects(
    () => service.runPrediction('heart', makeValidHeartForm(), { userRole: 'department_admin' }),
    (err) => err?.code === 'ROLE_UNAUTHORIZED' && err?.status === 403
  );
  await assert.rejects(
    () => service.runPrediction('heart', makeValidHeartForm(), { userRole: 'patient' }),
    (err) => err?.code === 'ROLE_UNAUTHORIZED' && err?.status === 403
  );
  assert.equal(RESEARCH_ML_API_CONTRACT.patientAutoSaveAllowed, false);
});

test('backend status handling covers enabled, disabled, and missing/unavailable artifacts without sending POST', async () => {
  let postCalls = 0;
  const disabledService = createResearchMlService(
    {
      get: async () => ({ data: makeBackendStatus({ researchInferenceEnabled: false }) }),
      post: async () => {
        postCalls += 1;
        throw new Error('Should not POST when backend disabled');
      },
    },
    { statusEndpointImplemented: true, backendInferenceImplemented: true }
  );

  const disabledStatus = await disabledService.getStatus({ userRole: 'admin' });
  assert.equal(disabledStatus.source, 'backend_status_api');
  assert.equal(disabledStatus.researchInferenceEnabled, false);
  assert.equal(disabledStatus.inferenceAvailable, false);
  assert.equal(disabledStatus.models.heart.artifact_verified, true);

  // Presence of artifact_verified=true metadata must NOT enable inference
  const disabledAvail = deriveModelAvailabilityState({
    userRole: 'admin',
    modelSlug: 'heart',
    runtimeStatus: disabledStatus,
  });
  assert.equal(disabledAvail.canRunInference, false);
  assert.equal(disabledAvail.statusCode, 'RESEARCH_INFERENCE_DISABLED');
  assert.equal(disabledAvail.artifactVerified, true);
  assert.match(disabledAvail.statusMessage, /does not enable inference/i);

  await assert.rejects(
    () =>
      disabledService.runPrediction('heart', makeValidHeartForm(), {
        userRole: 'admin',
        runtimeStatus: disabledStatus,
      }),
    (err) => err?.code === 'RESEARCH_INFERENCE_DISABLED' && err?.status === 503
  );
  assert.equal(postCalls, 0);

  // Missing / unavailable artifacts even when flag is enabled
  const partialArtifactService = createResearchMlService(
    {
      get: async () => ({
        data: makeBackendStatus({
          researchInferenceEnabled: true,
          heart: {
            enabled: true,
            status: 'READY',
            reason: 'Ready for research inference only.',
            artifact_verified: true,
          },
          diabetes: {
            enabled: false,
            status: 'ARTIFACT_UNAVAILABLE',
            reason: 'Artifact unavailable',
            artifact_verified: false,
          },
        }),
      }),
      post: async () => {
        postCalls += 1;
        return { data: makeHeartPredictionResponse() };
      },
    },
    { statusEndpointImplemented: true, backendInferenceImplemented: true }
  );

  const partialStatus = await partialArtifactService.getStatus({ userRole: 'doctor' });
  assert.equal(partialStatus.inferenceAvailable, true);
  assert.equal(
    deriveModelAvailabilityState({ userRole: 'doctor', modelSlug: 'heart', runtimeStatus: partialStatus })
      .canRunInference,
    true
  );
  const diabetesUnavailable = deriveModelAvailabilityState({
    userRole: 'doctor',
    modelSlug: 'diabetes',
    runtimeStatus: partialStatus,
  });
  assert.equal(diabetesUnavailable.canRunInference, false);
  assert.equal(diabetesUnavailable.statusCode, 'ARTIFACT_UNAVAILABLE');

  await assert.rejects(
    () =>
      partialArtifactService.runPrediction('diabetes', makeValidDiabetesForm(), {
        userRole: 'doctor',
        runtimeStatus: partialStatus,
      }),
    (err) => err?.code === 'RESEARCH_INFERENCE_DISABLED' && err?.status === 503
  );
  assert.equal(postCalls, 0);
});

test('prediction and status parsers reject malformed responses and preserve valid zero probability', () => {
  // Status malformed checks
  assert.equal(parseResearchStatusResponse(null).ok, false);
  assert.equal(
    parseResearchStatusResponse({
      ...makeBackendStatus(),
      backend_implemented: false,
    }).ok,
    false
  );
  assert.equal(
    parseResearchStatusResponse({
      ...makeBackendStatus({
        researchInferenceEnabled: false,
        heart: { enabled: true, status: 'READY', reason: 'Ready', artifact_verified: true },
      }),
    }).ok,
    false
  );

  // Prediction malformed checks
  assert.equal(parseResearchPredictionResponse(null, 'heart').ok, false);
  assert.equal(parseResearchPredictionResponse(makeHeartPredictionResponse({ research_only: false }), 'heart').ok, false);
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ clinically_validated: true }), 'heart').ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ requires_doctor_review: false }), 'heart').ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ probability: 1.4, predicted_class: 1 }), 'heart').ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ probability: '0.5', predicted_class: 1 }), 'heart').ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ probability: 0.2, predicted_class: 1 }), 'heart').ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ artifact_sha256: 'bad-sha' }), 'heart').ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ model_slug: 'diabetes' }), 'heart').ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(makeHeartPredictionResponse({ imputed_optional_features: ['unknown_col'] }), 'heart')
      .ok,
    false
  );

  // Valid zero probability preserved
  const validZero = parseResearchPredictionResponse(
    makeHeartPredictionResponse({
      probability: 0,
      predicted_class: 0,
      imputed_optional_features: ['ca'],
    }),
    'heart'
  );
  assert.equal(validZero.ok, true);
  assert.equal(validZero.result.probability, 0);
  assert.equal(validZero.result.probabilityPercent, 0);
  assert.deepEqual(validZero.result.imputed_optional_features, ['ca']);
  assert.equal(validZero.result.saved_to_patient_record, false);
});

test('error mapper covers 401/403/404/413/422/503 worker timeouts and valid synthetic inference flows', async () => {
  assert.match(mapResearchMlHttpError({ response: { status: 401 } }), /session/i);
  assert.match(mapResearchMlHttpError({ response: { status: 403 } }), /denied/i);
  assert.match(mapResearchMlHttpError({ response: { status: 404 } }), /not found/i);
  assert.match(mapResearchMlHttpError({ response: { status: 413 } }), /4096-byte/i);
  assert.match(
    mapResearchMlHttpError({
      response: { status: 422, data: { detail: [{ loc: ['body', 'cp'], msg: 'Invalid category' }] } },
    }),
    /cp: Invalid category/i
  );
  assert.match(
    mapResearchMlHttpError({ response: { status: 503, data: { detail: { code: 'WORKER_TIMEOUT' } } } }),
    /timed out/i
  );
  assert.match(
    mapResearchMlHttpError({ response: { status: 503, data: { detail: { code: 'WORKER_BUSY' } } } }),
    /busy/i
  );
  assert.match(
    mapResearchMlHttpError({ response: { status: 503, data: { detail: { code: 'WORKER_UNAVAILABLE' } } } }),
    /worker is unavailable/i
  );
  assert.match(mapResearchMlHttpError({ code: 'ECONNABORTED', message: 'timeout of 25000ms exceeded' }), /timed out/i);

  const calls = [];
  const enabledService = createResearchMlService(
    {
      get: async (url) => {
        calls.push({ method: 'GET', url });
        return {
          data: makeBackendStatus({
            researchInferenceEnabled: true,
            heart: { enabled: true, status: 'READY', reason: 'Ready for research inference only.', artifact_verified: true },
            diabetes: { enabled: true, status: 'READY', reason: 'Ready for research inference only.', artifact_verified: true },
          }),
        };
      },
      post: async (url, body) => {
        calls.push({ method: 'POST', url, body });
        if (url === '/ml/research/heart') {
          return { data: makeHeartPredictionResponse() };
        }
        return { data: makeDiabetesPredictionResponse() };
      },
    },
    { statusEndpointImplemented: true, backendInferenceImplemented: true }
  );

  const status = await enabledService.getStatus({ userRole: 'emergency_doctor' });
  assert.equal(status.inferenceAvailable, true);
  assert.equal(status.models.heart.enabled, true);
  assert.equal(status.models.diabetes.enabled, true);

  const heartPred = await enabledService.runPrediction('heart', makeValidHeartForm(), {
    userRole: 'emergency_doctor',
    runtimeStatus: status,
  });
  assert.equal(heartPred.probability, 0.1746287558789704);
  assert.equal(heartPred.predicted_class, 0);
  assert.equal(heartPred.saved_to_patient_record, false);

  const diabetesPred = await enabledService.runPrediction('diabetes', makeValidDiabetesForm(), {
    userRole: 'emergency_doctor',
    runtimeStatus: status,
  });
  assert.equal(diabetesPred.probability, 0.6978439610151341);
  assert.equal(diabetesPred.predicted_class, 1);
  assert.deepEqual(diabetesPred.imputed_optional_features, ['insulin']);
  assert.equal(calls.length, 3);
});

test('workspace store blocks duplicate submissions and discards stale responses on account/model switch', async () => {
  let resolveFirstPost;
  let postCount = 0;
  let resolveStatus;
  let statusCount = 0;

  const deferredService = createResearchMlService(
    {
      get: () => {
        statusCount += 1;
        const idx = statusCount;
        return new Promise((resolve) => {
          resolveStatus = (data) => resolve({ data, idx });
        });
      },
      post: () => {
        postCount += 1;
        return new Promise((resolve) => {
          resolveFirstPost = resolve;
        });
      },
    },
    { statusEndpointImplemented: true, backendInferenceImplemented: true }
  );

  const store = createResearchMlWorkspaceStore(deferredService);
  store.syncActor({ userId: 101, userRole: 'doctor' });

  const statusPromise = store.refreshStatus();
  resolveStatus(
    makeBackendStatus({
      researchInferenceEnabled: true,
      heart: { enabled: true, status: 'READY', reason: 'Ready', artifact_verified: true },
      diabetes: { enabled: true, status: 'READY', reason: 'Ready', artifact_verified: true },
    })
  );
  await statusPromise;

  for (const [k, v] of Object.entries(makeValidHeartForm())) {
    store.updateField(k, v);
  }

  // Trigger two rapid simultaneous submissions -> only 1 POST allowed
  const firstSubmit = store.submitPrediction();
  const secondSubmit = store.submitPrediction();
  assert.equal(postCount, 1);
  assert.equal(store.getSnapshot().submitting, true);

  // Switch account before first submission resolves -> state cleared and stale response ignored
  store.syncActor({ userId: 202, userRole: 'admin' });
  assert.equal(store.getSnapshot().submitting, false);
  assert.equal(store.getSnapshot().predictionResult, null);
  assert.equal(store.getSnapshot().formStateByModel.heart.age, '');

  resolveFirstPost({ data: makeHeartPredictionResponse() });
  await Promise.all([firstSubmit, secondSubmit]);
  assert.equal(store.getSnapshot().predictionResult, null);
  assert.equal(store.getSnapshot().userRole, 'admin');

  // Stale status check from previous account is also ignored
  const adminStatusPromise = store.refreshStatus();
  store.syncActor({ userId: 303, userRole: 'patient' });
  resolveStatus(
    makeBackendStatus({
      researchInferenceEnabled: true,
      heart: { enabled: true, status: 'READY', reason: 'Ready', artifact_verified: true },
      diabetes: { enabled: true, status: 'READY', reason: 'Ready', artifact_verified: true },
    })
  );
  await adminStatusPromise;
  assert.equal(store.getSnapshot().runtimeStatus, null);
  assert.equal(store.getSnapshot().userRole, 'patient');
});

test('workspace source enforces role gates, safety disclosures, and excludes patient/department_admin exposure', () => {
  const workspaceSrc = readFileSync(new URL('../pages/research/ResearchMlWorkspace.jsx', import.meta.url), 'utf8');
  const formSrc = readFileSync(new URL('../components/researchMl/ResearchModelForm.jsx', import.meta.url), 'utf8');
  const predictionSrc = readFileSync(
    new URL('../components/researchMl/ResearchPredictionPanel.jsx', import.meta.url),
    'utf8'
  );
  const evalSrc = readFileSync(new URL('../components/researchMl/ResearchEvaluationPanel.jsx', import.meta.url), 'utf8');
  const sidebarSrc = readFileSync(new URL('../components/Sidebar.jsx', import.meta.url), 'utf8');
  const appSrc = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  const adminSrc = readFileSync(new URL('../pages/AdminPage.jsx', import.meta.url), 'utf8');

  assert.equal(/Math\.random/.test(workspaceSrc + formSrc + predictionSrc), false);
  assert.match(formSrc, /disabled=\{isDisabledForInference\}/);
  assert.match(formSrc, /NOT future heart attack probability/i);
  assert.match(formSrc, /50\.0% held-out recall/i);
  assert.match(formSrc, /DIASTOLIC/i);
  assert.equal(/5-year|five-year/i.test(formSrc + predictionSrc + workspaceSrc), false);
  assert.match(evalSrc, /Evaluation Metrics vs\. Individual Output Probability/i);
  assert.match(predictionSrc, /Not Saved to Patient Chart/i);

  // Patient portal must never expose research ML routes
  const patientSidebarSection = sidebarSrc.split('Patient Portal Navigation')[1] || '';
  assert.equal(/research-ml/i.test(patientSidebarSection), false);
  assert.match(appSrc, /path="\/doctor\/research-ml" element=\{<DoctorProtectedRoute>/);
  assert.match(appSrc, /path="\/research-ml" element=\{<ResearchWorkspaceRedirectRoute \/>\}/);
  assert.match(appSrc, /role === 'department_admin'[\s\S]*?<Navigate to="\/admin" replace \/>/);
  assert.match(adminSrc, /canAccessResearchMl[\s\S]*?\/admin\/research-ml/);
  assert.match(adminSrc, /path="\/research-ml" element=\{canAccessResearchMl \? <ResearchMlWorkspace \/> : <Navigate to="\/admin" replace \/>\}/);
});
