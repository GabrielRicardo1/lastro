"""Event sampling and labeling (López de Prado, Advances in Financial
Machine Learning, chapters 2 to 4).

- CUSUM filter: an event only fires when the price has moved enough since the last one;
- triple barrier: the label is whichever comes first among profit target,
  stop and time limit, with targets scaled to the volatility at the time;
- average uniqueness: labels that overlap in time carry repeated
  information and get a lower weight in training.

Label values ('ganho', 'stop', 'prazo') are kept as stored data.
"""

import numpy as np
import pandas as pd


def daily_volatility(close, span=50):
    r = np.log(close).diff()
    return r.ewm(span=span, min_periods=span).std()


def cusum(log_price, threshold):
    """Positions where the cumulative sum of log returns (positive or negative)
    crosses the threshold. threshold may vary over time (array of the same length)."""
    d = np.diff(log_price, prepend=np.nan)
    h = np.broadcast_to(np.asarray(threshold, dtype=float), d.shape)
    s_pos = s_neg = 0.0
    events = []
    for i in range(1, len(d)):
        if np.isnan(d[i]) or np.isnan(h[i]):
            continue
        s_pos = max(0.0, s_pos + d[i])
        s_neg = min(0.0, s_neg + d[i])
        if s_neg < -h[i]:
            s_neg = 0.0
            events.append(i)
        elif s_pos > h[i]:
            s_pos = 0.0
            events.append(i)
    return np.array(events, dtype=int)


def triple_barrier(close, events, target, horizon, pt=1.0, sl=1.0):
    """For each event i (position in the price array), walks the next
    `horizon` sessions and returns the first touch.

    target: reference return for each event (e.g. daily vol x square root of the horizon).
    Returns a DataFrame with i0, i1 (exit position), retorno (return) and toque
    (touch: 'ganho' profit target, 'stop', 'prazo' time limit). Events without a
    full horizon at the end of the series are dropped: the label does not exist yet.
    """
    n = len(close)
    rows = []
    for i, a in zip(events, target, strict=True):
        end = i + horizon
        if end >= n or not np.isfinite(a) or a <= 0:
            continue
        path = close[i + 1 : end + 1] / close[i] - 1
        if np.isnan(path).any():
            continue
        above = np.nonzero(path >= pt * a)[0]
        below = np.nonzero(path <= -sl * a)[0]
        j_up = above[0] if len(above) else horizon
        j_dn = below[0] if len(below) else horizon
        if j_up < j_dn:
            j, touch = j_up, 'ganho'
        elif j_dn < j_up:
            j, touch = j_dn, 'stop'
        else:
            j, touch = horizon - 1, 'prazo'
        rows.append((i, i + 1 + j, path[j], touch))
    return pd.DataFrame(rows, columns=['i0', 'i1', 'retorno', 'toque'])


def average_uniqueness(i0, i1, n):
    """Average uniqueness of each label: mean of 1/c_t over the label's
    life, with c_t = number of labels active on session t (same asset)."""
    c = np.zeros(n + 1)
    np.add.at(c, i0 + 1, 1)
    np.add.at(c, i1 + 1, -1)
    conc = np.cumsum(c)[:n]
    inv = np.where(conc > 0, 1 / np.maximum(conc, 1), 0)
    cum = np.concatenate([[0], np.cumsum(inv)])
    return (cum[i1 + 1] - cum[i0 + 1]) / (i1 - i0)
