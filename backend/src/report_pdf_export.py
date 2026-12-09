"""Plain PDF export of existing medical-report facts and their provenance."""

from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


def _plain(value, limit=1000):
    return escape(str(value if value is not None else "Unavailable")[:limit])


def generate_medical_report_pdf(report, extraction, review, patient_name=None) -> bytes:
    buffer = BytesIO()
    document = SimpleDocTemplate(buffer, pagesize=letter, leftMargin=44, rightMargin=44)
    styles = getSampleStyleSheet()
    rows = [Paragraph("Medical report", styles["Title"]), Spacer(1, 12)]
    rows.append(Paragraph(f"Report ID: {_plain(report.id)}", styles["Normal"]))
    if patient_name:
        rows.append(Paragraph(f"Patient: {_plain(patient_name, 180)}", styles["Normal"]))
    rows.append(Paragraph(f"Title: {_plain(report.report_title, 180)}", styles["Normal"]))
    rows.append(Paragraph(f"Type: {_plain(report.report_type, 120)}", styles["Normal"]))
    rows.append(Paragraph(f"Source: {_plain(report.report_source, 40)}", styles["Normal"]))
    rows.append(Paragraph(f"Report status: {_plain(report.status, 40)}", styles["Normal"]))
    rows.append(Spacer(1, 12))

    rows.append(Paragraph("Unverified document extraction", styles["Heading2"]))
    rows.append(Paragraph("Values below were read from an uploaded document and require clinician review. "
                          "Missing values, units and reference ranges are not supplied.", styles["Normal"]))
    rows.append(Paragraph(f"Extraction: {_plain(extraction['extraction_status'], 40)}; "
                          f"validation: {_plain(extraction['validation_status'], 40)}", styles["Normal"]))
    for name, value in sorted(extraction["extracted_parameters"].items())[:100]:
        rows.append(Paragraph(f"{_plain(name, 80)}: {_plain(value, 120)}", styles["Normal"]))
    if not extraction["extracted_parameters"]:
        rows.append(Paragraph("No measurements extracted.", styles["Normal"]))
    rows.append(Spacer(1, 12))

    rows.append(Paragraph("Clinician-signed review", styles["Heading2"]))
    if review:
        rows.append(Paragraph(f"Review status: {_plain(review['review_status'], 40)}; "
                              f"revision: {_plain(review['revision_number'], 12)}", styles["Normal"]))
        if review.get("clinical_notes"):
            rows.append(Paragraph(f"Clinical notes: {_plain(review['clinical_notes'], 2000)}", styles["Normal"]))
        if review.get("final_assessment"):
            rows.append(Paragraph(f"Final assessment: {_plain(review['final_assessment'], 2000)}", styles["Normal"]))
        if review.get("corrected_parameters"):
            rows.append(Paragraph("Clinician-corrected parameters:", styles["Normal"]))
            for name, value in sorted(review["corrected_parameters"].items())[:100]:
                rows.append(Paragraph(f"{_plain(name, 80)}: {_plain(value, 120)}", styles["Normal"]))
    else:
        rows.append(Paragraph("No signed review is available.", styles["Normal"]))
    document.build(rows)
    return buffer.getvalue()
