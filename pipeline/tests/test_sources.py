"""COTAHIST parsing with a hand-made file: no network and no database."""

import io
import zipfile

import pandas as pd
import pytest

from lastro.sources import b3


def cotahist_line(date, codbdi, ticker, tpmerc, close, factor=1, volume=123456789):
    """One COTAHIST record (type 01) with the fields the parser reads, 245 characters."""
    line = [' '] * 245

    def put(a, b, text, right=False):
        width = b - a + 1
        text = text.rjust(width, '0') if right else text.ljust(width)
        line[a - 1 : b] = text[:width]

    put(1, 2, '01')
    put(3, 10, date)
    put(11, 12, codbdi)
    put(13, 24, ticker)
    put(25, 27, tpmerc)
    put(28, 39, 'EMPRESA')
    put(40, 49, 'ON NM')
    cents = str(round(close * 100))
    for a, b in [(57, 69), (70, 82), (83, 95), (96, 108), (109, 121)]:
        put(a, b, cents, right=True)
    put(148, 152, '42', right=True)
    put(153, 170, '1000', right=True)
    put(171, 188, str(volume), right=True)
    put(211, 217, str(factor), right=True)
    put(231, 242, 'BRXXXXACNOR0')
    return ''.join(line)


def zipped(lines):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        z.writestr('COTAHIST_A2024.TXT', '\r\n'.join(lines).encode('latin-1'))
    return buf.getvalue()


@pytest.fixture
def parsed():
    lines = [
        '00COTAHIST.2024BOVESPA 20241231'.ljust(245),
        cotahist_line('20240102', '02', 'PETR4', '010', 38.45),
        cotahist_line('20240102', '12', 'HGLG11', '010', 160.10),
        cotahist_line('20240102', '02', 'OLDX3', '010', 1234.0, factor=1000),  # quoted per thousand shares
        cotahist_line('20240102', '96', 'PETR4F', '020', 38.40),  # odd lot: dropped
        cotahist_line('20240102', '78', 'PETRA400', '070', 1.10),  # option: dropped
        '99COTAHIST.2024BOVESPA 20241231'.ljust(245),
    ]
    return b3.parse_cotahist(zipped(lines))


def test_cotahist_keeps_only_cash_market_round_lots(parsed):
    assert list(parsed['ticker']) == ['PETR4', 'HGLG11', 'OLDX3']
    assert list(parsed['codbdi']) == ['02', '12', '02']
    assert 'tpmerc' not in parsed.columns
    assert set(b3.FIELDS) - {'tpmerc'} == set(parsed.columns)


def test_cotahist_types_and_price_scale(parsed):
    assert pd.api.types.is_datetime64_any_dtype(parsed['data_pregao'])
    assert parsed['data_pregao'].iloc[0] == pd.Timestamp('2024-01-02')
    petr = parsed.iloc[0]
    assert petr['fechamento'] == pytest.approx(38.45)  # two implied decimals
    assert petr['abertura'] == pytest.approx(38.45)
    assert petr['volume'] == pytest.approx(1234567.89)
    assert petr['negocios'] == 42 and petr['quantidade'] == 1000
    # quotation factor 1000: the price is per thousand shares and becomes per share
    assert parsed.iloc[2]['fechamento'] == pytest.approx(1.234)
    assert parsed.iloc[2]['fator_cotacao'] == 1000
    for c in ['abertura', 'maxima', 'minima', 'media', 'fechamento', 'volume']:
        assert pd.api.types.is_float_dtype(parsed[c])
