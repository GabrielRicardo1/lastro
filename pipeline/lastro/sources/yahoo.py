"""Yahoo Finance: só o que não existe em fonte oficial gratuita
(índices internacionais, commodities, cripto e o nível do Ibovespa) e o preço
ajustado do Yahoo, usado apenas para conferir o retorno total calculado a partir
da B3. Não é fonte primária de nada que aparece como dado da B3."""

import logging

import pandas as pd
import yfinance as yf

from .. import db
from ..config import FIM, INICIO
from ..registro import tarefa

log = logging.getLogger('lastro.yahoo')

GLOBAIS = {
    '^BVSP': ('Ibovespa', 'indice_br', 'BRL'),
    '^GSPC': ('S&P 500', 'indice_global', 'USD'),
    '^IXIC': ('Nasdaq Composite', 'indice_global', 'USD'),
    '^STOXX50E': ('Euro Stoxx 50', 'indice_global', 'EUR'),
    '^N225': ('Nikkei 225', 'indice_global', 'JPY'),
    '000001.SS': ('Shanghai Composite', 'indice_global', 'CNY'),
    'EWZ': ('iShares MSCI Brazil (EWZ)', 'indice_global', 'USD'),
    '^VIX': ('VIX', 'volatilidade', 'pontos'),
    'BZ=F': ('Petróleo Brent', 'commodity', 'USD'),
    'TIO=F': ('Minério de ferro 62%', 'commodity', 'USD'),
    'GC=F': ('Ouro', 'commodity', 'USD'),
    'BTC-USD': ('Bitcoin', 'cripto', 'USD'),
    '^TNX': ('Treasury 10 anos', 'juros_global', '% a.a.'),
}


def _baixar(tickers, auto_adjust):
    df = yf.download(
        tickers,
        start=str(INICIO),
        end=str(FIM + pd.Timedelta(days=1)),
        auto_adjust=auto_adjust,
        progress=False,
        threads=False,
        group_by='column',
    )
    return df


@tarefa('Yahoo Finance', 'raw.yahoo_global')
def globais():
    df = _baixar(list(GLOBAIS), auto_adjust=True)
    linhas = []
    for t, (nome, grupo, moeda) in GLOBAIS.items():
        s = df['Close'][t].dropna()
        if s.empty:
            log.warning('sem dados no Yahoo: %s', t)
            continue
        linhas.append(
            pd.DataFrame(
                {'codigo': t, 'nome': nome, 'grupo': grupo, 'moeda': moeda, 'data': s.index, 'fechamento': s.values}
            )
        )
    return db.gravar(pd.concat(linhas), 'yahoo_global')


@tarefa('Yahoo Finance', 'raw.yahoo_evento')
def eventos(tickers):
    """Desdobramentos, grupamentos e bonificações registrados no Yahoo.
    Complementa o cadastro da B3, que não traz parte dos eventos antigos.
    No dbt só entra o evento que o salto de preço do COTAHIST confirma."""
    linhas = []
    for t in tickers:
        try:
            s = yf.Ticker(f'{t}.SA').splits
        except Exception as e:
            log.warning('sem eventos no Yahoo para %s: %s', t, e)
            continue
        for d, v in s.items():
            linhas.append({'ticker': t, 'data_ex': d.date(), 'multiplicador': float(v)})
    return db.gravar(pd.DataFrame(linhas), 'yahoo_evento')


@tarefa('Yahoo Finance', 'raw.yahoo_provento')
def proventos(tickers):
    """Rendimentos de FIIs. A B3 só expõe os últimos 12 meses no cadastro do
    fundo; o histórico anterior vem daqui, marcado como fonte complementar."""
    linhas = []
    for t in tickers:
        try:
            s = yf.Ticker(f'{t}.SA').dividends
        except Exception as e:
            log.warning('sem proventos no Yahoo para %s: %s', t, e)
            continue
        for d, v in s.items():
            linhas.append({'ticker': t, 'data_ex': d.date(), 'valor': float(v)})
    return db.gravar(pd.DataFrame(linhas), 'yahoo_provento')


@tarefa('Yahoo Finance', 'raw.yahoo_ajustado')
def ajustados(tickers):
    df = _baixar([f'{t}.SA' for t in tickers], auto_adjust=True)['Close']
    df.columns = [c.removesuffix('.SA') for c in df.columns]
    longo = df.stack().rename('fechamento_ajustado').reset_index()
    longo.columns = ['data', 'ticker', 'fechamento_ajustado']
    return db.gravar(longo, 'yahoo_ajustado')
