"""Indicadores técnicos sobre painéis largos (data x ticker).

O conjunto de features "kaggle" segue o notebook Building an Asset Trading
Strategy (médias exponenciais, ROC, momentum, RSI, estocástico e médias
simples nas janelas 10/30/200 e 21/63/252). Lá as features são níveis de preço
de um único ativo; aqui viram razões e osciladores, sem escala, para que um
mesmo modelo possa ser treinado no painel de ações. Momentum normalizado é o
próprio ROC, então ficou só o ROC.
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
    """RSI com médias simples de ganhos e perdas (como no notebook)."""
    d = s.diff()
    ganho = d.clip(lower=0).rolling(n, min_periods=n).mean()
    perda = (-d.clip(upper=0)).rolling(n, min_periods=n).mean()
    # mesma coisa que 100 - 100 / (1 + ganho/perda), sem dividir por zero sem perdas
    return 100 * ganho / (ganho + perda).replace(0, np.nan)


def estocastico(fech, minima, maxima, n):
    lo = minima.rolling(n, min_periods=n).min()
    hi = maxima.rolling(n, min_periods=n).max()
    k = 100 * (fech - lo) / (hi - lo).replace(0, np.nan)
    return k, k.rolling(3, min_periods=3).mean()


def sinal_cruzamento(fech, curto=10, longo=60):
    """1 quando a média curta está acima da longa, 0 abaixo, NaN no aquecimento."""
    c, lg = sma(fech, curto), sma(fech, longo)
    return (c > lg).astype(float).where(lg.notna())


def features_kaggle(fech, minima, maxima):
    f = {}
    for n in (10, 30, 200):
        f[f'ema{n}'] = fech / ema(fech, n) - 1
    for n in (10, 30):
        f[f'roc{n}'] = roc(fech, n)
    for n in (10, 30, 200):
        f[f'rsi{n}'] = rsi(fech, n)
        f[f'k{n}'], f[f'd{n}'] = estocastico(fech, minima, maxima, n)
    for n in (21, 63, 252):
        f[f'ma{n}'] = fech / sma(fech, n) - 1
    return f


def features_extra(fech, ret, volume, ibov):
    """Volatilidade, retornos passados, distância da máxima, volume anormal e
    regime do mercado. Entram só no meta-modelo."""
    f = {}
    vol20 = ret.rolling(20, min_periods=20).std() * np.sqrt(252)
    f['vol20'] = vol20
    f['vol_razao'] = vol20 / (ret.rolling(120, min_periods=120).std() * np.sqrt(252))
    for n in (5, 20, 60):
        f[f'ret{n}'] = roc(fech, n)
    f['dist_max252'] = fech / fech.rolling(252, min_periods=126).max() - 1
    lv = np.log(volume.where(volume > 0))
    f['volume_z'] = (lv - lv.rolling(60, min_periods=40).mean()) / lv.rolling(60, min_periods=40).std()
    regime = (ibov > sma(ibov, 200)).astype(float).where(sma(ibov, 200).notna())
    f['ibov_acima_mm200'] = pd.DataFrame({t: regime for t in fech.columns}).reindex(fech.index)
    f['ibov_ret20'] = pd.DataFrame({t: roc(ibov, 20) for t in fech.columns}).reindex(fech.index)
    return f


def empilhar(features):
    """{nome: painel largo} -> DataFrame longo indexado por (data, ticker)."""
    return pd.concat({k: v.stack(future_stack=True) for k, v in features.items()}, axis=1)
