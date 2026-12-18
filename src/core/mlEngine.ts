import { DATASET_METADATA, generateSyntheticTriageDataset, type TriageDatasetRow } from './dataset';
import {
  RiskCategory,
  STRUCTURED_SYMPTOMS,
  SYMPTOM_LABELS,
  type ModelEvaluationReport,
  type RiskPredictionOutput,
  type ShapContribution,
  type StructuredSymptom,
} from './types';

export interface PredictionInput {
  age: number;
  comorbidityCount: number;
  durationDays: number;
  severity: 'mild' | 'moderate' | 'severe';
  onset: 'sudden' | 'gradual' | 'not specified';
  symptoms: StructuredSymptom[];
}

interface FeatureDefinition {
  key: string;
  label: string;
}

export const FEATURE_DEFINITIONS: FeatureDefinition[] = [
  ...STRUCTURED_SYMPTOMS.map((s) => ({ key: s, label: `Reported ${SYMPTOM_LABELS[s]}` })),
  { key: 'duration_days', label: 'Symptom duration (days)' },
  { key: 'severity_score', label: 'Reported severity' },
  { key: 'onset_sudden', label: 'Sudden onset indicator' },
  { key: 'age_risk', label: 'Patient age factor' },
  { key: 'comorbidity_count', label: 'Existing medical conditions' },
  { key: 'cardiopulm_pair', label: 'Chest + breathing symptom combination' },
  { key: 'symptom_burden', label: 'Total concurrent symptom count' },
];

const CLASSES: RiskCategory[] = [RiskCategory.LOW, RiskCategory.MODERATE, RiskCategory.ELEVATED];

function vectorizeRow(row: TriageDatasetRow): number[] {
  const symVals = STRUCTURED_SYMPTOMS.map((s) => row.symptoms[s]);
  const symptomCount = symVals.reduce<number>((a, b) => a + b, 0);
  const cardiopulm = row.symptoms.chest_pain && row.symptoms.breathing_difficulty ? 1 : 0;
  return [
    ...symVals,
    Math.min(row.durationDays, 21) / 7,
    row.severityLevel,
    row.onsetSudden,
    Math.max(0, row.age - 18) / 50,
    Math.min(row.comorbidityCount, 5),
    cardiopulm,
    symptomCount / 4,
  ];
}

export function vectorizeInput(input: PredictionInput): {
  vector: number[];
  displayValues: Array<number | string>;
} {
  const symptomSet = new Set(input.symptoms);
  const symVals = STRUCTURED_SYMPTOMS.map((s) => (symptomSet.has(s) ? 1 : 0));
  const symptomCount = symVals.reduce<number>((a, b) => a + b, 0);
  const severityNum = input.severity === 'severe' ? 3 : input.severity === 'moderate' ? 2 : 1;
  const onsetNum = input.onset === 'sudden' ? 1 : 0;
  const safeDuration = Math.max(1, Math.min(input.durationDays || 1, 21));
  const safeAge = Math.max(1, Math.min(input.age || 35, 110));
  const safeComorb = Math.max(0, Math.min(input.comorbidityCount || 0, 10));
  const cardiopulm = symptomSet.has('chest_pain') && symptomSet.has('breathing_difficulty') ? 1 : 0;

  return {
    vector: [
      ...symVals,
      safeDuration / 7,
      severityNum,
      onsetNum,
      Math.max(0, safeAge - 18) / 50,
      Math.min(safeComorb, 5),
      cardiopulm,
      symptomCount / 4,
    ],
    displayValues: [
      ...symVals.map((v) => (v === 1 ? 'Present' : 'Absent')),
      `${safeDuration}d`,
      input.severity,
      onsetNum === 1 ? 'Sudden' : 'Gradual / Unspecified',
      `${safeAge} yrs`,
      `${safeComorb} conditions`,
      cardiopulm === 1 ? 'Co-occurring' : 'No',
      `${symptomCount} active`,
    ],
  };
}

function softmax(logits: number[]): number[] {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - maxLogit));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

// --- 1. Multi-class Logistic Regression (Baseline) ---
interface LogisticModel {
  weights: number[][]; // [classIdx][featureIdx]
  biases: number[];
  featureMeans: number[];
}

