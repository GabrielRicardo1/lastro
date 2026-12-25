"""Exports the marts to static JSON in web/public/data.

The site reads these files directly (it works on any static host).
The API in api/ serves the same queries for anyone who prefers to run the backend.

Table format: {"colunas": [...], "dados": [[...], ...]}, numbers with 6
significant digits, ISO dates, nulls as null. File names and keys are a
published contract (the site and other projects read them): keep them.
"""

import json
import logging
import math
import shutil
from datetime import date, datetime
from decimal import Decimal

import numpy as np
import pandas as pd
import psycopg

from . import queries
from .config import BASE_DATE, EXPORT_DIR, WAREHOUSE

log = logging.getLogger('lastro.export')
FOLDERS = ['mercado', 'wealth', 'bi', 'quant', 'metodo', 'ativos']


def _value(v):
    if v is None or isinstance(v, str):
        return v
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating, Decimal)):
        v = float(v)
        return None if math.isnan(v) or math.isinf(v) else float(f'{v:.6g}')
    if isinstance(v, datetime):  # includes pd.Timestamp
        if pd.isna(v):
            return None
        return v.date().isoformat() if v.time() == datetime.min.time() else v.isoformat(timespec='seconds')
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, (list, tuple)):
        return [_value(x) for x in v]
    if pd.isna(v):
        return None
    return str(v)


def table(df):
    if df is None or len(df) == 0:
        return {'colunas': list(df.columns) if df is not None else [], 'dados': []}
    data = [[_value(v) for v in row] for row in df.itertuples(index=False, name=None)]
    return {'colunas': [str(c) for c in df.columns], 'dados': data}


def _write(path, obj):
    out = EXPORT_DIR / f'{path}.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    return out.stat().st_size


def dbt_lineage():
    """dbt graph (sources, seeds, models) and how many tests cover each node."""
    path = WAREHOUSE / 'target' / 'manifest.json'
    if not path.exists():
        return None
    m = json.loads(path.read_text(encoding='utf-8'))
    nodes, edges, tests = [], [], {}
    for n in m['nodes'].values():
        if n['resource_type'] == 'test':
            for dep in n.get('depends_on', {}).get('nodes', []):
                tests[dep] = tests.get(dep, 0) + 1
    for uid, n in {**m['nodes'], **m['sources']}.items():
        kind = n['resource_type']
        if kind not in ('model', 'seed', 'source'):
            continue
        nodes.append(
            {
                'id': uid,
                'nome': n['name'] if kind != 'source' else f'{n["source_name"]}.{n["name"]}',
                'tipo': kind,
                'schema': n.get('schema'),
                'camada': _layer(n),
                'descricao': (n.get('description') or '').strip(),
                'tags': n.get('tags', []),
                'materializacao': n.get('config', {}).get('materialized'),
                'testes': 0,
            }
        )
        for dep in n.get('depends_on', {}).get('nodes', []):
            edges.append({'de': dep, 'para': uid})
    for node in nodes:
        node['testes'] = tests.get(node['id'], 0)
    return {
        'nos': nodes,
        'arestas': edges,
        'total_testes': sum(1 for n in m['nodes'].values() if n['resource_type'] == 'test'),
    }


def _layer(n):
    if n['resource_type'] == 'source':
        return 'fonte'
    if n['resource_type'] == 'seed':
        return 'referencia'
    parts = n.get('original_file_path', '').replace('\\', '/').split('/')
    for c in ('staging', 'intermediate', 'core', 'consumo'):
        if c in parts:
            return c
    return n.get('schema')


def asset_package(ticker):
    """Package of one asset. A ticker outside the universe raises KeyError
    (the API answers 404) instead of returning an empty package."""
    pkg = queries.asset(ticker)
    if pkg.get('painel') is None:
        raise KeyError(f'ativos/{ticker}')
    return {
        k: (
            table(v)
            if isinstance(v, pd.DataFrame)
            else {c: _value(x) for c, x in v.items()}
            if isinstance(v, dict)
            else v
        )
        for k, v in pkg.items()
    }


def index(tickers=None):
    return {
        'gerado_em': datetime.now().isoformat(timespec='seconds'),
        'data_base': BASE_DATE.isoformat(),
        'conjuntos': [
            {'nome': n, 'descricao': d, 'simulado': n.split('/')[0] in ('wealth', 'bi')}
            for n, (_, d) in queries.DATASETS.items()
        ],
        'ativos': tickers if tickers is not None else queries.tickers(),
    }


SPECIAL = {
    'mercado/benchmarks': lambda: table(queries.benchmarks()),
    'mercado/curva': lambda: table(queries.curve_snapshots()),
    'metodo/execucoes': lambda: table(queries.run_history()),
    'metodo/linhagem_dbt': dbt_lineage,
    'indice': index,
}


def package(name):
    """Content of any published path (e.g. 'mercado/painel', 'ativos/PETR4')."""
    if name in queries.DATASETS:
        return table(queries.dataset(name))
    if name in SPECIAL:
        return SPECIAL[name]()
    if name.startswith('ativos/'):
        return asset_package(name.split('/', 1)[1].upper())
    raise KeyError(name)


def export_all():
    for p in FOLDERS:
        shutil.rmtree(EXPORT_DIR / p, ignore_errors=True)
    total = 0
    tks = queries.tickers()
    names = [*queries.DATASETS, *(n for n in SPECIAL if n != 'indice'), *(f'ativos/{t}' for t in tks)]
    for name in names:
        try:
            obj = package(name)
        except psycopg.errors.UndefinedTable as e:  # optional step not generated yet (e.g. quant)
            log.warning('%s not exported: %s', name, e)
            continue
        if obj is not None:
            total += _write(name, obj)
    total += _write('indice', index(tks))
    log.info('exported: %s files, %.1f MB in %s', len(names) + 1, total / 1e6, EXPORT_DIR)
    return total
