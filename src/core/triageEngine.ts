import {
  RiskCategory,
  TriageLevel,
  type RiskPredictionOutput,
  type StructuredSymptom,
  type TriageEvaluation,
} from './types';

export interface TriageConfig {
  urgentDurationThresholdDays: number;
  elevatedAgeThreshold: number;
  enableRedFlagRules: boolean;
}

export const DEFAULT_TRIAGE_CONFIG: TriageConfig = {
  urgentDurationThresholdDays: 5,
  elevatedAgeThreshold: 65,
  enableRedFlagRules: true,
};

export interface TriageEvaluationInput {
  symptoms: StructuredSymptom[];
  rawText: string;
  severity: 'mild' | 'moderate' | 'severe' | 'not specified';
  onset: 'sudden' | 'gradual' | 'not specified';
  durationDays: number | null;
  age: number;
  mlPrediction: RiskPredictionOutput;
  config?: TriageConfig;
}

const EMERGENCY_TEXT_PATTERNS: Array<{ reason: string; regex: RegExp }> = [
  {
    reason: 'Severe or radiating chest pain reported',
    regex: /\b(crushing\s*chest|radiating\s*to\s*(left\s*)?arm|chest\s*pain.*(arm|jaw|sweat|breath))\b/i,
  },
  {
    reason: 'Severe acute breathing distress described',
    regex: /\b(cannot\s*breathe|can't\s*breathe|gasping\s*for\s*air|blue\s*lips|cyanosis|extreme\s*breathing\s*difficulty)\b/i,
  },
  {
    reason: 'Potential acute neurological warning sign reported',
    regex: /\b(slurred\s*speech|facial\s*droop|one-sided\s*weakness|sudden\s*confusion|unresponsive|passed\s*out|worst\s*headache\s*of\s*my\s*life)\b/i,
  },
  {
    reason: 'Possible severe allergic / airway swelling warning',
    regex: /\b(throat\s*swelling|tongue\s*swelling|anaphylaxis|unable\s*to\s*swallow)\b/i,
  },
];

export function evaluateTriagePriority(input: TriageEvaluationInput): TriageEvaluation {
  const cfg = input.config ?? DEFAULT_TRIAGE_CONFIG;
  const symSet = new Set(input.symptoms);
  const redFlagReasons: string[] = [];

  // Critical Safety Rule: Emergency red flags ALWAYS escalate to RED regardless of ML score
  if (cfg.enableRedFlagRules) {
    if (symSet.has('chest_pain') && symSet.has('breathing_difficulty')) {
      redFlagReasons.push('Concurrent chest pain and breathing difficulty');
    }
    if (symSet.has('chest_pain') && (input.severity === 'severe' || input.onset === 'sudden')) {
      redFlagReasons.push('Severe or sudden-onset chest pain');
    }
    if (symSet.has('chest_pain') && symSet.has('dizziness')) {
      redFlagReasons.push('Chest pain accompanied by dizziness/lightheadedness');
    }
    if (symSet.has('breathing_difficulty') && input.severity === 'severe') {
      redFlagReasons.push('Severe breathing difficulty');
    }
    if (symSet.has('headache') && input.onset === 'sudden' && input.severity === 'severe') {
      redFlagReasons.push('Sudden-onset severe headache');
    }
    for (const pattern of EMERGENCY_TEXT_PATTERNS) {
      if (pattern.regex.test(input.rawText) && !redFlagReasons.includes(pattern.reason)) {
        redFlagReasons.push(pattern.reason);
      }
    }
  }

  if (redFlagReasons.length > 0) {
    return {
      triageLevel: TriageLevel.RED,
      triageTitle: 'RED – IMMEDIATE REVIEW',
      redFlagTriggered: true,
      redFlagReasons,
      emergencyGuidance:
        'Potential emergency warning signs detected. Call emergency services (e.g., 911) or go to the nearest emergency department immediately. Do not wait for an AI assessment or online clinician response.',
      requiresClinicianConfirmation: true,
      rationale:
        'Clinical red-flag safety protocol triggered immediate RED escalation. Automated risk scores cannot override emergency warning signs.',
    };
  }

  // ORANGE – URGENT REVIEW
  const days = input.durationDays ?? 1;
  const hasUrgentSymptoms =
    symSet.has('chest_pain') ||
    symSet.has('breathing_difficulty') ||
    (symSet.has('vomiting') && symSet.has('dizziness')) ||
    (symSet.has('fever') && days >= cfg.urgentDurationThresholdDays) ||
    input.severity === 'severe' ||
    input.mlPrediction.riskCategory === RiskCategory.ELEVATED;

  if (hasUrgentSymptoms) {
    const reasons: string[] = [];
    if (symSet.has('chest_pain') || symSet.has('breathing_difficulty')) {
      reasons.push('cardiopulmonary symptom reported');
    }
    if (input.severity === 'severe') {
      reasons.push('severe symptom intensity');
    }
    if (symSet.has('fever') && days >= cfg.urgentDurationThresholdDays) {
      reasons.push(`prolonged fever (${days} days)`);
    }
    if (input.mlPrediction.riskCategory === RiskCategory.ELEVATED) {
      reasons.push('elevated demonstration ML acuity score');
    }
    return {
      triageLevel: TriageLevel.ORANGE,
      triageTitle: 'ORANGE – URGENT REVIEW',
      redFlagTriggered: false,
      redFlagReasons: [],
      emergencyGuidance:
        'Prompt clinical evaluation is recommended. If symptoms worsen rapidly, chest pain increases, or breathing becomes difficult, seek immediate emergency care.',
      requiresClinicianConfirmation: true,
      rationale: `Classified as urgent priority due to ${reasons.join(', ') || 'clinical presentation'}. Awaiting clinician confirmation.`,
    };
  }

  // YELLOW – PRIORITY REVIEW
  const isPriority =
    input.mlPrediction.riskCategory === RiskCategory.MODERATE ||
    input.severity === 'moderate' ||
    days >= 3 ||
    input.symptoms.length >= 3 ||
    (input.age >= cfg.elevatedAgeThreshold && input.symptoms.length >= 2);

  if (isPriority) {
    return {
      triageLevel: TriageLevel.YELLOW,
      triageTitle: 'YELLOW – PRIORITY REVIEW',
      redFlagTriggered: false,
      redFlagReasons: [],
      emergencyGuidance: null,
      requiresClinicianConfirmation: true,
      rationale:
        'Multiple concurrent symptoms, moderate intensity, or multi-day duration warrant timely clinician review.',
    };
  }

  // GREEN – ROUTINE REVIEW
  return {
    triageLevel: TriageLevel.GREEN,
    triageTitle: 'GREEN – ROUTINE REVIEW',
    redFlagTriggered: false,
    redFlagReasons: [],
    emergencyGuidance: null,
    requiresClinicianConfirmation: true,
    rationale:
      'No emergency warning signs or high-acuity markers identified. Scheduled for routine clinician confirmation.',
  };
}
