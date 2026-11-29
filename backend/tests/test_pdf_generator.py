"""Synthetic, database-free checks of the legacy report PDF export."""

from io import BytesIO

import pdfplumber
import pytest

from src.pdf_generator import generate_pdf_report


USER = {"full_name": "Synthetic Patient", "email": "synthetic@example.invalid"}
BASE = {"id": 42, "created_at": "2026-11-29 10:15", "prediction": "Recorded finding"}


def render_text(**values):
    pdf = generate_pdf_report("diabetes", {**BASE, **values}, USER)
    with pdfplumber.open(BytesIO(pdf)) as document:
        return "\n".join(page.extract_text() or "" for page in document.pages)


@pytest.mark.parametrize("value,expected", [(0, "0.0%"), (0.425, "42.5%"), (1, "100.0%")])
def test_valid_probabilities(value, expected):
    text = render_text(probability=value, risk_level="HIGH")
    assert expected in text
    assert "HIGH" in text
    assert "Model Risk Probability" in text
    assert "Model Confidence" not in text


@pytest.mark.parametrize("value", [None, "bad", -0.01, 1.01, float("nan"), float("inf"), -float("inf"), True, False])
def test_unavailable_probability(value):
    text = render_text(probability=value)
    assert "Unavailable" in text
    assert "85.0%" not in text
    assert "Risk unspecified" in text
    assert "stable physiological patterns" not in text


def test_missing_probability_and_clinical_fields():
    pdf = generate_pdf_report("cbc", {}, {})
    with pdfplumber.open(BytesIO(pdf)) as document:
        text = "\n".join(page.extract_text() or "" for page in document.pages)
    assert "Model Risk Probability" in text
    assert "Risk unspecified" in text
    assert "Unavailable" in text
    assert "O+" not in text
    assert "#HA-001" not in text
    assert "Analysis Complete" not in text
    assert "Low" not in text


def test_invalid_risk_and_preserved_recorded_prediction():
    text = render_text(probability=0.2, risk_level="unexpected")
    assert "Recorded finding" in text
    assert "Risk unspecified" in text
