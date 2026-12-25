"""Contract of the published JSON (web/public/data): the site and other projects
read these files, so their shape cannot drift. Reads files only."""

import json
from pathlib import Path

import pytest

DATA = Path(__file__).resolve().parents[2] / 'web' / 'public' / 'data'
SPECIAL = {'mercado/benchmarks', 'mercado/curva', 'metodo/execucoes', 'metodo/linhagem_dbt'}

pytestmark = pytest.mark.skipif(not (DATA / 'indice.json').exists(), reason='no exported data')


def load(name):
    return json.loads((DATA / f'{name}.json').read_text(encoding='utf-8'))


def tables(obj, where):
    """Yields every {colunas, dados} table inside obj."""
    if isinstance(obj, dict):
        if 'colunas' in obj:
            yield where, obj
        else:
            for k, v in obj.items():
                yield from tables(v, f'{where}.{k}')


def check_table(where, t):
    assert set(t) == {'colunas', 'dados'}, where
    assert all(isinstance(c, str) for c in t['colunas']), where
    assert len(set(t['colunas'])) == len(t['colunas']), f'{where}: repeated column'
    assert isinstance(t['dados'], list), where
    n = len(t['colunas'])
    bad = [i for i, row in enumerate(t['dados']) if not isinstance(row, list) or len(row) != n]
    assert not bad, f'{where}: rows {bad[:5]} do not have {n} values'


def test_index_lists_the_datasets_and_assets():
    idx = load('indice')
    assert {'gerado_em', 'data_base', 'conjuntos', 'ativos'} <= set(idx)
    assert len(idx['conjuntos']) > 0
    for c in idx['conjuntos']:
        assert {'nome', 'descricao', 'simulado'} <= set(c)
        assert (DATA / f'{c["nome"]}.json').exists(), c['nome']
        assert c['simulado'] == (c['nome'].split('/')[0] in ('wealth', 'bi'))
    for t in idx['ativos']:
        assert (DATA / 'ativos' / f'{t}.json').exists(), t


def test_every_published_file_is_known():
    idx = load('indice')
    known = {c['nome'] for c in idx['conjuntos']} | SPECIAL | {f'ativos/{t}' for t in idx['ativos']} | {'indice'}
    files = {p.relative_to(DATA).with_suffix('').as_posix() for p in DATA.rglob('*.json')}
    assert files - known == set()


def test_datasets_are_tables():
    idx = load('indice')
    for name in [c['nome'] for c in idx['conjuntos']] + ['mercado/benchmarks', 'mercado/curva', 'metodo/execucoes']:
        check_table(name, load(name))


def test_asset_packages_hold_tables_and_a_panel():
    for path in sorted((DATA / 'ativos').glob('*.json')):
        pkg = json.loads(path.read_text(encoding='utf-8'))
        assert pkg['ticker'] == path.stem
        assert isinstance(pkg['painel'], dict) and pkg['painel'], path.stem
        found = list(tables(pkg, path.stem))
        assert found, path.stem
        for where, t in found:
            check_table(where, t)


def test_lineage_graph():
    g = load('metodo/linhagem_dbt')
    ids = {n['id'] for n in g['nos']}
    assert all({'de', 'para'} <= set(a) for a in g['arestas'])
    assert {a['para'] for a in g['arestas']} <= ids
    assert g['total_testes'] > 0
