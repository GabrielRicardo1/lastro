"""Amostragem de eventos e rótulos (López de Prado, Advances in Financial
Machine Learning, caps. 2 a 4).

- filtro CUSUM: só vira evento quando o preço andou o suficiente desde o último;
- barreira tripla: o rótulo é o que acontece primeiro entre alvo de ganho,
  stop e prazo máximo, com alvos proporcionais à volatilidade do momento;
- unicidade média: rótulos que se sobrepõem no tempo carregam informação
  repetida e recebem peso menor no treino.
"""

import numpy as np
import pandas as pd


def volatilidade_diaria(fech, span=50):
    r = np.log(fech).diff()
    return r.ewm(span=span, min_periods=span).std()


def cusum(log_preco, limite):
    """Posições em que a soma acumulada dos log-retornos (positiva ou negativa)
    passa do limite. limite pode variar no tempo (array do mesmo tamanho)."""
    d = np.diff(log_preco, prepend=np.nan)
    h = np.broadcast_to(np.asarray(limite, dtype=float), d.shape)
    s_pos = s_neg = 0.0
    eventos = []
    for i in range(1, len(d)):
        if np.isnan(d[i]) or np.isnan(h[i]):
            continue
        s_pos = max(0.0, s_pos + d[i])
        s_neg = min(0.0, s_neg + d[i])
        if s_neg < -h[i]:
            s_neg = 0.0
            eventos.append(i)
        elif s_pos > h[i]:
            s_pos = 0.0
            eventos.append(i)
    return np.array(eventos, dtype=int)


def barreira_tripla(fech, eventos, alvo, horizonte, pt=1.0, sl=1.0):
    """Para cada evento i (posição no array de preços), percorre os próximos
    `horizonte` pregões e devolve o primeiro toque.

    alvo: retorno de referência de cada evento (ex.: vol diária x raiz do prazo).
    Retorna DataFrame com i0, i1 (posição de saída), retorno e toque
    ('ganho', 'stop', 'prazo'). Eventos sem prazo completo no fim da série
    são descartados: o rótulo ainda não existe.
    """
    n = len(fech)
    linhas = []
    for i, a in zip(eventos, alvo, strict=True):
        fim = i + horizonte
        if fim >= n or not np.isfinite(a) or a <= 0:
            continue
        caminho = fech[i + 1 : fim + 1] / fech[i] - 1
        if np.isnan(caminho).any():
            continue
        acima = np.nonzero(caminho >= pt * a)[0]
        abaixo = np.nonzero(caminho <= -sl * a)[0]
        j_up = acima[0] if len(acima) else horizonte
        j_dn = abaixo[0] if len(abaixo) else horizonte
        if j_up < j_dn:
            j, toque = j_up, 'ganho'
        elif j_dn < j_up:
            j, toque = j_dn, 'stop'
        else:
            j, toque = horizonte - 1, 'prazo'
        linhas.append((i, i + 1 + j, caminho[j], toque))
    return pd.DataFrame(linhas, columns=['i0', 'i1', 'retorno', 'toque'])


def unicidade_media(i0, i1, n):
    """Unicidade média de cada rótulo: média de 1/c_t ao longo da vida do
    rótulo, com c_t = número de rótulos ativos no pregão t (mesmo ativo)."""
    c = np.zeros(n + 1)
    np.add.at(c, i0 + 1, 1)
    np.add.at(c, i1 + 1, -1)
    conc = np.cumsum(c)[:n]
    inv = np.where(conc > 0, 1 / np.maximum(conc, 1), 0)
    acum = np.concatenate([[0], np.cumsum(inv)])
    return (acum[i1 + 1] - acum[i0 + 1]) / (i1 - i0)
