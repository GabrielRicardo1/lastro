"""Tesouro Transparente: taxas e preços diários dos títulos do Tesouro Direto.
É a base da curva de juros nominal (prefixados), real (IPCA+) e da inflação
implícita."""

import io

import pandas as pd

from .. import db
from ..registro import tarefa
from .http import em_cache

URL = (
    'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/'
    'resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv'
)


@tarefa('Tesouro Transparente', 'raw.tesouro_taxas')
def taxas():
    bruto = em_cache('tesouro/precotaxatesourodireto.csv', URL, timeout=600, renovar=True)
    df = pd.read_csv(io.BytesIO(bruto), sep=';', decimal=',', encoding='latin-1', dtype={'Tipo Titulo': str})
    df.columns = [
        'tipo_titulo',
        'data_vencimento',
        'data_base',
        'taxa_compra',
        'taxa_venda',
        'pu_compra',
        'pu_venda',
        'pu_base',
    ]
    return db.gravar(df, 'tesouro_taxas')
