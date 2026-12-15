import base64
import json
import logging
import time
from pathlib import Path

import requests

from ..config import BRUTOS, USER_AGENT

log = logging.getLogger('lastro.http')
_sessao = requests.Session()
_sessao.headers['User-Agent'] = USER_AGENT


def baixar(url, timeout=120, tentativas=4):
    for i in range(tentativas):
        try:
            r = _sessao.get(url, timeout=timeout)
            r.raise_for_status()
            return r.content
        except requests.RequestException as e:
            if i == tentativas - 1:
                raise
            espera = 2 ** i
            log.warning('falha em %s (%s), nova tentativa em %ss', url[:90], e, espera)
            time.sleep(espera)


def em_cache(nome, url, timeout=300, renovar=False):
    """Baixa uma vez e guarda em dados/brutos. Arquivos do ano corrente
    devem ser renovados (renovar=True) porque a fonte ainda os atualiza."""
    caminho = BRUTOS / nome
    if caminho.exists() and not renovar:
        return caminho.read_bytes()
    caminho.parent.mkdir(parents=True, exist_ok=True)
    conteudo = baixar(url, timeout=timeout)
    caminho.write_bytes(conteudo)
    return conteudo


def b3_json(servico, params, cache=None, renovar=False):
    """As APIs públicas do site da B3 recebem os parâmetros em JSON codificado
    em base64 no próprio caminho da URL."""
    cod = base64.b64encode(json.dumps(params, separators=(',', ':')).encode()).decode()
    url = f'https://sistemaswebb3-listados.b3.com.br/{servico}/{cod}'
    caminho = BRUTOS / cache if cache else None
    if caminho and caminho.exists() and not renovar:
        return json.loads(caminho.read_bytes())
    # o serviço às vezes responde vazio sob carga: só entra no cache JSON válido
    for i in range(5):
        conteudo = baixar(url)
        try:
            dados = json.loads(conteudo)
        except ValueError:
            log.warning('resposta inválida da B3 (%s), nova tentativa', servico.split('/')[-1])
            time.sleep(5 * (i + 1))
            continue
        if caminho:
            caminho.parent.mkdir(parents=True, exist_ok=True)
            caminho.write_bytes(conteudo)
        return dados
    raise ValueError(f'B3 não devolveu JSON válido: {servico}')


def arquivo(nome) -> Path:
    return BRUTOS / nome
