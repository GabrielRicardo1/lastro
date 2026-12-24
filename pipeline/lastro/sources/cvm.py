"""CVM open data: standardized annual (DFP) and quarterly (ITR) statements.

Only the latest version of each filing and only the current fiscal year
(ORDEM_EXERC = 'ÚLTIMO'), for the companies in the universe. The ITR income
statement is year-to-date; turning it into single quarters is done in dbt."""

import io
import logging
import zipfile

import pandas as pd

from .. import db
from ..config import END, YEARS
from ..runlog import task
from .http import cached

log = logging.getLogger('lastro.cvm')

BASE = 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC'
STATEMENTS = ['DRE', 'BPA', 'BPP', 'DFC_MI', 'DFC_MD']
COLUMNS = [
    'CNPJ_CIA',
    'CD_CVM',
    'DENOM_CIA',
    'DT_REFER',
    'VERSAO',
    'GRUPO_DFP',
    'ESCALA_MOEDA',
    'DT_INI_EXERC',
    'DT_FIM_EXERC',
    'CD_CONTA',
    'DS_CONTA',
    'VL_CONTA',
]


def _read(doc, year, cvm_codes):
    current = year >= END.year
    raw = cached(
        f'cvm/{doc}_{year}.zip', f'{BASE}/{doc.upper()}/DADOS/{doc}_cia_aberta_{year}.zip', timeout=600, refresh=current
    )
    parts = []
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for stmt in STATEMENTS:
            for scope in ['con', 'ind']:
                name = f'{doc}_cia_aberta_{stmt}_{scope}_{year}.csv'
                if name not in z.namelist():
                    continue
                df = pd.read_csv(z.open(name), sep=';', encoding='latin-1', dtype=str)
                df = df[(df['ORDEM_EXERC'] == 'ÚLTIMO') & df['CD_CVM'].astype(int).isin(cvm_codes)]
                df = df.reindex(columns=COLUMNS)
                df['demonstracao'] = stmt
                df['escopo'] = scope
                parts.append(df)
    df = pd.concat(parts, ignore_index=True)
    df['documento'] = doc.upper()
    df['ano_arquivo'] = year
    df.columns = [c.lower() for c in df.columns]
    df['vl_conta'] = pd.to_numeric(df['vl_conta'])
    df['cd_cvm'] = df['cd_cvm'].astype(int)
    return df


@task('CVM DFP/ITR', 'raw.cvm_demonstracao', name='demonstracoes')
def statements(cvm_codes, years=None):
    total = 0
    for year in years or YEARS:
        for doc in ['dfp', 'itr']:
            try:
                df = _read(doc, year, set(cvm_codes))
            except Exception as e:
                log.warning('%s %s unavailable: %s', doc, year, e)
                continue
            total += db.write(
                df, 'cvm_demonstracao', replace_where='documento = %s and ano_arquivo = %s', params=(doc.upper(), year)
            )
    return total


@task('CVM DFP/ITR', 'raw.cvm_composicao_capital', name='composicao_capital')
def share_capital(cvm_codes, years=None):
    """Share count by class in each filing. It only comes with the CNPJ;
    the CVM code is recovered from the statements already loaded."""
    cnpjs = db.query('select distinct cnpj_cia, cd_cvm from raw.cvm_demonstracao')
    cnpjs = cnpjs[cnpjs['cd_cvm'].isin(set(cvm_codes))]
    parts = []
    for year in years or YEARS:
        for doc in ['dfp', 'itr']:
            path = f'cvm/{doc}_{year}.zip'
            try:
                raw = cached(
                    path, f'{BASE}/{doc.upper()}/DADOS/{doc}_cia_aberta_{year}.zip', timeout=600, refresh=False
                )
            except Exception as e:
                log.warning('%s %s unavailable: %s', doc, year, e)
                continue
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                name = f'{doc}_cia_aberta_composicao_capital_{year}.csv'
                if name not in z.namelist():
                    continue
                df = pd.read_csv(z.open(name), sep=';', encoding='latin-1', dtype=str)
            df.columns = [c.lower() for c in df.columns]
            df['documento'] = doc.upper()
            parts.append(df)
    df = pd.concat(parts, ignore_index=True).merge(cnpjs, on='cnpj_cia')
    for c in [c for c in df.columns if c.startswith('qt_')]:
        df[c] = pd.to_numeric(df[c])
    return db.write(df, 'cvm_composicao_capital')


@task('CVM DFP/ITR', 'raw.cvm_documento', name='documentos')
def filings(cvm_codes, years=None):
    """Filing index: the date each version was received (DT_RECEB).
    This is what allows multiples without look-ahead: a balance sheet only
    counts from the day it was filed, not from its reference date."""
    parts = []
    for year in years or YEARS:
        for doc in ['dfp', 'itr']:
            try:
                raw = cached(
                    f'cvm/{doc}_{year}.zip',
                    f'{BASE}/{doc.upper()}/DADOS/{doc}_cia_aberta_{year}.zip',
                    timeout=600,
                    refresh=False,
                )
            except Exception as e:
                log.warning('%s %s unavailable: %s', doc, year, e)
                continue
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                df = pd.read_csv(z.open(f'{doc}_cia_aberta_{year}.csv'), sep=';', encoding='latin-1', dtype=str)
            df.columns = [c.lower() for c in df.columns]
            df = df[df['cd_cvm'].astype(int).isin(set(cvm_codes))]
            df['documento'] = doc.upper()
            parts.append(df)
    df = pd.concat(parts, ignore_index=True)
    df['cd_cvm'] = df['cd_cvm'].astype(int)
    return db.write(df, 'cvm_documento')


@task('CVM cadastro', 'raw.cvm_cadastro', name='cadastro')
def registry():
    raw = cached('cvm/cad_cia_aberta.csv', 'https://dados.cvm.gov.br/dados/CIA_ABERTA/CAD/DADOS/cad_cia_aberta.csv')
    df = pd.read_csv(io.BytesIO(raw), sep=';', encoding='latin-1', dtype=str)
    df.columns = [c.lower() for c in df.columns]
    return db.write(df, 'cvm_cadastro')
