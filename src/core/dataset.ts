import { RiskCategory, STRUCTURED_SYMPTOMS, type StructuredSymptom } from './types';

export interface TriageDatasetRow {
  caseId: string;
  age: number;
  comorbidityCount: number;
  durationDays: number;
  severityLevel: 1 | 2 | 3; // 1 = mild, 2 = moderate, 3 = severe
  onsetSudden: 0 | 1;
  symptoms: Record<StructuredSymptom, 0 | 1>;
  riskCategory: RiskCategory;
}

// Deterministic Mulberry32 PRNG for reproducible dataset split and evaluation
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DATASET_METADATA = {
  name: 'MedTriage Synthetic Clinical Benchmark v1.0',
  isSyntheticDemo: true,
  sampleCount: 600,
  description:
    'Deterministic synthetic clinical triage dataset generated for demonstration, ML pipeline validation, and UI testing. Does not contain real patient PHI and is not clinically validated for standalone medical diagnosis.',
  sourceNote:
    'Simulated across six clinical acuity archetypes (cardiopulmonary warning, acute febrile infection, gastrointestinal dehydration, neurological warning, musculoskeletal/dermatologic, and routine mild viral check-in) with realistic overlapping noise.',
};

export function generateSyntheticTriageDataset(count = 600, seed = 20260417): TriageDatasetRow[] {
  const rng = createSeededRng(seed);
  const rows: TriageDatasetRow[] = [];

  for (let i = 0; i < count; i++) {
    const symptoms = Object.fromEntries(
      STRUCTURED_SYMPTOMS.map((s) => [s, 0 as 0 | 1])
    ) as Record<StructuredSymptom, 0 | 1>;

    // Choose clinical archetype with realistic proportions
    const archetypeRoll = rng();
    let age = 18 + Math.floor(rng() * 68);
    let comorbidityCount = 0;
    let durationDays = 1;
    let severityLevel: 1 | 2 | 3 = 1;
    let onsetSudden: 0 | 1 = 0;

    if (archetypeRoll < 0.22) {
      // Cardiopulmonary / Acute high-acuity cluster
      age = 42 + Math.floor(rng() * 42);
      comorbidityCount = rng() < 0.65 ? 1 + Math.floor(rng() * 3) : 0;
      durationDays = 1 + Math.floor(rng() * 4);
      severityLevel = rng() < 0.7 ? 3 : 2;
      onsetSudden = rng() < 0.75 ? 1 : 0;
      symptoms.chest_pain = rng() < 0.8 ? 1 : 0;
      symptoms.breathing_difficulty = rng() < 0.78 ? 1 : 0;
      symptoms.dizziness = rng() < 0.45 ? 1 : 0;
      symptoms.fatigue = rng() < 0.5 ? 1 : 0;
      symptoms.nausea = rng() < 0.25 ? 1 : 0;
    } else if (archetypeRoll < 0.44) {
      // Febrile infectious / respiratory cluster
      age = 19 + Math.floor(rng() * 58);
      comorbidityCount = rng() < 0.35 ? 1 + Math.floor(rng() * 2) : 0;
      durationDays = 2 + Math.floor(rng() * 8);
      severityLevel = rng() < 0.3 ? 3 : rng() < 0.75 ? 2 : 1;
      onsetSudden = rng() < 0.35 ? 1 : 0;
      symptoms.fever = rng() < 0.9 ? 1 : 0;
      symptoms.cough = rng() < 0.72 ? 1 : 0;
      symptoms.fatigue = rng() < 0.75 ? 1 : 0;
      symptoms.headache = rng() < 0.55 ? 1 : 0;
      symptoms.joint_pain = rng() < 0.4 ? 1 : 0;
      symptoms.breathing_difficulty = rng() < 0.22 ? 1 : 0;
    } else if (archetypeRoll < 0.60) {
      // Gastrointestinal cluster
      age = 18 + Math.floor(rng() * 55);
      comorbidityCount = rng() < 0.25 ? 1 : 0;
      durationDays = 1 + Math.floor(rng() * 6);
      severityLevel = rng() < 0.25 ? 3 : rng() < 0.7 ? 2 : 1;
      onsetSudden = rng() < 0.45 ? 1 : 0;
      symptoms.abdominal_pain = rng() < 0.85 ? 1 : 0;
      symptoms.nausea = rng() < 0.82 ? 1 : 0;
      symptoms.vomiting = rng() < 0.62 ? 1 : 0;
      symptoms.fever = rng() < 0.35 ? 1 : 0;
      symptoms.dizziness = rng() < 0.3 ? 1 : 0;
    } else if (archetypeRoll < 0.74) {
      // Neurological / vascular warning cluster
      age = 30 + Math.floor(rng() * 52);
      comorbidityCount = rng() < 0.5 ? 1 + Math.floor(rng() * 2) : 0;
      durationDays = 1 + Math.floor(rng() * 5);
      severityLevel = rng() < 0.55 ? 3 : 2;
      onsetSudden = rng() < 0.65 ? 1 : 0;
      symptoms.headache = rng() < 0.9 ? 1 : 0;
      symptoms.dizziness = rng() < 0.75 ? 1 : 0;
      symptoms.nausea = rng() < 0.4 ? 1 : 0;
      symptoms.fatigue = rng() < 0.4 ? 1 : 0;
    } else if (archetypeRoll < 0.88) {
      // Dermatologic / musculoskeletal moderate-to-mild cluster
      age = 18 + Math.floor(rng() * 50);
      comorbidityCount = rng() < 0.2 ? 1 : 0;
      durationDays = 2 + Math.floor(rng() * 12);
      severityLevel = rng() < 0.15 ? 3 : rng() < 0.55 ? 2 : 1;
      onsetSudden = rng() < 0.2 ? 1 : 0;
      symptoms.skin_rash = rng() < 0.72 ? 1 : 0;
      symptoms.joint_pain = rng() < 0.68 ? 1 : 0;
      symptoms.fever = rng() < 0.25 ? 1 : 0;
      symptoms.fatigue = rng() < 0.35 ? 1 : 0;
    } else {
      // Routine mild viral / wellness presentation
      age = 18 + Math.floor(rng() * 44);
      comorbidityCount = 0;
      durationDays = 1 + Math.floor(rng() * 3);
      severityLevel = 1;
      onsetSudden = 0;
      symptoms.cough = rng() < 0.55 ? 1 : 0;
      symptoms.headache = rng() < 0.45 ? 1 : 0;
      symptoms.fatigue = rng() < 0.4 ? 1 : 0;
      symptoms.joint_pain = rng() < 0.2 ? 1 : 0;
    }

    // Ensure at least one symptom is active
    const activeCount = Object.values(symptoms).reduce<number>((sum, v) => sum + v, 0);
    if (activeCount === 0) {
      symptoms.fatigue = 1;
    }

    // Latent clinical severity score with realistic stochastic noise
    // so test accuracy is genuine and never trivially 100%
    const latentScore =
      symptoms.chest_pain * 2.5 +
      symptoms.breathing_difficulty * 2.4 +
      symptoms.dizziness * 1.15 +
      symptoms.vomiting * 1.0 +
      symptoms.fever * 0.9 +
      symptoms.abdominal_pain * 0.85 +
      symptoms.headache * 0.55 +
      symptoms.cough * 0.35 +
      symptoms.nausea * 0.4 +
      symptoms.fatigue * 0.35 +
      symptoms.joint_pain * 0.35 +
      symptoms.skin_rash * 0.3 +
      (severityLevel === 3 ? 2.1 : severityLevel === 2 ? 0.95 : 0.1) +
      onsetSudden * 0.75 +
      Math.min(durationDays, 10) * 0.12 +
      (age >= 65 ? 0.85 : age >= 50 ? 0.4 : 0) +
      comorbidityCount * 0.65 +
      (rng() - 0.5) * 1.65; // realistic clinical variability noise

    let riskCategory = RiskCategory.LOW;
    if (latentScore >= 5.3) {
      riskCategory = RiskCategory.ELEVATED;
    } else if (latentScore >= 2.7) {
      riskCategory = RiskCategory.MODERATE;
    }

    rows.push({
      caseId: `SYN-${String(i + 1).padStart(4, '0')}`,
      age,
      comorbidityCount,
      durationDays,
      severityLevel,
      onsetSudden,
      symptoms,
      riskCategory,
    });
  }

  return rows;
}
