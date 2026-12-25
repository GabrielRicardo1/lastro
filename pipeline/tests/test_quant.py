import numpy as np
import pandas as pd
import pytest

from lastro.quant import backtest as bt
from lastro.quant import indicators as ind
from lastro.quant import labeling, risk, validation


def test_triple_barrier_hits_profit_stop_and_time_limit():
    prices = np.array([100, 101, 103, 106, 100, 99, 96, 95, 100, 100, 100, 100.0])
    lab = labeling.triple_barrier(prices, np.array([0, 3, 8]), np.array([0.05, 0.05, 0.05]), horizon=3)
    assert list(lab['toque']) == ['ganho', 'stop', 'prazo']
    assert list(lab['i1']) == [3, 4, 11]  # 106 -> 100 already crosses the 5% stop the next day
    assert lab['retorno'].iloc[0] == pytest.approx(0.06)


def test_triple_barrier_drops_incomplete_label():
    prices = np.linspace(100, 110, 10)
    lab = labeling.triple_barrier(prices, np.array([8]), np.array([0.5]), horizon=5)
    assert lab.empty


def test_cusum_fires_when_moves_accumulate():
    lp = np.log(np.array([100, 100.5, 101, 101.5, 102.1, 102.2, 102.3]))
    ev = labeling.cusum(lp, 0.015)
    assert list(ev) == [4]


def test_average_uniqueness():
    # two identical, overlapping labels split the information: uniqueness 1/2
    u = labeling.average_uniqueness(np.array([0, 0, 5]), np.array([3, 3, 7]), 10)
    assert u == pytest.approx([0.5, 0.5, 1.0])


def test_purged_folds_do_not_leak():
    dates = pd.bdate_range('2020-01-01', periods=300).values
    t0 = np.repeat(dates, 2)
    t1 = t0 + np.timedelta64(10, 'D')
    for walk in (False, True):
        for tr, te in validation.purged_folds(t0, t1, n_folds=5, embargo=0.02, walk_forward=walk):
            first, last = t0[te].min(), t1[te].max()
            # no training label touches the interval covered by the test fold
            assert not np.any((t1[tr] >= first) & (t0[tr] <= last))
            if walk:
                assert t1[tr].max() < first


def test_kupiec_accepts_right_rate_and_rejects_wrong_one():
    _, p_ok = risk.kupiec(10, 1000, 0.01)
    _, p_bad = risk.kupiec(30, 1000, 0.01)
    assert p_ok > 0.9
    assert p_bad < 0.001


def test_historical_var_uses_only_the_past():
    r = pd.Series(np.random.default_rng(3).normal(0, 0.02, 400))
    v = risk.historical_var(r, 0.99)
    # the forecast for day t comes from the 250 sessions up to t-1
    assert v.iloc[300] == pytest.approx(-np.quantile(r.values[50:300], 0.01))
    assert v.iloc[:250].isna().all()


def test_deflated_sharpe_falls_with_more_trials():
    rng = np.random.default_rng(1)
    r = rng.normal(0.0005, 0.01, 1500)
    few = bt.deflated_sharpe(r, rng.normal(0, 0.02, 2))
    many = bt.deflated_sharpe(r, rng.normal(0, 0.02, 200))
    assert many < few


def test_rsi_extremes():
    up = pd.Series(np.arange(1, 40, dtype=float))
    assert ind.rsi(up, 14).iloc[-1] == pytest.approx(100)
    down = pd.Series(np.arange(40, 1, -1, dtype=float))
    assert ind.rsi(down, 14).iloc[-1] == pytest.approx(0)


def test_trade_portfolio_earns_cdi_when_empty():
    idx = pd.bdate_range('2024-01-01', periods=5)
    ret = pd.DataFrame({'AAAA3': [0.0, 0.01, 0.02, -0.01, 0.0]}, index=idx)
    cdi = pd.Series(0.0004, index=idx)
    ops = pd.DataFrame({'ticker': ['AAAA3'], 'i0': [0], 'i1': [2]})
    r, _ = bt.trade_portfolio(ops, ret, cdi, slots=1, cost=0.001)
    assert r.iloc[0] == pytest.approx(0.0004)
    assert r.iloc[1] == pytest.approx(0.01 - 0.001)  # enters: stock return minus cost
    assert r.iloc[2] == pytest.approx(0.02 - 0.001)  # exits at the close of i1
    assert r.iloc[3] == pytest.approx(0.0004)


def test_vol_matched_mix_hits_the_target_volatility():
    rng = np.random.default_rng(3)
    idx = pd.bdate_range('2020-01-01', periods=1000)
    ibov = pd.Series(rng.normal(0.0004, 0.015, len(idx)), index=idx)
    cdi = pd.Series(0.0004 + rng.normal(0, 0.00002, len(idx)), index=idx)
    target = 0.009
    w, mix = bt.vol_matched_mix(ibov, cdi, target)
    assert mix.std(ddof=1) == pytest.approx(target, rel=1e-9)
    assert 0.55 < w < 0.65  # about 0.009 / 0.015
    assert mix.iloc[10] == pytest.approx(cdi.iloc[10] + w * (ibov.iloc[10] - cdi.iloc[10]))


def test_vol_matched_mix_stays_between_cash_and_risky():
    idx = pd.bdate_range('2020-01-01', periods=300)
    ibov = pd.Series(np.random.default_rng(4).normal(0, 0.01, len(idx)), index=idx)
    cdi = pd.Series(0.0004, index=idx)
    assert bt.vol_matched_mix(ibov, cdi, 0.05)[0] == 1.0  # more risk than the index has: all in the index
    assert bt.vol_matched_mix(ibov, cdi, 0.0)[0] == pytest.approx(0.0, abs=1e-12)
