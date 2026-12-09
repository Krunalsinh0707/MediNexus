"""Bounded, unverified document extraction. No clinical inference occurs here."""

from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path


MAX_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 16_000_000
MAX_IMAGE_DIMENSION = 8_000
MAX_PDF_PAGES = 8
MAX_PAGE_PIXELS = 4_000_000
MAX_TEXT_CHARS = 16_000
OCR_TIMEOUT_SECONDS = 6
WORKER_TIMEOUT_SECONDS = 35


class DocumentLimitError(ValueError):
    pass


class OCRUnavailable(RuntimeError):
    pass


def parameters_from_text(text: str) -> dict:
    """Return only numbers adjacent to supported labels; never supply units/ranges."""
    labels = {
        "Glucose": r"(?:Glucose|Blood\s+Sugar)",
        "BMI": r"(?:Body\s+Mass\s+Index|\bBMI\b)",
        "Insulin": r"\bInsulin\b",
        "SkinThickness": r"Skin\s+Thickness",
        "DiabetesPedigreeFunction": r"(?:Diabetes\s+Pedigree\s+Function|\bDPF\b)",
        "Age": r"\bAge(?:\s*\(years\))?\b",
        "Hemoglobin": r"(?:Hemoglobin|\bHGB\b|\bHb\b)",
        "RBC": r"\bRBC\b",
        "WBC": r"(?:\bWBC\b|\bTLC\b)",
        "Platelets": r"(?:Platelet\s+Count|Platelets|\bPLT\b)",
    }
    result = {}
    for key, label in labels.items():
        match = re.search(rf"{label}\s*[:=\-]?\s*(\d{{1,7}}(?:\.\d{{1,4}})?)\b", text, re.I)
        if match:
            result[key] = int(match.group(1)) if key == "Age" else float(match.group(1))
    return result


def _ocr_image(image) -> str:
    import pytesseract
    try:
        return pytesseract.image_to_string(image, timeout=OCR_TIMEOUT_SECONDS)
    except (pytesseract.TesseractNotFoundError, RuntimeError) as exc:
        raise OCRUnavailable from exc


def extract_document(path: Path) -> dict:
    """Run inside the isolated worker; malformed input produces an unreadable state."""
    path = Path(path)
    if path.stat().st_size > MAX_BYTES:
        raise DocumentLimitError("File exceeds extraction size limit")
    suffix = path.suffix.lower()
    text_parts = []
    failed_pages = 0
    truncated = False
    source = "NONE"
    try:
        if suffix in {".png", ".jpg", ".jpeg"}:
            try:
                from PIL import Image
                import pytesseract  # noqa: F401
            except ImportError:
                return {"status": "UNAVAILABLE", "source": "NONE", "text": "", "parameters": {}}
            with Image.open(path) as image:
                if (image.width <= 0 or image.height <= 0 or image.width > MAX_IMAGE_DIMENSION
                        or image.height > MAX_IMAGE_DIMENSION
                        or image.width * image.height > MAX_IMAGE_PIXELS):
                    raise DocumentLimitError("Image dimensions exceed extraction limit")
                image.load()
                image_text = _ocr_image(image)
                truncated |= len(image_text) > MAX_TEXT_CHARS
                text_parts.append(image_text[:MAX_TEXT_CHARS])
            source = "IMAGE_OCR"
        elif suffix == ".pdf":
            try:
                import pdfplumber
            except ImportError:
                return {"status": "UNAVAILABLE", "source": "NONE", "text": "", "parameters": {}}
            with pdfplumber.open(path) as pdf:
                page_count = len(pdf.pages)
                if page_count > MAX_PDF_PAGES:
                    raise DocumentLimitError("PDF page count exceeds extraction limit")
                for index, page in enumerate(pdf.pages):
                    full_page_text = page.extract_text() or ""
                    truncated |= len(full_page_text) > MAX_TEXT_CHARS
                    page_text = full_page_text[:MAX_TEXT_CHARS]
                    if page_text.strip():
                        text_parts.append(page_text)
                        source = "PDF_TEXT" if source == "NONE" else "MIXED" if source == "PDF_OCR" else source
                        continue
                    try:
                        from PIL import Image  # noqa: F401
                        import pytesseract  # noqa: F401
                        import pypdfium2
                        document = pypdfium2.PdfDocument(str(path))
                        try:
                            pdf_page = document[index]
                            width, height = pdf_page.get_size()
                            if width <= 0 or height <= 0 or width > MAX_IMAGE_DIMENSION or height > MAX_IMAGE_DIMENSION:
                                raise DocumentLimitError("Invalid PDF page dimensions")
                            scale = min(1.5, math.sqrt(MAX_PAGE_PIXELS / (width * height)))
                            rendered = pdf_page.render(scale=scale).to_pil()
                            if rendered.width * rendered.height > MAX_PAGE_PIXELS:
                                raise DocumentLimitError("Rendered PDF page exceeds pixel limit")
                            page_ocr = _ocr_image(rendered)
                            truncated |= len(page_ocr) > MAX_TEXT_CHARS
                            text_parts.append(page_ocr[:MAX_TEXT_CHARS])
                            source = "PDF_OCR" if source == "NONE" else "MIXED"
                        finally:
                            document.close()
                    except OCRUnavailable:
                        failed_pages += 1
                    except (ImportError, OSError, RuntimeError):
                        failed_pages += 1
            if failed_pages == page_count and not text_parts:
                return {"status": "UNAVAILABLE", "source": "NONE", "text": "", "parameters": {}}
        else:
            raise ValueError("Unsupported document type")
    except DocumentLimitError:
        raise
    except OCRUnavailable:
        return {"status": "UNAVAILABLE", "source": "NONE", "text": "", "parameters": {}}
    except Exception:
        return {"status": "UNREADABLE", "source": "NONE", "text": "", "parameters": {}}
    combined_text = "\n".join(text_parts)
    truncated |= len(combined_text) > MAX_TEXT_CHARS
    text = combined_text[:MAX_TEXT_CHARS]
    parameters = parameters_from_text(text)
    status = ("PARTIAL" if failed_pages or truncated or not parameters else "SUCCESS") if text.strip() else "UNREADABLE"
    return {"status": status, "source": source, "text": text, "parameters": parameters}


