"""Banco Central: séries do SGS e expectativas do boletim Focus (Olinda)."""

import json
import logging
from datetime import date

import pandas as pd

from .. import db
from ..config import FIM, INICIO
from ..registro import tarefa
from .http import baixar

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


def _sgs(codigo, inicio, fim):
    # a API limita consultas diárias a 10 anos: busca em blocos
    partes, ini = [], inicio
    while ini <= fim:
        fim_bloco = min(date(ini.year + 9, 12, 31), fim)
        url = (
            f'https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json'
            f'&dataInicial={ini:%d/%m/%Y}&dataFinal={fim_bloco:%d/%m/%Y}'
        )
        partes += json.loads(baixar(url))
        ini = date(fim_bloco.year + 1, 1, 1)
    return partes


@tarefa('BCB SGS', 'raw.bcb_sgs')
def sgs():
    linhas = []
    for codigo, (nome, descricao, unidade) in SERIES.items():
        for p in _sgs(codigo, INICIO, FIM):
            linhas.append(
                {
                    'codigo_sgs': codigo,
                    'serie': nome,
                    'descricao': descricao,
                    'unidade': unidade,
                    'data': p['data'],
                    'valor': float(p['valor']),
                }
            )
    return db.gravar(pd.DataFrame(linhas), 'bcb_sgs')


FOCUS_INDICADORES = ['IPCA', 'Selic', 'PIB Total', 'Câmbio']


@tarefa('BCB Focus', 'raw.bcb_focus')
def focus():
    base = 'https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata'
    partes = []
    for ind in FOCUS_INDICADORES:
        filtro = f"Indicador eq '{ind}' and Data ge '2018-01-01' and baseCalculo eq 0"
        url = (
            f'{base}/ExpectativasMercadoAnuais?$filter={filtro}'
            '&$select=Indicador,Data,DataReferencia,Media,Mediana,DesvioPadrao,Minimo,Maximo,numeroRespondentes'
            '&$format=json&$top=100000'
        ).replace(' ', '%20')
        partes += json.loads(baixar(url, timeout=300))['value']
    df = pd.DataFrame(partes).rename(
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
    return db.gravar(df, 'bcb_focus')
