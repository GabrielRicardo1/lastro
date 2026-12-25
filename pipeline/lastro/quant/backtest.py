"""Backtest with costs and performance metrics, including the probabilistic
(PSR) and deflated (DSR) Sharpe ratios of Bailey and López de Prado (2014).

Conventions:
- the signal is computed on the close of t and the position applies from t+1;
- capital outside stocks earns CDI (in Brazil cash does not yield zero);
- cost per side of 10 bps: B3 exchange and settlement fees (~0.03%) plus
  estimated slippage; zero brokerage, as at most brokers today.
"""

import numpy as np
import pandas as pd
from scipy import stats

COST_PER_SIDE = 0.0010
EULER = 0.5772156649


def probabilistic_sharpe(sr, sr_ref, n, skew, kurtosis):
    """P(true SR > sr_ref) given the SR observed over n periods (not annualized).
    kurtosis here is Pearson's (normal = 3)."""
    den = np.sqrt(max(1e-12, 1 - skew * sr + (kurtosis - 1) / 4 * sr**2))
    return float(stats.norm.cdf((sr - sr_ref) * np.sqrt(n - 1) / den))


def expected_max_sharpe(trial_srs):
    """Highest SR one would expect from luck alone across N skill-less trials."""
    srs = np.asarray(trial_srs, dtype=float)
    n = len(srs)
    if n < 2:
        return 0.0
    sd = srs.std(ddof=1)
    return float(sd * ((1 - EULER) * stats.norm.ppf(1 - 1 / n) + EULER * stats.norm.ppf(1 - 1 / (n * np.e))))


def deflated_sharpe(excess_returns, trial_srs):
    r = np.asarray(excess_returns, dtype=float)
    r = r[~np.isnan(r)]
    sr = r.mean() / r.std(ddof=1)
    return probabilistic_sharpe(
        sr, expected_max_sharpe(trial_srs), len(r), stats.skew(r), stats.kurtosis(r, fisher=False)
    )


def daily_sr(r, rf):
    ex = (r - rf.reindex(r.index).fillna(0)).dropna()
    return float(ex.mean() / ex.std(ddof=1))


def metrics(r, rf, turnover=None, trial_srs=None, freq=252):
    r = r.dropna()
    rf = rf.reindex(r.index).fillna(0)
    ex = r - rf
    idx = (1 + r).cumprod()
    years = len(r) / freq
    dd = idx / idx.cummax() - 1
    cagr = idx.iloc[-1] ** (1 / years) - 1
    sr = ex.mean() / ex.std(ddof=1)
    neg = np.minimum(ex, 0)
    m = {
        'inicio': r.index[0].date(),
        'fim': r.index[-1].date(),
        'pregoes': len(r),
        'retorno_total': idx.iloc[-1] - 1,
        'cagr': cagr,
        'volatilidade': r.std(ddof=1) * np.sqrt(freq),
        'sharpe': sr * np.sqrt(freq),
        'sortino': ex.mean() * freq / (np.sqrt((neg**2).mean()) * np.sqrt(freq)),
        'max_drawdown': dd.min(),
        'calmar': cagr / abs(dd.min()) if dd.min() < 0 else np.nan,
        'dias_positivos': (r > 0).mean(),
        'assimetria': stats.skew(ex),
        'curtose': stats.kurtosis(ex, fisher=False),
        'psr': probabilistic_sharpe(sr, 0, len(ex), stats.skew(ex), stats.kurtosis(ex, fisher=False)),
        'giro_anual': turnover.reindex(r.index).fillna(0).sum() / years if turnover is not None else np.nan,
        'dsr': np.nan,
        'tentativas': np.nan,
    }
    if trial_srs is not None and len(trial_srs) > 1:
        m['dsr'] = deflated_sharpe(ex.values, trial_srs)
        m['tentativas'] = len(trial_srs)
    return m


def crossover(signal, ret, cdi, cost=COST_PER_SIDE):
    """Equal-weight portfolio of the per-asset strategies: long when the
    signal is 1, in CDI when it is 0. Returns daily return and daily turnover."""
    pos = signal.shift(1)
    cdi_wide = pd.DataFrame({t: cdi for t in ret.columns}).reindex(ret.index)
    trade = pos.diff().abs()
    r_asset = pos * ret + (1 - pos) * cdi_wide - cost * trade.fillna(0)
    valid = pos.notna() & ret.notna()
    r_asset = r_asset.where(valid)
    return r_asset.mean(axis=1), trade.where(valid).mean(axis=1)


def equal_weight(ret):
    return ret.mean(axis=1)


def vol_matched_mix(risky, cash, target_vol):
    """Fixed-weight mix of a risky series and cash (rebalanced daily, no cost)
    whose daily volatility equals target_vol (daily standard deviation).

    With d = risky - cash, the mix is cash + w * d and its variance is
    var(cash) + 2w cov(cash, d) + w^2 var(d); w is the root of that quadratic
    in [0, 1]. The weight uses the whole period, so the mix is a reference of
    equal risk for comparison, not a strategy one could have run.
    Returns (weight in the risky series, daily returns of the mix)."""
    df = pd.concat([risky, cash], axis=1).dropna()
    r, c = df.iloc[:, 0], df.iloc[:, 1]
    d = r - c
    a = d.var(ddof=1)
    b = 2 * np.cov(c, d, ddof=1)[0, 1]
    k = c.var(ddof=1) - target_vol**2
    if a <= 0:
        w = 0.0
    else:
        w = (-b + np.sqrt(max(b * b - 4 * a * k, 0.0))) / (2 * a)
    w = float(min(max(w, 0.0), 1.0))
    return w, c + w * d


def trade_portfolio(ops, ret, cdi, slots=20, cost=COST_PER_SIDE):
    """Runs trades (ticker, i0, i1) over the returns panel.

    Each trade takes a slot of 1/slots of capital (or 1/n when more trades
    are open than slots); the rest stays in CDI. It enters at the close of
    i0 and exits at the close of i1, paying costs on both legs."""
    n = len(ret.index)
    col = {t: k for k, t in enumerate(ret.columns)}
    R = np.nan_to_num(ret.values)
    active = np.zeros(n + 1)
    for i0, i1 in zip(ops['i0'], ops['i1'], strict=True):
        active[i0 + 1] += 1
        active[i1 + 1] -= 1
    active = np.cumsum(active)[:n]
    weight = 1 / np.maximum(slots, active)
    gross = np.zeros(n)
    costs = np.zeros(n)
    for t, i0, i1 in zip(ops['ticker'], ops['i0'], ops['i1'], strict=True):
        d = slice(i0 + 1, i1 + 1)
        gross[d] += weight[d] * R[d, col[t]]
        costs[i0 + 1] += weight[i0 + 1] * cost
        costs[i1] += weight[i1] * cost
    allocated = active * weight
    turnover = pd.Series(costs / cost, index=ret.index)
    r = gross + (1 - allocated) * cdi.reindex(ret.index).fillna(0).values - costs
    return pd.Series(r, index=ret.index), turnover
