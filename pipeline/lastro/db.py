"""Postgres access. Bulk loads go through COPY, no ORM."""

import io
from contextlib import contextmanager

import pandas as pd
import psycopg

from .config import DB_URL


@contextmanager
def connect():
    with psycopg.connect(DB_URL, autocommit=False) as con:
        yield con


def execute(sql, params=None):
    with connect() as con:
        con.execute(sql, params)
        con.commit()


def query(sql, params=None):
    with connect() as con:
        cur = con.execute(sql, params)
        cols = [c.name for c in cur.description]
        return pd.DataFrame(cur.fetchall(), columns=cols)


def _sql_type(series):
    if pd.api.types.is_bool_dtype(series):
        return 'boolean'
    if pd.api.types.is_integer_dtype(series):
        return 'bigint'
    if pd.api.types.is_float_dtype(series):
        return 'double precision'
    if pd.api.types.is_datetime64_any_dtype(series):
        return 'timestamp'
    return 'text'


def write(df, table, schema='raw', replace_where=None, params=None):
    """Write a DataFrame with COPY.

    replace_where: WHERE clause for the slice deleted before the load
    (e.g. "ano = %s"). Without it the table is recreated from scratch. Every
    load is therefore idempotent: running it twice gives the same result.
    """
    name = f'{schema}.{table}'
    columns = ', '.join(f'"{c}" {_sql_type(df[c])}' for c in df.columns)
    with connect() as con:
        con.execute(f'create schema if not exists {schema}')
        if replace_where is None:
            con.execute(f'drop table if exists {name} cascade')
            con.execute(f'create table {name} ({columns})')
        else:
            con.execute(f'create table if not exists {name} ({columns})')
            con.execute(f'delete from {name} where {replace_where}', params)

        buf = io.StringIO()
        df.to_csv(buf, index=False, header=False, na_rep='\\N')
        buf.seek(0)
        cols = ', '.join(f'"{c}"' for c in df.columns)
        with con.cursor().copy(f"copy {name} ({cols}) from stdin with (format csv, null '\\N')") as cp:
            while chunk := buf.read(1 << 20):
                cp.write(chunk)
        con.commit()
    return len(df)
