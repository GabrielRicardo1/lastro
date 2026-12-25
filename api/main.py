"""Read-only Lastro API.

Serves the same packages the exporter writes to web/public/data, through the
same function (lastro.export.package). The site works with either one:
static files (default) or this API (VITE_API=1 in the front-end build).

    uvicorn main:app --reload        (with pipeline/ on PYTHONPATH)
"""

from functools import lru_cache

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from lastro import db, export

app = FastAPI(
    title='Lastro API',
    version='1.0.0',
    description='Read access to the Lastro marts. Market data is public (B3, CVM, BCB, Tesouro); '
    'advisory data (wealth/*, bi/*) is SIMULATED.',
)
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['GET'])


@lru_cache(maxsize=512)
def _package(name):
    # the marts only change when the pipeline runs again; restart the API after it.
    # Unknown names raise KeyError, and lru_cache does not keep calls that raise,
    # so invalid paths never take a slot in the cache.
    return export.package(name)


@app.get('/api/health')
@app.get('/api/saude')  # original route, kept for existing clients
def health():
    db.query('select 1 as ok')
    return {'status': 'ok'}


@app.get('/api/{path:path}')
def read(path: str):
    try:
        return _package(path.removesuffix('.json'))
    except KeyError as e:
        raise HTTPException(404, f'unknown dataset: {path}') from e
