import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  ArrowUpDown,
  CheckCircle2,
  ClipboardCheck,
  Search,
  UserCheck,
} from 'lucide-react';
import { AssessmentStatus, SYMPTOM_LABELS, TriageLevel } from '../core/types';
import { api } from '../services/api';
import type { AssessmentRecord, DoctorQueueResponse } from '../types/api';
import { ShapPanel } from './ShapPanel';
import { TriageIndicator, formatStatusText } from './TriageBadge';

interface DoctorDashboardProps {
  data: DoctorQueueResponse | null;
  loading: boolean;
  onSelectCase: (assessment: AssessmentRecord) => void;
  onRefresh: () => void;
}

const LEVEL_RANK: Record<TriageLevel, number> = {
  [TriageLevel.RED]: 1,
  [TriageLevel.ORANGE]: 2,
  [TriageLevel.YELLOW]: 3,
  [TriageLevel.GREEN]: 4,
};

export function DoctorDashboard({
  data,
  loading,
  onSelectCase,
  onRefresh,
}: DoctorDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'ALL' | TriageLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'REVIEWED'>('ALL');
  const [sortBy, setSortBy] = useState<'urgency' | 'newest'>('urgency');

  const filteredQueue = useMemo(() => {
    const queue = data?.queue ?? [];
    const q = searchQuery.trim().toLowerCase();
    const list = queue.filter((item) => {
      if (levelFilter !== 'ALL' && item.finalTriageLevel !== levelFilter) return false;
      if (statusFilter === 'PENDING' && item.status === AssessmentStatus.REVIEWED) return false;
      if (statusFilter === 'REVIEWED' && item.status !== AssessmentStatus.REVIEWED) return false;
      if (!q) return true;
      return (
        item.patientName.toLowerCase().includes(q) ||
        item.patientCode.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.rawSymptomText.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'urgency') {
        const diff = LEVEL_RANK[a.finalTriageLevel] - LEVEL_RANK[b.finalTriageLevel];
        if (diff !== 0) return diff;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [data, searchQuery, levelFilter, statusFilter, sortBy]);

  const summary = data?.summary ?? {
    totalPatients: 0,
    pendingAssessments: 0,
    urgentCases: 0,
    completedReviews: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clinician Triage Queue</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Prioritized preliminary patient assessments awaiting medical staff confirmation.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Refresh Queue
        </button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Patients</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.totalPatients}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Pending Assessments</div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {summary.pendingAssessments}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Urgent Cases (Red / Orange)</div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {summary.urgentCases}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Completed Reviews</div>
          <div className="text-2xl font-bold text-teal-700 mt-1 tabular-nums">
            {summary.completedReviews}
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Patient ID, name, or symptoms..."
            aria-label="Search patient triage queue"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', TriageLevel.RED, TriageLevel.ORANGE, TriageLevel.YELLOW, TriageLevel.GREEN] as const).map(
              (lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    levelFilter === lvl
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl === 'ALL' ? 'All Levels' : lvl}
                </button>
              )
            )}
          </div>

          <select
            aria-label="Filter by review status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'REVIEWED')}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Awaiting Review</option>
            <option value="REVIEWED">Completed Reviews</option>
          </select>

          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'urgency' ? 'newest' : 'urgency'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sort: {sortBy === 'urgency' ? 'Urgency' : 'Newest'}</span>
          </button>
        </div>
      </div>

      {/* Patient Triage Queue Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-slate-500">Loading clinical triage queue...</div>
        ) : filteredQueue.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No patient assessments match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4">Reported Symptoms</th>
                  <th className="py-3 px-4">Triage Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Assigned Clinician</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredQueue.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{item.patientName}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {item.patientCode} · Age {item.patientAge}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="text-xs font-medium text-slate-900 truncate">
                        {(item.extractedSymptoms?.symptoms ?? [])
                          .map((s) => SYMPTOM_LABELS[s] ?? s)
                          .join(', ') || 'Unstructured prose'}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{item.rawSymptomText}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <TriageIndicator level={item.finalTriageLevel} compact />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {formatStatusText(item.status)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {item.assignedDoctor?.fullName ?? 'Unassigned'}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectCase(item)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
                      >
                        Review Case
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

interface PatientDetailsReviewProps {
  assessment: AssessmentRecord;
  onBack: () => void;
  onReviewed: (updated: AssessmentRecord) => void;
}

export function PatientDetailsReview({
  assessment,
  onBack,
  onReviewed,
}: PatientDetailsReviewProps) {
  const [finalLevel, setFinalLevel] = useState<TriageLevel>(assessment.finalTriageLevel);
  const [status, setStatus] = useState<AssessmentStatus>(
    assessment.status === AssessmentStatus.REVIEWED
      ? AssessmentStatus.REVIEWED
      : AssessmentStatus.REVIEWED
  );
  const [followUpStatus, setFollowUpStatus] = useState(
    assessment.clinicalReviews[0]?.followUpStatus ?? 'Prompt outpatient / tele-triage follow-up'
  );
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  async function handleSaveReview(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedSuccess(false);
    if (clinicalNotes.trim().length < 5) {
      setError('Please enter clinical observations (at least 5 characters) before saving.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.submitDoctorReview(assessment.id, {
        finalTriageLevel: finalLevel,
        status,
        followUpStatus,
        clinicalNotes,
      });
      setClinicalNotes('');
      setSavedSuccess(true);
      onReviewed(res.assessment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save clinical review.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Triage Queue</span>
        </button>
        <div className="flex items-center gap-3">
          <TriageIndicator level={assessment.finalTriageLevel} />
          <span className="text-xs font-mono text-slate-500 tabular-nums">{assessment.id}</span>
        </div>
      </div>

      {assessment.redFlagTriggered && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900">
          <AlertOctagon className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">Emergency Red-Flag Protocol Triggered</div>
            <p className="text-xs mt-0.5">
              Reasons: {assessment.redFlagReasons.join(' · ')}. Patient was shown immediate
              emergency care instructions.
            </p>
          </div>
        </div>
      )}

      {/* Patient Overview & Medical History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">{assessment.patientName}</h1>
              <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                {assessment.patientCode} · Age {assessment.patientAge}{' '}
                {assessment.patientSex ? `· ${assessment.patientSex}` : ''}
              </p>
            </div>
            <span className="text-xs text-slate-600">{formatStatusText(assessment.status)}</span>
          </div>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">Patient Symptom Narrative</h2>
            <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-4">
              {assessment.rawSymptomText}
            </p>
            <div className="text-xs text-slate-500 flex flex-wrap gap-3 pt-1">
              <span>Duration: {assessment.durationText}</span>
              <span>·</span>
              <span>Severity: {assessment.severity}</span>
              <span>·</span>
              <span>Onset: {assessment.onset}</span>
              <span>·</span>
              <span>
                NLP Engine: {assessment.extractedSymptoms?.extractionEngine ?? 'clinical-rule-nlp'}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">Extracted Symptoms</h2>
            <div className="flex flex-wrap gap-2">
              {(assessment.extractedSymptoms?.symptoms ?? []).map((sym) => (
                <span
                  key={sym}
                  className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 text-xs font-medium"
                >
                  {SYMPTOM_LABELS[sym] ?? sym}
                </span>
              ))}
            </div>
          </div>

          {assessment.medicalHistory && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">
                Encrypted Medical History (Decrypted for Attending Clinician)
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <dt className="text-slate-500">Existing Conditions</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {assessment.medicalHistory.existingConditions}
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <dt className="text-slate-500">Current Medications</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {assessment.medicalHistory.currentMedications}
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <dt className="text-slate-500">Known Allergies</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {assessment.medicalHistory.knownAllergies}
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <dt className="text-slate-500">Surgeries &amp; Family History</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {assessment.medicalHistory.previousSurgeries} ·{' '}
                    {assessment.medicalHistory.familyHistory}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        {/* AI Risk Assessment + Clinical Review Form */}
        <section className="lg:col-span-5 space-y-6">
          {assessment.riskPrediction && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  ML Risk Support Output
                </h2>
                <span className="text-xs font-mono text-slate-500">
                  {assessment.riskPrediction.modelVersion}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                {(['LOW', 'MODERATE', 'ELEVATED'] as const).map((cat) => {
                  const prob = assessment.riskPrediction!.classProbabilities[cat];
                  const active = assessment.riskPrediction!.riskCategory === cat;
                  return (
                    <div
                      key={cat}
                      className={`p-3 rounded-lg border ${
                        active ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="text-[11px] font-medium opacity-80">{cat}</div>
                      <div className="text-lg font-bold tabular-nums mt-0.5">
                        {(prob * 100).toFixed(1)}%
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                {assessment.riskPrediction.clinicalDisclaimer}
              </p>
            </div>
          )}

          {/* Clinical Review Form */}
          <form
            onSubmit={handleSaveReview}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Clinical Review &amp; Triage Confirmation
              </h2>
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {error}
              </div>
            )}
            {savedSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Clinical review recorded and audit trail updated.</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="rev-triage" className="block text-xs font-medium text-slate-700 mb-1">
                  Final Triage Status
                </label>
                <select
                  id="rev-triage"
                  value={finalLevel}
                  onChange={(e) => setFinalLevel(e.target.value as TriageLevel)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium bg-white"
                >
                  <option value={TriageLevel.RED}>RED – IMMEDIATE REVIEW</option>
                  <option value={TriageLevel.ORANGE}>ORANGE – URGENT REVIEW</option>
                  <option value={TriageLevel.YELLOW}>YELLOW – PRIORITY REVIEW</option>
                  <option value={TriageLevel.GREEN}>GREEN – ROUTINE REVIEW</option>
                </select>
              </div>
              <div>
                <label htmlFor="rev-status" className="block text-xs font-medium text-slate-700 mb-1">
                  Workflow Status
                </label>
                <select
                  id="rev-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AssessmentStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium bg-white"
                >
                  <option value={AssessmentStatus.REVIEWED}>REVIEWED (Confirmed)</option>
                  <option value={AssessmentStatus.IN_REVIEW}>IN REVIEW (Follow-up pending)</option>
                  <option value={AssessmentStatus.ESCALATED}>ESCALATED (Emergency)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="rev-followup" className="block text-xs font-medium text-slate-700 mb-1">
                Follow-up Disposition
              </label>
              <input
                id="rev-followup"
                type="text"
                value={followUpStatus}
                onChange={(e) => setFollowUpStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label htmlFor="rev-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Clinical Observations &amp; Rationale *
              </label>
              <textarea
                id="rev-notes"
                rows={4}
                required
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder="Document clinical rationale, triage confirmation, and recommended next evaluation steps..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-60 transition-colors"
            >
              <UserCheck className="w-4 h-4" aria-hidden="true" />
              <span>{saving ? 'Saving Review...' : 'Confirm Triage & Save Notes'}</span>
            </button>
          </form>
        </section>
      </div>

      {/* Explainable AI SHAP Visualization */}
      {assessment.riskPrediction && (
        <ShapPanel
          contributions={assessment.shapContributions}
          baseValue={assessment.riskPrediction.baseValue}
          predictedScore={assessment.riskPrediction.predictedScore}
          defaultAudience="doctor"
        />
      )}

      {/* Clinical Review Audit Trail */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Clinical Review &amp; Triage Audit History
        </h2>
        {assessment.clinicalReviews.length === 0 ? (
          <p className="text-sm text-slate-500">
            No clinician reviews recorded yet for this assessment.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {assessment.clinicalReviews.map((rev) => (
              <div key={rev.id} className="py-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    {rev.doctorName} ({rev.doctorSpecialty})
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {rev.previousTriageLevel} → {rev.confirmedTriageLevel} ·{' '}
                    {new Date(rev.reviewedAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-slate-700">{rev.clinicalNotes}</p>
                <div className="text-xs text-slate-500">Follow-up: {rev.followUpStatus}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
