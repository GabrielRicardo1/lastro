"""VaR e Expected Shortfall de 1 dia, com backtest de cobertura.

- histórico: quantil empírico dos últimos 250 pregões;
- EWMA (RiskMetrics, lambda 0,94): volatilidade condicional e quantil normal;
- FHS (simulação histórica filtrada): retornos divididos pela vol EWMA do dia,
  quantil empírico desses resíduos (500 pregões) vezes a vol de hoje. Junta a
  reação rápida do EWMA com a cauda gorda do histórico;
- ES 97,5% histórico (a medida que substituiu o VaR 99% no FRTB).
Toda previsão para o dia t usa só dados até t-1.

Backtest: Kupiec (proporção de exceções), Christoffersen (independência das
exceções) e a zona de semáforo de Basileia para 250 dias a 99%.
"""

import numpy as np
import pandas as pd
from scipy import stats

JANELA = 250
LAMBDA = 0.94


def var_historico(r, nivel, janela=JANELA):
    return -r.rolling(janela, min_periods=janela).quantile(1 - nivel).shift(1)


def es_historico(r, nivel, janela=JANELA):
    def es(x):
        q = np.quantile(x, 1 - nivel)
        return -x[x <= q].mean()

    return r.rolling(janela, min_periods=janela).apply(es, raw=True).shift(1)


def vol_ewma(r, lam=LAMBDA, aquecimento=30):
    x = r.fillna(0).values
    s2 = np.full(len(x), np.nan)
    if len(x) <= aquecimento:
        return pd.Series(s2, index=r.index)
    s2[aquecimento] = np.var(x[:aquecimento])
    for t in range(aquecimento + 1, len(x)):
        s2[t] = lam * s2[t - 1] + (1 - lam) * x[t - 1] ** 2
    return pd.Series(np.sqrt(s2), index=r.index)


def var_ewma(r, nivel, lam=LAMBDA):
    return vol_ewma(r, lam) * stats.norm.ppf(nivel)


def var_fhs(r, nivel, lam=LAMBDA, janela=500):
    sigma = vol_ewma(r, lam)
    z = r / sigma
    q = z.rolling(janela, min_periods=250).quantile(1 - nivel).shift(1)
    return -q * sigma


def kupiec(excecoes, n, p):
    """LR de proporção de falhas. H0: taxa de exceções = p."""
    x = excecoes
    if n == 0:
        return np.nan, np.nan
    pi = x / n
    ll0 = (n - x) * np.log(1 - p) + x * np.log(p)
    ll1 = (n - x) * np.log(1 - pi) + x * np.log(pi) if 0 < x < n else 0.0
    lr = -2 * (ll0 - ll1)
    return lr, 1 - stats.chi2.cdf(lr, 1)


def christoffersen(indicador):
    """LR de independência: exceção hoje não deve tornar exceção amanhã mais provável."""
    i = np.asarray(indicador, dtype=int)
    a, b = i[:-1], i[1:]
    n00 = np.sum((a == 0) & (b == 0))
    n01 = np.sum((a == 0) & (b == 1))
    n10 = np.sum((a == 1) & (b == 0))
    n11 = np.sum((a == 1) & (b == 1))
    p01 = n01 / max(1, n00 + n01)
    p11 = n11 / max(1, n10 + n11)
    p = (n01 + n11) / max(1, len(a))

    def ll(k0, k1, q):
        return (k0 * np.log(1 - q) if k0 and q < 1 else 0) + (k1 * np.log(q) if k1 and q > 0 else 0)

    lr = -2 * (ll(n00 + n10, n01 + n11, p) - ll(n00, n01, p01) - ll(n10, n11, p11))
    return lr, 1 - stats.chi2.cdf(lr, 1)


def zona_basileia(excecoes_250):
    return 'verde' if excecoes_250 <= 4 else 'amarela' if excecoes_250 <= 9 else 'vermelha'


def backtest(r, var, nivel):
    ok = r.notna() & var.notna()
    exc = (r[ok] < -var[ok]).astype(int)
    n, x = len(exc), int(exc.sum())
    lr_k, p_k = kupiec(x, n, 1 - nivel)
    lr_c, p_c = christoffersen(exc.values)
    ult = exc.iloc[-250:]
    return {
        'observacoes': n,
        'excecoes': x,
        'esperadas': n * (1 - nivel),
        'taxa_excecao': x / n if n else np.nan,
        'lr_kupiec': lr_k,
        'p_kupiec': p_k,
        'lr_christoffersen': lr_c,
        'p_christoffersen': p_c,
        'p_cobertura_condicional': 1 - stats.chi2.cdf(lr_k + lr_c, 2),
        'excecoes_250d': int(ult.sum()),
        'zona_basileia_250d': zona_basileia(int(ult.sum())) if nivel == 0.99 else None,
    }