def _child_limits():
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
        resource.setrlimit(resource.RLIMIT_AS, (1024 * 1024 * 1024,) * 2)
        resource.setrlimit(resource.RLIMIT_FSIZE, (16 * 1024 * 1024,) * 2)
    except (ImportError, ValueError, OSError):
        pass


def run_bounded_extraction(path: Path) -> dict:
    """Enforce a wall clock bound and keep OCR failures out of API logs."""
    path = Path(path)
    if path.stat().st_size > MAX_BYTES:
        raise DocumentLimitError("File exceeds extraction size limit")
    env = {"PATH": os.environ.get("PATH", os.defpath),
           "PYTHONPATH": str(Path(__file__).resolve().parents[1]),
           "PYTHON_DOTENV_DISABLED": "1"}
    for key in ("SystemRoot", "WINDIR", "TEMP", "TMP", "TESSDATA_PREFIX"):
        if key in os.environ:
            env[key] = os.environ[key]
    command = [sys.executable, "-m", "src.report_extraction_worker", str(path)]
    try:
        completed = subprocess.run(command, env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                   timeout=WORKER_TIMEOUT_SECONDS, check=False)
    except (subprocess.TimeoutExpired, OSError):
        return {"status": "UNAVAILABLE", "source": "NONE", "text": "", "parameters": {}}
    if completed.returncode == 3:
        raise DocumentLimitError("Document exceeds extraction resource limit")
    if completed.returncode != 0 or len(completed.stdout) > 128_000:
        return {"status": "UNAVAILABLE", "source": "NONE", "text": "", "parameters": {}}
    try:
        return json.loads(completed.stdout)
    except (ValueError, UnicodeDecodeError):
        return {"status": "UNAVAILABLE", "source": "NONE", "text": "", "parameters": {}}


def extraction_record(status: str, source: str, text: str) -> str:
    return json.dumps({"format": "report_extraction_v1", "status": status, "source": source,
                       "text": text[:MAX_TEXT_CHARS]}, ensure_ascii=True)


def extraction_status(extraction) -> tuple[str, str]:
    if extraction is None:
        return "NOT_APPLICABLE", "NONE"
    try:
        record = json.loads(extraction.ocr_raw_text or "")
        if record.get("format") == "report_extraction_v1":
            return record["status"], record["source"]
    except (ValueError, TypeError, KeyError, AttributeError):
        pass
    return "LEGACY_UNKNOWN", "UNKNOWN"
