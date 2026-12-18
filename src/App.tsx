import { useCallback, useEffect, useState } from 'react';
import { UserRole } from './core/types';
import { AdminDashboard, AnalyticsView } from './components/AdminWorkspace';
import { AppShell, type AppView } from './components/AppShell';
import { AuthPages } from './components/AuthPages';
import { DoctorDashboard, PatientDetailsReview } from './components/DoctorWorkspace';
import { ExplainableAiLab } from './components/ExplainableAiLab';
import { LandingPage } from './components/LandingPage';
import {
  AssessmentResultView,
  PatientDashboard,
  SymptomAssessmentForm,
} from './components/PatientWorkspace';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { api, setAuthToken } from './services/api';
import type {
  AssessmentRecord,
  AuthUser,
  DoctorQueueResponse,
  PatientProfileRecord,
} from './types/api';

type PublicRoute = 'landing' | 'login' | 'register';

function defaultViewForRole(role: UserRole): AppView {
  switch (role) {
    case UserRole.ADMIN:
      return 'admin-dashboard';
    case UserRole.DOCTOR:
      return 'doctor-dashboard';
    default:
      return 'patient-dashboard';
  }
}

function getBreadcrumb(view: AppView): string {
  const labels: Record<AppView, string> = {
    'patient-dashboard': 'Patient Portal / My Assessments',
    'symptom-assessment': 'Patient Portal / New Triage Assessment',
    'assessment-result': 'Patient Portal / Assessment Explanation',
    'doctor-dashboard': 'Clinician Workspace / Triage Queue',
    'patient-details': 'Clinician Workspace / Case Review & SHAP',
    'explainable-ai': 'Clinical Intelligence / Explainable AI & ML Lab',
    'admin-dashboard': 'Administration / Governance Console',
    analytics: 'Clinical Intelligence / Platform Analytics',
    'profile-settings': 'Account / Profile & System Settings',
  };
  return labels[view];
}

export default function App() {
  const [publicRoute, setPublicRoute] = useState<PublicRoute>('landing');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [patientProfile, setPatientProfile] = useState<PatientProfileRecord | null>(null);
  const [activeView, setActiveView] = useState<AppView>('patient-dashboard');

  // Patient state
  const [patientAssessments, setPatientAssessments] = useState<AssessmentRecord[]>([]);
  const [patientLoading, setPatientLoading] = useState(false);
  const [selectedPatientAssessment, setSelectedPatientAssessment] =
    useState<AssessmentRecord | null>(null);

  // Doctor state
  const [doctorQueue, setDoctorQueue] = useState<DoctorQueueResponse | null>(null);
  const [doctorLoading, setDoctorLoading] = useState(false);
  const [selectedDoctorCase, setSelectedDoctorCase] = useState<AssessmentRecord | null>(null);

  const loadRoleData = useCallback(async (authUser: AuthUser) => {
    try {
      const me = await api.me();
      setPatientProfile(me.patientProfile);
    } catch {
      // Ignore optional profile hydration errors
    }

    if (authUser.role === UserRole.PATIENT) {
      setPatientLoading(true);
      try {
        const res = await api.listAssessments();
        setPatientAssessments(res.assessments);
      } finally {
        setPatientLoading(false);
      }
    } else {
      setDoctorLoading(true);
      try {
        const queue = await api.getDoctorQueue();
        setDoctorQueue(queue);
      } finally {
        setDoctorLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeView, publicRoute]);

  useEffect(() => {
    // Support ?autostart=1 for automated test journeys
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !user) {
      setPublicRoute('login');
    }
  }, [user]);

  function handleAuthenticated(authUser: AuthUser) {
    setUser(authUser);
    const startView = defaultViewForRole(authUser.role);
    setActiveView(startView);
    loadRoleData(authUser);
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setPatientProfile(null);
    setPatientAssessments([]);
    setDoctorQueue(null);
    setSelectedPatientAssessment(null);
    setSelectedDoctorCase(null);
    setPublicRoute('landing');
  }

  function handleNavigate(nextView: AppView) {
    if (!user) return;
    // Enforce client-side role guards matching backend RBAC
    if (
      user.role === UserRole.PATIENT &&
      ['doctor-dashboard', 'patient-details', 'admin-dashboard', 'analytics', 'explainable-ai'].includes(
        nextView
      )
    ) {
      setActiveView('patient-dashboard');
      return;
    }
    if (user.role === UserRole.DOCTOR && nextView === 'admin-dashboard') {
      setActiveView('doctor-dashboard');
      return;
    }
    setActiveView(nextView);
  }

  if (!user) {
    if (publicRoute === 'landing') {
      return <LandingPage onNavigate={(r) => setPublicRoute(r)} />;
    }
    return (
      <AuthPages
        mode={publicRoute}
        onSwitchMode={(m) => setPublicRoute(m)}
        onBackHome={() => setPublicRoute('landing')}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <AppShell
      user={user}
      activeView={activeView}
      breadcrumb={getBreadcrumb(activeView)}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
    >
      {activeView === 'patient-dashboard' && (
        <PatientDashboard
          user={user}
          assessments={patientAssessments}
          loading={patientLoading}
          onStartNew={() => setActiveView('symptom-assessment')}
          onOpenResult={(asm) => {
            setSelectedPatientAssessment(asm);
            setActiveView('assessment-result');
          }}
        />
      )}

      {activeView === 'symptom-assessment' && (
        <SymptomAssessmentForm
          profile={patientProfile}
          onCancel={() => setActiveView('patient-dashboard')}
          onSubmitted={(asm) => {
            setPatientAssessments((prev) => [asm, ...prev]);
            setSelectedPatientAssessment(asm);
            setActiveView('assessment-result');
          }}
        />
      )}

      {activeView === 'assessment-result' && selectedPatientAssessment && (
        <AssessmentResultView
          assessment={selectedPatientAssessment}
          onBack={() => {
            loadRoleData(user);
            setActiveView('patient-dashboard');
          }}
        />
      )}

      {activeView === 'doctor-dashboard' && (
        <DoctorDashboard
          data={doctorQueue}
          loading={doctorLoading}
          onRefresh={() => loadRoleData(user)}
          onSelectCase={(asm) => {
            setSelectedDoctorCase(asm);
            setActiveView('patient-details');
          }}
        />
      )}

      {activeView === 'patient-details' && selectedDoctorCase && (
        <PatientDetailsReview
          assessment={selectedDoctorCase}
          onBack={() => {
            loadRoleData(user);
            setActiveView('doctor-dashboard');
          }}
          onReviewed={(updated) => {
            setSelectedDoctorCase(updated);
            loadRoleData(user);
          }}
        />
      )}

      {activeView === 'explainable-ai' && <ExplainableAiLab />}

      {activeView === 'admin-dashboard' && user.role === UserRole.ADMIN && <AdminDashboard />}

      {activeView === 'analytics' && <AnalyticsView />}

      {activeView === 'profile-settings' && (
        <ProfileSettingsView
          user={user}
          patientProfile={patientProfile}
          onProfileUpdated={() => loadRoleData(user)}
        />
      )}
    </AppShell>
  );
}
