# Website assistant backend (FastAPI). Build from the project root:
#   docker build -f backend/Dockerfile -t site-assistant-backend .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /srv
# OCR language data for scanned PDFs (PyMuPDF embeds the Tesseract engine; it only needs these files).
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr-fra tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*
ENV OCR_TESSDATA_DIR=/usr/share/tesseract-ocr/5/tessdata
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt \
    # Headless Chromium for CRAWL_RENDER_JS (JavaScript sites). Installed as root,
    # with its system libraries, in a shared path the non-root user can read.
    && python -m playwright install --with-deps chromium \
    && chmod -R o+rx /ms-playwright

COPY backend/app backend/app
COPY backend/scripts backend/scripts
COPY backend/certs backend/certs
COPY eval eval

# Settings come from environment variables (docker-compose env_file); data/ is a volume.
# PROJECT_ROOT resolves to /srv, so DATA_DIR=./data means /srv/data.
RUN useradd --create-home --uid 10001 assistant && mkdir -p /srv/data && chown assistant /srv/data
USER assistant
VOLUME ["/srv/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

# One worker: the rate limiter and crawl lock are in-process, and the GPU is the bottleneck anyway.
CMD ["uvicorn", "app.main:app", "--app-dir", "backend", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
