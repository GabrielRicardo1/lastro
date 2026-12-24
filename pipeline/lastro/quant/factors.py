"""Risk factors built from the project's own stock universe.

Methodology inspired by the NEFIN/FEA-USP factors (tercile portfolios,
equal-weighted), applied to a much smaller universe (~65 liquid companies).
It serves to decompose asset returns and does not replace the official series.

At the end of each month t, with information available at t, rank the companies
and measure portfolio returns in t+1:
- MKT: market-cap-weighted portfolio minus CDI;
- SMB: smallest market-cap tercile minus the largest;
- HML: highest book-to-market tercile minus the lowest;
- WML: highest return from t-11 to t-1 minus the lowest (skips the last month);
- IML: most illiquid tercile (Amihud) minus the most liquid.
One share class per company (the most traded), so no company is counted twice.

With ~75 companies, "small" and "illiquid" nearly coincide (SMB x IML correlation
close to 0.75). With both in the same regression the betas blow up with opposite
signs, so the exposures use the four-factor model (MKT, SMB, HML, WML) and IML
is published as a series only.
"""

from itertools import pairwise

import numpy as np
import pandas as pd

from .. import db

FACTORS = ['MKT', 'SMB', 'HML', 'WML', 'IML']
REGRESSORS = ['MKT', 'SMB', 'HML', 'WML']
MIN_COMPANIES = 30


def _monthly():
    df = db.query("""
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


def _terciles(x):
    q1, q2 = np.nanquantile(x, [1 / 3, 2 / 3])
    return x <= q1, x >= q2


def build(monthly_cdi):
    p = _monthly()
    ret = p['retorno']
    momentum = (1 + ret).rolling(11, min_periods=11).apply(np.prod, raw=True).shift(1) - 1
    amihud = p['amihud'].rolling(12, min_periods=6).mean()
    bm = 1 / p['p_vp'].where(p['p_vp'] > 0)
    mcap = p['valor_mercado']
    rows = []
    months = ret.index
    for t, nxt in pairwise(months):
        r1 = ret.loc[nxt]
        ok = mcap.loc[t].notna() & r1.notna() & (p['pregoes'].loc[t] >= 10)
        if ok.sum() < MIN_COMPANIES:
            continue
        row = {'mes': nxt, 'empresas': int(ok.sum())}
        w = mcap.loc[t][ok]
        row['MKT'] = float((r1[ok] * w).sum() / w.sum() - monthly_cdi.get(nxt, np.nan))
        for name, characteristic, sign in [
            ('SMB', mcap.loc[t], -1),
            ('HML', bm.loc[t], 1),
            ('WML', momentum.loc[t], 1),
            ('IML', amihud.loc[t], 1),
        ]:
            x = characteristic[ok].dropna()
            if len(x) < MIN_COMPANIES:
                row[name] = np.nan
                continue
            low, high = _terciles(x.values)
            ra, rb = r1[x.index[high]].mean(), r1[x.index[low]].mean()
            row[name] = float((ra - rb) if sign > 0 else (rb - ra))
        rows.append(row)
    return pd.DataFrame(rows)


def summary(fac):
    rows = []
    for f in FACTORS:
        x = fac[f].dropna()
        rows.append(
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
    return pd.DataFrame(rows)


def correlation(fac):
    c = fac[FACTORS].corr()
    return c.rename_axis('fator_a').reset_index().melt(id_vars='fator_a', var_name='fator_b', value_name='correlacao')


def _ols(y, X):
    X = np.column_stack([np.ones(len(y)), X])
    b, *_ = np.linalg.lstsq(X, y, rcond=None)
    res = y - X @ b
    s2 = res @ res / (len(y) - X.shape[1])
    se = np.sqrt(np.diag(s2 * np.linalg.inv(X.T @ X)))
    r2 = 1 - (res @ res) / ((y - y.mean()) ** 2).sum()
    return b, b / se, r2


def exposures(monthly_returns, monthly_cdi, fac, window=60, min_months=36):
    """OLS of each asset's excess return over the last 60 months: four factors
    (Carhart) and, separately, the market alone (CAPM beta)."""
    F = fac.set_index('mes')[REGRESSORS].dropna().iloc[-window:]
    rows = []
    for t in monthly_returns.columns:
        y = (monthly_returns[t] - monthly_cdi.reindex(monthly_returns.index)).reindex(F.index)
        ok = y.notna().values
        if ok.sum() < min_months:
            continue
        b, tt, r2 = _ols(y.values[ok], F.values[ok])
        b1, _, r2_1 = _ols(y.values[ok], F[['MKT']].values[ok])
        row = {
            'ticker': t,
            'meses': int(ok.sum()),
            'alfa_anual': b[0] * 12,
            't_alfa': tt[0],
            'r2': r2,
            'beta_capm': b1[1],
            'r2_capm': r2_1,
        }
        for k, f in enumerate(REGRESSORS, start=1):
            row[f'beta_{f.lower()}'] = b[k]
            row[f't_{f.lower()}'] = tt[k]
        rows.append(row)
    return pd.DataFrame(rows)
