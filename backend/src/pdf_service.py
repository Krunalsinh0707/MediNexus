"""Compatibility wrappers for bounded, unverified report extraction."""

from pathlib import Path

from src.report_extraction import run_bounded_extraction


def extract_parameters_from_pdf(file_path):
    return run_bounded_extraction(Path(file_path))["parameters"]


def extract_cbc_from_file(file_path):
    result = run_bounded_extraction(Path(file_path))
    names = {"Hemoglobin", "RBC", "WBC", "Platelets"}
    return {name: {"value": value, "unit": None, "range": None, "status": "Unverified"}
            for name, value in result["parameters"].items() if name in names}
