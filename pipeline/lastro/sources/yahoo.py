"""Yahoo Finance: only what has no free official source (international
indices, commodities, crypto and the Ibovespa level) and the Yahoo adjusted
price, used only to check the total return computed from B3 data. It is not
the primary source of anything shown as B3 data."""

import logging

import pandas as pd
import yfinance as yf

from .. import db
from ..config import END, START
from ..runlog import task

log = logging.getLogger('lastro.yahoo')

GLOBAL_TICKERS = {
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


def _download(tickers, auto_adjust):
    df = yf.download(
        tickers,
        start=str(START),
        end=str(END + pd.Timedelta(days=1)),
        auto_adjust=auto_adjust,
        progress=False,
        threads=False,
        group_by='column',
    )
    return df


@task('Yahoo Finance', 'raw.yahoo_global', name='globais')
def global_assets():
    df = _download(list(GLOBAL_TICKERS), auto_adjust=True)
    frames = []
    for t, (name, group, currency) in GLOBAL_TICKERS.items():
        s = df['Close'][t].dropna()
        if s.empty:
            log.warning('no Yahoo data: %s', t)
            continue
        frames.append(
            pd.DataFrame(
                {'codigo': t, 'nome': name, 'grupo': group, 'moeda': currency, 'data': s.index, 'fechamento': s.values}
            )
        )
    return db.write(pd.concat(frames), 'yahoo_global')


@task('Yahoo Finance', 'raw.yahoo_evento', name='eventos')
def corporate_events(tickers):
    """Splits, reverse splits and stock dividends recorded by Yahoo.
    Complements the B3 company record, which misses some older events.
    In dbt an event only counts when the COTAHIST price jump confirms it."""
    rows = []
    for t in tickers:
        try:
            s = yf.Ticker(f'{t}.SA').splits
        except Exception as e:
            log.warning('no Yahoo events for %s: %s', t, e)
            continue
        for d, v in s.items():
            rows.append({'ticker': t, 'data_ex': d.date(), 'multiplicador': float(v)})
    return db.write(pd.DataFrame(rows), 'yahoo_evento')


@task('Yahoo Finance', 'raw.yahoo_provento', name='proventos')
def dividends(tickers):
    """FII distributions. B3 only exposes the last 12 months in the fund
    record; earlier history comes from here, flagged as a complementary source."""
    rows = []
    for t in tickers:
        try:
            s = yf.Ticker(f'{t}.SA').dividends
        except Exception as e:
            log.warning('no Yahoo dividends for %s: %s', t, e)
            continue
        for d, v in s.items():
            rows.append({'ticker': t, 'data_ex': d.date(), 'valor': float(v)})
    return db.write(pd.DataFrame(rows), 'yahoo_provento')


@task('Yahoo Finance', 'raw.yahoo_ajustado', name='ajustados')
def adjusted_closes(tickers):
    df = _download([f'{t}.SA' for t in tickers], auto_adjust=True)['Close']
    df.columns = [c.removesuffix('.SA') for c in df.columns]
    long = df.stack().rename('fechamento_ajustado').reset_index()
    long.columns = ['data', 'ticker', 'fechamento_ajustado']
    return db.write(long, 'yahoo_ajustado')
