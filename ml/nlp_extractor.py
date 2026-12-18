"""Python NLP symptom extraction and normalization module."""
import re
from typing import Dict, List, Optional

SYMPTOM_PATTERNS: Dict[str, List[str]] = {
    "chest_pain": [r"\bchest\s*(pain|tightness|pressure|ache)\b", r"\bangina\b"],
    "breathing_difficulty": [r"\b(breathing\s*difficulty|shortness\s*of\s*breath|dyspnea|trouble\s*breathing)\b"],
    "fever": [r"\b(fever|high\s*temperature|chills|febrile)\b"],
    "headache": [r"\b(headache|migraine|head\s*pain)\b"],
    "cough": [r"\b(cough|coughing)\b"],
    "fatigue": [r"\b(fatigue|exhaustion|weakness|tired)\b"],
    "nausea": [r"\b(nausea|nauseous|queasy)\b"],
    "vomiting": [r"\b(vomiting|vomit|throwing\s*up)\b"],
    "abdominal_pain": [r"\b(abdominal\s*pain|stomach\s*pain|stomach\s*ache)\b"],
    "dizziness": [r"\b(dizziness|dizzy|lightheaded|vertigo)\b"],
    "joint_pain": [r"\b(joint\s*pain|body\s*pain|myalgia|body\s*aches)\b"],
    "skin_rash": [r"\b(skin\s*rash|rash|hives)\b"],
}


def extract_symptoms_structured(text: str) -> dict:
    lower = text.lower()
    symptoms: List[str] = []
    for sym, patterns in SYMPTOM_PATTERNS.items():
        if any(re.search(pat, lower) for pat in patterns):
            symptoms.append(sym)

    duration = "not specified"
    duration_days: Optional[int] = None
    if re.search(r"\b(since\s+yesterday|yesterday)\b", lower):
        duration = "1 day"
        duration_days = 1
    else:
        m = re.search(r"\b(\d+)\s*(day|days)\b", lower)
        if m:
            duration_days = int(m.group(1))
            duration = f"{duration_days} days"

    severity = "not specified"
    if re.search(r"\b(severe|extreme|intense|crushing)\b", lower):
        severity = "severe"
    elif re.search(r"\b(moderate|persistent)\b", lower):
        severity = "moderate"
    elif re.search(r"\b(mild|slight|occasional)\b", lower):
        severity = "mild"

    requires_clarification = duration == "not specified" or severity == "not specified" or len(symptoms) == 0
    return {
        "symptoms": symptoms,
        "duration": duration,
        "duration_days": duration_days,
        "severity": severity,
        "medical_history": [],
        "requires_clarification": requires_clarification,
    }
