"""API routes with the database and the export functions replaced by fakes."""

import importlib.util
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from lastro import export

API = Path(__file__).resolve().parents[2] / 'api' / 'main.py'


@pytest.fixture
def api(monkeypatch):
    spec = importlib.util.spec_from_file_location('lastro_api', API)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod._package.cache_clear()
    return mod


def test_health_with_fake_database(api, monkeypatch):
    calls = []
    monkeypatch.setattr(api.db, 'query', lambda sql, params=None: calls.append(sql))
    r = TestClient(api.app).get('/api/health')
    assert r.status_code == 200 and r.json() == {'status': 'ok'}
    assert calls == ['select 1 as ok']


def test_unknown_dataset_is_404(api, monkeypatch):
    def package(name):
        raise KeyError(name)

    monkeypatch.setattr(api.export, 'package', package)
    r = TestClient(api.app).get('/api/nada/disso')
    assert r.status_code == 404
    assert api._package.cache_info().currsize == 0  # failures are not cached


def test_known_dataset_is_served_and_cached(api, monkeypatch):
    served = []

    def package(name):
        served.append(name)
        return {'colunas': ['a'], 'dados': [[1]]}

    monkeypatch.setattr(api.export, 'package', package)
    client = TestClient(api.app)
    assert client.get('/api/mercado/painel.json').json() == {'colunas': ['a'], 'dados': [[1]]}
    assert client.get('/api/mercado/painel').status_code == 200
    assert served == ['mercado/painel']


def test_asset_outside_the_universe_is_404(api, monkeypatch):
    monkeypatch.setattr(export.queries, 'asset', lambda ticker: {'ticker': ticker, 'painel': None})
    r = TestClient(api.app).get('/api/ativos/QUALQUER')
    assert r.status_code == 404
    assert api._package.cache_info().currsize == 0


def test_package_rejects_unknown_names_without_database():
    with pytest.raises(KeyError):
        export.package('nao/existe')
