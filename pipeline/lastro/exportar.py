"""Exporta os marts para JSON estático em web/public/data.

O site lê esses arquivos direto (funciona em qualquer hospedagem estática).
A API em api/ serve as mesmas consultas para quem preferir rodar o backend.

Formato de tabela: {"colunas": [...], "dados": [[...], ...]}, números com 6
algarismos significativos, datas ISO, nulos como null.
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

from . import consultas
from .config import DATA_BASE, EXPORT, WAREHOUSE

log = logging.getLogger('lastro.exportar')
PASTAS = ['mercado', 'wealth', 'bi', 'quant', 'metodo', 'ativos']


def _valor(v):
    if v is None or isinstance(v, str):
        return v
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating, Decimal)):
        v = float(v)
        return None if math.isnan(v) or math.isinf(v) else float(f'{v:.6g}')
    if isinstance(v, datetime):  # inclui pd.Timestamp
        if pd.isna(v):
            return None
        return v.date().isoformat() if v.time() == datetime.min.time() else v.isoformat(timespec='seconds')
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, (list, tuple)):
        return [_valor(x) for x in v]
    if pd.isna(v):
        return None
    return str(v)


def tabela(df):
    if df is None or len(df) == 0:
        return {'colunas': list(df.columns) if df is not None else [], 'dados': []}
    dados = [[_valor(v) for v in linha] for linha in df.itertuples(index=False, name=None)]
    return {'colunas': [str(c) for c in df.columns], 'dados': dados}


def _gravar(caminho, obj):
    arq = EXPORT / f'{caminho}.json'
    arq.parent.mkdir(parents=True, exist_ok=True)
    with open(arq, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    return arq.stat().st_size


def linhagem_dbt():
    """Grafo do dbt (fontes, seeds, modelos) e quantos testes cobrem cada nó."""
    arq = WAREHOUSE / 'target' / 'manifest.json'
    if not arq.exists():
        return None
    m = json.loads(arq.read_text(encoding='utf-8'))
    nos, arestas, testes = [], [], {}
    for n in m['nodes'].values():
        if n['resource_type'] == 'test':
            for dep in n.get('depends_on', {}).get('nodes', []):
                testes[dep] = testes.get(dep, 0) + 1
    for uid, n in {**m['nodes'], **m['sources']}.items():
        tipo = n['resource_type']
        if tipo not in ('model', 'seed', 'source'):
            continue
        nos.append(
            {
                'id': uid,
                'nome': n['name'] if tipo != 'source' else f'{n["source_name"]}.{n["name"]}',
                'tipo': tipo,
                'schema': n.get('schema'),
                'camada': _camada(n),
                'descricao': (n.get('description') or '').strip(),
                'tags': n.get('tags', []),
                'materializacao': n.get('config', {}).get('materialized'),
                'testes': 0,
            }
        )
        for dep in n.get('depends_on', {}).get('nodes', []):
            arestas.append({'de': dep, 'para': uid})
    for no in nos:
        no['testes'] = testes.get(no['id'], 0)
    return {
        'nos': nos,
        'arestas': arestas,
        'total_testes': sum(1 for n in m['nodes'].values() if n['resource_type'] == 'test'),
    }


def _camada(n):
    if n['resource_type'] == 'source':
        return 'fonte'
    if n['resource_type'] == 'seed':
        return 'referencia'
    partes = n.get('original_file_path', '').replace('\\', '/').split('/')
    for c in ('staging', 'intermediate', 'core', 'consumo'):
        if c in partes:
            return c
    return n.get('schema')


def pacote_ativo(ticker):
    return {
        k: (
            tabela(v)
            if isinstance(v, pd.DataFrame)
            else {c: _valor(x) for c, x in v.items()}
            if isinstance(v, dict)
            else v
        )
        for k, v in consultas.ativo(ticker).items()
    }


def indice(tickers=None):
    return {
        'gerado_em': datetime.now().isoformat(timespec='seconds'),
        'data_base': DATA_BASE.isoformat(),
        'conjuntos': [
            {'nome': n, 'descricao': d, 'simulado': n.split('/')[0] in ('wealth', 'bi')}
            for n, (_, d) in consultas.CONJUNTOS.items()
        ],
        'ativos': tickers if tickers is not None else consultas.tickers(),
    }


ESPECIAIS = {
    'mercado/benchmarks': lambda: tabela(consultas.benchmarks()),
    'mercado/curva': lambda: tabela(consultas.curva_datas()),
    'metodo/execucoes': lambda: tabela(consultas.linhagem()),
    'metodo/linhagem_dbt': linhagem_dbt,
    'indice': indice,
}


def pacote(nome):
    """Conteúdo de qualquer caminho publicado (ex.: 'mercado/painel', 'ativos/PETR4')."""
    if nome in consultas.CONJUNTOS:
        return tabela(consultas.conjunto(nome))
    if nome in ESPECIAIS:
        return ESPECIAIS[nome]()
    if nome.startswith('ativos/'):
        return pacote_ativo(nome.split('/', 1)[1].upper())
    raise KeyError(nome)


def tudo():
    for p in PASTAS:
        shutil.rmtree(EXPORT / p, ignore_errors=True)
    total = 0
    tks = consultas.tickers()
    nomes = [*consultas.CONJUNTOS, *(n for n in ESPECIAIS if n != 'indice'), *(f'ativos/{t}' for t in tks)]
    for nome in nomes:
        try:
            obj = pacote(nome)
        except psycopg.errors.UndefinedTable as e:  # etapa opcional ainda não gerada (ex.: quant)
            log.warning('%s não exportado: %s', nome, e)
            continue
        if obj is not None:
            total += _gravar(nome, obj)
    total += _gravar('indice', indice(tks))
    log.info('exportado: %s arquivos, %.1f MB em %s', len(nomes) + 1, total / 1e6, EXPORT)
    return total
