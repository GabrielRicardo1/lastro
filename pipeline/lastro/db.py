"""Acesso ao Postgres. Carga em massa via COPY, sem ORM."""

import io
from contextlib import contextmanager

import pandas as pd
import psycopg

from .config import DB_URL


@contextmanager
def conectar():
    with psycopg.connect(DB_URL, autocommit=False) as con:
        yield con


def executar(sql, params=None):
    with conectar() as con:
        con.execute(sql, params)
        con.commit()


def consultar(sql, params=None):
    with conectar() as con:
        cur = con.execute(sql, params)
        cols = [c.name for c in cur.description]
        return pd.DataFrame(cur.fetchall(), columns=cols)


def _tipo(serie):
    if pd.api.types.is_bool_dtype(serie):
        return 'boolean'
    if pd.api.types.is_integer_dtype(serie):
        return 'bigint'
    if pd.api.types.is_float_dtype(serie):
        return 'double precision'
    if pd.api.types.is_datetime64_any_dtype(serie):
        return 'timestamp'
    return 'text'


def gravar(df, tabela, schema='raw', substituir_onde=None, params=None):
    """Grava um DataFrame com COPY.

    substituir_onde: cláusula WHERE que define o recorte apagado antes da carga
    (ex.: "ano = %s"). Sem ela a tabela é recriada inteira. Assim toda carga é
    idempotente: rodar duas vezes dá o mesmo resultado.
    """
    nome = f'{schema}.{tabela}'
    colunas = ', '.join(f'"{c}" {_tipo(df[c])}' for c in df.columns)
    with conectar() as con:
        con.execute(f'create schema if not exists {schema}')
        if substituir_onde is None:
            con.execute(f'drop table if exists {nome} cascade')
            con.execute(f'create table {nome} ({colunas})')
        else:
            con.execute(f'create table if not exists {nome} ({colunas})')
            con.execute(f'delete from {nome} where {substituir_onde}', params)

        buf = io.StringIO()
        df.to_csv(buf, index=False, header=False, na_rep='\\N')
        buf.seek(0)
        cols = ', '.join(f'"{c}"' for c in df.columns)
        with con.cursor().copy(f"copy {nome} ({cols}) from stdin with (format csv, null '\\N')") as cp:
            while bloco := buf.read(1 << 20):
                cp.write(bloco)
        con.commit()
    return len(df)
