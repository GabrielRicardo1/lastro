"""Tesouro Transparente: daily rates and prices of Tesouro Direto bonds.
This is the base for the nominal (fixed-rate), real (IPCA+) and breakeven
inflation curves."""

import io

import pandas as pd

from .. import db
from ..runlog import task
from .http import cached

URL = (
    'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/'
    'resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv'
)


@task('Tesouro Transparente', 'raw.tesouro_taxas', name='taxas')
def rates():
    raw = cached('tesouro/precotaxatesourodireto.csv', URL, timeout=600, refresh=True)
    df = pd.read_csv(io.BytesIO(raw), sep=';', decimal=',', encoding='latin-1', dtype={'Tipo Titulo': str})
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
    return db.write(df, 'tesouro_taxas')
