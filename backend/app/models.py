"""Normalized SQLAlchemy ORM schema matching the 10-table PostgreSQL design."""
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id = Column(String, primary_key=True)
    email = Column(String, unique=True, nullable=False, index=True)
    password_hash = Column(String, nullable=False)
    full_name = Column(String, nullable=False)
    role = Column(String, nullable=False)  # ADMIN | DOCTOR | PATIENT
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class PatientProfile(Base):
    __tablename__ = "patient_profiles"
    id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    patient_code = Column(String, unique=True, nullable=False, index=True)
    age = Column(Integer, nullable=False)
    sex = Column(String, nullable=True)
    contact_phone = Column(String, nullable=True)
    contact_email = Column(String, nullable=True)
    lifestyle_info = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User")
    medical_history = relationship("MedicalHistory", uselist=False, back_populates="patient")


class DoctorProfile(Base):
    __tablename__ = "doctor_profiles"
    id = Column(String, primary_key=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    license_number = Column(String, nullable=False)
    specialty = Column(String, nullable=False)
    department = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class MedicalHistory(Base):
    __tablename__ = "medical_histories"
    id = Column(String, primary_key=True)
    patient_id = Column(String, ForeignKey("patient_profiles.id", ondelete="CASCADE"), unique=True, nullable=False)
    existing_conditions_enc = Column(Text, nullable=False)
    current_medications_enc = Column(Text, nullable=False)
    known_allergies_enc = Column(Text, nullable=False)
    previous_surgeries_enc = Column(Text, nullable=False)
    family_history_enc = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    patient = relationship("PatientProfile", back_populates="medical_history")


class Assessment(Base):
    __tablename__ = "assessments"
    id = Column(String, primary_key=True)
    patient_id = Column(String, ForeignKey("patient_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_doctor_id = Column(String, ForeignKey("doctor_profiles.id"), nullable=True)
    raw_symptom_text_enc = Column(Text, nullable=False)
    duration_text = Column(String, nullable=False)
    duration_days = Column(Integer, nullable=True)
    severity = Column(String, nullable=False)
    onset = Column(String, nullable=False)
    preliminary_triage_level = Column(String, nullable=False)
    final_triage_level = Column(String, nullable=False, index=True)
    status = Column(String, nullable=False, index=True)
    red_flag_triggered = Column(Boolean, default=False, nullable=False)
    red_flag_reasons_json = Column(JSON, nullable=False, default=list)
    emergency_guidance = Column(Text, nullable=True)
    patient_explanation = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class ExtractedSymptom(Base):
    __tablename__ = "extracted_symptoms"
    id = Column(String, primary_key=True)
    assessment_id = Column(String, ForeignKey("assessments.id", ondelete="CASCADE"), unique=True, nullable=False)
    symptoms_json = Column(JSON, nullable=False)
    raw_mentions_json = Column(JSON, nullable=False)
    medical_history_json = Column(JSON, nullable=False)
    requires_clarification = Column(Boolean, default=False, nullable=False)
    clarification_questions_json = Column(JSON, nullable=False)
    extraction_engine = Column(String, nullable=False)
    confirmed_by_patient = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class RiskPrediction(Base):
    __tablename__ = "risk_predictions"
    id = Column(String, primary_key=True)
    assessment_id = Column(String, ForeignKey("assessments.id", ondelete="CASCADE"), unique=True, nullable=False)
    risk_category = Column(String, nullable=False)
    class_probabilities_json = Column(JSON, nullable=False)
    supported_confidence = Column(Float, nullable=False)
    contributing_symptoms_json = Column(JSON, nullable=False)
    model_version = Column(String, nullable=False)
    is_demo_model = Column(Boolean, default=True, nullable=False)
    predicted_score = Column(Float, nullable=False)
    base_value = Column(Float, nullable=False)
    prediction_timestamp = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ShapExplanation(Base):
    __tablename__ = "shap_explanations"
    id = Column(String, primary_key=True)
    assessment_id = Column(String, ForeignKey("assessments.id", ondelete="CASCADE"), unique=True, nullable=False)
    contributions_json = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ClinicalReview(Base):
    __tablename__ = "clinical_reviews"
    id = Column(String, primary_key=True)
    assessment_id = Column(String, ForeignKey("assessments.id", ondelete="CASCADE"), nullable=False)
    doctor_id = Column(String, ForeignKey("doctor_profiles.id"), nullable=False)
    previous_triage_level = Column(String, nullable=False)
    confirmed_triage_level = Column(String, nullable=False)
    follow_up_status = Column(String, nullable=False)
    clinical_notes_enc = Column(Text, nullable=False)
    reviewed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(String, primary_key=True)
    actor_user_id = Column(String, nullable=True)
    actor_role = Column(String, nullable=True)
    action = Column(String, nullable=False)
    resource_type = Column(String, nullable=False)
    resource_id = Column(String, nullable=True)
    details_json = Column(JSON, nullable=True)
    ip_address = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
