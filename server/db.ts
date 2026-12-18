import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  AssessmentStatus,
  TriageLevel,
  UserRole,
  type ExtractedSymptomPayload,
  type StructuredSymptom,
} from '../src/core/types';
import { getMlEngine } from '../src/core/mlEngine';
import { evaluateTriagePriority, type TriageConfig } from '../src/core/triageEngine';
import { decryptSensitiveField, encryptSensitiveField, hashPassword } from './security';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'medtriage.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    initializeSchema(dbInstance);
    seedDemoData(dbInstance);
  }
  return dbInstance;
}

function initializeSchema(db: DatabaseSync): void {
  // Exact 10 normalized tables matching the PostgreSQL architecture + system_settings
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'DOCTOR', 'PATIENT')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patient_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      patient_code TEXT NOT NULL UNIQUE,
      age INTEGER NOT NULL,
      sex TEXT,
      contact_phone TEXT,
      contact_email TEXT,
      lifestyle_info TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS doctor_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE,
      license_number TEXT NOT NULL,
      specialty TEXT NOT NULL,
      department TEXT NOT NULL,
      avatar_url TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS medical_histories (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL UNIQUE,
      existing_conditions_enc TEXT NOT NULL,
      current_medications_enc TEXT NOT NULL,
      known_allergies_enc TEXT NOT NULL,
      previous_surgeries_enc TEXT NOT NULL,
      family_history_enc TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      assigned_doctor_id TEXT,
      raw_symptom_text_enc TEXT NOT NULL,
      duration_text TEXT NOT NULL,
      duration_days INTEGER,
      severity TEXT NOT NULL,
      onset TEXT NOT NULL,
      preliminary_triage_level TEXT NOT NULL CHECK(preliminary_triage_level IN ('RED', 'ORANGE', 'YELLOW', 'GREEN')),
      final_triage_level TEXT NOT NULL CHECK(final_triage_level IN ('RED', 'ORANGE', 'YELLOW', 'GREEN')),
      status TEXT NOT NULL CHECK(status IN ('PENDING_REVIEW', 'IN_REVIEW', 'REVIEWED', 'ESCALATED')),
      red_flag_triggered INTEGER NOT NULL DEFAULT 0,
      red_flag_reasons_json TEXT NOT NULL,
      emergency_guidance TEXT,
      patient_explanation TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(patient_id) REFERENCES patient_profiles(id) ON DELETE CASCADE,
      FOREIGN KEY(assigned_doctor_id) REFERENCES doctor_profiles(id)
    );

    CREATE TABLE IF NOT EXISTS extracted_symptoms (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL UNIQUE,
      symptoms_json TEXT NOT NULL,
      raw_mentions_json TEXT NOT NULL,
      medical_history_json TEXT NOT NULL,
      requires_clarification INTEGER NOT NULL DEFAULT 0,
      clarification_questions_json TEXT NOT NULL,
      extraction_engine TEXT NOT NULL,
      confirmed_by_patient INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY(assessment_id) REFERENCES assessments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS risk_predictions (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL UNIQUE,
      risk_category TEXT NOT NULL CHECK(risk_category IN ('LOW', 'MODERATE', 'ELEVATED')),
      class_probabilities_json TEXT NOT NULL,
      supported_confidence REAL NOT NULL,
      contributing_symptoms_json TEXT NOT NULL,
      model_version TEXT NOT NULL,
      is_demo_model INTEGER NOT NULL DEFAULT 1,
      predicted_score REAL NOT NULL,
      base_value REAL NOT NULL,
      prediction_timestamp TEXT NOT NULL,
      FOREIGN KEY(assessment_id) REFERENCES assessments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS shap_explanations (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL UNIQUE,
      contributions_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(assessment_id) REFERENCES assessments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS clinical_reviews (
      id TEXT PRIMARY KEY,
      assessment_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      previous_triage_level TEXT NOT NULL,
      confirmed_triage_level TEXT NOT NULL,
      follow_up_status TEXT NOT NULL,
      clinical_notes_enc TEXT NOT NULL,
      reviewed_at TEXT NOT NULL,
      FOREIGN KEY(assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
      FOREIGN KEY(doctor_id) REFERENCES doctor_profiles(id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT,
      details_json TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_assessments_patient ON assessments(patient_id);
    CREATE INDEX IF NOT EXISTS idx_assessments_triage ON assessments(final_triage_level, status);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);
}

export function writeAuditLog(
  db: DatabaseSync,
  params: {
    actorUserId?: string | null;
    actorRole?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    details?: Record<string, unknown>;
    ipAddress?: string | null;
  }
): void {
  const id = `AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, resource_type, resource_id, details_json, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.actorUserId ?? null,
    params.actorRole ?? null,
    params.action,
    params.resourceType,
    params.resourceId ?? null,
    JSON.stringify(params.details ?? {}),
    params.ipAddress ?? null,
    new Date().toISOString()
  );
}

export function getTriageConfig(db: DatabaseSync): TriageConfig {
  const row = db
    .prepare('SELECT value_json FROM system_settings WHERE key = ?')
    .get('triage_config') as { value_json: string } | undefined;
  if (!row) {
    return {
      urgentDurationThresholdDays: 5,
      elevatedAgeThreshold: 65,
      enableRedFlagRules: true,
    };
  }
  return JSON.parse(row.value_json) as TriageConfig;
}

function seedDemoData(db: DatabaseSync): void {
  const existingUsers = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existingUsers.cnt > 0) return;

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const demoPassHash = hashPassword('MedTriageDemo!2026');

  // Seed Admin, 2 Doctors (matching generated avatars!), and 4 Patients
  const users = [
    {
      id: 'USR-ADMIN-01',
      email: 'admin@medtriage.demo',
      fullName: 'Dr. Claire Holloway (Admin)',
      role: UserRole.ADMIN,
      createdAt: hoursAgo(72),
    },
    {
      id: 'USR-DOC-01',
      email: 'dr.sarah.jenkins@medtriage.demo',
      fullName: 'Dr. Sarah Jenkins, MD',
      role: UserRole.DOCTOR,
      createdAt: hoursAgo(72),
    },
    {
      id: 'USR-DOC-02',
      email: 'dr.robert.chen@medtriage.demo',
      fullName: 'Dr. Robert Chen, MD',
      role: UserRole.DOCTOR,
      createdAt: hoursAgo(70),
    },
    {
      id: 'USR-PAT-01',
      email: 'maya.patel@medtriage.demo',
      fullName: 'Maya Patel',
      role: UserRole.PATIENT,
      createdAt: hoursAgo(48),
    },
    {
      id: 'USR-PAT-02',
      email: 'marcus.rivera@medtriage.demo',
      fullName: 'Marcus Rivera',
      role: UserRole.PATIENT,
      createdAt: hoursAgo(36),
    },
    {
      id: 'USR-PAT-03',
      email: 'eleanor.vance@medtriage.demo',
      fullName: 'Eleanor Vance',
      role: UserRole.PATIENT,
      createdAt: hoursAgo(24),
    },
    {
      id: 'USR-PAT-04',
      email: 'david.kim@medtriage.demo',
      fullName: 'David Kim',
      role: UserRole.PATIENT,
      createdAt: hoursAgo(18),
    },
  ];

  const insertUser = db.prepare(
    `INSERT INTO users (id, email, password_hash, full_name, role, is_active, created_at)
     VALUES (?, ?, ?, ?, ?, 1, ?)`
  );
  for (const u of users) {
    insertUser.run(u.id, u.email, demoPassHash, u.fullName, u.role, u.createdAt);
  }

  // Doctor profiles
  db.prepare(
    `INSERT INTO doctor_profiles (id, user_id, license_number, specialty, department, avatar_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'DOC-01',
    'USR-DOC-01',
    'MD-CA-88412',
    'Internal Medicine & Acute Triage',
    'Rapid Assessment Unit',
    '/src/assets/images/doctor_avatar_lead_1797577632918.jpg',
    hoursAgo(72)
  );
  db.prepare(
    `INSERT INTO doctor_profiles (id, user_id, license_number, specialty, department, avatar_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'DOC-02',
    'USR-DOC-02',
    'MD-CA-79204',
    'Emergency Medicine',
    'Acute Care & Cardiology Triage',
    '/src/assets/images/doctor_avatar_specialist_1797577632861.jpg',
    hoursAgo(70)
  );

  // Patient profiles & medical histories
  const patients = [
    {
      id: 'PAT-01',
      userId: 'USR-PAT-01',
      code: 'PID-1042',
      age: 34,
      sex: 'Female',
      phone: '+1 (555) 234-8910',
      lifestyle: 'Non-smoker, active runner, occasional seasonal allergies',
      conditions: 'Mild seasonal asthma',
      medications: 'Albuterol inhaler (as needed)',
      allergies: 'Penicillin (mild rash)',
      surgeries: 'None',
      familyHistory: 'Mother: Type 2 Diabetes',
    },
    {
      id: 'PAT-02',
      userId: 'USR-PAT-02',
      code: 'PID-1043',
      age: 62,
      sex: 'Male',
      phone: '+1 (555) 482-1193',
      lifestyle: 'Former smoker (quit 8 years ago), sedentary desk work',
      conditions: 'Hypertension, Hyperlipidemia',
      medications: 'Lisinopril 10mg daily, Atorvastatin 20mg daily',
      allergies: 'No known drug allergies',
      surgeries: 'Appendectomy (2004)',
      familyHistory: 'Father: Coronary artery disease',
    },
    {
      id: 'PAT-03',
      userId: 'USR-PAT-03',
      code: 'PID-1044',
      age: 51,
      sex: 'Female',
      phone: '+1 (555) 619-3402',
      lifestyle: 'Non-smoker, works in primary school education',
      conditions: 'Hypothyroidism',
      medications: 'Levothyroxine 50mcg daily',
      allergies: 'Sulfa drugs',
      surgeries: 'Cholecystectomy (2018)',
      familyHistory: 'No major cardiovascular history',
    },
    {
      id: 'PAT-04',
      userId: 'USR-PAT-04',
      code: 'PID-1045',
      age: 27,
      sex: 'Male',
      phone: '+1 (555) 774-5218',
      lifestyle: 'Non-smoker, regular gym training',
      conditions: 'None',
      medications: 'None',
      allergies: 'None',
      surgeries: 'None',
      familyHistory: 'Unremarkable',
    },
  ];

  for (const p of patients) {
    db.prepare(
      `INSERT INTO patient_profiles (id, user_id, patient_code, age, sex, contact_phone, contact_email, lifestyle_info, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      p.id,
      p.userId,
      p.code,
      p.age,
      p.sex,
      p.phone,
      users.find((u) => u.id === p.userId)!.email,
      p.lifestyle,
      hoursAgo(40),
      hoursAgo(40)
    );
    db.prepare(
      `INSERT INTO medical_histories (id, patient_id, existing_conditions_enc, current_medications_enc, known_allergies_enc, previous_surgeries_enc, family_history_enc, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `HIST-${p.id}`,
      p.id,
      encryptSensitiveField(p.conditions),
      encryptSensitiveField(p.medications),
      encryptSensitiveField(p.allergies),
      encryptSensitiveField(p.surgeries),
      encryptSensitiveField(p.familyHistory),
      hoursAgo(40)
    );
  }

  // Default triage settings
  db.prepare(
    `INSERT INTO system_settings (key, value_json, updated_at) VALUES (?, ?, ?)`
  ).run(
    'triage_config',
    JSON.stringify({
      urgentDurationThresholdDays: 5,
      elevatedAgeThreshold: 65,
      enableRedFlagRules: true,
    }),
    hoursAgo(72)
  );

  // Seed 5 realistic assessments using the actual ML Engine & Triage Engine
  const ml = getMlEngine();
  const seedCases: Array<{
    id: string;
    patientId: string;
    age: number;
    comorb: number;
    doctorId: string;
    rawText: string;
    symptoms: StructuredSymptom[];
    durationText: string;
    durationDays: number;
    severity: 'mild' | 'moderate' | 'severe';
    onset: 'sudden' | 'gradual';
    hoursAgoVal: number;
    reviewed?: {
      finalTriage: TriageLevel;
      followUp: string;
      notes: string;
    };
  }> = [
    {
      id: 'ASM-2026-001',
      patientId: 'PAT-02',
      age: 62,
      comorb: 2,
      doctorId: 'DOC-02',
      rawText:
        'Sudden crushing chest pain radiating toward my left shoulder with breathing difficulty and dizziness since 2 hours ago.',
      symptoms: ['chest_pain', 'breathing_difficulty', 'dizziness'],
      durationText: 'Less than 1 day',
      durationDays: 1,
      severity: 'severe',
      onset: 'sudden',
      hoursAgoVal: 1.5,
    },
    {
      id: 'ASM-2026-002',
      patientId: 'PAT-03',
      age: 51,
      comorb: 1,
      doctorId: 'DOC-01',
      rawText:
        'High fever for 6 days with persistent cough, breathing difficulty when walking upstairs, and marked fatigue.',
      symptoms: ['fever', 'cough', 'breathing_difficulty', 'fatigue'],
      durationText: '6 days',
      durationDays: 6,
      severity: 'moderate',
      onset: 'gradual',
      hoursAgoVal: 4,
    },
    {
      id: 'ASM-2026-003',
      patientId: 'PAT-01',
      age: 34,
      comorb: 1,
      doctorId: 'DOC-01',
      rawText:
        'I have had a fever for three days, persistent headache, body pain, and occasional dizziness.',
      symptoms: ['fever', 'headache', 'joint_pain', 'dizziness'],
      durationText: '3 days',
      durationDays: 3,
      severity: 'moderate',
      onset: 'gradual',
      hoursAgoVal: 9,
    },
    {
      id: 'ASM-2026-004',
      patientId: 'PAT-04',
      age: 27,
      comorb: 0,
      doctorId: 'DOC-01',
      rawText: 'Mild cough and slight headache since yesterday without fever.',
      symptoms: ['cough', 'headache'],
      durationText: '1 day',
      durationDays: 1,
      severity: 'mild',
      onset: 'gradual',
      hoursAgoVal: 16,
      reviewed: {
        finalTriage: TriageLevel.GREEN,
        followUp: 'Self-care guidance & 48h check-in if persistent',
        notes:
          'Reviewed mild upper respiratory symptoms. No cardiopulmonary warning signs. Advised hydration, rest, and return precautions if fever or dyspnea develops.',
      },
    },
    {
      id: 'ASM-2026-005',
      patientId: 'PAT-01',
      age: 34,
      comorb: 1,
      doctorId: 'DOC-02',
      rawText: 'Skin rash on forearms with mild joint ache for 2 days after starting outdoor trail work.',
      symptoms: ['skin_rash', 'joint_pain'],
      durationText: '2 days',
      durationDays: 2,
      severity: 'mild',
      onset: 'gradual',
      hoursAgoVal: 28,
      reviewed: {
        finalTriage: TriageLevel.GREEN,
        followUp: 'Telehealth dermatology follow-up scheduled',
        notes:
          'Likely contact dermatitis vs mild viral exanthem. No mucosal or airway involvement. Confirmed routine priority.',
      },
    },
  ];

  for (const sc of seedCases) {
    const mlPred = ml.predict({
      age: sc.age,
      comorbidityCount: sc.comorb,
      durationDays: sc.durationDays,
      severity: sc.severity,
      onset: sc.onset,
      symptoms: sc.symptoms,
    });

    const triage = evaluateTriagePriority({
      symptoms: sc.symptoms,
      rawText: sc.rawText,
      severity: sc.severity,
      onset: sc.onset,
      durationDays: sc.durationDays,
      age: sc.age,
      mlPrediction: mlPred,
    });

    const createdAt = hoursAgo(sc.hoursAgoVal);
    const status = sc.reviewed
      ? AssessmentStatus.REVIEWED
      : triage.triageLevel === TriageLevel.RED
        ? AssessmentStatus.ESCALATED
        : AssessmentStatus.PENDING_REVIEW;
    const finalTriage = sc.reviewed ? sc.reviewed.finalTriage : triage.triageLevel;

    const patientExplanation = triage.redFlagTriggered
      ? 'Your reported symptoms include urgent warning indicators that require immediate in-person medical evaluation. Please follow the emergency guidance above right away.'
      : `Based on the symptoms you entered (${sc.symptoms.join(', ').replace(/_/g, ' ')}), our clinical decision-support intake has prioritized this submission as ${triage.triageTitle} for clinician verification.`;

    db.prepare(
      `INSERT INTO assessments (
        id, patient_id, assigned_doctor_id, raw_symptom_text_enc, duration_text, duration_days,
        severity, onset, preliminary_triage_level, final_triage_level, status,
        red_flag_triggered, red_flag_reasons_json, emergency_guidance, patient_explanation,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      sc.id,
      sc.patientId,
      sc.doctorId,
      encryptSensitiveField(sc.rawText),
      sc.durationText,
      sc.durationDays,
      sc.severity,
      sc.onset,
      triage.triageLevel,
      finalTriage,
      status,
      triage.redFlagTriggered ? 1 : 0,
      JSON.stringify(triage.redFlagReasons),
      triage.emergencyGuidance,
      patientExplanation,
      createdAt,
      createdAt
    );

    const extractedPayload: ExtractedSymptomPayload = {
      symptoms: sc.symptoms,
      raw_mentions: sc.symptoms.map((s) => s.replace(/_/g, ' ')),
      duration: sc.durationText,
      duration_days: sc.durationDays,
      severity: sc.severity,
      onset: sc.onset,
      medical_history: [],
      requires_clarification: false,
      clarification_questions: [],
      extraction_engine: 'clinical-rule-nlp',
    };

    db.prepare(
      `INSERT INTO extracted_symptoms (
        id, assessment_id, symptoms_json, raw_mentions_json, medical_history_json,
        requires_clarification, clarification_questions_json, extraction_engine,
        confirmed_by_patient, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      `EXT-${sc.id}`,
      sc.id,
      JSON.stringify(extractedPayload.symptoms),
      JSON.stringify(extractedPayload.raw_mentions),
      JSON.stringify(extractedPayload.medical_history),
      0,
      '[]',
      extractedPayload.extraction_engine,
      createdAt
    );

    db.prepare(
      `INSERT INTO risk_predictions (
        id, assessment_id, risk_category, class_probabilities_json, supported_confidence,
        contributing_symptoms_json, model_version, is_demo_model, predicted_score, base_value, prediction_timestamp
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(
      `PRED-${sc.id}`,
      sc.id,
      mlPred.riskCategory,
      JSON.stringify(mlPred.classProbabilities),
      mlPred.supportedConfidence,
      JSON.stringify(mlPred.contributingSymptoms),
      mlPred.modelVersion,
      mlPred.predictedScore,
      mlPred.baseValue,
      createdAt
    );

    db.prepare(
      `INSERT INTO shap_explanations (id, assessment_id, contributions_json, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(`SHAP-${sc.id}`, sc.id, JSON.stringify(mlPred.shapContributions), createdAt);

    if (sc.reviewed) {
      db.prepare(
        `INSERT INTO clinical_reviews (
          id, assessment_id, doctor_id, previous_triage_level, confirmed_triage_level,
          follow_up_status, clinical_notes_enc, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `REV-${sc.id}`,
        sc.id,
        sc.doctorId,
        triage.triageLevel,
        sc.reviewed.finalTriage,
        sc.reviewed.followUp,
        encryptSensitiveField(sc.reviewed.notes),
        hoursAgo(sc.hoursAgoVal - 1)
      );
    }
  }

  writeAuditLog(db, {
    actorUserId: 'USR-ADMIN-01',
    actorRole: UserRole.ADMIN,
    action: 'SYSTEM_SEED_INITIALIZED',
    resourceType: 'database',
    resourceId: 'medtriage.db',
    details: { seededUsers: users.length, seededAssessments: seedCases.length },
  });
}

export function hydrateMedicalHistory(row: {
  existing_conditions_enc: string;
  current_medications_enc: string;
  known_allergies_enc: string;
  previous_surgeries_enc: string;
  family_history_enc: string;
  updated_at: string;
}) {
  return {
    existingConditions: decryptSensitiveField(row.existing_conditions_enc),
    currentMedications: decryptSensitiveField(row.current_medications_enc),
    knownAllergies: decryptSensitiveField(row.known_allergies_enc),
    previousSurgeries: decryptSensitiveField(row.previous_surgeries_enc),
    familyHistory: decryptSensitiveField(row.family_history_enc),
    updatedAt: row.updated_at,
  };
}
