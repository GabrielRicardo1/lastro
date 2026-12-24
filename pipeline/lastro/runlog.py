"""Run log. Every load becomes a row in meta.execucao with source, target
table, rows written, duration and error. This is where the "where does this
number come from" lineage shown in the app comes from."""

import functools
import json
import logging
import reprlib
import time
import traceback
from datetime import datetime

from . import db

log = logging.getLogger('lastro')

DDL = """
create schema if not exists meta;
create table if not exists meta.execucao (
    id bigserial primary key,
    tarefa text not null,
    fonte text,
    destino text,
    parametros jsonb,
    inicio timestamp not null,
    fim timestamp,
    status text,
    linhas bigint,
    mensagem text
);
"""


def setup_logging(level=logging.INFO):
    logging.basicConfig(
        level=level,
        format='%(asctime)s %(levelname)-7s %(name)s | %(message)s',
        datefmt='%H:%M:%S',
    )


def prepare():
    db.execute(DDL)


_repr = reprlib.Repr(maxlist=5, maxstring=120, maxother=120)


def _short(v):
    return v if isinstance(v, (int, float)) else _repr.repr(v)


def task(source, target, name=None):
    """Decorator: records start, end, status and rows of each load.
    The decorated function returns the number of rows written.

    name is the value stored in meta.execucao.tarefa and shown on the Method
    page; it defaults to the function name. Loaders whose function was renamed
    pass their original name so the run history stays continuous."""

    def deco(fn):
        task_name = name or fn.__name__

        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            # only a short summary of each argument: some loaders receive huge lists
            params = {'args': [_short(a) for a in args], **{k: _short(v) for k, v in kwargs.items()}}
            with db.connect() as con:
                id_ = con.execute(
                    'insert into meta.execucao (tarefa, fonte, destino, parametros, inicio, status) '
                    'values (%s, %s, %s, %s, %s, %s) returning id',
                    (task_name, source, target, json.dumps(params), datetime.now(), 'rodando'),
                ).fetchone()[0]
                con.commit()
            t0 = time.perf_counter()
            try:
                rows = fn(*args, **kwargs)
            except Exception as e:
                db.execute(
                    'update meta.execucao set fim = %s, status = %s, mensagem = %s where id = %s',
                    (datetime.now(), 'erro', ''.join(traceback.format_exception_only(e)).strip(), id_),
                )
                log.error('%s failed: %s', task_name, e)
                raise
            db.execute(
                'update meta.execucao set fim = %s, status = %s, linhas = %s where id = %s',
                (datetime.now(), 'ok', rows, id_),
            )
            log.info('%s -> %s: %s rows in %.1fs', task_name, target, rows, time.perf_counter() - t0)
            return rows

        return wrapper

    return deco
