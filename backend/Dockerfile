FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

# WeasyPrint renders PDFs through Pango; fonts-dejavu gives it a usable default face.
RUN apt-get update && apt-get install -y --no-install-recommends \
      libpango-1.0-0 \
      libpangoft2-1.0-0 \
      libharfbuzz0b \
      libfribidi0 \
      fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Generous retries: the wheel downloads are large and time out on a slow uplink.
ENV PIP_RETRIES=10 PIP_TIMEOUT=120

RUN pip install --no-cache-dir --upgrade pip

COPY pyproject.toml ./
RUN pip install --no-cache-dir ".[dev]"
COPY app ./app

COPY alembic.ini ./alembic.ini
COPY alembic ./alembic

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
