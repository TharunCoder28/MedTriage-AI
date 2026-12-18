"""Unit tests for the Python ML & NLP triage modules."""
from ml.nlp_extractor import extract_symptoms_structured


def test_nlp_extraction_yesterday():
    res = extract_symptoms_structured("I've been experiencing a headache and fever since yesterday.")
    assert "headache" in res["symptoms"]
    assert "fever" in res["symptoms"]
    assert res["duration"] == "1 day"
    assert res["severity"] == "not specified"
    assert res["requires_clarification"] is True
