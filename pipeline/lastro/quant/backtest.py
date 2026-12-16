"""Backtest com custos e métricas de desempenho, incluindo o Sharpe
probabilístico (PSR) e o deflacionado (DSR) de Bailey e López de Prado (2014).

Convenções:
- o sinal é calculado com o fechamento de t e a posição vale a partir de t+1;
- capital fora de ações rende CDI (no Brasil o caixa não é zero);
- custo por lado de 10 bps: emolumentos e liquidação da B3 (~0,03%) mais
  derrapagem estimada; corretagem zero, como na maioria das corretoras hoje.
"""

import numpy as np
import pandas as pd
from scipy import stats

CUSTO_LADO = 0.0010
EULER = 0.5772156649


def sharpe_probabilistico(sr, sr_ref, n, assimetria, curtose):
    """P(SR verdadeiro > sr_ref) dado o SR observado em n períodos (não anualizado).
    curtose aqui é a de Pearson (normal = 3)."""
    den = np.sqrt(max(1e-12, 1 - assimetria * sr + (curtose - 1) / 4 * sr**2))
    return float(stats.norm.cdf((sr - sr_ref) * np.sqrt(n - 1) / den))


def sharpe_minimo_esperado(srs_tentativas):
    """Maior SR que se esperaria só por sorte entre N tentativas sem habilidade."""
    srs = np.asarray(srs_tentativas, dtype=float)
    n = len(srs)
    if n < 2:
        return 0.0
    dp = srs.std(ddof=1)
    return float(dp * ((1 - EULER) * stats.norm.ppf(1 - 1 / n) + EULER * stats.norm.ppf(1 - 1 / (n * np.e))))


def sharpe_deflacionado(r_excesso, srs_tentativas):
    r = np.asarray(r_excesso, dtype=float)
    r = r[~np.isnan(r)]
    sr = r.mean() / r.std(ddof=1)
    return sharpe_probabilistico(
        sr, sharpe_minimo_esperado(srs_tentativas), len(r), stats.skew(r), stats.kurtosis(r, fisher=False)
    )


def sr_diario(r, rf):
    ex = (r - rf.reindex(r.index).fillna(0)).dropna()
    return float(ex.mean() / ex.std(ddof=1))


def metricas(r, rf, giro=None, srs_tentativas=None, freq=252):
    r = r.dropna()
    rf = rf.reindex(r.index).fillna(0)
    ex = r - rf
    idx = (1 + r).cumprod()
    anos = len(r) / freq
    dd = idx / idx.cummax() - 1
    cagr = idx.iloc[-1] ** (1 / anos) - 1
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
        'psr': sharpe_probabilistico(sr, 0, len(ex), stats.skew(ex), stats.kurtosis(ex, fisher=False)),
        'giro_anual': giro.reindex(r.index).fillna(0).sum() / anos if giro is not None else np.nan,
        'dsr': np.nan,
        'tentativas': np.nan,
    }
    if srs_tentativas is not None and len(srs_tentativas) > 1:
        m['dsr'] = sharpe_deflacionado(ex.values, srs_tentativas)
        m['tentativas'] = len(srs_tentativas)
    return m


def cruzamento(sinal, ret, cdi, custo=CUSTO_LADO):
    """Carteira igual-ponderada das estratégias por ativo: comprado quando o
    sinal é 1, em CDI quando é 0. Devolve retorno diário e giro diário."""
    pos = sinal.shift(1)
    cdi_l = pd.DataFrame({t: cdi for t in ret.columns}).reindex(ret.index)
    troca = pos.diff().abs()
    r_ativo = pos * ret + (1 - pos) * cdi_l - custo * troca.fillna(0)
    valido = pos.notna() & ret.notna()
    r_ativo = r_ativo.where(valido)
    return r_ativo.mean(axis=1), troca.where(valido).mean(axis=1)


def igual_ponderada(ret):
    return ret.mean(axis=1)


def carteira_de_operacoes(ops, ret, cdi, vagas=20, custo=CUSTO_LADO):
    """Executa operações (ticker, i0, i1) sobre o painel de retornos.

    Cada operação ocupa uma vaga de 1/vagas do capital (ou 1/n se houver mais
    operações abertas que vagas); o que sobra fica no CDI. Entra no fechamento
    de i0 e sai no fechamento de i1, pagando custo nas duas pontas."""
    n = len(ret.index)
    col = {t: k for k, t in enumerate(ret.columns)}
    R = np.nan_to_num(ret.values)
    ativos = np.zeros(n + 1)
    for i0, i1 in zip(ops['i0'], ops['i1'], strict=True):
        ativos[i0 + 1] += 1
        ativos[i1 + 1] -= 1
    ativos = np.cumsum(ativos)[:n]
    peso = 1 / np.maximum(vagas, ativos)
    soma = np.zeros(n)
    custos = np.zeros(n)
    for t, i0, i1 in zip(ops['ticker'], ops['i0'], ops['i1'], strict=True):
        d = slice(i0 + 1, i1 + 1)
        soma[d] += peso[d] * R[d, col[t]]
        custos[i0 + 1] += peso[i0 + 1] * custo
        custos[i1] += peso[i1] * custo
    alocado = ativos * peso
    giro = pd.Series(custos / custo, index=ret.index)
    r = soma + (1 - alocado) * cdi.reindex(ret.index).fillna(0).values - custos
    return pd.Series(r, index=ret.index), giro
