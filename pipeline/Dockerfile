# Pipeline completo: fontes -> raw -> dbt -> simulação -> laboratório -> export
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

# instalação editável: o pacote continua em /app/pipeline e acha warehouse/ e dados/ pela raiz
COPY pipeline/pyproject.toml pipeline/
COPY pipeline/lastro pipeline/lastro
RUN pip install -e ./pipeline

COPY warehouse warehouse
RUN mkdir -p dados web/public/data

WORKDIR /app/pipeline
CMD ["python", "-m", "lastro", "tudo"]
