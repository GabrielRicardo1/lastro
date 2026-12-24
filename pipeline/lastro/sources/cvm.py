"""CVM dados abertos: demonstrações padronizadas anuais (DFP) e trimestrais (ITR).

Só a versão mais recente de cada documento e só o exercício corrente
(ORDEM_EXERC = 'ÚLTIMO'), das empresas do universo. A DRE do ITR vem
acumulada no ano; a desacumulação para trimestre é feita no dbt."""

import io
import logging
import zipfile

import pandas as pd

from .. import db
from ..config import ANOS, FIM
from ..registro import tarefa
from .http import em_cache

log = logging.getLogger('lastro.cvm')

BASE = 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC'
DEMONSTRACOES = ['DRE', 'BPA', 'BPP', 'DFC_MI', 'DFC_MD']
COLUNAS = [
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


def _ler(doc, ano, codigos_cvm):
    corrente = ano >= FIM.year
    bruto = em_cache(
        f'cvm/{doc}_{ano}.zip', f'{BASE}/{doc.upper()}/DADOS/{doc}_cia_aberta_{ano}.zip', timeout=600, renovar=corrente
    )
    partes = []
    with zipfile.ZipFile(io.BytesIO(bruto)) as z:
        for dem in DEMONSTRACOES:
            for escopo in ['con', 'ind']:
                nome = f'{doc}_cia_aberta_{dem}_{escopo}_{ano}.csv'
                if nome not in z.namelist():
                    continue
                df = pd.read_csv(z.open(nome), sep=';', encoding='latin-1', dtype=str)
                df = df[(df['ORDEM_EXERC'] == 'ÚLTIMO') & df['CD_CVM'].astype(int).isin(codigos_cvm)]
                df = df.reindex(columns=COLUNAS)
                df['demonstracao'] = dem
                df['escopo'] = escopo
                partes.append(df)
    df = pd.concat(partes, ignore_index=True)
    df['documento'] = doc.upper()
    df['ano_arquivo'] = ano
    df.columns = [c.lower() for c in df.columns]
    df['vl_conta'] = pd.to_numeric(df['vl_conta'])
    df['cd_cvm'] = df['cd_cvm'].astype(int)
    return df


@tarefa('CVM DFP/ITR', 'raw.cvm_demonstracao')
def demonstracoes(codigos_cvm, anos=None):
    total = 0
    for ano in anos or ANOS:
        for doc in ['dfp', 'itr']:
            try:
                df = _ler(doc, ano, set(codigos_cvm))
            except Exception as e:
                log.warning('%s %s indisponível: %s', doc, ano, e)
                continue
            total += db.gravar(
                df, 'cvm_demonstracao', substituir_onde='documento = %s and ano_arquivo = %s', params=(doc.upper(), ano)
            )
    return total


@tarefa('CVM DFP/ITR', 'raw.cvm_composicao_capital')
def composicao_capital(codigos_cvm, anos=None):
    """Quantidade de ações por espécie em cada documento. Vem só com CNPJ;
    o código CVM é recuperado das próprias demonstrações já carregadas."""
    cnpjs = db.consultar('select distinct cnpj_cia, cd_cvm from raw.cvm_demonstracao')
    cnpjs = cnpjs[cnpjs['cd_cvm'].isin(set(codigos_cvm))]
    partes = []
    for ano in anos or ANOS:
        for doc in ['dfp', 'itr']:
            caminho = f'cvm/{doc}_{ano}.zip'
            try:
                bruto = em_cache(
                    caminho, f'{BASE}/{doc.upper()}/DADOS/{doc}_cia_aberta_{ano}.zip', timeout=600, renovar=False
                )
            except Exception as e:
                log.warning('%s %s indisponível: %s', doc, ano, e)
                continue
            with zipfile.ZipFile(io.BytesIO(bruto)) as z:
                nome = f'{doc}_cia_aberta_composicao_capital_{ano}.csv'
                if nome not in z.namelist():
                    continue
                df = pd.read_csv(z.open(nome), sep=';', encoding='latin-1', dtype=str)
            df.columns = [c.lower() for c in df.columns]
            df['documento'] = doc.upper()
            partes.append(df)
    df = pd.concat(partes, ignore_index=True).merge(cnpjs, on='cnpj_cia')
    for c in [c for c in df.columns if c.startswith('qt_')]:
        df[c] = pd.to_numeric(df[c])
    return db.gravar(df, 'cvm_composicao_capital')


@tarefa('CVM DFP/ITR', 'raw.cvm_documento')
def documentos(codigos_cvm, anos=None):
    """Índice das entregas: data de recebimento de cada versão (DT_RECEB).
    É o que permite montar múltiplos sem olhar o futuro: o balanço só passa
    a valer no dia em que foi entregue, não na data de referência."""
    partes = []
    for ano in anos or ANOS:
        for doc in ['dfp', 'itr']:
            try:
                bruto = em_cache(
                    f'cvm/{doc}_{ano}.zip',
                    f'{BASE}/{doc.upper()}/DADOS/{doc}_cia_aberta_{ano}.zip',
                    timeout=600,
                    renovar=False,
                )
            except Exception as e:
                log.warning('%s %s indisponível: %s', doc, ano, e)
                continue
            with zipfile.ZipFile(io.BytesIO(bruto)) as z:
                df = pd.read_csv(z.open(f'{doc}_cia_aberta_{ano}.csv'), sep=';', encoding='latin-1', dtype=str)
            df.columns = [c.lower() for c in df.columns]
            df = df[df['cd_cvm'].astype(int).isin(set(codigos_cvm))]
            df['documento'] = doc.upper()
            partes.append(df)
    df = pd.concat(partes, ignore_index=True)
    df['cd_cvm'] = df['cd_cvm'].astype(int)
    return db.gravar(df, 'cvm_documento')


@tarefa('CVM cadastro', 'raw.cvm_cadastro')
def cadastro():
    bruto = em_cache('cvm/cad_cia_aberta.csv', 'https://dados.cvm.gov.br/dados/CIA_ABERTA/CAD/DADOS/cad_cia_aberta.csv')
    df = pd.read_csv(io.BytesIO(bruto), sep=';', encoding='latin-1', dtype=str)
    df.columns = [c.lower() for c in df.columns]
    return db.gravar(df, 'cvm_cadastro')
