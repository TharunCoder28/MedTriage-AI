import {
  STRUCTURED_SYMPTOMS,
  type ExtractedSymptomPayload,
  type StructuredSymptom,
} from './types';

const SYMPTOM_SYNONYMS: Array<{ symptom: StructuredSymptom; patterns: RegExp[] }> = [
  {
    symptom: 'chest_pain',
    patterns: [
      /\bchest\s*(pain|tightness|pressure|discomfort|ache|burning)\b/i,
      /\bangina\b/i,
      /\bcrushing\s*pain\b/i,
      /\bheart\s*pain\b/i,
    ],
  },
  {
    symptom: 'breathing_difficulty',
    patterns: [
      /\b(breathing\s*difficulty|difficulty\s*breathing|trouble\s*breathing|shortness\s*of\s*breath|short\s*of\s*breath|dyspnea|wheezing|gasping|cannot\s*breathe|hard\s*to\s*breathe)\b/i,
    ],
  },
  {
    symptom: 'fever',
    patterns: [
      /\b(fever|high\s*temperature|febrile|chills|pyrexia|temp\s*of\s*10[0-9]|burning\s*up)\b/i,
    ],
  },
  {
    symptom: 'headache',
    patterns: [
      /\b(headache|head\s*pain|migraine|head\s*hurts|throbbing\s*head)\b/i,
    ],
  },
  {
    symptom: 'cough',
    patterns: [
      /\b(cough|coughing|dry\s*cough|productive\s*cough|phlegm)\b/i,
    ],
  },
  {
    symptom: 'fatigue',
    patterns: [
      /\b(fatigue|exhaustion|exhausted|extreme\s*tiredness|lethargy|weakness|weak|drained|tired)\b/i,
    ],
  },
  {
    symptom: 'nausea',
    patterns: [
      /\b(nausea|nauseous|queasy|feel\s*like\s*throwing\s*up|sick\s*to\s*my\s*stomach)\b/i,
    ],
  },
  {
    symptom: 'vomiting',
    patterns: [
      /\b(vomiting|vomit|throwing\s*up|threw\s*up|emesis|retching)\b/i,
    ],
  },
  {
    symptom: 'abdominal_pain',
    patterns: [
      /\b(abdominal\s*pain|stomach\s*pain|stomach\s*ache|belly\s*pain|cramps|tummy\s*ache|epigastric\s*pain)\b/i,
    ],
  },
  {
    symptom: 'dizziness',
    patterns: [
      /\b(dizziness|dizzy|lightheaded|light-headed|vertigo|spinning|fainting|fainted|syncope)\b/i,
    ],
  },
  {
    symptom: 'joint_pain',
    patterns: [
      /\b(joint\s*pain|body\s*pain|body\s*ache|body\s*aches|myalgia|arthralgia|aching\s*joints|muscle\s*aches|sore\s*muscles)\b/i,
    ],
  },
  {
    symptom: 'skin_rash',
    patterns: [
      /\b(skin\s*rash|rash|hives|urticaria|itchy\s*spots|red\s*patches|skin\s*eruption)\b/i,
    ],
  },
];

const HISTORY_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Hypertension', pattern: /\b(hypertension|high\s*blood\s*pressure)\b/i },
  { label: 'Diabetes', pattern: /\b(diabetes|diabetic|type\s*[12]\s*diabetes)\b/i },
  { label: 'Asthma', pattern: /\b(asthma|inhaler)\b/i },
  { label: 'Coronary / Heart History', pattern: /\b(heart\s*disease|coronary|cardiac\s*history|arrhythmia|stent)\b/i },
  { label: 'COPD / Lung Condition', pattern: /\b(copd|emphysema|chronic\s*bronchitis)\b/i },
  { label: 'Immunocompromised', pattern: /\b(immunocompromised|chemotherapy|transplant)\b/i },
  { label: 'Pregnancy', pattern: /\b(pregnant|pregnancy)\b/i },
];

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  a: 1,
  an: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fourteen: 14,
};

