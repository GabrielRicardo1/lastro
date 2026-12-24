"""Fatores de risco montados com o próprio universo de ações.

Metodologia inspirada nos fatores do NEFIN/FEA-USP (carteiras por tercis,
igual-ponderadas), aplicada a um universo bem menor (~65 empresas líquidas).
Serve para decompor o retorno dos ativos, não substitui a série oficial.

No fim de cada mês t, com informação disponível em t, ordena as empresas e
mede o retorno das carteiras em t+1:
- MKT: carteira ponderada por valor de mercado menos o CDI;
- SMB: tercil de menor valor de mercado menos o de maior;
- HML: tercil de maior valor patrimonial/valor de mercado menos o de menor;
- WML: tercil de maior retorno de t-11 a t-1 menos o de menor (pula o último mês);
- IML: tercil mais ilíquido (Amihud) menos o mais líquido.
Uma ação por empresa (a classe mais negociada), para não contar a empresa duas vezes.

Com ~75 empresas, "pequena" e "ilíquida" quase coincidem (correlação SMB x IML
perto de 0,75). Com os dois na mesma regressão os betas explodem em sinais
opostos, então as exposições usam o modelo de quatro fatores (MKT, SMB, HML,
WML) e o IML fica publicado como série.
"""

from itertools import pairwise

import numpy as np
import pandas as pd

from .. import db

FATORES = ['MKT', 'SMB', 'HML', 'WML', 'IML']
REGRESSAO = ['MKT', 'SMB', 'HML', 'WML']
MIN_EMPRESAS = 30


def _mensal():
    df = db.consultar("""
        with uma_por_empresa as (
            select distinct on (emissor) ticker
            from core.dim_ativo where classe = 'acao'
            order by emissor, volume_medio_3m desc nulls last
        ),
        d as (
            select c.ticker, c.data, date_trunc('month', c.data)::date as mes,
                   c.retorno_total, c.volume_financeiro
            from core.fato_cotacao_diaria c
            join uma_por_empresa u using (ticker)
        ),
        m as (
            select ticker, mes,
                   exp(sum(ln(1 + coalesce(retorno_total, 0)))) - 1 as retorno,
                   avg(abs(retorno_total) / nullif(volume_financeiro, 0)) * 1e6 as amihud,
                   count(*) as pregoes
            from d group by 1, 2
        ),
        fim as (
            select distinct on (ticker, date_trunc('month', data))
                   ticker, date_trunc('month', data)::date as mes, valor_mercado, p_vp
            from core.fato_multiplo_diario
            order by ticker, date_trunc('month', data), data desc
        )
        select m.*, f.valor_mercado, f.p_vp
        from m left join fim f using (ticker, mes)
    """)
    df['mes'] = pd.to_datetime(df['mes'])
    return {
        c: df.pivot(index='mes', columns='ticker', values=c)
        for c in ['retorno', 'amihud', 'pregoes', 'valor_mercado', 'p_vp']
    }


def _tercis(x):
    q1, q2 = np.nanquantile(x, [1 / 3, 2 / 3])
    return x <= q1, x >= q2


def construir(cdi_mensal):
    p = _mensal()
    ret = p['retorno']
    momentum = (1 + ret).rolling(11, min_periods=11).apply(np.prod, raw=True).shift(1) - 1
    amihud = p['amihud'].rolling(12, min_periods=6).mean()
    bm = 1 / p['p_vp'].where(p['p_vp'] > 0)
    mcap = p['valor_mercado']
    linhas = []
    meses = ret.index
    for t, prox in pairwise(meses):
        r1 = ret.loc[prox]
        ok = mcap.loc[t].notna() & r1.notna() & (p['pregoes'].loc[t] >= 10)
        if ok.sum() < MIN_EMPRESAS:
            continue
        lin = {'mes': prox, 'empresas': int(ok.sum())}
        w = mcap.loc[t][ok]
        lin['MKT'] = float((r1[ok] * w).sum() / w.sum() - cdi_mensal.get(prox, np.nan))
        for nome, carac, sinal in [
            ('SMB', mcap.loc[t], -1),
            ('HML', bm.loc[t], 1),
            ('WML', momentum.loc[t], 1),
            ('IML', amihud.loc[t], 1),
        ]:
            x = carac[ok].dropna()
            if len(x) < MIN_EMPRESAS:
                lin[nome] = np.nan
                continue
            baixo, alto = _tercis(x.values)
            ra, rb = r1[x.index[alto]].mean(), r1[x.index[baixo]].mean()
            lin[nome] = float((ra - rb) if sinal > 0 else (rb - ra))
        linhas.append(lin)
    return pd.DataFrame(linhas)


def resumo(fat):
    linhas = []
    for f in FATORES:
        x = fat[f].dropna()
        linhas.append(
            {
                'fator': f,
                'meses': len(x),
                'media_anual': x.mean() * 12,
                'vol_anual': x.std() * np.sqrt(12),
                'sharpe': x.mean() / x.std() * np.sqrt(12),
                't_media': x.mean() / (x.std() / np.sqrt(len(x))),
                'retorno_acumulado': (1 + x).prod() - 1,
            }
        )
    return pd.DataFrame(linhas)


def correlacao(fat):
    c = fat[FATORES].corr()
    return c.rename_axis('fator_a').reset_index().melt(id_vars='fator_a', var_name='fator_b', value_name='correlacao')


def _ols(y, X):
    X = np.column_stack([np.ones(len(y)), X])
    b, *_ = np.linalg.lstsq(X, y, rcond=None)
    res = y - X @ b
    s2 = res @ res / (len(y) - X.shape[1])
    ep = np.sqrt(np.diag(s2 * np.linalg.inv(X.T @ X)))
    r2 = 1 - (res @ res) / ((y - y.mean()) ** 2).sum()
    return b, b / ep, r2


def exposicoes(ret_mensal, cdi_mensal, fat, janela=60, minimo=36):
    """OLS do excesso de retorno de cada ativo, últimos 60 meses: quatro fatores
    (Carhart) e, separado, só o mercado (beta CAPM)."""
    F = fat.set_index('mes')[REGRESSAO].dropna().iloc[-janela:]
    linhas = []
    for t in ret_mensal.columns:
        y = (ret_mensal[t] - cdi_mensal.reindex(ret_mensal.index)).reindex(F.index)
        ok = y.notna().values
        if ok.sum() < minimo:
            continue
        b, tt, r2 = _ols(y.values[ok], F.values[ok])
        b1, _, r2_1 = _ols(y.values[ok], F[['MKT']].values[ok])
        lin = {
            'ticker': t,
            'meses': int(ok.sum()),
            'alfa_anual': b[0] * 12,
            't_alfa': tt[0],
            'r2': r2,
            'beta_capm': b1[1],
            'r2_capm': r2_1,
        }
        for k, f in enumerate(REGRESSAO, start=1):
            lin[f'beta_{f.lower()}'] = b[k]
            lin[f't_{f.lower()}'] = tt[k]
        linhas.append(lin)
    return pd.DataFrame(linhas)
