export enum UserRole {
  ADMIN = 'ADMIN',
  DOCTOR = 'DOCTOR',
  PATIENT = 'PATIENT',
}

export enum TriageLevel {
  RED = 'RED',
  ORANGE = 'ORANGE',
  YELLOW = 'YELLOW',
  GREEN = 'GREEN',
}

export enum AssessmentStatus {
  PENDING_REVIEW = 'PENDING_REVIEW',
  IN_REVIEW = 'IN_REVIEW',
  REVIEWED = 'REVIEWED',
  ESCALATED = 'ESCALATED',
}

export enum RiskCategory {
  LOW = 'LOW',
  MODERATE = 'MODERATE',
  ELEVATED = 'ELEVATED',
}

export const STRUCTURED_SYMPTOMS = [
  'fever',
  'headache',
  'cough',
  'chest_pain',
  'breathing_difficulty',
  'fatigue',
  'nausea',
  'vomiting',
  'abdominal_pain',
  'dizziness',
  'joint_pain',
  'skin_rash',
] as const;

export type StructuredSymptom = (typeof STRUCTURED_SYMPTOMS)[number];

export const SYMPTOM_LABELS: Record<StructuredSymptom, string> = {
  fever: 'Fever',
  headache: 'Headache',
  cough: 'Cough',
  chest_pain: 'Chest pain',
  breathing_difficulty: 'Breathing difficulty',
  fatigue: 'Fatigue',
  nausea: 'Nausea',
  vomiting: 'Vomiting',
  abdominal_pain: 'Abdominal pain',
  dizziness: 'Dizziness',
  joint_pain: 'Joint pain',
  skin_rash: 'Skin rash',
};

export interface ExtractedSymptomPayload {
  symptoms: StructuredSymptom[];
  raw_mentions: string[];
  duration: string;
  duration_days: number | null;
  severity: 'mild' | 'moderate' | 'severe' | 'not specified';
  onset: 'sudden' | 'gradual' | 'not specified';
  medical_history: string[];
  requires_clarification: boolean;
  clarification_questions: string[];
  extraction_engine: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen' | 'clinical-rule-nlp';
}

export interface ShapContribution {
  feature: string;
  label: string;
  featureValue: number | string;
  shapValue: number;
  direction: 'increases_risk' | 'decreases_risk' | 'neutral';
  doctorSummary: string;
  patientSummary: string;
}

export interface RiskPredictionOutput {
  riskCategory: RiskCategory;
  classProbabilities: {
    LOW: number;
    MODERATE: number;
    ELEVATED: number;
  };
  supportedConfidence: number;
  confidenceLabel: string;
  contributingSymptoms: StructuredSymptom[];
  modelVersion: string;
  isDemoModel: boolean;
  clinicalDisclaimer: string;
  predictionTimestamp: string;
  baseValue: number;
  predictedScore: number;
  shapContributions: ShapContribution[];
}

export interface TriageEvaluation {
  triageLevel: TriageLevel;
  triageTitle: string;
  redFlagTriggered: boolean;
  redFlagReasons: string[];
  emergencyGuidance: string | null;
  requiresClinicianConfirmation: boolean;
  rationale: string;
}

export interface ModelEvaluationReport {
  modelName: string;
  algorithm: string;
  datasetSource: string;
  isSyntheticDemo: boolean;
  totalSamples: number;
  trainSamples: number;
  testSamples: number;
  accuracy: number;
  macroPrecision: number;
  macroRecall: number;
  macroF1: number;
  macroRocAuc: number;
  confusionMatrix: number[][];
  classLabels: RiskCategory[];
  perClassMetrics: Array<{
    label: RiskCategory;
    precision: number;
    recall: number;
    f1Score: number;
    support: number;
    rocAuc: number;
  }>;
  globalFeatureImportance: Array<{
    feature: string;
    label: string;
    meanAbsShap: number;
  }>;
  trainedAt: string;
}
