import type { ModelEvaluationReport, TriageLevel, AssessmentStatus, UserRole } from '../core/types';
import type {
  AdminAnalyticsResponse,
  AdminUserRecord,
  AssessmentRecord,
  AuditLogRecord,
  AuthUser,
  DoctorQueueResponse,
  HealthStatusResponse,
  NlpExtractionResponse,
  PatientProfileRecord,
} from '../types/api';

// Security: store Bearer JWT strictly in JS module memory (never localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Request failed with status ${response.status}`) as Error & {
      status?: number;
      payload?: unknown;
    };
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data as T;
}

export const api = {
  health: () => apiRequest<HealthStatusResponse>('/api/health'),

  login: (email: string, password: string) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    age: number;
    sex?: string;
    contactPhone?: string;
    existingConditions?: string;
    currentMedications?: string;
    knownAllergies?: string;
    previousSurgeries?: string;
    familyHistory?: string;
    lifestyleInfo?: string;
  }) =>
    apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () =>
    apiRequest<{ user: AuthUser; patientProfile: PatientProfileRecord | null }>('/api/auth/me'),

  updatePatientProfile: (
    patientId: string,
    payload: {
      fullName?: string;
      age: number;
      sex?: string;
      contactPhone?: string;
      lifestyleInfo?: string;
      existingConditions?: string;
      currentMedications?: string;
      knownAllergies?: string;
      previousSurgeries?: string;
      familyHistory?: string;
    }
  ) =>
    apiRequest<{ updated: boolean; patientId: string }>(`/api/patients/${patientId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  extractSymptoms: (text: string, useGemini = true) =>
    apiRequest<NlpExtractionResponse>('/api/ai/extract-symptoms', {
      method: 'POST',
      body: JSON.stringify({ text, useGemini }),
    }),

  predictRisk: (payload: {
    age: number;
    comorbidityCount: number;
    durationDays: number;
    severity: 'mild' | 'moderate' | 'severe';
    onset: 'sudden' | 'gradual' | 'not specified';
    symptoms: string[];
  }) =>
    apiRequest<{ prediction: import('../core/types').RiskPredictionOutput }>(
      '/api/ai/predict-risk',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  submitAssessment: (payload: {
    rawSymptomText: string;
    selectedSymptoms: string[];
    durationText: string;
    durationDays: number;
    severity: 'mild' | 'moderate' | 'severe';
    onset: 'sudden' | 'gradual' | 'not specified';
    confirmedExtracted?: unknown;
    medicalHistoryMentions?: string[];
  }) =>
    apiRequest<{ assessment: AssessmentRecord }>('/api/assessments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAssessments: () => apiRequest<{ assessments: AssessmentRecord[] }>('/api/assessments'),

  getAssessment: (id: string) =>
    apiRequest<{ assessment: AssessmentRecord }>(`/api/assessments/${id}`),

  getMlMetrics: () =>
    apiRequest<{ reports: ModelEvaluationReport[]; datasetNotice: string }>('/api/ml/metrics'),

  getDoctorQueue: () => apiRequest<DoctorQueueResponse>('/api/doctor/triage-queue'),

  submitDoctorReview: (
    assessmentId: string,
    payload: {
      finalTriageLevel: TriageLevel;
      status: AssessmentStatus;
      followUpStatus: string;
      clinicalNotes: string;
    }
  ) =>
    apiRequest<{ assessment: AssessmentRecord }>(
      `/api/doctor/assessments/${assessmentId}/review`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  getAdminAnalytics: () => apiRequest<AdminAnalyticsResponse>('/api/admin/analytics'),

  getAdminUsers: () => apiRequest<{ users: AdminUserRecord[] }>('/api/admin/users'),

  updateAdminUserRole: (userId: string, payload: { role?: UserRole; isActive?: boolean }) =>
    apiRequest<{ updated: boolean }>(`/api/admin/users/${userId}/role`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getAuditLogs: () => apiRequest<{ logs: AuditLogRecord[] }>('/api/admin/audit-logs'),

  getTriageSettings: () =>
    apiRequest<{
      triageConfig: {
        urgentDurationThresholdDays: number;
        elevatedAgeThreshold: number;
        enableRedFlagRules: boolean;
      };
    }>('/api/admin/settings'),

  updateTriageSettings: (payload: {
    urgentDurationThresholdDays: number;
    elevatedAgeThreshold: number;
    enableRedFlagRules: boolean;
  }) =>
    apiRequest<{
      triageConfig: {
        urgentDurationThresholdDays: number;
        elevatedAgeThreshold: number;
        enableRedFlagRules: boolean;
      };
    }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};
