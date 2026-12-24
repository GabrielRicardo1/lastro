"""Technical indicators on wide panels (date x ticker).

The "kaggle" feature set follows the notebook Building an Asset Trading
Strategy (exponential averages, ROC, momentum, RSI, stochastic and simple
averages over the 10/30/200 and 21/63/252 windows). There the features are
price levels of a single asset; here they become ratios and oscillators,
scale-free, so that one model can be trained on the panel of stocks.
Normalized momentum is ROC itself, so only ROC was kept.
"""

import numpy as np
import pandas as pd


def sma(s, n):
    return s.rolling(n, min_periods=n).mean()


def ema(s, n):
    return s.ewm(span=n, adjust=False, min_periods=n).mean()


def roc(s, n):
    return s / s.shift(n) - 1


def rsi(s, n):
    """RSI with simple averages of gains and losses (as in the notebook)."""
    d = s.diff()
    gain = d.clip(lower=0).rolling(n, min_periods=n).mean()
    loss = (-d.clip(upper=0)).rolling(n, min_periods=n).mean()
    # same as 100 - 100 / (1 + gain/loss), without dividing by zero when there are no losses
    return 100 * gain / (gain + loss).replace(0, np.nan)


def stochastic(close, low, high, n):
    lo = low.rolling(n, min_periods=n).min()
    hi = high.rolling(n, min_periods=n).max()
    k = 100 * (close - lo) / (hi - lo).replace(0, np.nan)
    return k, k.rolling(3, min_periods=3).mean()


def crossover_signal(close, short=10, long=60):
    """1 when the short average is above the long one, 0 below, NaN during warm-up."""
    c, lg = sma(close, short), sma(close, long)
    return (c > lg).astype(float).where(lg.notna())


def kaggle_features(close, low, high):
    f = {}
    for n in (10, 30, 200):
        f[f'ema{n}'] = close / ema(close, n) - 1
    for n in (10, 30):
        f[f'roc{n}'] = roc(close, n)
    for n in (10, 30, 200):
        f[f'rsi{n}'] = rsi(close, n)
        f[f'k{n}'], f[f'd{n}'] = stochastic(close, low, high, n)
    for n in (21, 63, 252):
        f[f'ma{n}'] = close / sma(close, n) - 1
    return f


def extra_features(close, ret, volume, ibov):
    """Volatility, past returns, distance from the high, abnormal volume and
    market regime. Used only by the meta-model."""
    f = {}
    vol20 = ret.rolling(20, min_periods=20).std() * np.sqrt(252)
    f['vol20'] = vol20
    f['vol_razao'] = vol20 / (ret.rolling(120, min_periods=120).std() * np.sqrt(252))
    for n in (5, 20, 60):
        f[f'ret{n}'] = roc(close, n)
    f['dist_max252'] = close / close.rolling(252, min_periods=126).max() - 1
    lv = np.log(volume.where(volume > 0))
    f['volume_z'] = (lv - lv.rolling(60, min_periods=40).mean()) / lv.rolling(60, min_periods=40).std()
    regime = (ibov > sma(ibov, 200)).astype(float).where(sma(ibov, 200).notna())
    f['ibov_acima_mm200'] = pd.DataFrame({t: regime for t in close.columns}).reindex(close.index)
    f['ibov_ret20'] = pd.DataFrame({t: roc(ibov, 20) for t in close.columns}).reindex(close.index)
    return f


def stack_panels(features):
    """{name: wide panel} -> long DataFrame indexed by (date, ticker)."""
    return pd.concat({k: v.stack(future_stack=True) for k, v in features.items()}, axis=1)
