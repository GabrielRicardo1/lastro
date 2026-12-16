"""B3: série histórica oficial (COTAHIST), proventos, eventos sobre ações
e composição de índices."""

import io
import logging
import zipfile
from datetime import date

import pandas as pd

from .. import db
from ..config import FIM
from ..registro import tarefa
from .http import b3_json, em_cache

log = logging.getLogger('lastro.b3')

# layout do COTAHIST (posições 1-based, inclusivas)
CAMPOS = {
    'data_pregao': (3, 10),
    'codbdi': (11, 12),
    'ticker': (13, 24),
    'tpmerc': (25, 27),
    'nome_resumido': (28, 39),
    'especificacao': (40, 49),
    'abertura': (57, 69),
    'maxima': (70, 82),
    'minima': (83, 95),
    'media': (96, 108),
    'fechamento': (109, 121),
    'negocios': (148, 152),
    'quantidade': (153, 170),
    'volume': (171, 188),
    'fator_cotacao': (211, 217),
    'isin': (231, 242),
}
# 02 lote padrão (ações e units), 12 fundos imobiliários, 14 ETFs e certificados
CODBDI = {'02', '12', '14'}


def ler_cotahist(conteudo: bytes) -> pd.DataFrame:
    with zipfile.ZipFile(io.BytesIO(conteudo)) as z:
        texto = z.read(z.namelist()[0]).decode('latin-1')
    regs = []
    for linha in texto.splitlines():
        if linha[:2] != '01' or linha[10:12] not in CODBDI or linha[24:27] != '010':
            continue
        regs.append({k: linha[a - 1 : b].strip() for k, (a, b) in CAMPOS.items()})
    df = pd.DataFrame(regs)
    df['data_pregao'] = pd.to_datetime(df['data_pregao'], format='%Y%m%d')
    fator = df['fator_cotacao'].astype(int)
    for c in ['abertura', 'maxima', 'minima', 'media', 'fechamento']:
        df[c] = df[c].astype('int64') / 100 / fator
    df['volume'] = df['volume'].astype('int64') / 100
    df['negocios'] = df['negocios'].astype('int64')
    df['quantidade'] = df['quantidade'].astype('int64')
    df['fator_cotacao'] = fator
    df.drop(columns=['tpmerc'], inplace=True)
    return df


@tarefa('B3 COTAHIST', 'raw.b3_cotahist')
def cotahist(ano):
    corrente = ano >= FIM.year
    bruto = em_cache(
        f'b3/COTAHIST_A{ano}.ZIP',
        f'https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A{ano}.ZIP',
        timeout=600,
        renovar=corrente,
    )
    df = ler_cotahist(bruto)
    df = df[df['data_pregao'] <= pd.Timestamp(FIM)]
    df['ano'] = ano
    return db.gravar(df, 'b3_cotahist', substituir_onde='ano = %s', params=(ano,))


# ---- proventos e eventos -------------------------------------------------


def _empresa(emissor):
    r = b3_json(
        'listedCompaniesProxy/CompanyCall/GetListedSupplementCompany',
        {'issuingCompany': emissor, 'language': 'pt-br'},
        cache=f'b3/empresa/{emissor}.json',
    )
    return r[0] if r else None


def _fii(emissor):
    return b3_json(
        'fundsProxy/fundsCall/GetListedSupplementFunds',
        {'cnpj': '0', 'identifierFund': emissor, 'typeFund': 7},
        cache=f'b3/fii/{emissor}.json',
    )


def _dividendos_paginados(nome_pregao, emissor):
    """Histórico completo de dividendos e JCP (o cadastro só traz os recentes)."""
    linhas, pagina = [], 1
    while True:
        r = b3_json(
            'listedCompaniesProxy/CompanyCall/GetListedCashDividends',
            {'language': 'pt-br', 'pageNumber': pagina, 'pageSize': 100, 'tradingName': nome_pregao},
            cache=f'b3/dividendos/{emissor}_{pagina}.json',
        )
        linhas += r.get('results') or []
        if pagina >= (r.get('page') or {}).get('totalPages', 1):
            return linhas
        pagina += 1


