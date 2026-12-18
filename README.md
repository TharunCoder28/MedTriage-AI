# MedTriage AI — Intelligent Healthcare Triage & Risk Assessment Platform

**Clinical Decision-Support Prototype** combining Natural Language Processing (NLP), Machine Learning risk modeling, Explainable AI (SHAP), and role-isolated clinician triage workflows.

> **Important Clinical Safety Notice**: MedTriage AI is a clinical decision-support prototype, **not** a diagnostic medical device. It must never independently diagnose conditions, prescribe medication, or replace qualified healthcare professionals. All risk outputs and triage classifications require review and confirmation by authorized medical staff.

---

## Runtime Architecture & Environment Honesty

In this Node.js/AI Studio container environment (where Python ML/PostgreSQL binaries are not pre-installed), the live application executes on a **full-stack Express + TypeScript + SQLite (`node:sqlite`) runtime** on port `3000` with:
- Real HMAC-SHA256 JWT authentication, `scrypt` password hashing, and strict RBAC (`ADMIN`, `DOCTOR`, `PATIENT`).
- AES-256-GCM field-level encryption for medical histories, symptom prose, and clinical review notes.
- Real TypeScript ML ensemble (`Logistic Regression` + `Random Forest` + `Gradient Boosted Decision Trees`) trained on a 450/150 train/test split of `ml/data/synthetic_triage_dataset.csv` with dynamically calculated holdout metrics and exact additive SHAP feature attributions.
- Google Gemini Interactions API (`gemini-4-hydrogen`) server-side NLP symptom extraction & patient explanation (with a deterministic clinical rule-parser fallback when `GEMINI_API_KEY` is unset).

The standalone **Python FastAPI + PostgreSQL + SQLAlchemy + Scikit-learn + XGBoost + SHAP** implementation is also included in `/backend` and `/ml` for external Python/PostgreSQL deployment.

---

## Project Structure

- `/src/core/` — Pure decoupled TypeScript ML pipeline (`mlEngine.ts`), SHAP attribution, NLP parser (`nlpParser.ts`), clinical triage safety rules (`triageEngine.ts`), and synthetic dataset generator (`dataset.ts`).
- `/src/components/` — Modular React + TypeScript + Tailwind CSS interfaces (Landing, Auth, Patient Workspace, Doctor Workspace, Explainable AI Lab, Admin Console, Analytics, Profile & Settings).
- `/server.ts` & `/server/` — Express REST API, JWT/RBAC middleware, AES-256-GCM encryption, SQLite 10-table normalized persistence, and server-side Gemini SDK calls.
- `/backend/` — Python FastAPI + SQLAlchemy PostgreSQL reference backend (`app/main.py`, `app/models.py`, `requirements.txt`).
- `/ml/` — Scikit-learn + XGBoost + SHAP training pipeline (`train_pipeline.py`), NLP extractor (`nlp_extractor.py`), and synthetic benchmark dataset (`data/synthetic_triage_dataset.csv`).
- `/docs/` — System architecture diagram, database ER diagram, API reference, ML methodology, and deployment guide.

---

## Quick Start (Live Full-Stack Runtime)

```bash
npm install
npm run test     # Run unit & safety invariant tests
npm run dev      # Start Express + Vite server on http://localhost:3000
```

### Demo Accounts (Synthetic Test Data)
- **Patient**: `maya.patel@medtriage.demo` / `MedTriageDemo!2026`
- **Doctor**: `dr.sarah.jenkins@medtriage.demo` / `MedTriageDemo!2026`
- **Admin**: `admin@medtriage.demo` / `MedTriageDemo!2026`

## Python FastAPI + PostgreSQL Setup (External Deployment)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql+psycopg2://medtriage:medtriage_password@localhost:5432/medtriage_db"
export GEMINI_API_KEY="your_key"
python ../ml/train_pipeline.py
uvicorn app.main:app --host 0.0.0.0 --port 8000
```
