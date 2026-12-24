"""Usage (each step has a Portuguese name and an English alias):
python -m lastro carregar|load [b3 proventos carteiras cvm bcb tesouro yahoo]
python -m lastro transformar|transform
python -m lastro simular|simulate
python -m lastro quant
python -m lastro exportar|export
python -m lastro tudo|all
"""

import argparse
import logging
import os
import subprocess
import sys

import pandas as pd

from . import runlog
from .config import WAREHOUSE, YEARS

log = logging.getLogger('lastro')

SOURCES = ['b3', 'proventos', 'carteiras', 'cvm', 'bcb', 'tesouro', 'yahoo']
# original (Portuguese) step names -> English aliases; both are accepted
STEPS = {
    'carregar': 'load',
    'transformar': 'transform',
    'simular': 'simulate',
    'quant': 'quant',
    'exportar': 'export',
    'tudo': 'all',
}


def universe():
    return pd.read_csv(WAREHOUSE / 'seeds' / 'universo_ativos.csv')


def load(sources):
    from . import db
    from .sources import b3, bcb, cvm, treasury, yahoo

    uni = universe()
    if 'b3' in sources:
        for year in YEARS:
            b3.cotahist(year)
    if 'proventos' in sources:
        # TIM Participações and Natura &Co Holding were different companies: dividends
        # paid before the ticker change are under their own registration. In the other
        # ticker changes the company is the same and the history comes with the current one.
        predecessors = pd.DataFrame({'emissor': ['TIMP', 'NTCO'], 'classe': 'acao'})
        b3.dividends(pd.concat([uni[['emissor', 'classe']], predecessors]).drop_duplicates())
    if 'carteiras' in sources:
        b3.index_portfolios()
    if 'cvm' in sources:
        codes = db.query('select distinct codigo_cvm from raw.b3_empresa where codigo_cvm is not null')
        cvm.registry()
        cvm.statements([int(c) for c in codes['codigo_cvm']])
        cvm.share_capital([int(c) for c in codes['codigo_cvm']])
        cvm.filings([int(c) for c in codes['codigo_cvm']])
    if 'bcb' in sources:
        bcb.sgs()
        bcb.focus()
    if 'tesouro' in sources:
        treasury.rates()
    if 'yahoo' in sources:
        yahoo.global_assets()
        yahoo.adjusted_closes(uni.loc[uni['classe'] != 'fii', 'ticker'].tolist())
        yahoo.corporate_events(uni['ticker'].tolist())
        yahoo.dividends(uni.loc[uni['classe'] == 'fii', 'ticker'].tolist())


def dbt(*args):
    env = {**os.environ, 'DBT_PROFILES_DIR': str(WAREHOUSE)}
    cmd = [sys.executable, '-m', 'dbt.cli.main', *args, '--project-dir', str(WAREHOUSE)]
    log.info('dbt %s', ' '.join(args))
    r = subprocess.run(cmd, env=env, check=False)
    if r.returncode:
        raise SystemExit(f'dbt {args[0]} failed')


def main(argv=None):
    p = argparse.ArgumentParser(prog='lastro', description='Lastro data pipeline.')
    p.add_argument(
        'step',
        choices=[*STEPS, *(v for v in STEPS.values() if v not in STEPS)],
        help='step to run; "tudo" (or "all") runs every step in order',
    )
    p.add_argument('sources', nargs='*', default=SOURCES, help='sources for the load step (default: all)')
    a = p.parse_args(argv)
    step = STEPS.get(a.step, a.step)

    runlog.setup_logging()
    runlog.prepare()

    if step in ('load', 'all'):
        load(a.sources)
    if step in ('transform', 'all'):
        dbt('seed')
        dbt('build', '--exclude', 'tag:pos_simulacao', 'tag:pos_quant')
    if step in ('simulate', 'all'):
        from .simulation import advisory

        advisory.generate()
    if step in ('quant', 'all'):
        from .quant import lab

        lab.run()
    if step in ('transform', 'simulate', 'quant', 'all'):
        dbt('build', '--select', 'tag:pos_simulacao', 'tag:pos_quant')
    if step in ('export', 'all'):
        from . import export

        export.export_all()


if __name__ == '__main__':
    main()
