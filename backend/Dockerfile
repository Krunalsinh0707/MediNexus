FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HMS_UPLOAD_ROOT=/var/lib/medinexus/uploads

WORKDIR /app

# Install system dependencies for OCR (Tesseract) and compiling Python wheels
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    libtesseract-dev \
    gcc \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN useradd --create-home --shell /bin/bash medinexus \
    && mkdir -p /var/lib/medinexus/uploads /app/chroma_db \
    && chown -R medinexus:medinexus /app /var/lib/medinexus

USER medinexus

EXPOSE 8000

CMD ["uvicorn", "src.api:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers"]
