import { GoogleGenAI } from '@google/genai';
import { extractSymptomsDeterministic, normalizeSymptomList } from '../src/core/nlpParser';
import {
  STRUCTURED_SYMPTOMS,
  type ExtractedSymptomPayload,
  type RiskPredictionOutput,
  type TriageEvaluation,
} from '../src/core/types';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0 || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function isGeminiConfigured(): boolean {
  return getGeminiClient() !== null;
}

export async function extractSymptomsWithAi(
  symptomText: string,
  preferGemini = true
): Promise<{ payload: ExtractedSymptomPayload; geminiUsed: boolean; warning?: string }> {
  const client = preferGemini ? getGeminiClient() : null;

  if (!client) {
    const fallback = extractSymptomsDeterministic(symptomText);
    return {
      payload: fallback,
      geminiUsed: false,
      warning: preferGemini
        ? 'Gemini API key not configured on server; used deterministic clinical NLP rule parser.'
        : undefined,
    };
  }

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: { thinking_level: 'minimal' },
      system_instruction:
        'You are a clinical intake NLP parser. Extract ONLY facts explicitly stated in the patient description. Never invent missing medical history, duration, or severity. Map symptoms strictly to the canonical list when applicable: ' +
        STRUCTURED_SYMPTOMS.join(', ') +
        '. If duration or severity is missing, set "not specified" and set requires_clarification to true with concise clarifying questions.',
      input: `Extract structured clinical intake data from this patient message:\n"${symptomText}"`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            symptoms: {
              type: 'array',
              items: { type: 'string' },
            },
            raw_mentions: {
              type: 'array',
              items: { type: 'string' },
            },
            duration: { type: 'string' },
            duration_days: { type: 'integer' },
            severity: { type: 'string' },
            onset: { type: 'string' },
            medical_history: {
              type: 'array',
              items: { type: 'string' },
            },
            requires_clarification: { type: 'boolean' },
            clarification_questions: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: [
            'symptoms',
            'duration',
            'severity',
            'medical_history',
            'requires_clarification',
          ],
        },
      },
    });

    const rawOutput = interaction.output_text?.trim();
    if (!rawOutput) {
      throw new Error('Empty response received from Gemini Interactions API.');
    }

    const parsed = JSON.parse(rawOutput) as {
      symptoms?: string[];
      raw_mentions?: string[];
      duration?: string;
      duration_days?: number | null;
      severity?: string;
      onset?: string;
      medical_history?: string[];
      requires_clarification?: boolean;
      clarification_questions?: string[];
    };

    const normalizedSymptoms = normalizeSymptomList(parsed.symptoms ?? []);
    const det = extractSymptomsDeterministic(symptomText);
    const mergedSymptoms = Array.from(new Set([...normalizedSymptoms, ...det.symptoms]));

    const rawSeverity = (parsed.severity ?? 'not specified').toLowerCase();
    const severity: ExtractedSymptomPayload['severity'] =
      rawSeverity === 'mild' || rawSeverity === 'moderate' || rawSeverity === 'severe'
        ? rawSeverity
        : det.severity;

    const rawOnset = (parsed.onset ?? 'not specified').toLowerCase();
    const onset: ExtractedSymptomPayload['onset'] =
      rawOnset === 'sudden' || rawOnset === 'gradual' ? rawOnset : det.onset;

    const duration =
      parsed.duration && parsed.duration.trim().length > 0 ? parsed.duration : det.duration;
    const durationDays =
      typeof parsed.duration_days === 'number' && parsed.duration_days > 0
        ? parsed.duration_days
        : det.duration_days;

    const questions =
      parsed.clarification_questions && parsed.clarification_questions.length > 0
        ? parsed.clarification_questions
        : det.clarification_questions;

    return {
      geminiUsed: true,
      payload: {
        symptoms: mergedSymptoms,
        raw_mentions: parsed.raw_mentions ?? det.raw_mentions,
        duration,
        duration_days: durationDays,
        severity,
        onset,
        medical_history: parsed.medical_history ?? det.medical_history,
        requires_clarification: Boolean(parsed.requires_clarification || questions.length > 0),
        clarification_questions: questions,
        extraction_engine: 'gemini-3.5-flash-lite',
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gemini request failed';
    throw new Error(`Gemini NLP extraction failed: ${message}`);
  }
}

export async function generatePatientExplanation(params: {
  symptoms: string[];
  triage: TriageEvaluation;
  mlPrediction: RiskPredictionOutput;
}): Promise<{ explanation: string; geminiUsed: boolean }> {
  // Safety boundary: NEVER allow LLM to modify ML category or triage emergency guidance
  const safeBaseline = params.triage.redFlagTriggered
    ? 'Your submission flagged potential emergency warning signs. Please seek immediate in-person medical evaluation or call emergency services right away rather than waiting for an online review.'
    : `Your intake recorded ${params.symptoms.map((s) => s.replace(/_/g, ' ')).join(', ') || 'your reported symptoms'}. Based on clinical triage protocols and our demonstration decision-support model, your case is categorized as ${params.triage.triageTitle} and has been placed in the clinician review queue. A licensed medical professional will verify all findings before any clinical recommendations are made.`;

  const client = getGeminiClient();
  if (!client || params.triage.redFlagTriggered) {
    // Always preserve exact emergency wording without LLM improvisation on RED flags
    return { explanation: safeBaseline, geminiUsed: false };
  }

  try {
    const topFactors = params.mlPrediction.shapContributions
      .slice(0, 3)
      .map((c) => c.patientSummary)
      .join(' ');

    const interaction = await Promise.race([
      client.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction:
          'You are a calm, reassuring healthcare intake communicator. Summarize the preliminary triage status in 2-3 clear sentences for a patient. NEVER diagnose a disease, NEVER prescribe medication, NEVER invent probabilities, and ALWAYS emphasize that a qualified clinician will review the assessment.',
        input: `Triage priority: ${params.triage.triageTitle}. Reported symptoms: ${params.symptoms.join(', ')}. Key factors noted by the decision-support model: ${topFactors}. Write a calm 2-3 sentence patient-friendly summary.`,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
    ]);

    const text = interaction?.output_text?.trim();
    if (!text) return { explanation: safeBaseline, geminiUsed: false };
    return { explanation: text, geminiUsed: true };
  } catch {
    return { explanation: safeBaseline, geminiUsed: false };
  }
}
