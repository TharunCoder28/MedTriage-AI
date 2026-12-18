import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSymptomsDeterministic } from './nlpParser';
import { getMlEngine } from './mlEngine';
import { evaluateTriagePriority } from './triageEngine';
import { RiskCategory, TriageLevel } from './types';

test('NLP parser extracts symptoms, duration, and flags missing severity for clarification', () => {
  const result = extractSymptomsDeterministic(
    "I've been experiencing a headache and fever since yesterday."
  );
  assert.ok(result.symptoms.includes('headache'));
  assert.ok(result.symptoms.includes('fever'));
  assert.equal(result.duration, '1 day');
  assert.equal(result.duration_days, 1);
  assert.equal(result.severity, 'not specified');
  assert.equal(result.requires_clarification, true);
  assert.ok(result.clarification_questions.length >= 1);
});

test('NLP parser normalizes multi-symptom free text accurately', () => {
  const result = extractSymptomsDeterministic(
    'I have had a fever for three days, persistent headache, body pain, and occasional dizziness.'
  );
  assert.ok(result.symptoms.includes('fever'));
  assert.ok(result.symptoms.includes('headache'));
  assert.ok(result.symptoms.includes('joint_pain'));
  assert.ok(result.symptoms.includes('dizziness'));
  assert.equal(result.duration, '3 days');
  assert.equal(result.duration_days, 3);
});

test('ML Engine trains on synthetic dataset and computes non-hardcoded test metrics', () => {
  const engine = getMlEngine();
  const reports = engine.getEvaluationReports();
  assert.equal(reports.length, 4);
  const active = reports[0];
  assert.equal(active.trainSamples, 450);
  assert.equal(active.testSamples, 150);
  assert.ok(active.accuracy > 0.65 && active.accuracy <= 1.0);
  assert.ok(active.macroRocAuc > 0.75 && active.macroRocAuc <= 1.0);
  const cmSum = active.confusionMatrix.flat().reduce((a, b) => a + b, 0);
  assert.equal(cmSum, 150);
});

test('ML Engine returns SHAP contributions and demo model disclaimer', () => {
  const engine = getMlEngine();
  const pred = engine.predict({
    age: 58,
    comorbidityCount: 2,
    durationDays: 3,
    severity: 'severe',
    onset: 'sudden',
    symptoms: ['chest_pain', 'breathing_difficulty', 'dizziness'],
  });
  assert.equal(pred.isDemoModel, true);
  assert.ok(pred.shapContributions.length > 0);
  assert.equal(pred.riskCategory, RiskCategory.ELEVATED);
  const probSum =
    pred.classProbabilities.LOW +
    pred.classProbabilities.MODERATE +
    pred.classProbabilities.ELEVATED;
  assert.ok(Math.abs(probSum - 1) < 0.02);
});

test('Triage engine enforces RED emergency override even when ML score is artificially LOW', () => {
  const fakeLowMl = {
    riskCategory: RiskCategory.LOW,
    classProbabilities: { LOW: 0.9, MODERATE: 0.08, ELEVATED: 0.02 },
    supportedConfidence: 0.9,
    confidenceLabel: 'Demo',
    contributingSymptoms: [],
    modelVersion: 'test',
    isDemoModel: true,
    clinicalDisclaimer: 'test',
    predictionTimestamp: new Date().toISOString(),
    baseValue: 0,
    predictedScore: -1,
    shapContributions: [],
  };

  const triage = evaluateTriagePriority({
    symptoms: ['chest_pain', 'breathing_difficulty'],
    rawText: 'Sudden severe crushing chest pain and trouble breathing',
    severity: 'severe',
    onset: 'sudden',
    durationDays: 1,
    age: 45,
    mlPrediction: fakeLowMl,
  });

  assert.equal(triage.triageLevel, TriageLevel.RED);
  assert.equal(triage.redFlagTriggered, true);
  assert.ok(triage.emergencyGuidance && triage.emergencyGuidance.includes('Do not wait'));
});
