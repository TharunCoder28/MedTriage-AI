import { useState, type FormEvent } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  CheckCircle2,
  ClipboardPlus,
  FileText,
  Info,
  Sparkles,
} from 'lucide-react';
import {
  STRUCTURED_SYMPTOMS,
  SYMPTOM_LABELS,
  type ExtractedSymptomPayload,
  type StructuredSymptom,
} from '../core/types';
import { api } from '../services/api';
import type { AssessmentRecord, AuthUser, PatientProfileRecord } from '../types/api';
import { ShapPanel } from './ShapPanel';
import { TriageIndicator, formatStatusText } from './TriageBadge';

interface PatientDashboardProps {
  user: AuthUser;
  assessments: AssessmentRecord[];
  loading: boolean;
  onStartNew: () => void;
  onOpenResult: (assessment: AssessmentRecord) => void;
}

export function PatientDashboard({
  user,
  assessments,
  loading,
  onStartNew,
  onOpenResult,
}: PatientDashboardProps) {
  return (
    <div className="space-y-8">
      <div className="bg-slate-900 text-white rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-teal-400">
            Patient Triage Portal · {user.patientCode ?? 'Active Record'}
          </p>
          <h1 className="text-2xl font-bold text-white">Welcome back, {user.fullName}</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Describe your current symptoms in everyday language to receive structured triage
            guidance and clinician review status. For acute emergencies, always call emergency
            services immediately.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartNew}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-teal-500 text-slate-950 text-sm font-semibold hover:bg-teal-400 transition-colors whitespace-nowrap shrink-0"
        >
          <ClipboardPlus className="w-4 h-4" aria-hidden="true" />
          <span>Start New Assessment</span>
        </button>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Your Assessment History</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {assessments.length} {assessments.length === 1 ? 'submission' : 'submissions'}
          </span>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
            Loading your clinical assessments...
          </div>
        ) : assessments.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900">No symptom assessments yet</p>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Start a new triage intake to record your symptoms and receive clinician-reviewed
              guidance.
            </p>
            <button
              type="button"
              onClick={onStartNew}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              Start First Assessment
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {assessments.map((asm) => (
              <div
                key={asm.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <TriageIndicator level={asm.finalTriageLevel} />
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {asm.id} · {new Date(asm.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 line-clamp-2">
                    {asm.rawSymptomText}
                  </p>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span>Status: {formatStatusText(asm.status)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Assigned clinician: {asm.assignedDoctor?.fullName ?? 'Triage Pool'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenResult(asm)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 self-start md:self-center"
                >
                  View Explanation &amp; Status
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface SymptomAssessmentFormProps {
  profile: PatientProfileRecord | null;
  onCancel: () => void;
  onSubmitted: (assessment: AssessmentRecord) => void;
}

export function SymptomAssessmentForm({
  profile,
  onCancel,
  onSubmitted,
}: SymptomAssessmentFormProps) {
  const [rawText, setRawText] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState<StructuredSymptom[]>([]);
  const [durationDays, setDurationDays] = useState<number>(1);
  const [durationText, setDurationText] = useState('1 day');
  const [severity, setSeverity] = useState<'mild' | 'moderate' | 'severe'>('moderate');
  const [onset, setOnset] = useState<'sudden' | 'gradual' | 'not specified'>('gradual');

  const [extracted, setExtracted] = useState<ExtractedSymptomPayload | null>(null);
  const [extractionNote, setExtractionNote] = useState<string | null>(null);
  const [confirmedExtraction, setConfirmedExtraction] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleSymptom = (sym: StructuredSymptom) => {
    setSelectedSymptoms((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  async function handleExtractNlp(useGemini = true) {
    setError(null);
    setExtractionNote(null);
    if (rawText.trim().length < 5) {
      setError('Please write a brief description of your symptoms before extracting.');
      return;
    }
    setExtracting(true);
    try {
      const res = await api.extractSymptoms(rawText, useGemini);
      applyExtractedPayload(res.extracted, res.warning);
    } catch (err) {
      const errWithPayload = err as Error & {
        payload?: { deterministicFallback?: ExtractedSymptomPayload };
      };
      if (errWithPayload.payload?.deterministicFallback) {
        applyExtractedPayload(
          errWithPayload.payload.deterministicFallback,
          `${errWithPayload.message}. Showing deterministic clinical rule parser output instead.`
        );
      } else {
        setError(err instanceof Error ? err.message : 'Symptom extraction failed.');
      }
    } finally {
      setExtracting(false);
    }
  }

  function applyExtractedPayload(payload: ExtractedSymptomPayload, note: string | null) {
    setExtracted(payload);
    setExtractionNote(note);
    setConfirmedExtraction(!payload.requires_clarification);
    if (payload.symptoms.length > 0) {
      setSelectedSymptoms((prev) => Array.from(new Set([...prev, ...payload.symptoms])));
    }
    if (payload.duration_days && payload.duration_days > 0) {
      setDurationDays(payload.duration_days);
      setDurationText(payload.duration);
    }
    if (payload.severity !== 'not specified') {
      setSeverity(payload.severity);
    }
    if (payload.onset !== 'not specified') {
      setOnset(payload.onset);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (rawText.trim().length < 4 && selectedSymptoms.length === 0) {
      setError('Please describe your symptoms or select at least one structured symptom.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.submitAssessment({
        rawSymptomText: rawText,
        selectedSymptoms,
        durationText,
        durationDays,
        severity,
        onset,
        confirmedExtracted: extracted,
        medicalHistoryMentions: extracted?.medical_history ?? [],
      });
      onSubmitted(res.assessment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit assessment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Symptom Triage Assessment</h1>
          <p className="text-sm text-slate-600 mt-1">
            Describe what you are experiencing in plain language, confirm extracted symptoms, and
            submit for clinician-reviewed prioritization.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </button>
      </div>

      {/* Emergency notice */}
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900">
        <AlertOctagon className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <span className="font-semibold">Emergency Warning:</span> If you are experiencing severe
          chest pain, extreme difficulty breathing, sudden confusion, or severe bleeding, call
          emergency services immediately. Do not wait for an online assessment.
        </div>
      </div>

      {profile && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-slate-900">Patient Profile Summary:</span>
          <span>ID: {profile.patientCode}</span>
          <span>·</span>
          <span>Age: {profile.age}</span>
          <span>·</span>
          <span>Conditions: {profile.medicalHistory?.existingConditions || 'None'}</span>
          <span>·</span>
          <span>Allergies: {profile.medicalHistory?.knownAllergies || 'None'}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Natural Language Input + NLP Extraction */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label htmlFor="symptom-prose" className="text-base font-semibold text-slate-900">
              1. Describe your symptoms in your own words
            </label>
            <button
              type="button"
              onClick={() =>
                setRawText(
                  'I have had a fever for three days, persistent headache, body pain, and occasional dizziness.'
                )
              }
              className="text-xs font-medium text-teal-700 hover:underline self-start sm:self-auto"
            >
              Insert sample description
            </button>
          </div>

          <textarea
            id="symptom-prose"
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Example: I have had a fever for three days, persistent headache, body pain, and occasional dizziness."
            className="w-full px-4 py-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={extracting}
              onClick={() => handleExtractNlp(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
              <span>{extracting ? 'Extracting Symptoms...' : 'Extract Symptoms with NLP'}</span>
            </button>
            <span className="text-xs text-slate-500">
              Normalizes free text into structured JSON without inventing missing facts.
            </span>
          </div>

          {extracted && (
            <div className="mt-4 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  Extracted Structured Intake ({extracted.extraction_engine})
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmedExtraction}
                    onChange={(e) => setConfirmedExtraction(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                  />
                  <span>I confirm this extracted information is accurate</span>
                </label>
              </div>

              {extractionNote && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                  {extractionNote}
                </p>
              )}

              <pre className="text-xs font-mono bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto">
                {JSON.stringify(
                  {
                    symptoms: extracted.symptoms,
                    duration: extracted.duration,
                    severity: extracted.severity,
                    medical_history: extracted.medical_history,
                    requires_clarification: extracted.requires_clarification,
                  },
                  null,
                  2
                )}
              </pre>

              {extracted.requires_clarification && extracted.clarification_questions.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1 text-xs text-amber-900">
                  <div className="font-semibold">Clarification needed before confirmation:</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {extracted.clarification_questions.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Step 2: Structured Symptom Checklist */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            2. Confirm or select structured symptoms
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {STRUCTURED_SYMPTOMS.map((sym) => {
              const active = selectedSymptoms.includes(sym);
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => toggleSymptom(sym)}
                  aria-pressed={active}
                  className={`px-3 py-2.5 rounded-lg border text-xs font-medium text-left transition-colors ${
                    active
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {SYMPTOM_LABELS[sym]}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3">
            <div>
              <label htmlFor="sym-duration" className="block text-xs font-medium text-slate-700 mb-1">
                Duration (days)
              </label>
              <input
                id="sym-duration"
                type="number"
                min={1}
                max={90}
                value={durationDays}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  setDurationDays(val);
                  setDurationText(`${val} ${val === 1 ? 'day' : 'days'}`);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label htmlFor="sym-severity" className="block text-xs font-medium text-slate-700 mb-1">
                Overall Severity
              </label>
              <select
                id="sym-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as 'mild' | 'moderate' | 'severe')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="mild">Mild</option>
                <option value="moderate">Moderate</option>
                <option value="severe">Severe</option>
              </select>
            </div>

            <div>
              <label htmlFor="sym-onset" className="block text-xs font-medium text-slate-700 mb-1">
                Symptom Onset
              </label>
              <select
                id="sym-onset"
                value={onset}
                onChange={(e) => setOnset(e.target.value as 'sudden' | 'gradual' | 'not specified')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="gradual">Gradual</option>
                <option value="sudden">Sudden</option>
                <option value="not specified">Not sure</option>
              </select>
            </div>
          </div>
        </section>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-60 transition-colors"
          >
            {submitting ? 'Submitting Triage Assessment...' : 'Submit Assessment for Review'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface AssessmentResultViewProps {
  assessment: AssessmentRecord;
  onBack: () => void;
}

export function AssessmentResultView({ assessment, onBack }: AssessmentResultViewProps) {
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to My Assessments</span>
        </button>
        <span className="text-xs font-mono text-slate-500 tabular-nums">
          {assessment.id} · Submitted {new Date(assessment.createdAt).toLocaleString()}
        </span>
      </div>

      {/* Immediate RED emergency banner */}
      {assessment.redFlagTriggered && (
        <div
          role="alert"
          className="bg-red-950 text-white border border-red-800 rounded-xl p-6 space-y-3"
        >
          <div className="flex items-center gap-2.5 text-red-300 font-bold text-base">
            <AlertOctagon className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>URGENT EMERGENCY SAFETY GUIDANCE</span>
          </div>
          <p className="text-sm leading-relaxed text-red-50">{assessment.emergencyGuidance}</p>
          {assessment.redFlagReasons.length > 0 && (
            <div className="text-xs text-red-200">
              Triggered safety indicators: {assessment.redFlagReasons.join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* Triage Priority & Clinician Review Status */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500">Current Triage Classification</div>
            <TriageIndicator level={assessment.finalTriageLevel} />
          </div>
          <div className="text-sm text-slate-700">
            <div className="text-xs text-slate-500">Clinician Review Status</div>
            <div className="font-semibold text-slate-900">{formatStatusText(assessment.status)}</div>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            Understandable Assessment Summary
          </h2>
          <p className="text-sm text-slate-700 leading-relaxed">{assessment.patientExplanation}</p>
        </div>

        {assessment.clinicalReviews.length > 0 && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>
                Confirmed by {assessment.clinicalReviews[0].doctorName} (
                {assessment.clinicalReviews[0].doctorSpecialty})
              </span>
            </div>
            <p className="text-sm text-emerald-900">{assessment.clinicalReviews[0].clinicalNotes}</p>
            <div className="text-xs text-emerald-800">
              Follow-up plan: {assessment.clinicalReviews[0].followUpStatus}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <FileText className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Confirmed Symptoms &amp; Intake</span>
            </div>
            <p className="text-xs text-slate-600">{assessment.rawSymptomText}</p>
            <div className="text-xs text-slate-500">
              Duration: {assessment.durationText} · Severity: {assessment.severity} · Onset:{' '}
              {assessment.onset}
            </div>
          </div>

          {assessment.riskPrediction && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-semibold text-slate-900">
                Demonstration ML Acuity Support Output
              </div>
              <div className="text-sm font-semibold text-slate-900">
                Model Category: {assessment.riskPrediction.riskCategory}
              </div>
              <p className="text-xs text-slate-600">
                {assessment.riskPrediction.clinicalDisclaimer}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Patient-Friendly SHAP Panel */}
      {assessment.riskPrediction && (
        <ShapPanel
          contributions={assessment.shapContributions}
          baseValue={assessment.riskPrediction.baseValue}
          predictedScore={assessment.riskPrediction.predictedScore}
          defaultAudience="patient"
        />
      )}

      <div className="flex items-start gap-2.5 p-4 bg-white border border-slate-200 rounded-xl text-xs text-slate-600">
        <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          This assessment is preliminary clinical decision-support only. It is not a medical
          diagnosis and does not prescribe treatment. All triage classifications are reviewed by
          authorized medical staff.
        </p>
      </div>
    </div>
  );
}
