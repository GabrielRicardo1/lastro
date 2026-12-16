"""API só de leitura do Lastro.

Serve os mesmos pacotes que o exportador grava em web/public/data, pela mesma
função (lastro.exportar.pacote). O site funciona com qualquer um dos dois:
arquivos estáticos (padrão) ou esta API (VITE_API=1 no build do front).

    uvicorn main:app --reload        (com pipeline/ no PYTHONPATH)
"""

from functools import lru_cache

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from lastro import db, exportar

app = FastAPI(
    title='Lastro API',
    version='1.0.0',
    description='Leitura dos marts do Lastro. Dados de mercado públicos (B3, CVM, BCB, Tesouro); '
    'dados de assessoria (wealth/*, bi/*) são SIMULADOS.',
)
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['GET'])


@lru_cache(maxsize=512)
def _pacote(nome):
    # os marts só mudam quando o pipeline roda de novo; reinicie a API depois dele
    return exportar.pacote(nome)


@app.get('/api/saude')
def saude():
    db.consultar('select 1 as ok')
    return {'status': 'ok'}


@app.get('/api/{caminho:path}')
def ler(caminho: str):
    try:
        return _pacote(caminho.removesuffix('.json'))
    except KeyError as e:
        raise HTTPException(404, f'conjunto desconhecido: {caminho}') from e
