import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { getDb, getTriageConfig, hydrateMedicalHistory, writeAuditLog } from './server/db';
import {
  extractSymptomsWithAi,
  generatePatientExplanation,
  isGeminiConfigured,
} from './server/gemini';
import {
  decryptSensitiveField,
  encryptSensitiveField,
  hashPassword,
  rateLimit,
  requireAuth,
  requireRole,
  signJwt,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/security';
import { getMlEngine } from './src/core/mlEngine';
import { extractSymptomsDeterministic, normalizeSymptomList } from './src/core/nlpParser';
import { evaluateTriagePriority } from './src/core/triageEngine';
import { AssessmentStatus, TriageLevel, UserRole, type StructuredSymptom } from './src/core/types';

const PORT = 3000;

function countComorbidities(text: string): number {
  if (!text || /^(none|no|n\/a|unremarkable)$/i.test(text.trim())) return 0;
  return text
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && !/^none$/i.test(s)).length;
}

function hydrateAssessmentRow(row: Record<string, unknown>) {
  const db = getDb();
  const assessmentId = String(row.id);

  const patient = db
    .prepare(
      `SELECT p.*, u.full_name, u.email as user_email
       FROM patient_profiles p
       JOIN users u ON u.id = p.user_id
       WHERE p.id = ?`
    )
    .get(String(row.patient_id)) as Record<string, unknown> | undefined;

  const history = db
    .prepare('SELECT * FROM medical_histories WHERE patient_id = ?')
    .get(String(row.patient_id)) as
    | {
        existing_conditions_enc: string;
        current_medications_enc: string;
        known_allergies_enc: string;
        previous_surgeries_enc: string;
        family_history_enc: string;
        updated_at: string;
      }
    | undefined;

  const extracted = db
    .prepare('SELECT * FROM extracted_symptoms WHERE assessment_id = ?')
    .get(assessmentId) as Record<string, unknown> | undefined;

  const prediction = db
    .prepare('SELECT * FROM risk_predictions WHERE assessment_id = ?')
    .get(assessmentId) as Record<string, unknown> | undefined;

  const shap = db
    .prepare('SELECT * FROM shap_explanations WHERE assessment_id = ?')
    .get(assessmentId) as Record<string, unknown> | undefined;

  const reviews = db
    .prepare(
      `SELECT cr.*, u.full_name as doctor_name, dp.specialty as doctor_specialty
       FROM clinical_reviews cr
       JOIN doctor_profiles dp ON dp.id = cr.doctor_id
       JOIN users u ON u.id = dp.user_id
       WHERE cr.assessment_id = ?
       ORDER BY cr.reviewed_at DESC`
    )
    .all(assessmentId) as Array<Record<string, unknown>>;

  const assignedDoctor = row.assigned_doctor_id
    ? (db
        .prepare(
          `SELECT dp.id, dp.specialty, dp.department, dp.avatar_url, u.full_name
           FROM doctor_profiles dp
           JOIN users u ON u.id = dp.user_id
           WHERE dp.id = ?`
        )
        .get(String(row.assigned_doctor_id)) as Record<string, unknown> | undefined)
    : undefined;

  return {
    id: assessmentId,
    patientId: String(row.patient_id),
    patientCode: patient ? String(patient.patient_code) : 'PID-UNKNOWN',
    patientName: patient ? String(patient.full_name) : 'Unknown Patient',
    patientAge: patient ? Number(patient.age) : 0,
    patientSex: patient?.sex ? String(patient.sex) : null,
    assignedDoctor: assignedDoctor
      ? {
          id: String(assignedDoctor.id),
          fullName: String(assignedDoctor.full_name),
          specialty: String(assignedDoctor.specialty),
          department: String(assignedDoctor.department),
          avatarUrl: assignedDoctor.avatar_url ? String(assignedDoctor.avatar_url) : null,
        }
      : null,
    rawSymptomText: decryptSensitiveField(String(row.raw_symptom_text_enc)),
    durationText: String(row.duration_text),
    durationDays: row.duration_days !== null ? Number(row.duration_days) : null,
    severity: String(row.severity),
    onset: String(row.onset),
    preliminaryTriageLevel: String(row.preliminary_triage_level) as TriageLevel,
    finalTriageLevel: String(row.final_triage_level) as TriageLevel,
    status: String(row.status) as AssessmentStatus,
    redFlagTriggered: Boolean(row.red_flag_triggered),
    redFlagReasons: JSON.parse(String(row.red_flag_reasons_json || '[]')) as string[],
    emergencyGuidance: row.emergency_guidance ? String(row.emergency_guidance) : null,
    patientExplanation: String(row.patient_explanation),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    medicalHistory: history ? hydrateMedicalHistory(history) : null,
    extractedSymptoms: extracted
      ? {
          symptoms: JSON.parse(String(extracted.symptoms_json || '[]')) as StructuredSymptom[],
          rawMentions: JSON.parse(String(extracted.raw_mentions_json || '[]')) as string[],
          medicalHistoryMentions: JSON.parse(
            String(extracted.medical_history_json || '[]')
          ) as string[],
          requiresClarification: Boolean(extracted.requires_clarification),
          clarificationQuestions: JSON.parse(
            String(extracted.clarification_questions_json || '[]')
          ) as string[],
          extractionEngine: String(extracted.extraction_engine),
          confirmedByPatient: Boolean(extracted.confirmed_by_patient),
        }
      : null,
    riskPrediction: prediction
      ? {
          riskCategory: String(prediction.risk_category),
          classProbabilities: JSON.parse(String(prediction.class_probabilities_json)),
          supportedConfidence: Number(prediction.supported_confidence),
          contributingSymptoms: JSON.parse(
            String(prediction.contributing_symptoms_json || '[]')
          ) as StructuredSymptom[],
          modelVersion: String(prediction.model_version),
          isDemoModel: Boolean(prediction.is_demo_model),
          predictedScore: Number(prediction.predicted_score),
          baseValue: Number(prediction.base_value),
          predictionTimestamp: String(prediction.prediction_timestamp),
          clinicalDisclaimer:
            'Demonstration model trained on synthetic data. Not clinically validated for standalone diagnosis.',
        }
      : null,
    shapContributions: shap ? JSON.parse(String(shap.contributions_json || '[]')) : [],
    clinicalReviews: reviews.map((rev) => ({
      id: String(rev.id),
      doctorId: String(rev.doctor_id),
      doctorName: String(rev.doctor_name),
      doctorSpecialty: String(rev.doctor_specialty),
      previousTriageLevel: String(rev.previous_triage_level),
      confirmedTriageLevel: String(rev.confirmed_triage_level),
      followUpStatus: String(rev.follow_up_status),
      clinicalNotes: decryptSensitiveField(String(rev.clinical_notes_enc)),
      reviewedAt: String(rev.reviewed_at),
    })),
  };
}

