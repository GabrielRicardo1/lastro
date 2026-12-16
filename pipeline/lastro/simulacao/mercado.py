"""Retornos mensais reais que movem a operação simulada.

Tudo aqui vem dos marts de mercado (B3, BCB, Tesouro). A operação da assessoria
é simulada, mas cada real investido rende o que o mercado de fato rendeu."""

from itertools import pairwise

import numpy as np
import pandas as pd

from .. import db


def meses(inicio='2019-01-01', fim='2026-11-30'):
    return pd.period_range(inicio, fim, freq='M')


def cdi_mensal():
    df = db.consultar('select mes, cdi_mes, ipca, selic_meta_fim from core.fato_macro_mensal order by mes')
    df['mes'] = pd.to_datetime(df['mes']).dt.to_period('M')
    return df.set_index('mes')


def ativos_mensais():
    """Retorno total mensal de cada ativo do universo (ações, ETFs, FIIs)."""
    df = db.consultar("""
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


def tesouro_prazo_constante(titulo, prazo_anos):
    """Retorno mensal de uma carteira que, a cada mês, segura o título do tipo
    pedido com vencimento mais próximo do prazo-alvo (rolagem mensal)."""
    df = db.consultar(
        """
        select vencimento, data, pu_base
        from staging.stg_tesouro__taxas
        where titulo = %s and pu_base > 0 and data >= '2018-11-01'
    """,
        (titulo,),
    )
    df['data'] = pd.to_datetime(df['data'])
    df['vencimento'] = pd.to_datetime(df['vencimento'])
    df['mes'] = df['data'].dt.to_period('M')
    fim_mes = df.sort_values('data').groupby(['vencimento', 'mes']).last().reset_index()
    pu = fim_mes.pivot(index='mes', columns='vencimento', values='pu_base')
    saida = {}
    idx = list(pu.index)
    for a, b in pairwise(idx):
        ok = pu.loc[a].notna() & pu.loc[b].notna()
        if not ok.any():
            continue
        prazos = (pu.columns[ok] - a.to_timestamp()).days / 365.25
        venc = pu.columns[ok][np.argmin(np.abs(prazos - prazo_anos))]
        saida[b] = pu.loc[b, venc] / pu.loc[a, venc] - 1
    return pd.Series(saida, name=titulo)
