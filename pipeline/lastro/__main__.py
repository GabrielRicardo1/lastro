"""Uso:
    python -m lastro carregar [b3 proventos carteiras cvm bcb tesouro yahoo]
    python -m lastro simular
    python -m lastro transformar
    python -m lastro exportar
    python -m lastro tudo
"""
import argparse
import logging
import os
import subprocess
import sys

import pandas as pd

from . import registro
from .config import ANOS, WAREHOUSE

log = logging.getLogger('lastro')

FONTES = ['b3', 'proventos', 'carteiras', 'cvm', 'bcb', 'tesouro', 'yahoo']


def universo():
    return pd.read_csv(WAREHOUSE / 'seeds' / 'universo_ativos.csv')


def carregar(fontes):
    from .fontes import b3, bcb, cvm, tesouro, yahoo
    from . import db

    uni = universo()
    if 'b3' in fontes:
        for ano in ANOS:
            b3.cotahist(ano)
    if 'proventos' in fontes:
        # TIM Participações e Natura &Co Holding eram outras companhias: os proventos
        # pagos antes da troca de código estão no cadastro delas. Nas demais trocas a
        # empresa é a mesma e o histórico já vem no cadastro atual.
        origem = pd.DataFrame({'emissor': ['TIMP', 'NTCO'], 'classe': 'acao'})
        b3.proventos(pd.concat([uni[['emissor', 'classe']], origem]).drop_duplicates())
    if 'carteiras' in fontes:
        b3.carteiras()
    if 'cvm' in fontes:
        codigos = db.consultar('select distinct codigo_cvm from raw.b3_empresa where codigo_cvm is not null')
        cvm.cadastro()
        cvm.demonstracoes([int(c) for c in codigos['codigo_cvm']])
        cvm.composicao_capital([int(c) for c in codigos['codigo_cvm']])
        cvm.documentos([int(c) for c in codigos['codigo_cvm']])
    if 'bcb' in fontes:
        bcb.sgs()
        bcb.focus()
    if 'tesouro' in fontes:
        tesouro.taxas()
    if 'yahoo' in fontes:
        yahoo.globais()
        yahoo.ajustados(uni.loc[uni['classe'] != 'fii', 'ticker'].tolist())
        yahoo.eventos(uni['ticker'].tolist())
        yahoo.proventos(uni.loc[uni['classe'] == 'fii', 'ticker'].tolist())


def dbt(*args):
    env = {**os.environ, 'DBT_PROFILES_DIR': str(WAREHOUSE)}
    cmd = [sys.executable, '-m', 'dbt.cli.main', *args, '--project-dir', str(WAREHOUSE)]
    log.info('dbt %s', ' '.join(args))
    r = subprocess.run(cmd, env=env)
    if r.returncode:
        raise SystemExit(f'dbt {args[0]} falhou')


def main(argv=None):
    p = argparse.ArgumentParser(prog='lastro')
    p.add_argument('etapa', choices=['carregar', 'simular', 'transformar', 'quant', 'exportar', 'tudo'])
    p.add_argument('fontes', nargs='*', default=FONTES)
    a = p.parse_args(argv)

    registro.configurar_log()
    registro.preparar()

    if a.etapa in ('carregar', 'tudo'):
        carregar(a.fontes)
    if a.etapa in ('transformar', 'tudo'):
        dbt('seed')
        dbt('build', '--exclude', 'tag:pos_simulacao', 'tag:pos_quant')
    if a.etapa in ('simular', 'tudo'):
        from .simulacao import assessoria
        assessoria.gerar()
    if a.etapa in ('quant', 'tudo'):
        from .quant import laboratorio
        laboratorio.rodar()
    if a.etapa in ('transformar', 'simular', 'quant', 'tudo'):
        dbt('build', '--select', 'tag:pos_simulacao', 'tag:pos_quant')
    if a.etapa in ('exportar', 'tudo'):
        from . import exportar
        exportar.tudo()


if __name__ == '__main__':
    main()