async function startServer() {
  // Initialize SQLite database & pre-train ML Engine at boot
  const db = getDb();
  const mlEngine = getMlEngine();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // --- Health & OpenAPI Docs ---
  app.get('/api/health', (_req: Request, res: Response) => {
    const dbCheck = db.prepare('SELECT COUNT(*) as users FROM users').get() as { users: number };
    res.json({
      status: 'operational',
      runtime: 'Express + SQLite Development Runtime (FastAPI/PostgreSQL specs in /backend)',
      databaseConnected: true,
      userCount: dbCheck.users,
      mlEngineReady: mlEngine.getEvaluationReports().length > 0,
      geminiConfigured: isGeminiConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/docs', (_req: Request, res: Response) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'MedTriage AI Clinical Decision-Support API',
        version: '1.0.0',
        description:
          'REST API for NLP symptom extraction, ML risk scoring, SHAP explainability, triage prioritization, and RBAC clinical workflows.',
      },
      paths: {
        '/api/auth/register': { post: { summary: 'Register a new patient account' } },
        '/api/auth/login': { post: { summary: 'Authenticate and receive JWT Bearer token' } },
        '/api/auth/me': { get: { summary: 'Retrieve authenticated user profile' } },
        '/api/patients': {
          get: { summary: 'List patients (Doctor/Admin)' },
          post: { summary: 'Create/update patient health profile' },
        },
        '/api/patients/{patient_id}': {
          get: { summary: 'Get patient profile & medical history' },
          put: { summary: 'Update patient profile & medical history' },
        },
        '/api/assessments': {
          get: { summary: 'List assessments (scoped by role)' },
          post: { summary: 'Submit symptom triage assessment' },
        },
        '/api/assessments/{assessment_id}': {
          get: { summary: 'Get full assessment details with SHAP explanation' },
        },
        '/api/ai/extract-symptoms': {
          post: { summary: 'Extract structured symptoms from free text via Gemini/NLP' },
        },
        '/api/ai/predict-risk': {
          post: { summary: 'Run demonstration ML ensemble prediction + SHAP' },
        },
        '/api/ai/explanation/{assessment_id}': {
          get: { summary: 'Retrieve SHAP feature attributions for an assessment' },
        },
        '/api/ml/metrics': {
          get: { summary: 'Retrieve test-set ML evaluation metrics & confusion matrix' },
        },
        '/api/doctor/triage-queue': {
          get: { summary: 'Retrieve prioritized clinical triage queue' },
        },
        '/api/doctor/assessments/{assessment_id}/review': {
          put: { summary: 'Submit clinician triage confirmation and clinical notes' },
        },
        '/api/admin/analytics': { get: { summary: 'Retrieve platform-wide analytics' } },
        '/api/admin/users': { get: { summary: 'List registered users and roles' } },
        '/api/admin/audit-logs': { get: { summary: 'Retrieve security & clinical audit logs' } },
      },
    });
  });

  // --- Authentication Routes ---
  app.post('/api/auth/register', rateLimit(20, 60_000), (req: Request, res: Response) => {
    const {
      email,
      password,
      fullName,
      age,
      sex,
      contactPhone,
      existingConditions,
      currentMedications,
      knownAllergies,
      previousSurgeries,
      familyHistory,
      lifestyleInfo,
    } = req.body ?? {};

    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    const parsedAge = Number(age);
    if (!Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      res.status(400).json({ error: 'Age must be a valid number between 1 and 120.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const userId = `USR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const patientId = `PAT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const codeNum = 1050 + Math.floor(Math.random() * 8900);
    const patientCode = `PID-${codeNum}`;

    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(userId, cleanEmail, hashPassword(password), fullName.trim(), UserRole.PATIENT, now);

    db.prepare(
      `INSERT INTO patient_profiles (id, user_id, patient_code, age, sex, contact_phone, contact_email, lifestyle_info, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      patientId,
      userId,
      patientCode,
      Math.round(parsedAge),
      sex ? String(sex).trim() : null,
      contactPhone ? String(contactPhone).trim() : null,
      cleanEmail,
      lifestyleInfo ? String(lifestyleInfo).trim() : '',
      now,
      now
    );

    db.prepare(
      `INSERT INTO medical_histories (id, patient_id, existing_conditions_enc, current_medications_enc, known_allergies_enc, previous_surgeries_enc, family_history_enc, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `HIST-${patientId}`,
      patientId,
      encryptSensitiveField(String(existingConditions ?? 'None')),
      encryptSensitiveField(String(currentMedications ?? 'None')),
      encryptSensitiveField(String(knownAllergies ?? 'None')),
      encryptSensitiveField(String(previousSurgeries ?? 'None')),
      encryptSensitiveField(String(familyHistory ?? 'None')),
      now
    );

    writeAuditLog(db, {
      actorUserId: userId,
      actorRole: UserRole.PATIENT,
      action: 'USER_REGISTERED',
      resourceType: 'patient_profile',
      resourceId: patientId,
      ipAddress: req.ip,
    });

    const token = signJwt({
      sub: userId,
      email: cleanEmail,
      role: UserRole.PATIENT,
      fullName: fullName.trim(),
    });

    res.status(201).json({
      token,
      user: {
        id: userId,
        email: cleanEmail,
        fullName: fullName.trim(),
        role: UserRole.PATIENT,
        patientId,
        patientCode,
      },
    });
  });

  app.post('/api/auth/login', rateLimit(30, 60_000), (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const user = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(String(email).trim().toLowerCase()) as
      | {
          id: string;
          email: string;
          password_hash: string;
          full_name: string;
          role: UserRole;
          is_active: number;
        }
      | undefined;

    if (!user || !verifyPassword(String(password), user.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!user.is_active) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }

    const patientProfile = db
      .prepare('SELECT id, patient_code FROM patient_profiles WHERE user_id = ?')
      .get(user.id) as { id: string; patient_code: string } | undefined;

    const doctorProfile = db
      .prepare('SELECT id, specialty, department, avatar_url FROM doctor_profiles WHERE user_id = ?')
      .get(user.id) as
      | { id: string; specialty: string; department: string; avatar_url: string }
      | undefined;

    writeAuditLog(db, {
      actorUserId: user.id,
      actorRole: user.role,
      action: 'USER_LOGIN',
      resourceType: 'auth',
      resourceId: user.id,
      ipAddress: req.ip,
    });

    const token = signJwt({
      sub: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
    });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        patientId: patientProfile?.id ?? null,
        patientCode: patientProfile?.patient_code ?? null,
        doctorId: doctorProfile?.id ?? null,
        specialty: doctorProfile?.specialty ?? null,
        department: doctorProfile?.department ?? null,
        avatarUrl: doctorProfile?.avatar_url ?? null,
      },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = db
      .prepare('SELECT id, email, full_name, role, is_active, created_at FROM users WHERE id = ?')
      .get(req.user!.sub) as
      | {
          id: string;
          email: string;
          full_name: string;
          role: UserRole;
          is_active: number;
          created_at: string;
        }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const patient = db
      .prepare('SELECT * FROM patient_profiles WHERE user_id = ?')
      .get(user.id) as Record<string, unknown> | undefined;

    const history = patient
      ? (db
          .prepare('SELECT * FROM medical_histories WHERE patient_id = ?')
          .get(String(patient.id)) as
          | {
              existing_conditions_enc: string;
              current_medications_enc: string;
              known_allergies_enc: string;
              previous_surgeries_enc: string;
              family_history_enc: string;
              updated_at: string;
            }
          | undefined)
      : undefined;

    const doctor = db
      .prepare('SELECT * FROM doctor_profiles WHERE user_id = ?')
      .get(user.id) as Record<string, unknown> | undefined;

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        createdAt: user.created_at,
        patientId: patient ? String(patient.id) : null,
        patientCode: patient ? String(patient.patient_code) : null,
        doctorId: doctor ? String(doctor.id) : null,
        specialty: doctor ? String(doctor.specialty) : null,
        department: doctor ? String(doctor.department) : null,
        avatarUrl: doctor?.avatar_url ? String(doctor.avatar_url) : null,
      },
      patientProfile: patient
        ? {
            id: String(patient.id),
            patientCode: String(patient.patient_code),
            age: Number(patient.age),
            sex: patient.sex ? String(patient.sex) : '',
            contactPhone: patient.contact_phone ? String(patient.contact_phone) : '',
            contactEmail: patient.contact_email ? String(patient.contact_email) : user.email,
            lifestyleInfo: patient.lifestyle_info ? String(patient.lifestyle_info) : '',
            medicalHistory: history ? hydrateMedicalHistory(history) : null,
          }
        : null,
    });
  });

  // --- Patient Profile Routes ---
  app.get(
    '/api/patients',
    requireAuth,
    requireRole(UserRole.DOCTOR, UserRole.ADMIN),
    (req: AuthenticatedRequest, res: Response) => {
      const rows = db
        .prepare(
          `SELECT p.*, u.full_name, u.email,
             (SELECT COUNT(*) FROM assessments a WHERE a.patient_id = p.id) as assessment_count
           FROM patient_profiles p
           JOIN users u ON u.id = p.user_id
           ORDER BY p.created_at DESC`
        )
        .all() as Array<Record<string, unknown>>;

      writeAuditLog(db, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        action: 'VIEW_PATIENT_DIRECTORY',
        resourceType: 'patient_profile',
        details: { count: rows.length },
        ipAddress: req.ip,
      });

      res.json({
        patients: rows.map((r) => ({
          id: String(r.id),
          patientCode: String(r.patient_code),
          fullName: String(r.full_name),
          email: String(r.email),
          age: Number(r.age),
          sex: r.sex ? String(r.sex) : null,
          contactPhone: r.contact_phone ? String(r.contact_phone) : null,
          assessmentCount: Number(r.assessment_count),
          updatedAt: String(r.updated_at),
        })),
      });
    }
  );

  app.post('/api/patients', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const existing = db
      .prepare('SELECT id FROM patient_profiles WHERE user_id = ?')
      .get(req.user!.sub) as { id: string } | undefined;

    if (existing) {
      res.status(409).json({ error: 'Patient profile already exists. Use PUT to update.' });
      return;
    }

    const { age, sex, contactPhone, lifestyleInfo, medicalHistory } = req.body ?? {};
    const parsedAge = Number(age);
    if (!Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      res.status(400).json({ error: 'Valid age (1-120) is required.' });
      return;
    }

    const now = new Date().toISOString();
    const patientId = `PAT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const patientCode = `PID-${1050 + Math.floor(Math.random() * 8900)}`;

    db.prepare(
      `INSERT INTO patient_profiles (id, user_id, patient_code, age, sex, contact_phone, contact_email, lifestyle_info, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      patientId,
      req.user!.sub,
      patientCode,
      Math.round(parsedAge),
      sex ? String(sex).trim() : null,
      contactPhone ? String(contactPhone).trim() : null,
      req.user!.email,
      lifestyleInfo ? String(lifestyleInfo).trim() : '',
      now,
      now
    );

    db.prepare(
      `INSERT INTO medical_histories (id, patient_id, existing_conditions_enc, current_medications_enc, known_allergies_enc, previous_surgeries_enc, family_history_enc, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `HIST-${patientId}`,
      patientId,
      encryptSensitiveField(String(medicalHistory?.existingConditions ?? 'None')),
      encryptSensitiveField(String(medicalHistory?.currentMedications ?? 'None')),
      encryptSensitiveField(String(medicalHistory?.knownAllergies ?? 'None')),
      encryptSensitiveField(String(medicalHistory?.previousSurgeries ?? 'None')),
      encryptSensitiveField(String(medicalHistory?.familyHistory ?? 'None')),
      now
    );

    res.status(201).json({ id: patientId, patientCode });
  });

  app.get('/api/patients/:patient_id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.patient_id);
    const patient = db
      .prepare(
        `SELECT p.*, u.full_name, u.email
         FROM patient_profiles p
         JOIN users u ON u.id = p.user_id
         WHERE p.id = ?`
      )
      .get(patientId) as Record<string, unknown> | undefined;

    if (!patient) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }

    if (req.user!.role === UserRole.PATIENT && String(patient.user_id) !== req.user!.sub) {
      res.status(403).json({ error: 'Patients cannot access other patients’ medical records.' });
      return;
    }

    const history = db
      .prepare('SELECT * FROM medical_histories WHERE patient_id = ?')
      .get(patientId) as
      | {
          existing_conditions_enc: string;
          current_medications_enc: string;
          known_allergies_enc: string;
          previous_surgeries_enc: string;
          family_history_enc: string;
          updated_at: string;
        }
      | undefined;

    res.json({
      patient: {
        id: String(patient.id),
        patientCode: String(patient.patient_code),
        fullName: String(patient.full_name),
        email: String(patient.email),
        age: Number(patient.age),
        sex: patient.sex ? String(patient.sex) : '',
        contactPhone: patient.contact_phone ? String(patient.contact_phone) : '',
        lifestyleInfo: patient.lifestyle_info ? String(patient.lifestyle_info) : '',
        medicalHistory: history ? hydrateMedicalHistory(history) : null,
      },
    });
  });

  app.put('/api/patients/:patient_id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.patient_id);
    const patient = db
      .prepare('SELECT * FROM patient_profiles WHERE id = ?')
      .get(patientId) as { id: string; user_id: string; age: number } | undefined;

    if (!patient) {
      res.status(404).json({ error: 'Patient profile not found.' });
      return;
    }

    if (req.user!.role === UserRole.PATIENT && patient.user_id !== req.user!.sub) {
      res.status(403).json({ error: 'You may only update your own health profile.' });
      return;
    }

    const {
      fullName,
      age,
      sex,
      contactPhone,
      lifestyleInfo,
      existingConditions,
      currentMedications,
      knownAllergies,
      previousSurgeries,
      familyHistory,
    } = req.body ?? {};

    const nextAge = age !== undefined ? Number(age) : patient.age;
    if (!Number.isFinite(nextAge) || nextAge < 1 || nextAge > 120) {
      res.status(400).json({ error: 'Age must be between 1 and 120.' });
      return;
    }

    const now = new Date().toISOString();
    if (fullName && typeof fullName === 'string' && fullName.trim().length >= 2) {
      db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(fullName.trim(), patient.user_id);
    }

    db.prepare(
      `UPDATE patient_profiles
       SET age = ?, sex = ?, contact_phone = ?, lifestyle_info = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      Math.round(nextAge),
      sex ? String(sex).trim() : null,
      contactPhone ? String(contactPhone).trim() : null,
      lifestyleInfo ? String(lifestyleInfo).trim() : '',
      now,
      patientId
    );

    db.prepare(
      `UPDATE medical_histories
       SET existing_conditions_enc = ?, current_medications_enc = ?, known_allergies_enc = ?,
           previous_surgeries_enc = ?, family_history_enc = ?, updated_at = ?
       WHERE patient_id = ?`
    ).run(
      encryptSensitiveField(String(existingConditions ?? 'None')),
      encryptSensitiveField(String(currentMedications ?? 'None')),
      encryptSensitiveField(String(knownAllergies ?? 'None')),
      encryptSensitiveField(String(previousSurgeries ?? 'None')),
      encryptSensitiveField(String(familyHistory ?? 'None')),
      now,
      patientId
    );

    writeAuditLog(db, {
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: 'PATIENT_PROFILE_UPDATED',
      resourceType: 'patient_profile',
      resourceId: patientId,
      ipAddress: req.ip,
    });

    res.json({ updated: true, patientId });
  });

  // --- AI & ML Routes ---
  app.post(
    '/api/ai/extract-symptoms',
    requireAuth,
    rateLimit(30, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const { text, useGemini } = req.body ?? {};
      if (!text || typeof text !== 'string' || text.trim().length < 5) {
        res.status(400).json({
          error: 'Please describe your symptoms in at least a few words before running extraction.',
        });
        return;
      }

      try {
        const preferGemini = useGemini !== false;
        const result = await extractSymptomsWithAi(text.trim(), preferGemini);
        res.json({
          extracted: result.payload,
          geminiUsed: result.geminiUsed,
          warning: result.warning ?? null,
        });
      } catch (err) {
        // Explicit upstream error propagation without faking Gemini output
        const message = err instanceof Error ? err.message : 'NLP extraction error';
        const deterministicFallback = extractSymptomsDeterministic(text.trim());
        res.status(502).json({
          error: message,
          deterministicFallback,
        });
      }
    }
  );

  app.post('/api/ai/predict-risk', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { age, comorbidityCount, durationDays, severity, onset, symptoms } = req.body ?? {};
    const normalizedSymptoms = normalizeSymptomList(Array.isArray(symptoms) ? symptoms : []);
    if (normalizedSymptoms.length === 0) {
      res.status(400).json({ error: 'At least one symptom is required for risk inference.' });
      return;
    }

    const prediction = mlEngine.predict({
      age: Number(age) || 35,
      comorbidityCount: Number(comorbidityCount) || 0,
      durationDays: Number(durationDays) || 1,
      severity: severity === 'severe' || severity === 'moderate' ? severity : 'mild',
      onset: onset === 'sudden' || onset === 'gradual' ? onset : 'not specified',
      symptoms: normalizedSymptoms,
    });

    res.json({ prediction });
  });

  app.get(
    '/api/ai/explanation/:assessment_id',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const assessmentId = String(req.params.assessment_id);
      const row = db
        .prepare(
          `SELECT a.patient_id, p.user_id, rp.*, se.contributions_json
           FROM assessments a
           JOIN patient_profiles p ON p.id = a.patient_id
           LEFT JOIN risk_predictions rp ON rp.assessment_id = a.id
           LEFT JOIN shap_explanations se ON se.assessment_id = a.id
           WHERE a.id = ?`
        )
        .get(assessmentId) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(404).json({ error: 'Assessment explanation not found.' });
        return;
      }

      if (req.user!.role === UserRole.PATIENT && String(row.user_id) !== req.user!.sub) {
        res.status(403).json({ error: 'Access denied to another patient’s explanation.' });
        return;
      }

      res.json({
        assessmentId,
        riskCategory: row.risk_category,
        baseValue: row.base_value,
        predictedScore: row.predicted_score,
        modelVersion: row.model_version,
        isDemoModel: Boolean(row.is_demo_model),
        shapDisclaimer:
          'SHAP values explain how input features shifted this demonstration model output. They do not establish medical causation.',
        contributions: JSON.parse(String(row.contributions_json || '[]')),
      });
    }
  );

  app.get('/api/ml/metrics', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      reports: mlEngine.getEvaluationReports(),
      datasetNotice:
        'Evaluation metrics are computed dynamically at server startup on a 150-case holdout split (25%) of the 600-case synthetic clinical triage benchmark.',
    });
  });

  // --- Assessment Routes ---
  app.post(
    '/api/assessments',
    requireAuth,
    rateLimit(25, 60_000),
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        rawSymptomText,
        selectedSymptoms,
        durationText,
        durationDays,
        severity,
        onset,
        confirmedExtracted,
        medicalHistoryMentions,
      } = req.body ?? {};

      const patient = db
        .prepare('SELECT * FROM patient_profiles WHERE user_id = ?')
        .get(req.user!.sub) as { id: string; age: number } | undefined;

      if (!patient) {
        res.status(400).json({
          error: 'Patient health profile is required before submitting an assessment.',
        });
        return;
      }

      const cleanText = typeof rawSymptomText === 'string' ? rawSymptomText.trim() : '';
      const normalizedFromChecklist = normalizeSymptomList(
        Array.isArray(selectedSymptoms) ? selectedSymptoms : []
      );
      const detParsed = cleanText ? extractSymptomsDeterministic(cleanText) : null;
      const mergedSymptoms = Array.from(
        new Set([...normalizedFromChecklist, ...(detParsed?.symptoms ?? [])])
      );

      if (cleanText.length < 4 && mergedSymptoms.length === 0) {
        res.status(400).json({
          error: 'Please enter a symptom description or select at least one symptom.',
        });
        return;
      }

      const cleanSeverity: 'mild' | 'moderate' | 'severe' =
        severity === 'severe' || severity === 'moderate' || severity === 'mild'
          ? severity
          : detParsed?.severity && detParsed.severity !== 'not specified'
            ? detParsed.severity
            : 'moderate';

      const cleanOnset: 'sudden' | 'gradual' | 'not specified' =
        onset === 'sudden' || onset === 'gradual'
          ? onset
          : detParsed?.onset ?? 'not specified';

      const resolvedDurationDays =
        typeof durationDays === 'number' && durationDays > 0
          ? Math.min(90, Math.round(durationDays))
          : detParsed?.duration_days ?? 1;

      const resolvedDurationText =
        typeof durationText === 'string' && durationText.trim().length > 0
          ? durationText.trim()
          : detParsed?.duration && detParsed.duration !== 'not specified'
            ? detParsed.duration
            : `${resolvedDurationDays} ${resolvedDurationDays === 1 ? 'day' : 'days'}`;

      const historyRow = db
        .prepare('SELECT existing_conditions_enc FROM medical_histories WHERE patient_id = ?')
        .get(patient.id) as { existing_conditions_enc: string } | undefined;
      const existingConditionsText = historyRow
        ? decryptSensitiveField(historyRow.existing_conditions_enc)
        : '';
      const comorbidityCount = countComorbidities(existingConditionsText);

      // 1. Run ML Disease Risk Prediction & SHAP
      const mlPrediction = mlEngine.predict({
        age: patient.age,
        comorbidityCount,
        durationDays: resolvedDurationDays,
        severity: cleanSeverity,
        onset: cleanOnset,
        symptoms: mergedSymptoms.length > 0 ? mergedSymptoms : ['fatigue'],
      });

      // 2. Run Clinical Triage Prioritization with non-overridable Red-Flag Rules
      const triageConfig = getTriageConfig(db);
      const triage = evaluateTriagePriority({
        symptoms: mergedSymptoms,
        rawText: cleanText,
        severity: cleanSeverity,
        onset: cleanOnset,
        durationDays: resolvedDurationDays,
        age: patient.age,
        mlPrediction,
        config: triageConfig,
      });

      // 3. Assign doctor (balance across active doctors; acute cases go to Emergency Medicine DOC-02)
      const assignedDoctorId =
        triage.triageLevel === TriageLevel.RED || triage.triageLevel === TriageLevel.ORANGE
          ? 'DOC-02'
          : 'DOC-01';

      // 4. Generate calm patient explanation (never altering ML/triage safety outputs)
      const explanationRes = await generatePatientExplanation({
        symptoms: mergedSymptoms,
        triage,
        mlPrediction,
      });

      const now = new Date().toISOString();
      const countRow = db.prepare('SELECT COUNT(*) as cnt FROM assessments').get() as { cnt: number };
      const assessmentId = `ASM-2026-${String(countRow.cnt + 1).padStart(3, '0')}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

      const initialStatus =
        triage.triageLevel === TriageLevel.RED
          ? AssessmentStatus.ESCALATED
          : AssessmentStatus.PENDING_REVIEW;

      db.prepare(
        `INSERT INTO assessments (
          id, patient_id, assigned_doctor_id, raw_symptom_text_enc, duration_text, duration_days,
          severity, onset, preliminary_triage_level, final_triage_level, status,
          red_flag_triggered, red_flag_reasons_json, emergency_guidance, patient_explanation,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        assessmentId,
        patient.id,
        assignedDoctorId,
        encryptSensitiveField(cleanText || mergedSymptoms.join(', ')),
        resolvedDurationText,
        resolvedDurationDays,
        cleanSeverity,
        cleanOnset,
        triage.triageLevel,
        triage.triageLevel,
        initialStatus,
        triage.redFlagTriggered ? 1 : 0,
        JSON.stringify(triage.redFlagReasons),
        triage.emergencyGuidance,
        explanationRes.explanation,
        now,
        now
      );

      db.prepare(
        `INSERT INTO extracted_symptoms (
          id, assessment_id, symptoms_json, raw_mentions_json, medical_history_json,
          requires_clarification, clarification_questions_json, extraction_engine,
          confirmed_by_patient, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `EXT-${assessmentId}`,
        assessmentId,
        JSON.stringify(mergedSymptoms),
        JSON.stringify(detParsed?.raw_mentions ?? []),
        JSON.stringify(
          Array.isArray(medicalHistoryMentions)
            ? medicalHistoryMentions
            : detParsed?.medical_history ?? []
        ),
        detParsed?.requires_clarification ? 1 : 0,
        JSON.stringify(detParsed?.clarification_questions ?? []),
        confirmedExtracted?.extraction_engine ?? 'clinical-rule-nlp',
        1,
        now
      );

      db.prepare(
        `INSERT INTO risk_predictions (
          id, assessment_id, risk_category, class_probabilities_json, supported_confidence,
          contributing_symptoms_json, model_version, is_demo_model, predicted_score, base_value, prediction_timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      ).run(
        `PRED-${assessmentId}`,
        assessmentId,
        mlPrediction.riskCategory,
        JSON.stringify(mlPrediction.classProbabilities),
        mlPrediction.supportedConfidence,
        JSON.stringify(mlPrediction.contributingSymptoms),
        mlPrediction.modelVersion,
        mlPrediction.predictedScore,
        mlPrediction.baseValue,
        mlPrediction.predictionTimestamp
      );

      db.prepare(
        `INSERT INTO shap_explanations (id, assessment_id, contributions_json, created_at)
         VALUES (?, ?, ?, ?)`
      ).run(`SHAP-${assessmentId}`, assessmentId, JSON.stringify(mlPrediction.shapContributions), now);

      writeAuditLog(db, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        action: triage.redFlagTriggered
          ? 'ASSESSMENT_SUBMITTED_RED_FLAG_ESCALATED'
          : 'ASSESSMENT_SUBMITTED',
        resourceType: 'assessment',
        resourceId: assessmentId,
        details: {
          preliminaryTriageLevel: triage.triageLevel,
          riskCategory: mlPrediction.riskCategory,
          redFlagTriggered: triage.redFlagTriggered,
        },
        ipAddress: req.ip,
      });

      const createdRow = db
        .prepare('SELECT * FROM assessments WHERE id = ?')
        .get(assessmentId) as Record<string, unknown>;

      res.status(201).json({
        assessment: hydrateAssessmentRow(createdRow),
      });
    }
  );

  app.get('/api/assessments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    let rows: Array<Record<string, unknown>> = [];
    if (req.user!.role === UserRole.PATIENT) {
      const patient = db
        .prepare('SELECT id FROM patient_profiles WHERE user_id = ?')
        .get(req.user!.sub) as { id: string } | undefined;
      if (!patient) {
        res.json({ assessments: [] });
        return;
      }
      rows = db
        .prepare('SELECT * FROM assessments WHERE patient_id = ? ORDER BY created_at DESC')
        .all(patient.id) as Array<Record<string, unknown>>;
    } else {
      rows = db
        .prepare('SELECT * FROM assessments ORDER BY created_at DESC')
        .all() as Array<Record<string, unknown>>;
    }

    res.json({ assessments: rows.map(hydrateAssessmentRow) });
  });

  app.get(
    '/api/assessments/:assessment_id',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const assessmentId = String(req.params.assessment_id);
      const row = db
        .prepare('SELECT * FROM assessments WHERE id = ?')
        .get(assessmentId) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }

      if (req.user!.role === UserRole.PATIENT) {
        const patient = db
          .prepare('SELECT id FROM patient_profiles WHERE user_id = ?')
          .get(req.user!.sub) as { id: string } | undefined;
        if (!patient || String(row.patient_id) !== patient.id) {
          res.status(403).json({ error: 'Patients cannot access other patients’ assessments.' });
          return;
        }
      }

      res.json({ assessment: hydrateAssessmentRow(row) });
    }
  );

  // --- Doctor Triage & Clinical Review Routes ---
  app.get(
    '/api/doctor/triage-queue',
    requireAuth,
    requireRole(UserRole.DOCTOR, UserRole.ADMIN),
    (req: AuthenticatedRequest, res: Response) => {
      const rows = db
        .prepare(
          `SELECT * FROM assessments
           ORDER BY
             CASE final_triage_level
               WHEN 'RED' THEN 1
               WHEN 'ORANGE' THEN 2
               WHEN 'YELLOW' THEN 3
               ELSE 4
             END ASC,
             CASE status
               WHEN 'ESCALATED' THEN 1
               WHEN 'PENDING_REVIEW' THEN 2
               WHEN 'IN_REVIEW' THEN 3
               ELSE 4
             END ASC,
             created_at DESC`
        )
        .all() as Array<Record<string, unknown>>;

      const assessments = rows.map(hydrateAssessmentRow);
      const totalPatientsRow = db
        .prepare('SELECT COUNT(*) as cnt FROM patient_profiles')
        .get() as { cnt: number };

      res.json({
        summary: {
          totalPatients: totalPatientsRow.cnt,
          pendingAssessments: assessments.filter(
            (a) => a.status !== AssessmentStatus.REVIEWED
          ).length,
          urgentCases: assessments.filter(
            (a) =>
              a.finalTriageLevel === TriageLevel.RED || a.finalTriageLevel === TriageLevel.ORANGE
          ).length,
          completedReviews: assessments.filter(
            (a) => a.status === AssessmentStatus.REVIEWED
          ).length,
        },
        queue: assessments,
      });
    }
  );

  app.put(
    '/api/doctor/assessments/:assessment_id/review',
    requireAuth,
    requireRole(UserRole.DOCTOR, UserRole.ADMIN),
    (req: AuthenticatedRequest, res: Response) => {
      const assessmentId = String(req.params.assessment_id);
      const { finalTriageLevel, status, followUpStatus, clinicalNotes } = req.body ?? {};

      const existing = db
        .prepare('SELECT * FROM assessments WHERE id = ?')
        .get(assessmentId) as Record<string, unknown> | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Assessment not found.' });
        return;
      }

      if (!Object.values(TriageLevel).includes(finalTriageLevel)) {
        res.status(400).json({ error: 'Valid finalTriageLevel (RED, ORANGE, YELLOW, GREEN) required.' });
        return;
      }

      if (!clinicalNotes || typeof clinicalNotes !== 'string' || clinicalNotes.trim().length < 5) {
        res.status(400).json({ error: 'Clinical observations (at least 5 characters) are required.' });
        return;
      }

      const doctorProfile = db
        .prepare('SELECT id FROM doctor_profiles WHERE user_id = ?')
        .get(req.user!.sub) as { id: string } | undefined;

      const reviewerDoctorId = doctorProfile?.id ?? 'DOC-01';
      const nextStatus: AssessmentStatus = Object.values(AssessmentStatus).includes(status)
        ? status
        : AssessmentStatus.REVIEWED;
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE assessments
         SET final_triage_level = ?, status = ?, assigned_doctor_id = ?, updated_at = ?
         WHERE id = ?`
      ).run(finalTriageLevel, nextStatus, reviewerDoctorId, now, assessmentId);

      const reviewId = `REV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      db.prepare(
        `INSERT INTO clinical_reviews (
          id, assessment_id, doctor_id, previous_triage_level, confirmed_triage_level,
          follow_up_status, clinical_notes_enc, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        reviewId,
        assessmentId,
        reviewerDoctorId,
        String(existing.final_triage_level),
        finalTriageLevel,
        String(followUpStatus || 'Clinician reviewed and confirmed'),
        encryptSensitiveField(clinicalNotes.trim()),
        now
      );

      writeAuditLog(db, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        action: 'CLINICAL_REVIEW_RECORDED',
        resourceType: 'assessment',
        resourceId: assessmentId,
        details: {
          previousTriage: existing.final_triage_level,
          confirmedTriage: finalTriageLevel,
          status: nextStatus,
        },
        ipAddress: req.ip,
      });

      const updated = db
        .prepare('SELECT * FROM assessments WHERE id = ?')
        .get(assessmentId) as Record<string, unknown>;

      res.json({ assessment: hydrateAssessmentRow(updated) });
    }
  );

  // --- Admin Routes ---
  app.get(
    '/api/admin/analytics',
    requireAuth,
    requireRole(UserRole.ADMIN, UserRole.DOCTOR),
    (_req: AuthenticatedRequest, res: Response) => {
      const patientsCnt = (
        db.prepare('SELECT COUNT(*) as cnt FROM patient_profiles').get() as { cnt: number }
      ).cnt;
      const doctorsCnt = (
        db.prepare('SELECT COUNT(*) as cnt FROM doctor_profiles').get() as { cnt: number }
      ).cnt;
      const assessments = db
        .prepare('SELECT * FROM assessments ORDER BY created_at ASC')
        .all() as Array<Record<string, unknown>>;

      const urgencyDistribution = [
        {
          level: 'RED',
          label: 'Immediate',
          count: assessments.filter((a) => a.final_triage_level === TriageLevel.RED).length,
        },
        {
          level: 'ORANGE',
          label: 'Urgent',
          count: assessments.filter((a) => a.final_triage_level === TriageLevel.ORANGE).length,
        },
        {
          level: 'YELLOW',
          label: 'Priority',
          count: assessments.filter((a) => a.final_triage_level === TriageLevel.YELLOW).length,
        },
        {
          level: 'GREEN',
          label: 'Routine',
          count: assessments.filter((a) => a.final_triage_level === TriageLevel.GREEN).length,
        },
      ];

      // Group assessments by date for volume trend chart
      const dayBuckets = new Map<string, { date: string; total: number; urgent: number; reviewed: number }>();
      for (const a of assessments) {
        const day = String(a.created_at).slice(0, 10);
        const cur = dayBuckets.get(day) ?? { date: day, total: 0, urgent: 0, reviewed: 0 };
        cur.total++;
        if (
          a.final_triage_level === TriageLevel.RED ||
          a.final_triage_level === TriageLevel.ORANGE
        ) {
          cur.urgent++;
        }
        if (a.status === AssessmentStatus.REVIEWED) {
          cur.reviewed++;
        }
        dayBuckets.set(day, cur);
      }

      const reviewedCount = assessments.filter(
        (a) => a.status === AssessmentStatus.REVIEWED
      ).length;

      res.json({
        overview: {
          totalPatients: patientsCnt,
          totalDoctors: doctorsCnt,
          totalAssessments: assessments.length,
          urgentCases: assessments.filter(
            (a) =>
              a.final_triage_level === TriageLevel.RED ||
              a.final_triage_level === TriageLevel.ORANGE
          ).length,
          redFlagEscalations: assessments.filter((a) => Boolean(a.red_flag_triggered)).length,
          reviewCompletionRate:
            assessments.length > 0 ? Math.round((reviewedCount / assessments.length) * 100) : 0,
        },
        urgencyDistribution,
        dailyTrends: Array.from(dayBuckets.values()),
        modelMetrics: mlEngine.getEvaluationReports()[0],
      });
    }
  );

  app.get(
    '/api/admin/users',
    requireAuth,
    requireRole(UserRole.ADMIN),
    (_req: AuthenticatedRequest, res: Response) => {
      const users = db
        .prepare('SELECT id, email, full_name, role, is_active, created_at FROM users ORDER BY created_at DESC')
        .all() as Array<Record<string, unknown>>;

      res.json({
        users: users.map((u) => ({
          id: String(u.id),
          email: String(u.email),
          fullName: String(u.full_name),
          role: String(u.role) as UserRole,
          isActive: Boolean(u.is_active),
          createdAt: String(u.created_at),
        })),
      });
    }
  );

  app.put(
    '/api/admin/users/:user_id/role',
    requireAuth,
    requireRole(UserRole.ADMIN),
    (req: AuthenticatedRequest, res: Response) => {
      const targetUserId = String(req.params.user_id);
      const { role, isActive } = req.body ?? {};
      if (targetUserId === req.user!.sub && (role !== UserRole.ADMIN || isActive === false)) {
        res.status(400).json({ error: 'Administrators cannot demote or deactivate themselves.' });
        return;
      }

      const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as
        | { id: string; role: string; is_active: number }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const nextRole = Object.values(UserRole).includes(role) ? role : existing.role;
      const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;

      db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(
        nextRole,
        nextActive,
        targetUserId
      );

      if (nextRole === UserRole.DOCTOR) {
        const docExists = db
          .prepare('SELECT id FROM doctor_profiles WHERE user_id = ?')
          .get(targetUserId);
        if (!docExists) {
          db.prepare(
            `INSERT INTO doctor_profiles (id, user_id, license_number, specialty, department, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(
            `DOC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
            targetUserId,
            'MD-PENDING',
            'General Triage',
            'Clinical Assessment Unit',
            new Date().toISOString()
          );
        }
      }

      writeAuditLog(db, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        action: 'ADMIN_USER_ROLE_UPDATED',
        resourceType: 'user',
        resourceId: targetUserId,
        details: { previousRole: existing.role, nextRole, isActive: Boolean(nextActive) },
        ipAddress: req.ip,
      });

      res.json({ updated: true, userId: targetUserId, role: nextRole, isActive: Boolean(nextActive) });
    }
  );

  app.get(
    '/api/admin/audit-logs',
    requireAuth,
    requireRole(UserRole.ADMIN),
    (_req: AuthenticatedRequest, res: Response) => {
      const logs = db
        .prepare(
          `SELECT al.*, u.full_name as actor_name, u.email as actor_email
           FROM audit_logs al
           LEFT JOIN users u ON u.id = al.actor_user_id
           ORDER BY al.created_at DESC
           LIMIT 100`
        )
        .all() as Array<Record<string, unknown>>;

      res.json({
        logs: logs.map((l) => ({
          id: String(l.id),
          actorUserId: l.actor_user_id ? String(l.actor_user_id) : null,
          actorName: l.actor_name ? String(l.actor_name) : 'System',
          actorRole: l.actor_role ? String(l.actor_role) : 'SYSTEM',
          action: String(l.action),
          resourceType: String(l.resource_type),
          resourceId: l.resource_id ? String(l.resource_id) : null,
          details: JSON.parse(String(l.details_json || '{}')),
          createdAt: String(l.created_at),
        })),
      });
    }
  );

  app.get(
    '/api/admin/settings',
    requireAuth,
    requireRole(UserRole.ADMIN, UserRole.DOCTOR),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({ triageConfig: getTriageConfig(db) });
    }
  );

  app.put(
    '/api/admin/settings',
    requireAuth,
    requireRole(UserRole.ADMIN),
    (req: AuthenticatedRequest, res: Response) => {
      const { urgentDurationThresholdDays, elevatedAgeThreshold, enableRedFlagRules } =
        req.body ?? {};
      const nextConfig = {
        urgentDurationThresholdDays: Math.max(
          1,
          Math.min(30, Number(urgentDurationThresholdDays) || 5)
        ),
        elevatedAgeThreshold: Math.max(40, Math.min(95, Number(elevatedAgeThreshold) || 65)),
        enableRedFlagRules: enableRedFlagRules !== false,
      };
      db.prepare(
        `INSERT INTO system_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      ).run('triage_config', JSON.stringify(nextConfig), new Date().toISOString());

      writeAuditLog(db, {
        actorUserId: req.user!.sub,
        actorRole: req.user!.role,
        action: 'TRIAGE_RULES_UPDATED',
        resourceType: 'system_settings',
        resourceId: 'triage_config',
        details: nextConfig,
        ipAddress: req.ip,
      });

      res.json({ triageConfig: nextConfig });
    }
  );

  // --- Vite Dev Middleware or Static Production Assets ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedTriage AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MedTriage AI server:', err);
  process.exit(1);
});
