"""Log das execuções. Cada carga vira uma linha em meta.execucao, com fonte,
tabela de destino, linhas gravadas, duração e erro. É daí que sai a linhagem
"de onde veio esse número" exibida no app."""
import functools
import json
import logging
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


def configurar_log(nivel=logging.INFO):
    logging.basicConfig(
        level=nivel,
        format='%(asctime)s %(levelname)-7s %(name)s | %(message)s',
        datefmt='%H:%M:%S',
    )


def preparar():
    db.executar(DDL)


def tarefa(fonte, destino):
    """Decorador: registra início, fim, status e linhas de cada carga.
    A função decorada devolve o número de linhas gravadas."""
    def deco(fn):
        @functools.wraps(fn)
        def envolvida(*args, **kwargs):
            params = {'args': [str(a) for a in args], **{k: str(v) for k, v in kwargs.items()}}
            with db.conectar() as con:
                id_ = con.execute(
                    'insert into meta.execucao (tarefa, fonte, destino, parametros, inicio, status) '
                    'values (%s, %s, %s, %s, %s, %s) returning id',
                    (fn.__name__, fonte, destino, json.dumps(params), datetime.now(), 'rodando'),
                ).fetchone()[0]
                con.commit()
            t0 = time.perf_counter()
            try:
                linhas = fn(*args, **kwargs)
            except Exception as e:
                db.executar(
                    'update meta.execucao set fim = %s, status = %s, mensagem = %s where id = %s',
                    (datetime.now(), 'erro', ''.join(traceback.format_exception_only(e)).strip(), id_),
                )
                log.error('%s falhou: %s', fn.__name__, e)
                raise
            db.executar(
                'update meta.execucao set fim = %s, status = %s, linhas = %s where id = %s',
                (datetime.now(), 'ok', linhas, id_),
            )
            log.info('%s -> %s: %s linhas em %.1fs', fn.__name__, destino, linhas, time.perf_counter() - t0)
            return linhas
        return envolvida
    return deco
