"""Central Bank of Brazil: SGS time series and Focus survey expectations (Olinda API)."""

import json
import logging
from datetime import date

import pandas as pd

from .. import db
from ..config import END, START
from ..runlog import task
from .http import download

log = logging.getLogger('lastro.bcb')

SERIES = {
    12: ('cdi', 'CDI diário', '% a.d.'),
    11: ('selic', 'Selic diária', '% a.d.'),
    432: ('selic_meta', 'Meta Selic (Copom)', '% a.a.'),
    433: ('ipca', 'IPCA mensal', '% a.m.'),
    13522: ('ipca_12m', 'IPCA acumulado em 12 meses', '%'),
    189: ('igpm', 'IGP-M mensal', '% a.m.'),
    1: ('dolar', 'Dólar PTAX venda', 'R$/US$'),
    21619: ('euro', 'Euro PTAX venda', 'R$/EUR'),
}


def _sgs(code, start, end):
    # the API limits daily series to 10 years per request: fetch in blocks
    parts, first = [], start
    while first <= end:
        block_end = min(date(first.year + 9, 12, 31), end)
        url = (
            f'https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados?formato=json'
            f'&dataInicial={first:%d/%m/%Y}&dataFinal={block_end:%d/%m/%Y}'
        )
        parts += json.loads(download(url))
        first = date(block_end.year + 1, 1, 1)
    return parts


@task('BCB SGS', 'raw.bcb_sgs')
def sgs():
    rows = []
    for code, (name, description, unit) in SERIES.items():
        for p in _sgs(code, START, END):
            rows.append(
                {
                    'codigo_sgs': code,
                    'serie': name,
                    'descricao': description,
                    'unidade': unit,
                    'data': p['data'],
                    'valor': float(p['valor']),
                }
            )
    return db.write(pd.DataFrame(rows), 'bcb_sgs')


FOCUS_INDICATORS = ['IPCA', 'Selic', 'PIB Total', 'Câmbio']


@task('BCB Focus', 'raw.bcb_focus')
def focus():
    base = 'https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata'
    parts = []
    for ind in FOCUS_INDICATORS:
        odata_filter = f"Indicador eq '{ind}' and Data ge '2018-01-01' and baseCalculo eq 0"
        url = (
            f'{base}/ExpectativasMercadoAnuais?$filter={odata_filter}'
            '&$select=Indicador,Data,DataReferencia,Media,Mediana,DesvioPadrao,Minimo,Maximo,numeroRespondentes'
            '&$format=json&$top=100000'
        ).replace(' ', '%20')
        parts += json.loads(download(url, timeout=300))['value']
    df = pd.DataFrame(parts).rename(
        columns={
            'Indicador': 'indicador',
            'Data': 'data',
            'DataReferencia': 'ano_referencia',
            'Media': 'media',
            'Mediana': 'mediana',
            'DesvioPadrao': 'desvio_padrao',
            'Minimo': 'minimo',
            'Maximo': 'maximo',
            'numeroRespondentes': 'respondentes',
        }
    )
    return db.write(df, 'bcb_focus')
