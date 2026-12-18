import type {
  AssessmentStatus,
  ExtractedSymptomPayload,
  ModelEvaluationReport,
  RiskCategory,
  ShapContribution,
  StructuredSymptom,
  TriageLevel,
  UserRole,
} from '../core/types';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  patientId?: string | null;
  patientCode?: string | null;
  doctorId?: string | null;
  specialty?: string | null;
  department?: string | null;
  avatarUrl?: string | null;
  createdAt?: string;
}

export interface MedicalHistoryRecord {
  existingConditions: string;
  currentMedications: string;
  knownAllergies: string;
  previousSurgeries: string;
  familyHistory: string;
  updatedAt: string;
}

export interface PatientProfileRecord {
  id: string;
  patientCode: string;
  fullName?: string;
  email?: string;
  age: number;
  sex: string;
  contactPhone: string;
  contactEmail?: string;
  lifestyleInfo: string;
  medicalHistory: MedicalHistoryRecord | null;
}

export interface ClinicalReviewRecord {
  id: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  previousTriageLevel: string;
  confirmedTriageLevel: string;
  followUpStatus: string;
  clinicalNotes: string;
  reviewedAt: string;
}

export interface AssessmentRecord {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientAge: number;
  patientSex: string | null;
  assignedDoctor: {
    id: string;
    fullName: string;
    specialty: string;
    department: string;
    avatarUrl: string | null;
  } | null;
  rawSymptomText: string;
  durationText: string;
  durationDays: number | null;
  severity: string;
  onset: string;
  preliminaryTriageLevel: TriageLevel;
  finalTriageLevel: TriageLevel;
  status: AssessmentStatus;
  redFlagTriggered: boolean;
  redFlagReasons: string[];
  emergencyGuidance: string | null;
  patientExplanation: string;
  createdAt: string;
  updatedAt: string;
  medicalHistory: MedicalHistoryRecord | null;
  extractedSymptoms: {
    symptoms: StructuredSymptom[];
    rawMentions: string[];
    medicalHistoryMentions: string[];
    requiresClarification: boolean;
    clarificationQuestions: string[];
    extractionEngine: string;
    confirmedByPatient: boolean;
  } | null;
  riskPrediction: {
    riskCategory: RiskCategory;
    classProbabilities: {
      LOW: number;
      MODERATE: number;
      ELEVATED: number;
    };
    supportedConfidence: number;
    contributingSymptoms: StructuredSymptom[];
    modelVersion: string;
    isDemoModel: boolean;
    predictedScore: number;
    baseValue: number;
    predictionTimestamp: string;
    clinicalDisclaimer: string;
  } | null;
  shapContributions: ShapContribution[];
  clinicalReviews: ClinicalReviewRecord[];
}

export interface DoctorQueueResponse {
  summary: {
    totalPatients: number;
    pendingAssessments: number;
    urgentCases: number;
    completedReviews: number;
  };
  queue: AssessmentRecord[];
}

export interface AdminAnalyticsResponse {
  overview: {
    totalPatients: number;
    totalDoctors: number;
    totalAssessments: number;
    urgentCases: number;
    redFlagEscalations: number;
    reviewCompletionRate: number;
  };
  urgencyDistribution: Array<{
    level: string;
    label: string;
    count: number;
  }>;
  dailyTrends: Array<{
    date: string;
    total: number;
    urgent: number;
    reviewed: number;
  }>;
  modelMetrics: ModelEvaluationReport;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface NlpExtractionResponse {
  extracted: ExtractedSymptomPayload;
  geminiUsed: boolean;
  warning: string | null;
}

export interface HealthStatusResponse {
  status: string;
  runtime: string;
  databaseConnected: boolean;
  userCount: number;
  mlEngineReady: boolean;
  geminiConfigured: boolean;
  timestamp: string;
}
