import { ArrowRight, CheckCircle2, Lock, ShieldAlert, ShieldCheck, Stethoscope } from 'lucide-react';

interface LandingPageProps {
  onNavigate: (route: 'login' | 'register') => void;
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            MedTriage AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#how-it-works"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#explainable-ai"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Explainable AI
            </a>
            <a
              href="#doctor-workflow"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Clinical Workflow
            </a>
            <a
              href="#security"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="bg-slate-950 text-white">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium tracking-wide text-teal-400">
                Clinical Decision-Support Platform · Demonstration Prototype
              </p>
              <h1
                className="font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)' }}
              >
                Structured clinical triage with transparent machine learning.
              </h1>
              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                MedTriage AI helps care teams structure free-text patient symptom reports, flag
                urgent warning signs immediately, and review SHAP feature attributions before
                making final clinical triage decisions.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('register')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-950 bg-teal-400 rounded-lg hover:bg-teal-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Start Patient Assessment</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="px-4 py-3 text-sm font-medium text-slate-200 hover:text-white underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Clinician &amp; Admin Portal
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-900 min-h-[280px] lg:min-h-[380px]">
                <img
                  src="/src/assets/images/hero_clinical_triage_1797577630985.jpg"
                  alt="Modern clinical triage command center with physicians reviewing patient intake telemetry"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-column summary strip below hero split */}
          <div className="border-t border-slate-800/80 bg-slate-900/60">
            <div className="max-w-7xl mx-auto px-6 py-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
              <div>
                <div className="font-semibold text-white">NLP Symptom Structuring</div>
                <p className="text-slate-400 mt-1">
                  Normalizes patient prose into clinical symptoms, duration, severity, and onset.
                </p>
              </div>
              <div>
                <div className="font-semibold text-white">Non-Overridable Safety Rules</div>
                <p className="text-slate-400 mt-1">
                  Red-flag warning signs trigger immediate emergency guidance regardless of ML score.
                </p>
              </div>
              <div>
                <div className="font-semibold text-white">SHAP Feature Attributions</div>
                <p className="text-slate-400 mt-1">
                  Quantifies how each reported symptom and history variable shifted the model output.
                </p>
              </div>
              <div>
                <div className="font-semibold text-white">Clinician-in-the-Loop</div>
                <p className="text-slate-400 mt-1">
                  Doctors confirm or override preliminary priority with a permanent audit trail.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-20">
          <div className="max-w-2xl space-y-3 mb-12">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              How the preliminary triage pipeline operates
            </h2>
            <p className="text-slate-600 text-base leading-relaxed">
              Every submission moves through four deterministic and AI-assisted stages before
              reaching a licensed physician for confirmation.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: '01. Patient Intake',
                desc: 'Patients register a health profile covering age, existing conditions, medications, allergies, and describe symptoms in natural language.',
              },
              {
                step: '02. NLP Extraction',
                desc: 'Gemini AI or the clinical rule parser extracts normalized symptoms, duration, and severity, flagging missing fields for patient confirmation.',
              },
              {
                step: '03. Risk & Red-Flag Engine',
                desc: 'An ensemble ML model scores acuity from structured features while deterministic safety protocols immediately escalate emergency warning signs.',
              },
              {
                step: '04. Clinician Confirmation',
                desc: 'Attending doctors inspect extracted history, SHAP attributions, and confirm or update the final triage priority with clinical notes.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <h3 className="text-base font-semibold text-slate-900">{item.step}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Explainable AI & ML Capabilities */}
        <section id="explainable-ai" className="bg-white border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-5 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[260px]">
              <img
                src="/src/assets/images/explainable_ai_abstract_1797577631784.jpg"
                alt="Isometric translucent decision pathway model representing SHAP feature attributions"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                Explainable machine learning without black-box guesses
              </h2>
              <p className="text-slate-600 leading-relaxed">
                Instead of presenting an opaque risk score, MedTriage AI trains Logistic Regression,
                Random Forest, and Gradient Boosted Decision Tree models on a documented synthetic
                clinical benchmark and computes per-case SHAP feature attributions.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-sm">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-semibold text-slate-900">Real Holdout Metrics</div>
                  <p className="text-slate-600">
                    Accuracy, macro Precision, Recall, F1, ROC-AUC, and confusion matrices are
                    calculated directly from the 25% test split at runtime.
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-semibold text-slate-900">Dual-Audience Explanations</div>
                  <p className="text-slate-600">
                    Clinicians inspect exact log-odds SHAP weights while patients receive calm,
                    plain-language context awaiting review.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Doctor Workflow */}
        <section id="doctor-workflow" className="max-w-7xl mx-auto px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-5">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                Built around attending physician triage review
              </h2>
              <p className="text-slate-600 leading-relaxed">
                Doctors work from a unified queue ordered by urgency (RED, ORANGE, YELLOW, GREEN),
                inspecting decrypted medical histories, reported allergies, extracted symptoms, and
                SHAP explanations on a single clinical record screen.
              </p>
              <ul className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Separate emergency warning classification from demonstration ML disease risk
                    categories.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Override preliminary urgency levels with mandatory clinical observations and
                    timestamped audit trails.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    LLMs are strictly prohibited from inventing disease probabilities or overriding
                    safety triage protocols.
                  </span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <img
                  src="/src/assets/images/doctor_avatar_lead_1797577632918.jpg"
                  alt="Dr. Sarah Jenkins, MD — Internal Medicine and Acute Triage"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-square object-cover rounded-lg border border-slate-100"
                />
                <div>
                  <div className="font-semibold text-slate-900">Dr. Sarah Jenkins, MD</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Internal Medicine · Rapid Assessment Unit
                  </div>
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <img
                  src="/src/assets/images/doctor_avatar_specialist_1797577632861.jpg"
                  alt="Dr. Robert Chen, MD — Emergency Medicine"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-square object-cover rounded-lg border border-slate-100"
                />
                <div>
                  <div className="font-semibold text-slate-900">Dr. Robert Chen, MD</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Emergency Medicine · Cardiology Triage
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Privacy, Security & Clinical Disclaimer */}
        <section id="security" className="bg-slate-900 text-slate-100 border-t border-slate-800">
          <div className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center gap-2 text-teal-400 text-sm font-semibold">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Privacy, Access Control &amp; Clinical Governance</span>
              </div>
              <h2 className="text-2xl font-bold text-white">
                Role-isolated records with field-level encryption
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                Patient symptom narratives, medical histories, and physician clinical notes are
                encrypted with AES-256-GCM on the server. JWT Bearer sessions enforce strict
                patient isolation, doctor review permissions, and administrative audit logging.
              </p>
            </div>

            <div className="lg:col-span-5 bg-slate-800/70 border border-slate-700 rounded-xl p-5 space-y-3 text-xs text-slate-300">
              <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Clinical Decision-Support Notice</span>
              </div>
              <p className="leading-relaxed">
                MedTriage AI is a clinical decision-support prototype, not a diagnostic medical
                device. It must never independently diagnose conditions, prescribe medication, or
                replace qualified healthcare professionals. If you experience chest pain, severe
                shortness of breath, or sudden neurological symptoms, call emergency services
                immediately.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-slate-950 text-slate-400 border-t border-slate-900">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-slate-300 font-medium">
            <Stethoscope className="w-4 h-4 text-teal-400" aria-hidden="true" />
            <span>MedTriage AI — Clinical Decision-Support Prototype</span>
          </div>
          <div className="flex items-center gap-6">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>RBAC &amp; AES-256-GCM Protected</span>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="text-slate-300 hover:text-white underline underline-offset-4"
            >
              Portal Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
