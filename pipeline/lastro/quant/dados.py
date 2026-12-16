"""Leitura dos marts de mercado para o laboratório. Tudo em formato largo
(data x ticker), que é o que as janelas móveis do pandas esperam."""

import pandas as pd

from .. import db


def cotacoes(classes=('acao',)):
    """OHLC ajustado por proventos e eventos, retorno total e volume.
    Abertura, máxima e mínima recebem o mesmo fator de ajuste do fechamento."""
    df = db.consultar(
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
    fator = df['fechamento_ajustado'] / df['fechamento']
    for c in ('abertura', 'maxima', 'minima'):
        df[c] = df[c] * fator
    largo = {
        nome: df.pivot(index='data', columns='ticker', values=col)
        for nome, col in [
            ('abertura', 'abertura'),
            ('maxima', 'maxima'),
            ('minima', 'minima'),
            ('fechamento', 'fechamento_ajustado'),
            ('retorno', 'retorno_total'),
            ('volume', 'volume_financeiro'),
        ]
    }
    return largo


def cdi_diario():
    df = db.consultar('select data, cdi_dia from core.fato_macro_diario order by data')
    return df.set_index(pd.to_datetime(df['data']))['cdi_dia'].astype(float)


def benchmark(nome):
    df = db.consultar('select data, nivel from core.fato_benchmark_diario where benchmark = %s order by data', (nome,))
    return df.set_index(pd.to_datetime(df['data']))['nivel'].astype(float)


def ativos():
    return db.consultar(
        'select ticker, classe, emissor, setor, volume_medio_3m, negociado_na_data_base from core.dim_ativo'
    )
