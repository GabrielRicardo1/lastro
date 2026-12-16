"""Validação cruzada para séries financeiras.

K-fold embaralhado mistura passado e futuro: dias vizinhos têm features quase
iguais e o modelo "lembra" a resposta. A alternativa é dividir o tempo em
blocos contíguos e, no treino,
- purgar eventos cujo rótulo [t0, t1] se sobrepõe ao bloco de teste;
- aplicar embargo: descartar também os que começam logo depois do teste.
No modo walk_forward o treino usa só o passado (o que se faria de verdade).
"""
import numpy as np


def dobras_purgadas(t0, t1, n_dobras=5, embargo=0.01, walk_forward=False):
    t0 = np.asarray(t0)
    t1 = np.asarray(t1)
    datas = np.unique(t0)
    blocos = np.array_split(datas, n_dobras)
    n_emb = int(len(datas) * embargo)
    for k, bloco in enumerate(blocos):
        ini, fim = bloco[0], bloco[-1]
        teste = (t0 >= ini) & (t0 <= fim)
        fim_rotulos = t1[teste].max()
        pos = min(len(datas) - 1, np.searchsorted(datas, fim_rotulos, side='right') - 1 + n_emb)
        antes = t1 < ini
        depois = t0 > max(datas[pos], fim_rotulos)
        treino = antes if walk_forward else (antes | depois)
        if not treino.any():
            continue
        yield np.nonzero(treino)[0], np.nonzero(teste)[0]


def dobras_embaralhadas(n, n_dobras=5, semente=0):
    """K-fold comum com embaralhamento (o que o notebook original faz)."""
    idx = np.random.default_rng(semente).permutation(n)
    for teste in np.array_split(idx, n_dobras):
        treino = np.setdiff1d(idx, teste, assume_unique=True)
        yield treino, np.sort(teste)
