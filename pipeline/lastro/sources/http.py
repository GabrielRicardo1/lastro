import base64
import json
import logging
import time
from pathlib import Path

import requests

from ..config import RAW_DIR, USER_AGENT

log = logging.getLogger('lastro.http')
_session = requests.Session()
_session.headers['User-Agent'] = USER_AGENT


def download(url, timeout=120, retries=4):
    for i in range(retries):
        try:
            r = _session.get(url, timeout=timeout)
            r.raise_for_status()
            return r.content
        except requests.RequestException as e:
            if i == retries - 1:
                raise
            wait = 2**i
            log.warning('request to %s failed (%s), retrying in %ss', url[:90], e, wait)
            time.sleep(wait)


def cached(name, url, timeout=300, refresh=False):
    """Download once and keep it in dados/brutos. Files for the current year
    should be refreshed (refresh=True) because the source still updates them."""
    path = RAW_DIR / name
    if path.exists() and not refresh:
        return path.read_bytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    content = download(url, timeout=timeout)
    path.write_bytes(content)
    return content


def b3_json(service, params, cache=None, refresh=False):
    """The public APIs behind the B3 website take their parameters as
    base64-encoded JSON in the URL path itself."""
    encoded = base64.b64encode(json.dumps(params, separators=(',', ':')).encode()).decode()
    url = f'https://sistemaswebb3-listados.b3.com.br/{service}/{encoded}'
    path = RAW_DIR / cache if cache else None
    if path and path.exists() and not refresh:
        return json.loads(path.read_bytes())
    # under load the service sometimes answers empty: only valid JSON goes into the cache
    for i in range(5):
        content = download(url)
        try:
            data = json.loads(content)
        except ValueError:
            log.warning('invalid response from B3 (%s), retrying', service.split('/')[-1])
            time.sleep(5 * (i + 1))
            continue
        if path:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        return data
    raise ValueError(f'B3 did not return valid JSON: {service}')


def raw_path(name) -> Path:
    return RAW_DIR / name
