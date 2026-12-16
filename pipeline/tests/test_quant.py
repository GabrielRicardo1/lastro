import numpy as np
import pandas as pd
import pytest

from lastro.quant import backtest as bt
from lastro.quant import indicadores as ind
from lastro.quant import risco, rotulos, validacao


def test_barreira_tripla_toca_ganho_stop_e_prazo():
    precos = np.array([100, 101, 103, 106, 100, 99, 96, 95, 100, 100, 100, 100.0])
    rot = rotulos.barreira_tripla(precos, np.array([0, 3, 8]), np.array([0.05, 0.05, 0.05]), horizonte=3)
    assert list(rot['toque']) == ['ganho', 'stop', 'prazo']
    assert list(rot['i1']) == [3, 4, 11]      # 106 -> 100 já passa do stop de 5% no dia seguinte
    assert rot['retorno'].iloc[0] == pytest.approx(0.06)


def test_barreira_tripla_descarta_rotulo_incompleto():
    precos = np.linspace(100, 110, 10)
    rot = rotulos.barreira_tripla(precos, np.array([8]), np.array([0.5]), horizonte=5)
    assert rot.empty


def test_cusum_dispara_quando_acumula():
    lp = np.log(np.array([100, 100.5, 101, 101.5, 102.1, 102.2, 102.3]))
    ev = rotulos.cusum(lp, 0.015)
    assert list(ev) == [4]


def test_unicidade_media():
    # dois rótulos iguais e sobrepostos dividem a informação: unicidade 1/2
    u = rotulos.unicidade_media(np.array([0, 0, 5]), np.array([3, 3, 7]), 10)
    assert u == pytest.approx([0.5, 0.5, 1.0])


def test_dobras_purgadas_sem_vazamento():
    datas = pd.bdate_range('2020-01-01', periods=300).values
    t0 = np.repeat(datas, 2)
    t1 = t0 + np.timedelta64(10, 'D')
    for walk in (False, True):
        for tr, te in validacao.dobras_purgadas(t0, t1, n_dobras=5, embargo=0.02, walk_forward=walk):
            ini, fim = t0[te].min(), t1[te].max()
            # nenhum rótulo de treino encosta no intervalo coberto pelo teste
            assert not np.any((t1[tr] >= ini) & (t0[tr] <= fim))
            if walk:
                assert t1[tr].max() < ini


def test_kupiec_aceita_taxa_certa_e_rejeita_errada():
    _, p_ok = risco.kupiec(10, 1000, 0.01)
    _, p_ruim = risco.kupiec(30, 1000, 0.01)
    assert p_ok > 0.9
    assert p_ruim < 0.001


def test_var_historico_usa_so_o_passado():
    r = pd.Series(np.random.default_rng(3).normal(0, 0.02, 400))
    v = risco.var_historico(r, 0.99)
    # a previsão para o dia t sai dos 250 pregões até t-1
    assert v.iloc[300] == pytest.approx(-np.quantile(r.values[50:300], 0.01))
    assert v.iloc[:250].isna().all()


def test_sharpe_deflacionado_cai_com_mais_tentativas():
    rng = np.random.default_rng(1)
    r = rng.normal(0.0005, 0.01, 1500)
    poucas = bt.sharpe_deflacionado(r, rng.normal(0, 0.02, 2))
    muitas = bt.sharpe_deflacionado(r, rng.normal(0, 0.02, 200))
    assert muitas < poucas


def test_rsi_extremos():
    sobe = pd.Series(np.arange(1, 40, dtype=float))
    assert ind.rsi(sobe, 14).iloc[-1] == pytest.approx(100)
    cai = pd.Series(np.arange(40, 1, -1, dtype=float))
    assert ind.rsi(cai, 14).iloc[-1] == pytest.approx(0)


def test_carteira_de_operacoes_cdi_quando_vazia():
    idx = pd.bdate_range('2024-01-01', periods=5)
    ret = pd.DataFrame({'AAAA3': [0.0, 0.01, 0.02, -0.01, 0.0]}, index=idx)
    cdi = pd.Series(0.0004, index=idx)
    ops = pd.DataFrame({'ticker': ['AAAA3'], 'i0': [0], 'i1': [2]})
    r, _ = bt.carteira_de_operacoes(ops, ret, cdi, vagas=1, custo=0.001)
    assert r.iloc[0] == pytest.approx(0.0004)
    assert r.iloc[1] == pytest.approx(0.01 - 0.001)      # entra: retorno do papel menos custo
    assert r.iloc[2] == pytest.approx(0.02 - 0.001)      # sai no fechamento de i1
    assert r.iloc[3] == pytest.approx(0.0004)
