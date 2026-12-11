import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseSync } from '@babel/core';
import {
  deriveAdminAlerts,
  deriveAdminSummaryCounts,
  deriveRiskDistribution,
  formatAuditLogsCsv,
  normalizeAdminModelEntry,
  normalizeRiskLevel,
} from './adminViewModel.js';

test('administrator encounter navigation imports the icon it renders', () => {
  const source = readFileSync(new URL('../AdminPage.jsx', import.meta.url), 'utf8');
  const ast = parseSync(source, { sourceType: 'module', parserOpts: { plugins: ['jsx'] } });
  const iconImport = ast.program.body.find(node => node.type === 'ImportDeclaration' && node.source.value === 'lucide-react');

  assert.ok(iconImport, 'AdminPage must import its navigation icons');
  assert.ok(iconImport.specifiers.some(node => node.imported?.name === 'Calendar'),
    'Encounter Queue renders Calendar for administrators; an undefined icon blanks the page');
  assert.match(source, /<Calendar\s+size=\{18\}/);
});

test('adminViewModel never fabricates trends or defaults missing risk levels to Low', () => {
  assert.equal(normalizeRiskLevel(null), 'Unspecified');
  assert.equal(normalizeRiskLevel(''), 'Unspecified');
  assert.equal(normalizeRiskLevel('High'), 'High');
  assert.equal(normalizeRiskLevel('medium'), 'Moderate');

  const errorCounts = deriveAdminSummaryCounts([], { loading: false, error: 'Failed' });
  assert.equal(errorCounts.ready, false);
  assert.equal(errorCounts.totalPatients, null);

  const dist = deriveRiskDistribution([
    { id: 1, latest_risk_level: 'High' },
    { id: 2, latest_risk_level: null },
  ]);
  assert.equal(dist.high, 1);
  assert.equal(dist.low, 0);
  assert.equal(dist.unspecified, 1);
  assert.equal(dist.highPct, 50);

  const alerts = deriveAdminAlerts([
    { id: 7, full_name: 'Patient A', has_heart: true, history: [{ created_at: '2026-12-01T10:00:00Z' }] },
  ]);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].severity, 'Critical');
  assert.equal(alerts[0].recordedAt, '2026-12-01T10:00:00Z');
});

test('formatAuditLogsCsv quotes fields and neutralizes formula prefixes', () => {
  const csv = formatAuditLogsCsv([
    { user: 'Admin', action: '=CMD("calc"), Updated "record"', time: '10:00 AM', status: 'Success' },
  ]);
  assert.equal(csv.includes('"\'=CMD(""calc""), Updated ""record"""'), true);
});

test('AdminPage removes hardcoded mock arrays and fake latency telemetry', () => {
  const source = readFileSync(new URL('../AdminPage.jsx', import.meta.url), 'utf8');
  assert.equal(/MOCK_ALERTS|MOCK_LOGS|MOCK_MODELS|142 req\/min|99\.8%/.test(source), false);
});

test('normalizeAdminModelEntry handles backend /admin/models metadata without conflating metadata with enabled inference', () => {
  const disabledResearch = normalizeAdminModelEntry({
    name: 'Diabetes Risk Classifier (NIDDK Pima 7-Feature Restricted Cohort)',
    model_slug: 'diabetes',
    algorithm: 'LogisticRegression (sigmoid)',
    model_version: '1.0.0',
    accuracy: 71.4,
    precision: 61.4,
    recall: 50.0,
    f1_score: 55.1,
    auc_roc: 80.0,
    status: 'Research-Only (Disabled)',
    inference_status: 'RESEARCH_INFERENCE_DISABLED',
    artifact_verified: true,
    research_only: true,
    clinically_validated: false,
    evaluation_metrics: { specificity: 0.83, pr_auc: 0.6648, threshold: 0.5 },
    ece_10_bin: 0.1248,
  });
  assert.equal(disabledResearch.artifactVerified, true);
  assert.equal(disabledResearch.inferenceEnabled, false);
  assert.equal(disabledResearch.clinicallyValidated, false);
  assert.equal(disabledResearch.specificityPct, 83);
  assert.equal(disabledResearch.prAucPct, 66.5);
  assert.equal(disabledResearch.ece10Bin, 0.1248);

  const readyResearch = normalizeAdminModelEntry({
    name: 'Angiographic Coronary Disease Classifier (UCI Cleveland)',
    model_slug: 'heart',
    status: 'Research-Only (Ready)',
    inference_status: 'READY',
    artifact_verified: true,
    research_only: true,
    clinically_validated: false,
  });
  assert.equal(readyResearch.inferenceEnabled, true);

  const deferred = normalizeAdminModelEntry({
    name: 'CBC Pattern Analyzer',
    algorithm: null,
    accuracy: null,
    status: 'Deterministic Rules / Deferred',
    clinically_validated: false,
  });
  assert.equal(deferred.inferenceEnabled, false);
  assert.equal(deferred.accuracy, null);
  assert.equal(deferred.artifactVerified, null);
});
