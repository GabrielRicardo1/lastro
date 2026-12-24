# Read-only API over the marts (the same packages the site reads as JSON)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY pipeline/pyproject.toml pipeline/
COPY pipeline/lastro pipeline/lastro
RUN pip install -e "./pipeline[api]"

# dbt manifest for the lineage screen; parse does not need a database
COPY warehouse warehouse
RUN cd warehouse && DBT_PROFILES_DIR=. dbt parse --quiet || echo "no manifest: the lineage stays empty"
COPY api api

WORKDIR /app/api
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
