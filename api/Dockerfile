# API de leitura dos marts (mesmos pacotes que o site lê em JSON)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

COPY pipeline/pyproject.toml pipeline/
COPY pipeline/lastro pipeline/lastro
RUN pip install -e "./pipeline[api]"

# manifest do dbt para a tela de linhagem; parse não precisa de banco
COPY warehouse warehouse
RUN cd warehouse && DBT_PROFILES_DIR=. dbt parse --quiet || echo "sem manifest: a linhagem fica vazia"
COPY api api

WORKDIR /app/api
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
