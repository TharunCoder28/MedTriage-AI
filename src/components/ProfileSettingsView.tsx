import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, Server } from 'lucide-react';
import { UserRole } from '../core/types';
import { api } from '../services/api';
import type { AuthUser, HealthStatusResponse, PatientProfileRecord } from '../types/api';

interface ProfileSettingsViewProps {
  user: AuthUser;
  patientProfile: PatientProfileRecord | null;
  onProfileUpdated: () => void;
}

export function ProfileSettingsView({
  user,
  patientProfile,
  onProfileUpdated,
}: ProfileSettingsViewProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [age, setAge] = useState(String(patientProfile?.age ?? 30));
  const [sex, setSex] = useState(patientProfile?.sex ?? '');
  const [contactPhone, setContactPhone] = useState(patientProfile?.contactPhone ?? '');
  const [lifestyleInfo, setLifestyleInfo] = useState(patientProfile?.lifestyleInfo ?? '');
  const [existingConditions, setExistingConditions] = useState(
    patientProfile?.medicalHistory?.existingConditions ?? ''
  );
  const [currentMedications, setCurrentMedications] = useState(
    patientProfile?.medicalHistory?.currentMedications ?? ''
  );
  const [knownAllergies, setKnownAllergies] = useState(
    patientProfile?.medicalHistory?.knownAllergies ?? ''
  );
  const [previousSurgeries, setPreviousSurgeries] = useState(
    patientProfile?.medicalHistory?.previousSurgeries ?? ''
  );
  const [familyHistory, setFamilyHistory] = useState(
    patientProfile?.medicalHistory?.familyHistory ?? ''
  );

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatusResponse | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => null);
  }, []);

  async function handleSavePatientProfile(e: FormEvent) {
    e.preventDefault();
    if (!patientProfile) return;
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      await api.updatePatientProfile(patientProfile.id, {
        fullName,
        age: Number(age),
        sex,
        contactPhone,
        lifestyleInfo,
        existingConditions,
        currentMedications,
        knownAllergies,
        previousSurgeries,
        familyHistory,
      });
      setSaved(true);
      onProfileUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Profile &amp; System Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your clinical account information and review runtime architecture safeguards.
        </p>
      </div>

      {user.role === UserRole.PATIENT && patientProfile ? (
        <form
          onSubmit={handleSavePatientProfile}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Patient Health Profile ({patientProfile.patientCode})
            </h2>
            <span className="text-xs text-slate-500">AES-256-GCM Encrypted Medical History</span>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
          {saved && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Health profile updated successfully.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-age" className="block text-xs font-medium text-slate-700 mb-1">
                Age
              </label>
              <input
                id="prof-age"
                type="number"
                min={1}
                max={120}
                required
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-sex" className="block text-xs font-medium text-slate-700 mb-1">
                Sex
              </label>
              <select
                id="prof-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">Prefer not to say</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Contact Phone
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-life" className="block text-xs font-medium text-slate-700 mb-1">
                Lifestyle Information
              </label>
              <input
                id="prof-life"
                type="text"
                value={lifestyleInfo}
                onChange={(e) => setLifestyleInfo(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-cond" className="block text-xs font-medium text-slate-700 mb-1">
                Existing Medical Conditions
              </label>
              <input
                id="prof-cond"
                type="text"
                value={existingConditions}
                onChange={(e) => setExistingConditions(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-meds" className="block text-xs font-medium text-slate-700 mb-1">
                Current Medications
              </label>
              <input
                id="prof-meds"
                type="text"
                value={currentMedications}
                onChange={(e) => setCurrentMedications(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prof-allergy" className="block text-xs font-medium text-slate-700 mb-1">
                Known Allergies
              </label>
              <input
                id="prof-allergy"
                type="text"
                value={knownAllergies}
                onChange={(e) => setKnownAllergies(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-surg" className="block text-xs font-medium text-slate-700 mb-1">
                Previous Surgeries
              </label>
              <input
                id="prof-surg"
                type="text"
                value={previousSurgeries}
                onChange={(e) => setPreviousSurgeries(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-fam" className="block text-xs font-medium text-slate-700 mb-1">
                Family Medical History
              </label>
              <input
                id="prof-fam"
                type="text"
                value={familyHistory}
                onChange={(e) => setFamilyHistory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-60"
            >
              {saving ? 'Saving Profile...' : 'Save Health Profile'}
            </button>
          </div>
        </form>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Account Details</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Full Name</dt>
              <dd className="font-medium text-slate-900">{user.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Email</dt>
              <dd className="font-mono text-xs text-slate-900">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Role</dt>
              <dd className="font-medium text-slate-900">{user.role}</dd>
            </div>
            {user.specialty && (
              <div>
                <dt className="text-xs text-slate-500">Clinical Specialty</dt>
                <dd className="font-medium text-slate-900">
                  {user.specialty} · {user.department}
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* Honest Runtime & Security Architecture Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Server className="w-4 h-4 text-teal-700" aria-hidden="true" />
          <span>Active Runtime &amp; Integration Transparency</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-600">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-semibold text-slate-900">Active Server Environment</div>
            <p>
              {health?.runtime ??
                'Express + SQLite Development Runtime (FastAPI/PostgreSQL specs in /backend)'}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div className="font-semibold text-slate-900">Gemini NLP Server Status</div>
            <p>
              {health?.geminiConfigured
                ? 'Configured via server-side GEMINI_API_KEY (Interactions API).'
                : 'GEMINI_API_KEY not set in environment; deterministic clinical rule NLP parser is active.'}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>In-memory JWT Bearer authentication · AES-256-GCM encrypted records</span>
          </span>
          <a
            href="/api/docs"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-teal-700 hover:underline"
          >
            OpenAPI Spec (/api/docs)
          </a>
        </div>
      </section>
    </div>
  );
}
