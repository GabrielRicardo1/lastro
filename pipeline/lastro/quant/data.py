"""Reads the market marts for the lab. Everything in wide format
(date x ticker), which is what pandas rolling windows expect."""

import pandas as pd

from .. import db


def prices(classes=('acao',)):
    """OHLC adjusted for dividends and corporate actions, total return and volume.
    Open, high and low get the same adjustment factor as the close."""
    df = db.query(
        """
        select c.ticker, c.data, c.abertura, c.maxima, c.minima, c.fechamento,
               c.fechamento_ajustado, c.retorno_total, c.volume_financeiro
        from core.fato_cotacao_diaria c
        join core.dim_ativo a using (ticker)
        where a.classe = any(%s)
        order by c.ticker, c.data
    """,
        (list(classes),),
    )
    df['data'] = pd.to_datetime(df['data'])
    factor = df['fechamento_ajustado'] / df['fechamento']
    for c in ('abertura', 'maxima', 'minima'):
        df[c] = df[c] * factor
    wide = {
        name: df.pivot(index='data', columns='ticker', values=col)
        for name, col in [
            ('abertura', 'abertura'),
            ('maxima', 'maxima'),
            ('minima', 'minima'),
            ('fechamento', 'fechamento_ajustado'),
            ('retorno', 'retorno_total'),
            ('volume', 'volume_financeiro'),
        ]
    }
    return wide


def daily_cdi():
    df = db.query('select data, cdi_dia from core.fato_macro_diario order by data')
    return df.set_index(pd.to_datetime(df['data']))['cdi_dia'].astype(float)


def benchmark(name):
    df = db.query('select data, nivel from core.fato_benchmark_diario where benchmark = %s order by data', (name,))
    return df.set_index(pd.to_datetime(df['data']))['nivel'].astype(float)


def assets():
    return db.query(
        'select ticker, classe, emissor, setor, volume_medio_3m, negociado_na_data_base from core.dim_ativo'
    )