function parseDuration(text: string): { duration: string; duration_days: number | null } {
  const lower = text.toLowerCase();

  if (/\b(since\s+yesterday|yesterday|24\s*hours?)\b/i.test(lower)) {
    return { duration: '1 day', duration_days: 1 };
  }
  if (/\b(today|this\s+morning|few\s+hours|couple\s+of\s+hours|last\s+night)\b/i.test(lower)) {
    return { duration: 'Less than 1 day', duration_days: 1 };
  }
  if (/\b(a\s+week|one\s+week|past\s+week)\b/i.test(lower)) {
    return { duration: '7 days', duration_days: 7 };
  }
  if (/\b(two\s+weeks|2\s+weeks|fortnight)\b/i.test(lower)) {
    return { duration: '14 days', duration_days: 14 };
  }

  const numericDayMatch = lower.match(/\b(\d+)\s*(day|days|d)\b/);
  if (numericDayMatch) {
    const days = Math.max(1, Math.min(90, Number(numericDayMatch[1])));
    return { duration: `${days} ${days === 1 ? 'day' : 'days'}`, duration_days: days };
  }

  const wordDayMatch = lower.match(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|fourteen)\s+(day|days)\b/
  );
  if (wordDayMatch) {
    const days = WORD_NUMBERS[wordDayMatch[1]] ?? 1;
    return { duration: `${days} ${days === 1 ? 'day' : 'days'}`, duration_days: days };
  }

  const weekMatch = lower.match(/\b(\d+)\s*(week|weeks)\b/);
  if (weekMatch) {
    const weeks = Math.max(1, Math.min(12, Number(weekMatch[1])));
    const days = weeks * 7;
    return { duration: `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`, duration_days: days };
  }

  return { duration: 'not specified', duration_days: null };
}

function parseSeverity(text: string): 'mild' | 'moderate' | 'severe' | 'not specified' {
  if (/\b(severe|extreme|intense|unbearable|excruciating|crushing|worst|terrible|acute)\b/i.test(text)) {
    return 'severe';
  }
  if (/\b(moderate|persistent|worsening|significant|strong|bad)\b/i.test(text)) {
    return 'moderate';
  }
  if (/\b(mild|slight|minor|occasional|low-grade|light)\b/i.test(text)) {
    return 'mild';
  }
  return 'not specified';
}

function parseOnset(text: string): 'sudden' | 'gradual' | 'not specified' {
  if (/\b(sudden|suddenly|abrupt|out\s*of\s*nowhere|all\s*at\s*once|acute)\b/i.test(text)) {
    return 'sudden';
  }
  if (/\b(gradual|gradually|slowly|over\s*the\s*past|getting\s*worse)\b/i.test(text)) {
    return 'gradual';
  }
  return 'not specified';
}

export function extractSymptomsDeterministic(text: string): ExtractedSymptomPayload {
  const cleaned = text.trim();
  const matchedSymptoms: StructuredSymptom[] = [];
  const rawMentions: string[] = [];

  for (const entry of SYMPTOM_SYNONYMS) {
    for (const regex of entry.patterns) {
      const m = cleaned.match(regex);
      if (m) {
        if (!matchedSymptoms.includes(entry.symptom)) {
          matchedSymptoms.push(entry.symptom);
        }
        if (m[0] && !rawMentions.includes(m[0].toLowerCase())) {
          rawMentions.push(m[0].toLowerCase());
        }
        break;
      }
    }
  }

  const medicalHistory: string[] = [];
  for (const hist of HISTORY_PATTERNS) {
    if (hist.pattern.test(cleaned) && !medicalHistory.includes(hist.label)) {
      medicalHistory.push(hist.label);
    }
  }

  const { duration, duration_days } = parseDuration(cleaned);
  const severity = parseSeverity(cleaned);
  const onset = parseOnset(cleaned);

  const clarificationQuestions: string[] = [];
  if (matchedSymptoms.length === 0) {
    clarificationQuestions.push(
      'No standard symptom terms were identified. Please select or describe your primary symptoms.'
    );
  }
  if (duration === 'not specified') {
    clarificationQuestions.push('When did these symptoms begin (duration in hours or days)?');
  }
  if (severity === 'not specified') {
    clarificationQuestions.push('How would you rate overall symptom severity (mild, moderate, or severe)?');
  }
  if (
    (matchedSymptoms.includes('chest_pain') || matchedSymptoms.includes('breathing_difficulty')) &&
    onset === 'not specified'
  ) {
    clarificationQuestions.push('Did the chest discomfort or breathing difficulty start suddenly or gradually?');
  }

  return {
    symptoms: matchedSymptoms,
    raw_mentions: rawMentions,
    duration,
    duration_days,
    severity,
    onset,
    medical_history: medicalHistory,
    requires_clarification: clarificationQuestions.length > 0,
    clarification_questions: clarificationQuestions,
    extraction_engine: 'clinical-rule-nlp',
  };
}

export function normalizeSymptomList(rawList: string[]): StructuredSymptom[] {
  const validSet = new Set<string>(STRUCTURED_SYMPTOMS);
  const normalized: StructuredSymptom[] = [];
  for (const item of rawList) {
    const key = item.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (validSet.has(key) && !normalized.includes(key as StructuredSymptom)) {
      normalized.push(key as StructuredSymptom);
      continue;
    }
    const parsed = extractSymptomsDeterministic(item);
    for (const s of parsed.symptoms) {
      if (!normalized.includes(s)) {
        normalized.push(s);
      }
    }
  }
  return normalized;
}
