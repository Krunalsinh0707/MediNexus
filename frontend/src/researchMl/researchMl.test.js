import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  INTEGRATION_PACKAGE_PROVENANCE,
  VERIFIED_RESEARCH_MODELS,
} from './verifiedResearchModels.js';
import {
  assessHistoricalBloodPressureReuse,
  createEmptyFormValues,
  validateResearchForm,
} from './researchMlValidation.js';
import {
  deriveModelAvailabilityState,
  getVerifiedEvaluationSummary,
  isResearchMlAuthorizedRole,
  mapResearchMlHttpError,
  parseResearchPredictionResponse,
} from './researchMlViewModel.js';
import {
  PROPOSED_RESEARCH_ML_API_CONTRACT,
  createResearchMlService,
} from '../services/researchMlService.js';

function makeValidHeartForm() {
  return {
    age: '54',
    sex: '1',
    cp: '4',
    trestbps: '130',
    chol: '240',
    fbs: '0',
    restecg: '1',
    thalach: '152',
    exang: '0',
    oldpeak: '1.4',
    slope: '2',
    ca: '0',
    thal: '7',
  };
}

function makeValidDiabetesForm() {
  return {
    glucose: '124',
    blood_pressure: '72',
    skin_thickness: '28',
    insulin: '110',
    bmi: '29.4',
    diabetes_pedigree_function: '0.472',
    age: '33',
    diastolicConfirmed: true,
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

test('heart schema enforces canonical UCI categories and finite numeric bounds', () => {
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
  assert.equal(valid.payload.cp, 4);
  assert.equal(valid.payload.ca, 0);
});

test('diabetes schema enforces diastolic BP, age >= 21, and rejects ambiguous historical BP', () => {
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
  assert.equal(valid.payload.diastolic_blood_pressure_mmhg, 72);
  assert.equal(valid.payload.blood_pressure_type, 'diastolic');
  assert.equal(valid.payload.blood_pressure, undefined);
});

test('missing nullable values map to null while zero-value rules are enforced accurately', () => {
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

  // Zero on ca must stay 0 (not treated as missing/null)
  const heartZeroCa = makeValidHeartForm();
  heartZeroCa.ca = '0';
  const heartZeroCaCheck = validateResearchForm('heart', heartZeroCa);
  assert.equal(heartZeroCaCheck.valid, true);
  assert.equal(heartZeroCaCheck.payload.ca, 0);

  // Diabetes nullable fields blank -> null; zero on physiological measurements -> rejected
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
  assert.equal(
    VERIFIED_RESEARCH_MODELS.heart.pipeline_sha256,
    '04b37d4efc79c8c5a7727fbdb3f2b6e9e4af27642335271a35410d364982ac21'
  );
  assert.equal(
    VERIFIED_RESEARCH_MODELS.diabetes.pipeline_sha256,
    'bc9e1eb2d486d9033eff302b700f814f842798fc3e69efc022c30d6033b5ff4f'
  );

  const heartEval = getVerifiedEvaluationSummary('heart');
  assert.equal(heartEval.testSampleCount, 61);
  assert.equal(heartEval.accuracy, 0.8852);
  assert.equal(heartEval.precision, 0.8387);
  assert.equal(heartEval.recall, 0.9286);
  assert.equal(heartEval.specificity, 0.8485);
  assert.equal(heartEval.f1Score, 0.8814);
  assert.equal(heartEval.aucRoc, 0.9675);
  assert.equal(heartEval.prAuc, 0.9654);
  assert.deepEqual(heartEval.confusionMatrix, { tn: 28, fp: 5, fn: 2, tp: 26 });
  assert.equal(heartEval.calibrationMode, 'uncalibrated');
  assert.equal(heartEval.calibrationBins5.length, 5);

  const diabetesEval = getVerifiedEvaluationSummary('diabetes');
  assert.equal(diabetesEval.testSampleCount, 154);
  assert.equal(diabetesEval.accuracy, 0.7143);
  assert.equal(diabetesEval.precision, 0.6136);
  assert.equal(diabetesEval.recall, 0.5);
  assert.equal(diabetesEval.specificity, 0.83);
  assert.equal(diabetesEval.f1Score, 0.551);
  assert.equal(diabetesEval.aucRoc, 0.7998);
  assert.equal(diabetesEval.prAuc, 0.6648);
  assert.deepEqual(diabetesEval.confusionMatrix, { tn: 83, fp: 17, fn: 27, tp: 27 });
  assert.equal(diabetesEval.calibrationMode, 'sigmoid');
  assert.equal(diabetesEval.calibrationBins5.length, 5);
});

test('service adapter stays disabled by default and never calls unimplemented endpoints or fabricates predictions', async () => {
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
  assert.equal(status.inferenceAvailable, false);
  assert.equal(status.statusCode, 'BACKEND_NOT_IMPLEMENTED');
  assert.equal(networkCalls, 0);

  const avail = deriveModelAvailabilityState({
    userRole: 'doctor',
    modelSlug: 'heart',
    runtimeStatus: status,
  });
  assert.equal(avail.canRunInference, false);

  await assert.rejects(
    () => service.runPrediction('heart', makeValidHeartForm(), { userRole: 'doctor' }),
    (err) => err?.code === 'RESEARCH_INFERENCE_DISABLED' && err?.status === 503
  );
  assert.equal(networkCalls, 0);

  // Patient role is always blocked
  assert.equal(isResearchMlAuthorizedRole('patient'), false);
  assert.equal(isResearchMlAuthorizedRole('user'), false);
  assert.equal(isResearchMlAuthorizedRole('admin'), true);
  assert.equal(isResearchMlAuthorizedRole('doctor'), true);
  await assert.rejects(
    () => service.runPrediction('heart', makeValidHeartForm(), { userRole: 'patient' }),
    (err) => err?.code === 'ROLE_UNAUTHORIZED' && err?.status === 403
  );
  assert.equal(PROPOSED_RESEARCH_ML_API_CONTRACT.patientAutoSaveAllowed, false);
});

test('prediction response parser rejects fabricated/malformed scores and preserves valid 0 probability', () => {
  assert.equal(parseResearchPredictionResponse(null, 'heart').ok, false);
  assert.equal(
    parseResearchPredictionResponse(
      { research_only: false, clinically_validated: false, model_slug: 'heart', probability: 0.5, predicted_class: 1, threshold_used: 0.5 },
      'heart'
    ).ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(
      { research_only: true, clinically_validated: true, model_slug: 'heart', probability: 0.5, predicted_class: 1, threshold_used: 0.5 },
      'heart'
    ).ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(
      { research_only: true, clinically_validated: false, model_slug: 'heart', probability: 1.4, predicted_class: 1, threshold_used: 0.5 },
      'heart'
    ).ok,
    false
  );
  assert.equal(
    parseResearchPredictionResponse(
      { research_only: true, clinically_validated: false, model_slug: 'diabetes', probability: 0.5, predicted_class: 1, threshold_used: 0.5 },
      'heart'
    ).ok,
    false
  );

  const validZero = parseResearchPredictionResponse(
    {
      research_only: true,
      clinically_validated: false,
      model_slug: 'heart',
      model_version: '1.0.0',
      probability: 0,
      predicted_class: 0,
      threshold_used: 0.5,
      imputed_optional_features: ['ca'],
    },
    'heart'
  );
  assert.equal(validZero.ok, true);
  assert.equal(validZero.result.probability, 0);
  assert.equal(validZero.result.probabilityPercent, 0);
  assert.equal(validZero.result.saved_to_patient_record, false);
});

test('error mapper handles 401/403/404/422/503 and mock enabled backend flow validates response', async () => {
  assert.match(mapResearchMlHttpError({ response: { status: 401 } }), /session/i);
  assert.match(mapResearchMlHttpError({ response: { status: 403 } }), /denied/i);
  assert.match(mapResearchMlHttpError({ response: { status: 404 } }), /not found/i);
  assert.match(mapResearchMlHttpError({ response: { status: 422 } }), /schema/i);
  assert.match(mapResearchMlHttpError({ response: { status: 503 } }), /unavailable/i);

  let postedEndpoint = null;
  let postedBody = null;
  const enabledService = createResearchMlService(
    {
      get: async () => ({
        data: {
          inference_available: true,
          models: { heart: { enabled: true, status: 'Active' }, diabetes: { enabled: false } },
        },
      }),
      post: async (url, body) => {
        postedEndpoint = url;
        postedBody = body;
        return {
          data: {
            research_only: true,
            clinically_validated: false,
            model_slug: 'heart',
            model_version: '1.0.0',
            probability: 0.7412,
            predicted_class: 1,
            threshold_used: 0.5,
            imputed_optional_features: [],
            requires_doctor_review: true,
          },
        };
      },
    },
    { statusEndpointImplemented: true, backendInferenceImplemented: true }
  );

  const status = await enabledService.getStatus({ userRole: 'admin' });
  assert.equal(status.inferenceAvailable, true);
  assert.equal(status.models.heart.enabled, true);

  const prediction = await enabledService.runPrediction('heart', makeValidHeartForm(), { userRole: 'admin' });
  assert.equal(postedEndpoint, '/ml/research/heart');
  assert.equal(postedBody.cp, 4);
  assert.equal(prediction.probability, 0.7412);
  assert.equal(prediction.saved_to_patient_record, false);
});

test('workspace source preserves disclaimers, disabled controls, no random predictions, and no patient exposure', () => {
  const workspaceSrc = readFileSync(new URL('../pages/research/ResearchMlWorkspace.jsx', import.meta.url), 'utf8');
  const formSrc = readFileSync(new URL('../components/researchMl/ResearchModelForm.jsx', import.meta.url), 'utf8');
  const predictionSrc = readFileSync(new URL('../components/researchMl/ResearchPredictionPanel.jsx', import.meta.url), 'utf8');
  const evalSrc = readFileSync(new URL('../components/researchMl/ResearchEvaluationPanel.jsx', import.meta.url), 'utf8');
  const sidebarSrc = readFileSync(new URL('../components/Sidebar.jsx', import.meta.url), 'utf8');
  const appSrc = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');

  assert.equal(/Math\.random/.test(workspaceSrc + formSrc + predictionSrc), false);
  assert.match(formSrc, /disabled=\{isDisabledForInference\}/);
  assert.match(formSrc, /NOT future heart attack probability/i);
  assert.match(formSrc, /50\.0% held-out recall/i);
  assert.match(formSrc, /DIASTOLIC/i);
  assert.match(evalSrc, /Evaluation Metrics vs\. Individual Output Probability/i);
  assert.match(predictionSrc, /Not Saved to Patient Chart/i);

  // Patient portal must never expose research ML routes
  const patientSidebarSection = sidebarSrc.split('Patient Portal Navigation')[1] || '';
  assert.equal(/research-ml/i.test(patientSidebarSection), false);
  assert.match(appSrc, /path="\/doctor\/research-ml" element=\{<DoctorProtectedRoute>/);
  assert.match(appSrc, /path="\/research-ml" element=\{<ResearchWorkspaceRedirectRoute \/>\}/);
});
