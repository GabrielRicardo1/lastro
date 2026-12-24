"""Real monthly returns that drive the simulated business.

Everything here comes from the market marts (B3, BCB, Tesouro). The advisory
business is simulated, but every real invested earns what the market actually
returned."""

from itertools import pairwise

import numpy as np
import pandas as pd

from .. import db
from ..config import BASE_DATE


def months(start='2019-01-01', end=BASE_DATE):
    return pd.period_range(start, end, freq='M')


def monthly_macro():
    df = db.query('select mes, cdi_mes, ipca, selic_meta_fim from core.fato_macro_mensal order by mes')
    df['mes'] = pd.to_datetime(df['mes']).dt.to_period('M')
    return df.set_index('mes')


def monthly_asset_returns():
    """Monthly total return of each asset in the universe (stocks, ETFs, FIIs)."""
    df = db.query("""
        select ticker, date_trunc('month', data)::date as mes,
               exp(sum(ln(1 + coalesce(retorno_total, 0)))) - 1 as retorno,
               avg(volume_financeiro) as volume
        from intermediate.int_retorno_diario
        where data >= '2018-12-01'
        group by 1, 2
    """)
    df['mes'] = pd.to_datetime(df['mes']).dt.to_period('M')
    ret = df.pivot(index='mes', columns='ticker', values='retorno')
    vol = df.pivot(index='mes', columns='ticker', values='volume')
    return ret, vol


def constant_maturity_treasury(bond, maturity_years):
    """Monthly return of a portfolio that, every month, holds the bond of the
    requested type whose maturity is closest to the target (monthly roll)."""
    df = db.query(
        """
        select vencimento, data, pu_base
        from staging.stg_tesouro__taxas
        where titulo = %s and pu_base > 0 and data >= '2018-11-01'
    """,
        (bond,),
    )
    df['data'] = pd.to_datetime(df['data'])
    df['vencimento'] = pd.to_datetime(df['vencimento'])
    df['mes'] = df['data'].dt.to_period('M')
    month_end = df.sort_values('data').groupby(['vencimento', 'mes']).last().reset_index()
    pu = month_end.pivot(index='mes', columns='vencimento', values='pu_base')
    out = {}
    idx = list(pu.index)
    for a, b in pairwise(idx):
        ok = pu.loc[a].notna() & pu.loc[b].notna()
        if not ok.any():
            continue
        terms = (pu.columns[ok] - a.to_timestamp()).days / 365.25
        maturity = pu.columns[ok][np.argmin(np.abs(terms - maturity_years))]
        out[b] = pu.loc[b, maturity] / pu.loc[a, maturity] - 1
    return pd.Series(out, name=bond)
