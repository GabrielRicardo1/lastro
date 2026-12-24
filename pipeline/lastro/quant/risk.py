"""1-day VaR and Expected Shortfall, with coverage backtests.

- historical: empirical quantile of the last 250 sessions;
- EWMA (RiskMetrics, lambda 0.94): conditional volatility and normal quantile;
- FHS (filtered historical simulation): returns divided by that day's EWMA vol,
  empirical quantile of those residuals (500 sessions) times today's vol. It
  combines the fast reaction of EWMA with the fat tail of the historical method;
- historical ES 97.5% (the measure that replaced 99% VaR in the FRTB).
Every forecast for day t uses data up to t-1 only.

Backtests: Kupiec (proportion of exceptions), Christoffersen (independence of
exceptions) and the Basel traffic-light zone for 250 days at 99%.
"""

import numpy as np
import pandas as pd
from scipy import stats

WINDOW = 250
LAMBDA = 0.94


def historical_var(r, level, window=WINDOW):
    return -r.rolling(window, min_periods=window).quantile(1 - level).shift(1)


def historical_es(r, level, window=WINDOW):
    def es(x):
        q = np.quantile(x, 1 - level)
        return -x[x <= q].mean()

    return r.rolling(window, min_periods=window).apply(es, raw=True).shift(1)


def ewma_vol(r, lam=LAMBDA, warmup=30):
    x = r.fillna(0).values
    s2 = np.full(len(x), np.nan)
    if len(x) <= warmup:
        return pd.Series(s2, index=r.index)
    s2[warmup] = np.var(x[:warmup])
    for t in range(warmup + 1, len(x)):
        s2[t] = lam * s2[t - 1] + (1 - lam) * x[t - 1] ** 2
    return pd.Series(np.sqrt(s2), index=r.index)


def ewma_var(r, level, lam=LAMBDA):
    return ewma_vol(r, lam) * stats.norm.ppf(level)


def fhs_var(r, level, lam=LAMBDA, window=500):
    sigma = ewma_vol(r, lam)
    z = r / sigma
    q = z.rolling(window, min_periods=250).quantile(1 - level).shift(1)
    return -q * sigma


def kupiec(exceptions, n, p):
    """Proportion-of-failures LR. H0: exception rate = p."""
    x = exceptions
    if n == 0:
        return np.nan, np.nan
    pi = x / n
    ll0 = (n - x) * np.log(1 - p) + x * np.log(p)
    ll1 = (n - x) * np.log(1 - pi) + x * np.log(pi) if 0 < x < n else 0.0
    lr = -2 * (ll0 - ll1)
    return lr, 1 - stats.chi2.cdf(lr, 1)


def christoffersen(hits):
    """Independence LR: an exception today should not make one tomorrow more likely."""
    i = np.asarray(hits, dtype=int)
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


def basel_zone(exceptions_250):
    # zone names are stored data ('verde' green, 'amarela' yellow, 'vermelha' red)
    return 'verde' if exceptions_250 <= 4 else 'amarela' if exceptions_250 <= 9 else 'vermelha'


def backtest(r, var, level):
    ok = r.notna() & var.notna()
    exc = (r[ok] < -var[ok]).astype(int)
    n, x = len(exc), int(exc.sum())
    lr_k, p_k = kupiec(x, n, 1 - level)
    lr_c, p_c = christoffersen(exc.values)
    last = exc.iloc[-250:]
    return {
        'observacoes': n,
        'excecoes': x,
        'esperadas': n * (1 - level),
        'taxa_excecao': x / n if n else np.nan,
        'lr_kupiec': lr_k,
        'p_kupiec': p_k,
        'lr_christoffersen': lr_c,
        'p_christoffersen': p_c,
        'p_cobertura_condicional': 1 - stats.chi2.cdf(lr_k + lr_c, 2),
        'excecoes_250d': int(last.sum()),
        'zona_basileia_250d': basel_zone(int(last.sum())) if level == 0.99 else None,
    }