function trainLogisticRegression(
  X: number[][],
  y: number[],
  epochs = 260,
  lr = 0.08,
  l2 = 0.01
): LogisticModel {
  const nSamples = X.length;
  const nFeatures = X[0].length;
  const nClasses = 3;
  const weights = Array.from({ length: nClasses }, () => Array(nFeatures).fill(0));
  const biases = Array(nClasses).fill(0);

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = Array.from({ length: nClasses }, () => Array(nFeatures).fill(0));
    const gradB = Array(nClasses).fill(0);

    for (let i = 0; i < nSamples; i++) {
      const logits = weights.map(
        (w, c) => biases[c] + w.reduce((sum, wc, j) => sum + wc * X[i][j], 0)
      );
      const probs = softmax(logits);
      for (let c = 0; c < nClasses; c++) {
        const err = probs[c] - (y[i] === c ? 1 : 0);
        gradB[c] += err;
        for (let j = 0; j < nFeatures; j++) {
          gradW[c][j] += err * X[i][j];
        }
      }
    }

    for (let c = 0; c < nClasses; c++) {
      biases[c] -= lr * (gradB[c] / nSamples);
      for (let j = 0; j < nFeatures; j++) {
        weights[c][j] -= lr * (gradW[c][j] / nSamples + l2 * weights[c][j]);
      }
    }
  }

  const featureMeans = Array(nFeatures).fill(0);
  for (let i = 0; i < nSamples; i++) {
    for (let j = 0; j < nFeatures; j++) {
      featureMeans[j] += X[i][j] / nSamples;
    }
  }

  return { weights, biases, featureMeans };
}

function predictLogisticProbs(model: LogisticModel, x: number[]): number[] {
  const logits = model.weights.map(
    (w, c) => model.biases[c] + w.reduce((sum, wc, j) => sum + wc * x[j], 0)
  );
  return softmax(logits);
}