def _coletar(emissor, classe):
    prov, eventos, empresas = [], [], []
    if classe == 'fii':
        d = _fii(emissor)
        empresas.append(
            {
                'emissor': emissor,
                'nome_pregao': d.get('fund'),
                'acoes_on': 0,
                'acoes_pn': _num(d.get('quantity')),
                'codigo_cvm': None,
                'segmento_listagem': d.get('segment'),
            }
        )
        for p in d.get('cashDividends') or []:
            prov.append(
                {
                    'emissor': emissor,
                    'isin': p['isinCode'],
                    'tipo_acao': 'CI',
                    'tipo': p['label'],
                    'valor': _num(p['rate']),
                    'data_com': p['lastDatePrior'],
                    'data_aprovacao': p['approvedOn'],
                    'data_pagamento': p.get('paymentDate'),
                    'fonte': 'cadastro_fii',
                }
            )
        return prov, eventos, empresas
    if classe != 'acao':
        return prov, eventos, empresas
    d = _empresa(emissor)
    if d is None:
        log.warning('sem cadastro na B3: %s', emissor)
        return prov, eventos, empresas
    empresas.append(
        {
            'emissor': emissor,
            'nome_pregao': d['tradingName'].strip(),
            'acoes_on': _num(d['numberCommonShares']),
            'acoes_pn': _num(d['numberPreferredShares']),
            'codigo_cvm': d.get('codeCVM'),
            'segmento_listagem': d.get('segment'),
        }
    )
    for e in d.get('stockDividends') or []:
        eventos.append(
            {
                'emissor': emissor,
                'isin': e['isinCode'],
                'tipo': e['label'],
                'fator': _num(e['factor']),
                'data_com': e['lastDatePrior'],
                'data_aprovacao': e['approvedOn'],
            }
        )
    # a busca por nome não aceita barra: "AMBEV S/A" volta vazio, "AMBEV S.A." funciona
    nome_busca = d['tradingName'].strip().replace(' S/A', ' S.A.')
    for p in _dividendos_paginados(nome_busca, emissor):
        prov.append(
            {
                'emissor': emissor,
                'isin': None,
                'tipo_acao': p['typeStock'],
                'tipo': p['corporateAction'],
                'valor': _num(p['valueCash']),
                'data_com': p['lastDatePriorEx'],
                'data_aprovacao': p['dateApproval'],
                'data_pagamento': None,
                'fonte': 'historico_dividendos',
                'preco_data_com': _num(p.get('closingPricePriorExDate')),
            }
        )
    return prov, eventos, empresas


@tarefa('B3 empresas listadas', 'raw.b3_provento, raw.b3_evento_acao, raw.b3_empresa')
def proventos(universo: pd.DataFrame):
    # o serviço da B3 leva ~25s por resposta: 6 coletas em paralelo
    from concurrent.futures import ThreadPoolExecutor, as_completed

    prov, eventos, empresas = [], [], []
    pares = list(universo[['emissor', 'classe']].drop_duplicates().itertuples(index=False))
    with ThreadPoolExecutor(6) as ex:
        futuros = {ex.submit(_coletar, e, c): e for e, c in pares}
        for f in as_completed(futuros):
            try:
                p, ev, em = f.result()
            except Exception as e:  # uma empresa com problema não derruba a carga
                log.warning('falha ao coletar %s: %s', futuros[f], e)
                continue
            prov += p
            eventos += ev
            empresas += em

    n = db.gravar(pd.DataFrame(prov), 'b3_provento')
    n += db.gravar(pd.DataFrame(eventos), 'b3_evento_acao')
    n += db.gravar(pd.DataFrame(empresas), 'b3_empresa')
    return n


def _num(s):
    if s in (None, ''):
        return None
    return float(str(s).replace('.', '').replace(',', '.'))


# ---- composição de índices ----------------------------------------------

INDICES = ['IBOV', 'IBXX', 'SMLL', 'IDIV', 'IFIX', 'UTIL', 'IFNC', 'IMAT', 'ICON', 'INDX', 'IEEX']


@tarefa('B3 carteira teórica', 'raw.b3_carteira_indice')
def carteiras():
    linhas = []
    hoje = date.today().isoformat()
    for ind in INDICES:
        pagina = 1
        while True:
            r = b3_json(
                'indexProxy/indexCall/GetPortfolioDay',
                {'language': 'pt-br', 'pageNumber': pagina, 'pageSize': 120, 'index': ind, 'segment': '1'},
                cache=f'b3/carteiras/{hoje}_{ind}_{pagina}.json',
            )
            for x in r.get('results') or []:
                linhas.append(
                    {
                        'indice': ind,
                        'ticker': x['cod'].strip(),
                        'nome': x['asset'].strip(),
                        'tipo': ' '.join(x['type'].split()),
                        'participacao': _num(x['part']),
                        'quantidade_teorica': _num(x['theoricalQty']),
                        'data_carteira': r['header']['date'],
                    }
                )
            if pagina >= r['page']['totalPages']:
                break
            pagina += 1
    return db.gravar(pd.DataFrame(linhas), 'b3_carteira_indice')
