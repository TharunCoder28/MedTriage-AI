import { useState, type FormEvent } from 'react';
import { ArrowLeft, Lock, ShieldAlert, UserPlus } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import type { AuthUser } from '../types/api';

interface AuthPagesProps {
  mode: 'login' | 'register';
  onSwitchMode: (mode: 'login' | 'register') => void;
  onBackHome: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

const DEMO_ACCOUNTS = [
  {
    label: 'Patient (Maya Patel)',
    email: 'maya.patel@medtriage.demo',
    role: 'PATIENT',
  },
  {
    label: 'Doctor (Dr. Sarah Jenkins)',
    email: 'dr.sarah.jenkins@medtriage.demo',
    role: 'DOCTOR',
  },
  {
    label: 'Admin (Dr. Claire Holloway)',
    email: 'admin@medtriage.demo',
    role: 'ADMIN',
  },
];

export function AuthPages({
  mode,
  onSwitchMode,
  onBackHome,
  onAuthenticated,
}: AuthPagesProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('32');
  const [sex, setSex] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [existingConditions, setExistingConditions] = useState('');
  const [currentMedications, setCurrentMedications] = useState('');
  const [knownAllergies, setKnownAllergies] = useState('');
  const [previousSurgeries, setPreviousSurgeries] = useState('');
  const [familyHistory, setFamilyHistory] = useState('');
  const [lifestyleInfo, setLifestyleInfo] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(email, password);
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoSignIn(demoEmail: string) {
    setError(null);
    setEmail(demoEmail);
    setPassword('MedTriageDemo!2026');
    setLoading(true);
    try {
      const res = await api.login(demoEmail, 'MedTriageDemo!2026');
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.register({
        email,
        password,
        fullName,
        age: Number(age),
        sex: sex || undefined,
        contactPhone: contactPhone || undefined,
        existingConditions: existingConditions || 'None',
        currentMedications: currentMedications || 'None',
        knownAllergies: knownAllergies || 'None',
        previousSurgeries: previousSurgeries || 'None',
        familyHistory: familyHistory || 'None',
        lifestyleInfo: lifestyleInfo || '',
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to MedTriage AI</span>
        </button>
        <div className="text-xs text-slate-500">
          {mode === 'login' ? 'Secure Portal Sign In' : 'New Patient Registration'}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-slate-900">
              {mode === 'login' ? 'Sign in to MedTriage AI' : 'Create a Patient Health Profile'}
            </h1>
            <p className="text-sm text-slate-600">
              {mode === 'login'
                ? 'Access your patient assessments, clinician triage queue, or administrative analytics.'
                : 'Complete your intake demographics and baseline medical history for accurate triage support.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'login' ? (
            <>
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1">
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@hospital.org"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>
                <div>
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="text-xs font-medium text-slate-500">
                  Demonstration Portal Quick Sign-In (Synthetic Test Accounts)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      disabled={loading}
                      onClick={() => handleDemoSignIn(acc.email)}
                      className="text-left p-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 transition-colors"
                    >
                      <div className="text-xs font-semibold text-slate-900">{acc.role}</div>
                      <div className="text-xs text-slate-600 truncate mt-0.5">{acc.label}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="text-sm text-slate-600 text-center pt-2">
                New patient?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onSwitchMode('register');
                  }}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  Register and create health profile
                </button>
              </div>
            </>
          ) : (
            <>
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700 mb-1">
                      Full name *
                    </label>
                    <input
                      id="reg-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700 mb-1">
                      Email address *
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex.morgan@example.com"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700 mb-1">
                      Password (min 8 chars) *
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-age" className="block text-sm font-medium text-slate-700 mb-1">
                      Age *
                    </label>
                    <input
                      id="reg-age"
                      type="number"
                      min={1}
                      max={120}
                      required
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-sex" className="block text-sm font-medium text-slate-700 mb-1">
                      Sex (optional)
                    </label>
                    <select
                      id="reg-sex"
                      value={sex}
                      onChange={(e) => setSex(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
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
                    <label htmlFor="reg-phone" className="block text-sm font-medium text-slate-700 mb-1">
                      Contact phone
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="+1 (555) 010-2040"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-lifestyle" className="block text-sm font-medium text-slate-700 mb-1">
                      Lifestyle information
                    </label>
                    <input
                      id="reg-lifestyle"
                      type="text"
                      value={lifestyleInfo}
                      onChange={(e) => setLifestyleInfo(e.target.value)}
                      placeholder="Non-smoker, regular exercise"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-cond" className="block text-sm font-medium text-slate-700 mb-1">
                      Existing medical conditions
                    </label>
                    <input
                      id="reg-cond"
                      type="text"
                      value={existingConditions}
                      onChange={(e) => setExistingConditions(e.target.value)}
                      placeholder="e.g., Asthma, Hypertension, or None"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-meds" className="block text-sm font-medium text-slate-700 mb-1">
                      Current medications
                    </label>
                    <input
                      id="reg-meds"
                      type="text"
                      value={currentMedications}
                      onChange={(e) => setCurrentMedications(e.target.value)}
                      placeholder="e.g., Metformin 500mg, or None"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="reg-allergies" className="block text-sm font-medium text-slate-700 mb-1">
                      Known allergies
                    </label>
                    <input
                      id="reg-allergies"
                      type="text"
                      value={knownAllergies}
                      onChange={(e) => setKnownAllergies(e.target.value)}
                      placeholder="None"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-surg" className="block text-sm font-medium text-slate-700 mb-1">
                      Previous surgeries
                    </label>
                    <input
                      id="reg-surg"
                      type="text"
                      value={previousSurgeries}
                      onChange={(e) => setPreviousSurgeries(e.target.value)}
                      placeholder="None"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-fam" className="block text-sm font-medium text-slate-700 mb-1">
                      Family history
                    </label>
                    <input
                      id="reg-fam"
                      type="text"
                      value={familyHistory}
                      onChange={(e) => setFamilyHistory(e.target.value)}
                      placeholder="Unremarkable"
                      className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-60 transition-colors"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>{loading ? 'Creating Profile...' : 'Register Patient Account'}</span>
                </button>
              </form>

              <div className="text-sm text-slate-600 text-center pt-2">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    onSwitchMode('login');
                  }}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  Sign in here
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
