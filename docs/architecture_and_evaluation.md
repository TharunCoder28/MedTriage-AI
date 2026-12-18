# MedTriage AI — Architecture, Database ER, ML Methodology & Deployment

## 1. System Architecture Diagram

```
+-------------------------------------------------------------------+
|                   React 19 + TypeScript + Tailwind                |
|  Landing | Auth | Patient Portal | Doctor Queue | Admin | SHAP Lab|
+---------------------------------+---------------------------------+
                                  | HTTPS + Bearer JWT (In-Memory)
                                  v
+-------------------------------------------------------------------+
|          REST API Gateway (Express / FastAPI / Pydantic)          |
|  RBAC (ADMIN/DOCTOR/PATIENT) | Rate Limiting | AES-256-GCM Crypto |
+--------+------------------------+------------------------+--------+
         |                        |                        |
         v                        v                        v
+----------------+   +-------------------------+   +----------------+
| Gemini NLP     |   | ML Risk & SHAP Engine   |   | Safety Triage  |
| Interactions   |   | LogReg + RF + GBDT      |   | Red-Flag Rules |
| API + Rule NLP |   | Holdout Eval + TreeSHAP |   | RED/ORG/YEL/GRN|
+----------------+   +-------------------------+   +----------------+
         |                        |                        |
         +------------------------+------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|      Normalized 10-Table Database (SQLite Dev / PostgreSQL)       |
| users | patient_profiles | doctor_profiles | medical_histories    |
| assessments | extracted_symptoms | risk_predictions | shap_expl.  |
| clinical_reviews | audit_logs                                     |
+-------------------------------------------------------------------+
```

## 2. Database ER Diagram (10 Normalized Tables)

```
[users] 1---0..1 [patient_profiles] 1---0..1 [medical_histories]
   |                     |
   | 0..1                | 1..*
   v                     v
[doctor_profiles] 1---* [assessments] 1---0..1 [extracted_symptoms]
   |                         |
   | 1..*                    +---0..1 [risk_predictions]
   v                         +---0..1 [shap_explanations]
[clinical_reviews] *---------+

[audit_logs] (immutable actor/action/resource trail across all endpoints)
```

## 3. Dataset Description & Provenance

- **File**: `ml/data/synthetic_triage_dataset.csv`
- **Rows**: 600 synthetic clinical triage presentations (`SYN-0001` through `SYN-0600`), seeded deterministically (`seed=20260417`).
- **Features**: 12 binary clinical symptoms (`fever`, `headache`, `cough`, `chest_pain`, `breathing_difficulty`, `fatigue`, `nausea`, `vomiting`, `abdominal_pain`, `dizziness`, `joint_pain`, `skin_rash`), `duration_days`, `severity_level` (1–3), `onset_sudden`, `age`, `comorbidity_count`, plus engineered interaction features (`cardiopulm_pair`, `symptom_burden`).
- **Ethics & Validity Notice**: Generated across 6 overlapping clinical archetypes with stochastic noise so no synthetic model claims clinical validity or fabricated 100% accuracy.

## 4. Machine Learning Methodology & Evaluation

1. **Split**: 75% Training (`450` cases) / 25% Holdout Test (`150` cases).
2. **Models Compared**:
   - Logistic Regression (L2-regularized multi-class softmax baseline)
   - Random Forest (25 bagged CART trees, Gini impurity splits)
   - Gradient Boosted Decision Trees / XGBoost-style ensemble (24 boosted residual rounds)
   - Hybrid Clinical Ensemble (`0.60 * GBDT + 0.25 * RF + 0.15 * Logistic`)
3. **Computed Metrics**: Accuracy, Macro Precision, Macro Recall, Macro F1-score, One-vs-Rest ROC-AUC, and 3x3 Confusion Matrix are computed live from the holdout test split at startup (`GET /api/ml/metrics`).
4. **Explainability (SHAP)**: Exact permutation Shapley / interventional TreeSHAP path expectations quantify how each feature shifted the risk log-odds relative to the training baseline `E[f(X)]`.

## 5. REST API Reference

- `POST /api/auth/register` — Register patient account & encrypted health profile
- `POST /api/auth/login` — Authenticate & issue JWT Bearer token
- `GET /api/auth/me` — Hydrate current user & profile
- `GET /api/patients`, `POST /api/patients`, `GET /api/patients/:id`, `PUT /api/patients/:id`
- `POST /api/ai/extract-symptoms` — NLP structured symptom extraction
- `POST /api/ai/predict-risk` — ML risk & SHAP attribution inference
- `GET /api/ai/explanation/:assessment_id` — Retrieve SHAP attributions
- `GET /api/ml/metrics` — Holdout test evaluation report & confusion matrix
- `POST /api/assessments`, `GET /api/assessments`, `GET /api/assessments/:id`
- `GET /api/doctor/triage-queue`, `PUT /api/doctor/assessments/:id/review`
- `GET /api/admin/analytics`, `GET /api/admin/users`, `PUT /api/admin/users/:id/role`, `GET /api/admin/audit-logs`
- `GET /api/docs` — OpenAPI 3.0 JSON specification