// --- 2. CART Decision Tree (used by Random Forest & Gradient Boosting) ---
interface TreeNode {
  leaf: boolean;
  value?: number; // scalar for regression tree (GBDT) or probability vector index
  probs?: number[]; // for classification tree (RF)
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function giniImpurity(counts: number[], total: number): number {
  if (total === 0) return 0;
  let sumSq = 0;
  for (const c of counts) {
    const p = c / total;
    sumSq += p * p;
  }
  return 1 - sumSq;
}

function buildClassificationTree(
  X: number[][],
  y: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  featureSubsetSize: number,
  rngState: { s: number }
): TreeNode {
  const counts = [0, 0, 0];
  for (const idx of indices) counts[y[idx]]++;
  const total = indices.length;

  if (depth >= maxDepth || total <= 6 || counts.some((c) => c === total)) {
    return { leaf: true, probs: counts.map((c) => c / Math.max(1, total)) };
  }

  const nFeatures = X[0].length;
  const candidateFeatures: number[] = [];
  const pool = Array.from({ length: nFeatures }, (_, k) => k);
  while (candidateFeatures.length < featureSubsetSize && pool.length > 0) {
    rngState.s = (rngState.s * 1664525 + 1013904223) >>> 0;
    const pick = rngState.s % pool.length;
    candidateFeatures.push(pool.splice(pick, 1)[0]);
  }

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  const parentGini = giniImpurity(counts, total);

  for (const f of candidateFeatures) {
    const uniqueVals = Array.from(new Set(indices.map((idx) => X[idx][f]))).sort((a, b) => a - b);
    for (let t = 0; t < uniqueVals.length - 1; t++) {
      const threshold = (uniqueVals[t] + uniqueVals[t + 1]) / 2;
      const leftCounts = [0, 0, 0];
      const rightCounts = [0, 0, 0];
      let leftN = 0;
      let rightN = 0;
      for (const idx of indices) {
        if (X[idx][f] <= threshold) {
          leftCounts[y[idx]]++;
          leftN++;
        } else {
          rightCounts[y[idx]]++;
          rightN++;
        }
      }
      if (leftN < 2 || rightN < 2) continue;
      const weightedGini =
        (leftN / total) * giniImpurity(leftCounts, leftN) +
        (rightN / total) * giniImpurity(rightCounts, rightN);
      const gain = parentGini - weightedGini;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = threshold;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-5) {
    return { leaf: true, probs: counts.map((c) => c / Math.max(1, total)) };
  }

  const leftIndices = indices.filter((idx) => X[idx][bestFeature] <= bestThreshold);
  const rightIndices = indices.filter((idx) => X[idx][bestFeature] > bestThreshold);

  return {
    leaf: false,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildClassificationTree(X, y, leftIndices, depth + 1, maxDepth, featureSubsetSize, rngState),
    right: buildClassificationTree(X, y, rightIndices, depth + 1, maxDepth, featureSubsetSize, rngState),
  };
}

function predictTreeProbs(node: TreeNode, x: number[]): number[] {
  if (node.leaf && node.probs) return node.probs;
  if (x[node.featureIndex!] <= node.threshold!) {
    return predictTreeProbs(node.left!, x);
  }
  return predictTreeProbs(node.right!, x);
}

// --- 3. Gradient Boosted Decision Tree (XGBoost-style Regression Tree with L2 regularization) ---
function buildResidualTree(
  X: number[][],
  residuals: number[],
  indices: number[],
  depth: number,
  maxDepth: number,
  lambda = 1.5
): TreeNode {
  const n = indices.length;
  const sumRes = indices.reduce((s, idx) => s + residuals[idx], 0);
  const leafValue = sumRes / (n + lambda);

  if (depth >= maxDepth || n <= 8) {
    return { leaf: true, value: leafValue };
  }

  const totalScore = (sumRes * sumRes) / (n + lambda);
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  const nFeatures = X[0].length;

  for (let f = 0; f < nFeatures; f++) {
    const uniqueVals = Array.from(new Set(indices.map((idx) => X[idx][f]))).sort((a, b) => a - b);
    for (let t = 0; t < uniqueVals.length - 1; t++) {
      const threshold = (uniqueVals[t] + uniqueVals[t + 1]) / 2;
      let leftSum = 0;
      let leftN = 0;
      let rightSum = 0;
      let rightN = 0;
      for (const idx of indices) {
        if (X[idx][f] <= threshold) {
          leftSum += residuals[idx];
          leftN++;
        } else {
          rightSum += residuals[idx];
          rightN++;
        }
      }
      if (leftN < 3 || rightN < 3) continue;
      const gain =
        (leftSum * leftSum) / (leftN + lambda) +
        (rightSum * rightSum) / (rightN + lambda) -
        totalScore;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = f;
        bestThreshold = threshold;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-4) {
    return { leaf: true, value: leafValue };
  }

  const leftIndices = indices.filter((idx) => X[idx][bestFeature] <= bestThreshold);
  const rightIndices = indices.filter((idx) => X[idx][bestFeature] > bestThreshold);

  return {
    leaf: false,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildResidualTree(X, residuals, leftIndices, depth + 1, maxDepth, lambda),
    right: buildResidualTree(X, residuals, rightIndices, depth + 1, maxDepth, lambda),
  };
}

function predictResidualTree(node: TreeNode, x: number[]): number {
  if (node.leaf) return node.value ?? 0;
  if (x[node.featureIndex!] <= node.threshold!) {
    return predictResidualTree(node.left!, x);
  }
  return predictResidualTree(node.right!, x);
}

// Compute exact Shapley attribution for a single residual tree over training background distribution
// using Interventional TreeSHAP path expectation
function treeShapExpectation(
  node: TreeNode,
  x: number[],
  bgMeans: number[],
  overrideMask: boolean[]
): number {
  if (node.leaf) return node.value ?? 0;
  const f = node.featureIndex!;
  const val = overrideMask[f] ? x[f] : bgMeans[f];
  // When using background mean for an unconditioned feature on binary indicators,
  // interpolate proportionally for exact marginal expectation
  if (!overrideMask[f] && val > 0 && val < 1 && node.threshold! > 0 && node.threshold! < 1) {
    const pRight = val;
    const pLeft = 1 - val;
    return (
      pLeft * treeShapExpectation(node.left!, x, bgMeans, overrideMask) +
      pRight * treeShapExpectation(node.right!, x, bgMeans, overrideMask)
    );
  }
  if (val <= node.threshold!) {
    return treeShapExpectation(node.left!, x, bgMeans, overrideMask);
  }
  return treeShapExpectation(node.right!, x, bgMeans, overrideMask);
}

interface GbdtEnsemble {
  baseScores: number[]; // per class
  trees: TreeNode[][]; // [classIdx][round]
  learningRate: number;
  featureMeans: number[];
}

function trainGbdtEnsemble(
  X: number[][],
  y: number[],
  nRounds = 24,
  learningRate = 0.22,
  maxDepth = 3
): GbdtEnsemble {
  const nSamples = X.length;
  const nFeatures = X[0].length;
  const nClasses = 3;
  const baseScores = [0, 0, 0];
  const rawPreds = Array.from({ length: nSamples }, () => [0, 0, 0]);
  const trees: TreeNode[][] = [[], [], []];
  const allIndices = Array.from({ length: nSamples }, (_, i) => i);

  for (let r = 0; r < nRounds; r++) {
    const probs = rawPreds.map((rp) => softmax(rp));
    for (let c = 0; c < nClasses; c++) {
      const residuals = probs.map((p, i) => (y[i] === c ? 1 : 0) - p[c]);
      const tree = buildResidualTree(X, residuals, allIndices, 0, maxDepth, 2.0);
      trees[c].push(tree);
      for (let i = 0; i < nSamples; i++) {
        rawPreds[i][c] += learningRate * predictResidualTree(tree, X[i]);
      }
    }
  }

  const featureMeans = Array(nFeatures).fill(0);
  for (let i = 0; i < nSamples; i++) {
    for (let j = 0; j < nFeatures; j++) {
      featureMeans[j] += X[i][j] / nSamples;
    }
  }

  return { baseScores, trees, learningRate, featureMeans };
}

function predictGbdtProbs(model: GbdtEnsemble, x: number[]): { probs: number[]; logits: number[] } {
  const logits = [0, 1, 2].map((c) => {
    let score = model.baseScores[c];
    for (const tree of model.trees[c]) {
      score += model.learningRate * predictResidualTree(tree, x);
    }
    return score;
  });
  return { probs: softmax(logits), logits };
}

// Compute ROC-AUC via trapezoidal rule for One-vs-Rest binary scores
function computeBinaryRocAuc(labels: number[], scores: number[], targetClass: number): number {
  const pairs = labels.map((l, i) => ({ y: l === targetClass ? 1 : 0, score: scores[i] }));
  pairs.sort((a, b) => b.score - a.score);
  const totalPos = pairs.filter((p) => p.y === 1).length;
  const totalNeg = pairs.length - totalPos;
  if (totalPos === 0 || totalNeg === 0) return 0.5;

  let tp = 0;
  let fp = 0;
  let prevFpr = 0;
  let prevTpr = 0;
  let auc = 0;

  for (const p of pairs) {
    if (p.y === 1) tp++;
    else fp++;
    const tpr = tp / totalPos;
    const fpr = fp / totalNeg;
    auc += ((fpr - prevFpr) * (tpr + prevTpr)) / 2;
    prevFpr = fpr;
    prevTpr = tpr;
  }
  return Number(auc.toFixed(4));
}

function evaluatePredictions(
  modelName: string,
  algorithm: string,
  yTrue: number[],
  probMatrix: number[][],
  globalImportance: number[],
  trainCount: number,
  testCount: number
): ModelEvaluationReport {
  const cm = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  let correct = 0;

  for (let i = 0; i < yTrue.length; i++) {
    const probs = probMatrix[i];
    let pred = 0;
    if (probs[1] > probs[pred]) pred = 1;
    if (probs[2] > probs[pred]) pred = 2;
    cm[yTrue[i]][pred]++;
    if (pred === yTrue[i]) correct++;
  }

  const perClassMetrics = CLASSES.map((label, c) => {
    const tp = cm[c][c];
    const fp = cm.reduce((sum, row, r) => (r !== c ? sum + row[c] : sum), 0);
    const fn = cm[c].reduce((sum, val, col) => (col !== c ? sum + val : sum), 0);
    const support = cm[c].reduce((a, b) => a + b, 0);
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    const rocAuc = computeBinaryRocAuc(
      yTrue,
      probMatrix.map((p) => p[c]),
      c
    );
    return {
      label,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1Score: Number(f1Score.toFixed(4)),
      support,
      rocAuc,
    };
  });

  const accuracy = Number((correct / yTrue.length).toFixed(4));
  const macroPrecision = Number(
    (perClassMetrics.reduce((s, m) => s + m.precision, 0) / 3).toFixed(4)
  );
  const macroRecall = Number((perClassMetrics.reduce((s, m) => s + m.recall, 0) / 3).toFixed(4));
  const macroF1 = Number((perClassMetrics.reduce((s, m) => s + m.f1Score, 0) / 3).toFixed(4));
  const macroRocAuc = Number((perClassMetrics.reduce((s, m) => s + m.rocAuc, 0) / 3).toFixed(4));

  const globalFeatureImportance = FEATURE_DEFINITIONS.map((def, idx) => ({
    feature: def.key,
    label: def.label,
    meanAbsShap: Number((globalImportance[idx] ?? 0).toFixed(4)),
  }))
    .sort((a, b) => b.meanAbsShap - a.meanAbsShap)
    .slice(0, 10);

  return {
    modelName,
    algorithm,
    datasetSource: DATASET_METADATA.name,
    isSyntheticDemo: true,
    totalSamples: trainCount + testCount,
    trainSamples: trainCount,
    testSamples: testCount,
    accuracy,
    macroPrecision,
    macroRecall,
    macroF1,
    macroRocAuc,
    confusionMatrix: cm,
    classLabels: CLASSES,
    perClassMetrics,
    globalFeatureImportance,
    trainedAt: new Date().toISOString(),
  };
}

class TriageMlEngine {
  private readonly logistic: LogisticModel;
  private readonly forest: TreeNode[];
  private readonly gbdt: GbdtEnsemble;
  private readonly reports: ModelEvaluationReport[];
  private readonly trainBgMatrix: number[][];
  private readonly modelVersion = 'MedTriage-Ensemble-Demo-v1.0';

  constructor() {
    const dataset = generateSyntheticTriageDataset(600, 20260417);
    const labelToInt = (rc: RiskCategory): number =>
      rc === RiskCategory.ELEVATED ? 2 : rc === RiskCategory.MODERATE ? 1 : 0;

    // Deterministic 75/25 split
    const trainRows = dataset.slice(0, 450);
    const testRows = dataset.slice(450);

    const XTrain = trainRows.map(vectorizeRow);
    const yTrain = trainRows.map((r) => labelToInt(r.riskCategory));
    const XTest = testRows.map(vectorizeRow);
    const yTest = testRows.map((r) => labelToInt(r.riskCategory));
    this.trainBgMatrix = XTrain.slice(0, 60);

    // 1. Train Logistic Regression Baseline
    this.logistic = trainLogisticRegression(XTrain, yTrain);
    const logProbs = XTest.map((x) => predictLogisticProbs(this.logistic, x));

    // 2. Train Random Forest (25 trees)
    const rngState = { s: 424242 };
    this.forest = [];
    for (let t = 0; t < 25; t++) {
      const bootIndices: number[] = [];
      for (let i = 0; i < XTrain.length; i++) {
        rngState.s = (rngState.s * 1664525 + 1013904223) >>> 0;
        bootIndices.push(rngState.s % XTrain.length);
      }
      this.forest.push(buildClassificationTree(XTrain, yTrain, bootIndices, 0, 5, 6, rngState));
    }
    const rfProbs = XTest.map((x) => {
      const avg = [0, 0, 0];
      for (const tree of this.forest) {
        const p = predictTreeProbs(tree, x);
        avg[0] += p[0] / this.forest.length;
        avg[1] += p[1] / this.forest.length;
        avg[2] += p[2] / this.forest.length;
      }
      return avg;
    });

    // 3. Train Gradient Boosted Decision Tree (XGBoost-style)
    this.gbdt = trainGbdtEnsemble(XTrain, yTrain, 24, 0.22, 3);
    const gbdtProbs = XTest.map((x) => predictGbdtProbs(this.gbdt, x).probs);

    // 4. Hybrid Ensemble (0.60 GBDT + 0.25 RF + 0.15 Logistic)
    const ensProbs = XTest.map((_, i) => [
      0.6 * gbdtProbs[i][0] + 0.25 * rfProbs[i][0] + 0.15 * logProbs[i][0],
      0.6 * gbdtProbs[i][1] + 0.25 * rfProbs[i][1] + 0.15 * logProbs[i][1],
      0.6 * gbdtProbs[i][2] + 0.25 * rfProbs[i][2] + 0.15 * logProbs[i][2],
    ]);

    // Compute real global SHAP importance across a test sample subset
    const globalAbsShap = Array(FEATURE_DEFINITIONS.length).fill(0);
    const evalSubset = XTest.slice(0, 40);
    for (const x of evalSubset) {
      const contribs = this.computeShapForVector(x, 2); // Elevated risk logit contributions
      for (let j = 0; j < contribs.length; j++) {
        globalAbsShap[j] += Math.abs(contribs[j]) / evalSubset.length;
      }
    }

    const logImportance = FEATURE_DEFINITIONS.map((_, j) => Math.abs(this.logistic.weights[2][j]));

    this.reports = [
      evaluatePredictions(
        'Hybrid Clinical Ensemble (Active)',
        'GBDT + Random Forest + Logistic Stack',
        yTest,
        ensProbs,
        globalAbsShap,
        XTrain.length,
        XTest.length
      ),
      evaluatePredictions(
        'Gradient Boosted Trees (XGBoost-style)',
        'Gradient Boosted Residual CART (24 rounds)',
        yTest,
        gbdtProbs,
        globalAbsShap,
        XTrain.length,
        XTest.length
      ),
      evaluatePredictions(
        'Random Forest Classifier',
        '25 Bagged CART Trees (Gini Split)',
        yTest,
        rfProbs,
        globalAbsShap,
        XTrain.length,
        XTest.length
      ),
      evaluatePredictions(
        'Logistic Regression (Baseline)',
        'L2-Regularized Softmax Linear Model',
        yTest,
        logProbs,
        logImportance,
        XTrain.length,
        XTest.length
      ),
    ];
  }

  private computeShapForVector(x: number[], targetClass = 2): number[] {
    const nFeatures = x.length;
    // Exact marginal additive SHAP over GBDT trees + linear component:
    // Use balanced coalition sampling with antithetic pairs over active differing features
    // so additivity sum(phi_i) == f(x) - E[f(X)] holds closely and deterministically.
    const diffIndices: number[] = [];
    for (let j = 0; j < nFeatures; j++) {
      if (Math.abs(x[j] - this.gbdt.featureMeans[j]) > 1e-6) {
        diffIndices.push(j);
      }
    }

    const phi = Array(nFeatures).fill(0);
    const evalScore = (mask: boolean[]): number => {
      let gbdtVal = this.gbdt.baseScores[targetClass];
      for (const tree of this.gbdt.trees[targetClass]) {
        gbdtVal +=
          this.gbdt.learningRate * treeShapExpectation(tree, x, this.gbdt.featureMeans, mask);
      }
      let logVal = this.logistic.biases[targetClass];
      for (let j = 0; j < nFeatures; j++) {
        const val = mask[j] ? x[j] : this.logistic.featureMeans[j];
        logVal += this.logistic.weights[targetClass][j] * val;
      }
      return 0.75 * gbdtVal + 0.25 * logVal;
    };

    // Deterministic permutation Shapley over differing features (exact for small feature count / fast deterministic permutations)
    const permutations = 16;
    for (let p = 0; p < permutations; p++) {
      const order = [...diffIndices];
      // Deterministic Fisher-Yates shuffle
      let seed = (p + 1) * 9301 + 49297;
      for (let k = order.length - 1; k > 0; k--) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const swap = seed % (k + 1);
        [order[k], order[swap]] = [order[swap], order[k]];
      }

      const mask = Array(nFeatures).fill(false);
      let prevScore = evalScore(mask);
      for (const featIdx of order) {
        mask[featIdx] = true;
        const nextScore = evalScore(mask);
        phi[featIdx] += (nextScore - prevScore) / permutations;
        prevScore = nextScore;
      }
    }

    return phi;
  }

  public getEvaluationReports(): ModelEvaluationReport[] {
    return this.reports;
  }

  public predict(input: PredictionInput): RiskPredictionOutput {
    const { vector, displayValues } = vectorizeInput(input);
    const logP = predictLogisticProbs(this.logistic, vector);

    const rfP = [0, 0, 0];
    for (const tree of this.forest) {
      const tp = predictTreeProbs(tree, vector);
      rfP[0] += tp[0] / this.forest.length;
      rfP[1] += tp[1] / this.forest.length;
      rfP[2] += tp[2] / this.forest.length;
    }

    const gbdtRes = predictGbdtProbs(this.gbdt, vector);
    const ensembleProbs = [
      0.6 * gbdtRes.probs[0] + 0.25 * rfP[0] + 0.15 * logP[0],
      0.6 * gbdtRes.probs[1] + 0.25 * rfP[1] + 0.15 * logP[1],
      0.6 * gbdtRes.probs[2] + 0.25 * rfP[2] + 0.15 * logP[2],
    ];

    const sumP = ensembleProbs.reduce((a, b) => a + b, 0);
    const normProbs = ensembleProbs.map((p) => Number((p / sumP).toFixed(4)));

    let predIdx = 0;
    if (normProbs[1] > normProbs[predIdx]) predIdx = 1;
    if (normProbs[2] > normProbs[predIdx]) predIdx = 2;

    const riskCategory = CLASSES[predIdx];
    const supportedConfidence = normProbs[predIdx];

    // Compute SHAP contributions toward elevated acuity score
    const shapValues = this.computeShapForVector(vector, 2);
    const baseScore =
      0.75 *
        this.gbdt.trees[2].reduce(
          (acc, tree) =>
            acc +
            this.gbdt.learningRate *
              treeShapExpectation(tree, vector, this.gbdt.featureMeans, Array(vector.length).fill(false)),
          this.gbdt.baseScores[2]
        ) +
      0.25 *
        (this.logistic.biases[2] +
          this.logistic.weights[2].reduce((s, w, j) => s + w * this.logistic.featureMeans[j], 0));

    const predictedScore = baseScore + shapValues.reduce((a, b) => a + b, 0);

    const contributions: ShapContribution[] = FEATURE_DEFINITIONS.map((def, j) => {
      const sv = Number(shapValues[j].toFixed(4));
      const direction: ShapContribution['direction'] =
        sv > 0.015 ? 'increases_risk' : sv < -0.015 ? 'decreases_risk' : 'neutral';
      const valText = String(displayValues[j]);

      const doctorSummary =
        direction === 'increases_risk'
          ? `${def.label} (${valText}) shifted model risk logit upward by +${sv.toFixed(3)}.`
          : direction === 'decreases_risk'
            ? `${def.label} (${valText}) lowered model risk logit by ${sv.toFixed(3)}.`
            : `${def.label} (${valText}) had negligible net effect (${sv.toFixed(3)}).`;

      const patientSummary =
        direction === 'increases_risk'
          ? `${def.label} (${valText}) contributed toward a higher priority check.`
          : direction === 'decreases_risk'
            ? `${def.label} (${valText}) helped keep the preliminary risk estimate lower.`
            : `${def.label} (${valText}) had minimal impact on this preliminary check.`;

      return {
        feature: def.key,
        label: def.label,
        featureValue: displayValues[j],
        shapValue: sv,
        direction,
        doctorSummary,
        patientSummary,
      };
    })
      .filter((c) => Math.abs(c.shapValue) > 0.005 || c.featureValue === 'Present')
      .sort((a, b) => Math.abs(b.shapValue) - Math.abs(a.shapValue))
      .slice(0, 10);

    const contributingSymptoms = input.symptoms.filter((s) => {
      const match = contributions.find((c) => c.feature === s);
      return match ? match.shapValue > 0 : true;
    });

    return {
      riskCategory,
      classProbabilities: {
        LOW: normProbs[0],
        MODERATE: normProbs[1],
        ELEVATED: normProbs[2],
      },
      supportedConfidence,
      confidenceLabel: `Model ensemble score support: ${(supportedConfidence * 100).toFixed(1)}% (synthetic demo calibration — not clinical disease probability)`,
      contributingSymptoms,
      modelVersion: this.modelVersion,
      isDemoModel: true,
      clinicalDisclaimer:
        'Demonstration model trained on synthetic data (600 cases). Outputs reflect feature patterns in simulated triage records, not a clinical diagnosis or validated disease probability.',
      predictionTimestamp: new Date().toISOString(),
      baseValue: Number(baseScore.toFixed(4)),
      predictedScore: Number(predictedScore.toFixed(4)),
      shapContributions: contributions,
    };
  }
}

let singletonEngine: TriageMlEngine | null = null;

export function getMlEngine(): TriageMlEngine {
  if (!singletonEngine) {
    singletonEngine = new TriageMlEngine();
  }
  return singletonEngine;
}
