import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveDoctorCredentials,
  deriveMlModelDisclaimer,
  deriveRiskBadgeState,
  parseExtractionConfidence,
  parseModelProbability
} from './clinicalDisplayHelpers.js';

test('parseModelProbability preserves valid probabilities including zero', () => {
  assert.deepEqual(parseModelProbability(0), { available: true, value: 0, percent: 0 });
  assert.deepEqual(parseModelProbability('0'), { available: true, value: 0, percent: 0 });
  assert.deepEqual(parseModelProbability(0.784), { available: true, value: 0.784, percent: 78 });
  assert.deepEqual(parseModelProbability(1), { available: true, value: 1, percent: 100 });
});

test('parseModelProbability marks missing, null, malformed, and out-of-range values unavailable without clamping', () => {
  for (const invalid of [null, undefined, '', false, true, 'abc', NaN, Infinity, -0.01, 1.01, 85]) {
    assert.deepEqual(parseModelProbability(invalid), {
      available: false,
      value: null,
      percent: null
    });
  }
});

test('parseExtractionConfidence validates [0, 1] extraction reliability separately from ML probability', () => {
  assert.deepEqual(parseExtractionConfidence(0.92), { available: true, value: 0.92, percent: 92 });
  assert.deepEqual(parseExtractionConfidence(0), { available: true, value: 0, percent: 0 });
  assert.deepEqual(parseExtractionConfidence(null), { available: false, value: null, percent: null });
  assert.deepEqual(parseExtractionConfidence(1.5), { available: false, value: null, percent: null });
});

test('deriveMlModelDisclaimer distinguishes heart angiographic CAD and diabetes 50% recall limits', () => {
  const heart = deriveMlModelDisclaimer({ modelName: 'Heart Disease Classifier', departmentSlug: 'cardiology' });
  assert.equal(heart.category, 'heart');
  assert.equal(heart.patientInferenceRestricted, true);
  assert.match(heart.scopeNotice, /existing angiographic coronary disease/i);
  assert.match(heart.scopeNotice, /does not predict future heart attack risk/i);

  const diabetes = deriveMlModelDisclaimer({ modelName: 'Diabetes Screening Model', departmentSlug: 'endocrinology' });
  assert.equal(diabetes.category, 'diabetes');
  assert.equal(diabetes.patientInferenceRestricted, true);
  assert.match(diabetes.scopeNotice, /restricted population applicability/i);
  assert.match(diabetes.scopeNotice, /50% held-out recall/i);

  const general = deriveMlModelDisclaimer({ modelName: 'CBC Analyzer' });
  assert.equal(general.category, 'general');
  assert.equal(general.patientInferenceRestricted, true);
  assert.match(general.scopeNotice, /not confirmed clinical findings/i);
});

test('deriveRiskBadgeState never defaults missing risk_level to LOW RISK', () => {
  const missing = deriveRiskBadgeState(null);
  assert.equal(missing.available, false);
  assert.equal(missing.label, 'RISK UNSPECIFIED');

  const empty = deriveRiskBadgeState('');
  assert.equal(empty.available, false);
  assert.equal(empty.label, 'RISK UNSPECIFIED');

  const high = deriveRiskBadgeState('high');
  assert.equal(high.available, true);
  assert.equal(high.label, 'HIGH RISK');
});

test('deriveDoctorCredentials never fabricates MBBS, MD or 5 yrs experience and preserves zero years', () => {
  const missing = deriveDoctorCredentials({});
  assert.equal(missing.qualification, null);
  assert.equal(missing.experienceYears, null);
  assert.equal(missing.qualificationLabel, 'Qualification unavailable');
  assert.equal(missing.experienceLabel, 'Experience unavailable');
  assert.equal(missing.summaryText, 'Qualification unavailable • Experience unavailable');

  const zeroExp = deriveDoctorCredentials({ qualification: 'MBBS', experience_years: 0 });
  assert.equal(zeroExp.qualification, 'MBBS');
  assert.equal(zeroExp.experienceYears, 0);
  assert.equal(zeroExp.experienceLabel, '0 yrs clinical exp');
  assert.equal(zeroExp.summaryText, 'MBBS • 0 yrs clinical exp');

  const valid = deriveDoctorCredentials({ qualification: 'MD, DM Cardiology', experience_years: 12 });
  assert.equal(valid.summaryText, 'MD, DM Cardiology • 12 yrs clinical exp');
});
