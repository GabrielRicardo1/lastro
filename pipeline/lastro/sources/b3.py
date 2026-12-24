"""B3: official historical series (COTAHIST), dividends, corporate actions
and index composition."""

import io
import logging
import zipfile
from datetime import date

import pandas as pd

from .. import db
from ..config import END
from ..runlog import task
from .http import b3_json, cached

log = logging.getLogger('lastro.b3')

# COTAHIST layout (1-based, inclusive positions)
FIELDS = {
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
# 02 round lot (shares and units), 12 real estate funds, 14 ETFs and certificates
CODBDI = {'02', '12', '14'}


def parse_cotahist(content: bytes) -> pd.DataFrame:
    with zipfile.ZipFile(io.BytesIO(content)) as z:
        text = z.read(z.namelist()[0]).decode('latin-1')
    records = []
    for line in text.splitlines():
        if line[:2] != '01' or line[10:12] not in CODBDI or line[24:27] != '010':
            continue
        records.append({k: line[a - 1 : b].strip() for k, (a, b) in FIELDS.items()})
    df = pd.DataFrame(records)
    df['data_pregao'] = pd.to_datetime(df['data_pregao'], format='%Y%m%d')
    factor = df['fator_cotacao'].astype(int)
    for c in ['abertura', 'maxima', 'minima', 'media', 'fechamento']:
        df[c] = df[c].astype('int64') / 100 / factor
    df['volume'] = df['volume'].astype('int64') / 100
    df['negocios'] = df['negocios'].astype('int64')
    df['quantidade'] = df['quantidade'].astype('int64')
    df['fator_cotacao'] = factor
    df.drop(columns=['tpmerc'], inplace=True)
    return df


@task('B3 COTAHIST', 'raw.b3_cotahist')
def cotahist(year):
    current = year >= END.year
    raw = cached(
        f'b3/COTAHIST_A{year}.ZIP',
        f'https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A{year}.ZIP',
        timeout=600,
        refresh=current,
    )
    df = parse_cotahist(raw)
    df = df[df['data_pregao'] <= pd.Timestamp(END)]
    df['ano'] = year
    return db.write(df, 'b3_cotahist', replace_where='ano = %s', params=(year,))


# ---- dividends and corporate actions ------------------------------------


def _company(issuer):
    r = b3_json(
        'listedCompaniesProxy/CompanyCall/GetListedSupplementCompany',
        {'issuingCompany': issuer, 'language': 'pt-br'},
        cache=f'b3/empresa/{issuer}.json',
    )
    return r[0] if r else None


def _fii(issuer):
    return b3_json(
        'fundsProxy/fundsCall/GetListedSupplementFunds',
        {'cnpj': '0', 'identifierFund': issuer, 'typeFund': 7},
        cache=f'b3/fii/{issuer}.json',
    )


def _paged_dividends(trading_name, issuer):
    """Full history of cash dividends and interest on equity (the company record only has the recent ones)."""
    rows, page = [], 1
    while True:
        r = b3_json(
            'listedCompaniesProxy/CompanyCall/GetListedCashDividends',
            {'language': 'pt-br', 'pageNumber': page, 'pageSize': 100, 'tradingName': trading_name},
            cache=f'b3/dividendos/{issuer}_{page}.json',
        )
        rows += r.get('results') or []
        if page >= (r.get('page') or {}).get('totalPages', 1):
            return rows
        page += 1


def _collect(issuer, asset_class):
    divs, events, companies = [], [], []
    if asset_class == 'fii':
        d = _fii(issuer)
        companies.append(
            {
                'emissor': issuer,
                'nome_pregao': d.get('fund'),
                'acoes_on': 0,
                'acoes_pn': _num(d.get('quantity')),
                'codigo_cvm': None,
                'segmento_listagem': d.get('segment'),
            }
        )
        for p in d.get('cashDividends') or []:
            divs.append(
                {
                    'emissor': issuer,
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
        return divs, events, companies
    if asset_class != 'acao':
        return divs, events, companies
    d = _company(issuer)
    if d is None:
        log.warning('no B3 company record: %s', issuer)
        return divs, events, companies
    companies.append(
        {
            'emissor': issuer,
            'nome_pregao': d['tradingName'].strip(),
            'acoes_on': _num(d['numberCommonShares']),
            'acoes_pn': _num(d['numberPreferredShares']),
            'codigo_cvm': d.get('codeCVM'),
            'segmento_listagem': d.get('segment'),
        }
    )
    for e in d.get('stockDividends') or []:
        events.append(
            {
                'emissor': issuer,
                'isin': e['isinCode'],
                'tipo': e['label'],
                'fator': _num(e['factor']),
                'data_com': e['lastDatePrior'],
                'data_aprovacao': e['approvedOn'],
            }
        )
    # the name search does not accept a slash: "AMBEV S/A" comes back empty, "AMBEV S.A." works
    search_name = d['tradingName'].strip().replace(' S/A', ' S.A.')
    for p in _paged_dividends(search_name, issuer):
        divs.append(
            {
                'emissor': issuer,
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
    return divs, events, companies


@task('B3 empresas listadas', 'raw.b3_provento, raw.b3_evento_acao, raw.b3_empresa', name='proventos')
def dividends(universe: pd.DataFrame):
    # the B3 service takes ~25s per response: 6 requests in parallel
    from concurrent.futures import ThreadPoolExecutor, as_completed

    divs, events, companies = [], [], []
    pairs = list(universe[['emissor', 'classe']].drop_duplicates().itertuples(index=False))
    with ThreadPoolExecutor(6) as ex:
        futures = {ex.submit(_collect, e, c): e for e, c in pairs}
        for f in as_completed(futures):
            try:
                p, ev, co = f.result()
            except Exception as e:  # one failing company does not bring the whole load down
                log.warning('failed to collect %s: %s', futures[f], e)
                continue
            divs += p
            events += ev
            companies += co

    n = db.write(pd.DataFrame(divs), 'b3_provento')
    n += db.write(pd.DataFrame(events), 'b3_evento_acao')
    n += db.write(pd.DataFrame(companies), 'b3_empresa')
    return n


def _num(s):
    if s in (None, ''):
        return None
    return float(str(s).replace('.', '').replace(',', '.'))


# ---- index composition ---------------------------------------------------

INDICES = ['IBOV', 'IBXX', 'SMLL', 'IDIV', 'IFIX', 'UTIL', 'IFNC', 'IMAT', 'ICON', 'INDX', 'IEEX']


@task('B3 carteira teórica', 'raw.b3_carteira_indice', name='carteiras')
def index_portfolios():
    rows = []
    today = date.today().isoformat()
    for ind in INDICES:
        page = 1
        while True:
            r = b3_json(
                'indexProxy/indexCall/GetPortfolioDay',
                {'language': 'pt-br', 'pageNumber': page, 'pageSize': 120, 'index': ind, 'segment': '1'},
                cache=f'b3/carteiras/{today}_{ind}_{page}.json',
            )
            for x in r.get('results') or []:
                rows.append(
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
            if page >= r['page']['totalPages']:
                break
            page += 1
    return db.write(pd.DataFrame(rows), 'b3_carteira_indice')
