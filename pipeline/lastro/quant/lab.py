"""Laboratório quantitativo. Grava o schema `quant`.

Experimento A: o notebook "Building an Asset Trading Strategy" levado para a B3.
    O alvo é o próprio cruzamento de médias (SMA 10 > SMA 60) e as features são
    médias, osciladores e ROC. A acurácia alta é real, mas o modelo só aprende
    a reproduzir uma regra que já está nas features. O que importa é se o sinal
    ganha do CDI depois de custos, e quantas regras foram testadas até achar a
    melhor (Sharpe deflacionado).

Experimento B: a mesma ideia de cruzamento como modelo primário, com
    eventos pelo filtro CUSUM, rótulo de barreira tripla, meta-rotulagem
    (um classificador decide se vale entrar no sinal), pesos por unicidade,
    validação purgada com embargo e backtest fora da amostra, ano a ano.

Risco: VaR histórico, EWMA e FHS e ES de 1 dia por ativo, com backtest de Kupiec
    e Christoffersen.
Fatores: MKT, SMB, HML, WML e IML construídos no universo; exposições por ativo
    no modelo de quatro fatores (Carhart) e beta de mercado.
"""

import logging

import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
from sklearn.ensemble import RandomForestClassifier
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, precision_score, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

from .. import db
from ..config import DATA_BASE
from ..registro import tarefa
from . import backtest as bt
from . import dados, fatores, risco, rotulos
from . import indicadores as ind
from . import validacao as val

log = logging.getLogger('lastro.quant')
SEMENTE = 7
INICIO_AMOSTRA = pd.Timestamp('2015-01-01')
INICIO_OOS = pd.Timestamp('2018-01-01')
CURTOS, LONGOS = [5, 10, 20, 50], [60, 100, 150, 200]
HORIZONTES, LIMIARES = [10, 20], [0.50, 0.55, 0.60]
PRINCIPAL = (20, 0.50)  # configuração escolhida antes de ver o resultado
VAGAS = 20


class Lab:
    def __init__(self):
        log.info('lendo painéis')
        self.pan = dados.cotacoes(('acao',))
        self.cdi = dados.cdi_diario()
        self.ibov = dados.benchmark('IBOV')
        self.datas = self.pan['fechamento'].index
        self.ibov_l = self.ibov.reindex(self.datas).ffill()
        f = self.pan['fechamento']
        self.fk = ind.features_kaggle(f, self.pan['minima'], self.pan['maxima'])
        self.fx = ind.features_extra(f, self.pan['retorno'], self.pan['volume'], self.ibov_l)
        self.tabelas = {}

    # ------------------------------------------------------------------ A
    def experimento_a(self):
        f = self.pan['fechamento']
        X = ind.empilhar(self.fk)
        y = ind.sinal_cruzamento(f, 10, 60).stack(future_stack=True).rename('alvo')
        fwd = (f.shift(-20) / f - 1).stack(future_stack=True).rename('fwd20')
        df = X.join(y).join(fwd).dropna(subset=[*X.columns, 'alvo'])
        # um pregão a cada cinco: vizinhos são quase iguais e o custo cai 5x
        amostra = self.datas[self.datas >= INICIO_AMOSTRA][::5]
        df = df[df.index.get_level_values('data').isin(amostra)]
        cols = list(X.columns)
        modelos = {
            'regressao_logistica': make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000)),
            'lda': make_pipeline(StandardScaler(), LinearDiscriminantAnalysis()),
            'arvore': DecisionTreeClassifier(random_state=SEMENTE),
            'random_forest': RandomForestClassifier(n_estimators=150, n_jobs=-1, random_state=SEMENTE),
        }
        t = df.index.get_level_values('data').values
        esquemas = {
            'kfold_embaralhado': list(val.dobras_embaralhadas(len(df), 5, SEMENTE)),
            'walk_forward': list(val.dobras_purgadas(t, t, n_dobras=6, walk_forward=True)),
        }
        linhas = []
        for nome, modelo in modelos.items():
            for esquema, dobras in esquemas.items():
                for k, (tr, te) in enumerate(dobras):
                    m = clone(modelo).fit(df[cols].values[tr], df['alvo'].values[tr])
                    p = m.predict_proba(df[cols].values[te])[:, 1]
                    yt = df['alvo'].values[te]
                    fw = df['fwd20'].values[te]
                    okf = ~np.isnan(fw)
                    met = {
                        'acuracia_alvo': accuracy_score(yt, p > 0.5),
                        'auc_alvo': roc_auc_score(yt, p),
                        'acerto_direcao_20d': accuracy_score(fw[okf] > 0, p[okf] > 0.5),
                        'taxa_alta_20d': float((fw[okf] > 0).mean()),
                    }
                    for mt, v in met.items():
                        linhas.append(('A_notebook', nome, esquema, k, mt, float(v), len(te)))
                log.info('A %s %s ok', nome, esquema)
        self.validacao = linhas

    def cruzamentos(self):
        f, r = self.pan['fechamento'], self.pan['retorno']
        oos = self.datas >= INICIO_OOS
        res, srs = {}, []
        for c in CURTOS:
            for lg in LONGOS:
                if c >= lg:
                    continue
                rr, giro = bt.cruzamento(ind.sinal_cruzamento(f, c, lg), r, self.cdi)
                rr, giro = rr[oos], giro[oos]
                res[(c, lg)] = (rr, giro)
                srs.append(bt.sr_diario(rr, self.cdi))
        grade = []
        for (c, lg), (rr, giro) in res.items():
            m = bt.metricas(rr, self.cdi, giro)
            grade.append(
                {
                    'curto': c,
                    'longo': lg,
                    **{k: m[k] for k in ('cagr', 'volatilidade', 'sharpe', 'max_drawdown', 'giro_anual', 'psr')},
                }
            )
        grade = pd.DataFrame(grade)
        melhor = grade.sort_values('sharpe', ascending=False).iloc[0]
        self.tabelas['cruzamento_grade'] = grade.assign(
            escolhida=lambda d: (d['curto'] == melhor['curto']) & (d['longo'] == melhor['longo']),
            notebook=lambda d: (d['curto'] == 10) & (d['longo'] == 60),
        )
        self.srs_cruzamento = srs
        self.curvas = {
            'cruzamento_10_60': res[(10, 60)],
            f'cruzamento_{int(melhor.curto)}_{int(melhor.longo)}_melhor': res[(int(melhor.curto), int(melhor.longo))],
        }
        log.info('grade de cruzamentos: melhor %s/%s, sharpe %.2f', melhor.curto, melhor.longo, melhor.sharpe)

    # ------------------------------------------------------------------ B
    def eventos(self, horizonte):
        f = self.pan['fechamento']
        vol = rotulos.volatilidade_diaria(f)
        sinal = ind.sinal_cruzamento(f, 10, 60)
        partes = []
        for t in f.columns:
            p = f[t].values
            v = vol[t].values
            ev = rotulos.cusum(np.log(p), 2 * v)
            ev = ev[sinal[t].values[ev] == 1]  # primário: comprado
            ev = ev[self.datas[ev] >= INICIO_AMOSTRA]
            rot = rotulos.barreira_tripla(p, ev, v[ev] * np.sqrt(horizonte), horizonte)
            if rot.empty:
                continue
            rot['peso'] = rotulos.unicidade_media(rot['i0'].values, rot['i1'].values, len(p))
            rot['ticker'] = t
            partes.append(rot)
        e = pd.concat(partes, ignore_index=True)
        e['t0'] = self.datas[e['i0'].values]
        e['t1'] = self.datas[e['i1'].values]
        e['y'] = (e['retorno'] > 2 * bt.CUSTO_LADO).astype(int)
        X = ind.empilhar({**self.fk, **self.fx})
        e = e.join(X, on=['t0', 'ticker'])
        self.cols_meta = list(X.columns)
        e = e.dropna(subset=self.cols_meta).sort_values('t0').reset_index(drop=True)
        return e

    @staticmethod
    def modelo_meta():
        return RandomForestClassifier(
            n_estimators=300,
            max_depth=6,
            min_samples_leaf=50,
            max_features='sqrt',
            class_weight='balanced_subsample',
            n_jobs=-1,
            random_state=SEMENTE,
        )

    def validacao_meta(self, e):
        X, y, w = e[self.cols_meta].values, e['y'].values, e['peso'].values
        t0, t1 = e['t0'].values, e['t1'].values
        esquemas = {
            'kfold_embaralhado': val.dobras_embaralhadas(len(e), 5, SEMENTE),
            'kfold_purgado_embargo': val.dobras_purgadas(t0, t1, 5, embargo=0.01),
            'walk_forward': val.dobras_purgadas(t0, t1, 6, walk_forward=True),
        }
        for esquema, dobras in esquemas.items():
            for k, (tr, te) in enumerate(dobras):
                m = self.modelo_meta().fit(X[tr], y[tr], sample_weight=w[tr])
                p = m.predict_proba(X[te])[:, 1]
                met = {
                    'auc': roc_auc_score(y[te], p),
                    'acuracia': accuracy_score(y[te], p > 0.5),
                    'precisao': precision_score(y[te], p > 0.5, zero_division=0),
                    'taxa_base': float(y[te].mean()),
                }
                for mt, v in met.items():
                    self.validacao.append(('B_meta_rotulagem', 'random_forest', esquema, k, mt, float(v), len(te)))
            log.info('B validação %s ok', esquema)

    def oos_anual(self, e):
        """Retreina no começo de cada ano só com rótulos já encerrados."""
        e = e.copy()
        e['prob'] = np.nan
        X, y, w = e[self.cols_meta].values, e['y'].values, e['peso'].values
        ultimo = None
        for ano in range(INICIO_OOS.year, pd.Timestamp(DATA_BASE).year + 1):
            ini = pd.Timestamp(f'{ano}-01-01')
            tr = (e['t1'] < ini).values
            te = ((e['t0'] >= ini) & (e['t0'] < pd.Timestamp(f'{ano + 1}-01-01'))).values
            if not te.any():
                continue
            m = self.modelo_meta().fit(X[tr], y[tr], sample_weight=w[tr])
            e.loc[te, 'prob'] = m.predict_proba(X[te])[:, 1]
            ultimo = (m, X[te], y[te])  # modelo do último ano e só os eventos que ele não viu
        return e, ultimo

    @staticmethod
    def sem_sobreposicao(ops):
        """Uma operação aberta por ativo: sinais novos no mesmo papel são ignorados."""
        manter = []
        for _, g in ops.sort_values('i0').groupby('ticker'):
            fim = -1
            for idx, i0, i1 in zip(g.index, g['i0'], g['i1'], strict=True):
                if i0 > fim:
                    manter.append(idx)
                    fim = i1
        return ops.loc[manter]

    def experimento_b(self):
        r = self.pan['retorno']
        oos = self.datas >= INICIO_OOS
        estrategias, srs_meta, srs_prim = {}, [], []
        for h in HORIZONTES:
            e = self.eventos(h)
            log.info('B horizonte %s: %s eventos, %.1f%% positivos', h, len(e), 100 * e['y'].mean())
            if h == PRINCIPAL[0]:
                self.validacao_meta(e)
                self.eventos_principal = e
            e, ultimo = self.oos_anual(e)
            e = e[e['t0'] >= INICIO_OOS]
            ops = self.sem_sobreposicao(e)
            rr, giro = bt.carteira_de_operacoes(ops, r, self.cdi, VAGAS)
            estrategias[f'primario_h{h}'] = (rr[oos], giro[oos])
            srs_prim.append(bt.sr_diario(rr[oos], self.cdi))
            for lim in LIMIARES:
                ops = self.sem_sobreposicao(e[e['prob'] >= lim])
                rr, giro = bt.carteira_de_operacoes(ops, r, self.cdi, VAGAS)
                estrategias[f'meta_h{h}_p{int(lim * 100):03d}'] = (rr[oos], giro[oos])
                srs_meta.append(bt.sr_diario(rr[oos], self.cdi))
            if h == PRINCIPAL[0]:
                self.importancias(*ultimo)
        self.estrategias_b = estrategias
        self.srs_meta, self.srs_prim = srs_meta, srs_prim

    def importancias(self, modelo, X_teste, y_teste):
        """MDI do modelo mais recente e importância por permutação (queda de AUC)
        medida nos eventos do último ano, fora do treino desse modelo."""
        pi = permutation_importance(
            modelo, X_teste, y_teste, scoring='roc_auc', n_repeats=10, random_state=SEMENTE, n_jobs=-1
        )
        self.tabelas['importancia_feature'] = pd.DataFrame(
            {
                'feature': self.cols_meta,
                'origem': ['notebook' if c in self.fk else 'extra' for c in self.cols_meta],
                'importancia_mdi': modelo.feature_importances_,
                'importancia_permutacao_auc': pi.importances_mean,
                'desvio_permutacao': pi.importances_std,
            }
        ).sort_values('importancia_permutacao_auc', ascending=False)

    # ------------------------------------------------------------- resultados
    def consolidar(self):
        oos = self.datas >= INICIO_OOS
        r = self.pan['retorno']
        cdi = self.cdi.reindex(self.datas).fillna(0)
        base = {
            'cdi': (cdi[oos], None),
            'ibovespa': (self.ibov.pct_change().reindex(self.datas)[oos], None),
            'igual_ponderada': (bt.igual_ponderada(r)[oos], None),
        }
        todas = {**base, **self.curvas, **self.estrategias_b}
        h, lim = PRINCIPAL
        principal = f'meta_h{h}_p{int(lim * 100):03d}'
        desc = {
            'cdi': 'CDI diário',
            'ibovespa': 'Ibovespa (índice de preço)',
            'igual_ponderada': 'Todas as ações do universo, peso igual, rebalanceio diário',
            'cruzamento_10_60': 'Regra do notebook: comprado se SMA10 > SMA60, senão CDI',
        }
        linhas = []
        for nome, (rr, giro) in todas.items():
            if nome.startswith('cruzamento'):
                srs = self.srs_cruzamento
            elif nome.startswith('meta'):
                srs = self.srs_meta
            elif nome.startswith('primario'):
                srs = self.srs_prim
            else:
                srs = None
            m = bt.metricas(rr, self.cdi, giro, srs)
            descricao = desc.get(nome)
            if descricao is None:
                if nome.endswith('_melhor'):
                    descricao = 'Melhor par de médias entre 16 testados (seleção dentro da amostra)'
                elif nome.startswith('primario'):
                    descricao = f'Eventos CUSUM com SMA10 > SMA60, saída por barreira tripla de {nome[10:]} pregões'
                else:
                    descricao = 'Primário filtrado pelo meta-modelo (probabilidade mínima no nome)'
            linhas.append({'estrategia': nome, 'descricao': descricao, 'principal': nome == principal, **m})
        self.tabelas['estrategia_metricas'] = pd.DataFrame(linhas)
        curvas = []
        for nome in [
            'cdi',
            'ibovespa',
            'igual_ponderada',
            'cruzamento_10_60',
            next(k for k in self.curvas if k.endswith('_melhor')),
            f'primario_h{h}',
            principal,
        ]:
            rr = todas[nome][0].fillna(0)
            curvas.append(pd.DataFrame({'data': rr.index, 'estrategia': nome, 'indice': (1 + rr).cumprod().values}))
        self.tabelas['estrategia_curva'] = pd.concat(curvas, ignore_index=True)
        self.tabelas['experimento_validacao'] = pd.DataFrame(
            self.validacao, columns=['experimento', 'modelo', 'validacao', 'dobra', 'metrica', 'valor', 'amostras']
        )

    def sinal_atual(self):
        """Foto técnica de cada ação na data-base e a probabilidade do meta-modelo
        para o evento mais recente (se houve um nos últimos 10 pregões)."""
        f = self.pan['fechamento']
        sinal = ind.sinal_cruzamento(f, 10, 60)
        mudou = sinal.diff().abs() > 0
        ult = f.index[-1]
        e = self.eventos_principal
        modelo = self.modelo_meta().fit(e[self.cols_meta].values, e['y'].values, sample_weight=e['peso'].values)
        X = ind.empilhar({**self.fk, **self.fx})
        vol = rotulos.volatilidade_diaria(f)
        linhas = []
        for t in f.columns:
            s = f[t].dropna()
            if s.empty or s.index[-1] != ult:
                continue
            ev = rotulos.cusum(np.log(f[t].values), 2 * vol[t].values)
            ev = [i for i in ev if i >= len(f) - 10 and sinal[t].iloc[i] == 1]
            prob = None
            if ev:
                x = X.loc[(f.index[ev[-1]], t), self.cols_meta]
                if x.notna().all():
                    prob = float(modelo.predict_proba(x.values.reshape(1, -1))[0, 1])
            cruz = mudou[t][mudou[t]]
            linhas.append(
                {
                    'ticker': t,
                    'data': ult.date(),
                    'fechamento_ajustado': s.iloc[-1],
                    'sma10': ind.sma(s, 10).iloc[-1],
                    'sma60': ind.sma(s, 60).iloc[-1],
                    'comprado': bool(sinal[t].iloc[-1] == 1),
                    'pregoes_desde_cruzamento': int(len(f.loc[cruz.index[-1] :]) - 1) if len(cruz) else None,
                    'rsi14': ind.rsi(s, 14).iloc[-1],
                    'estocastico_k14': ind.estocastico(
                        s, self.pan['minima'][t].dropna(), self.pan['maxima'][t].dropna(), 14
                    )[0].iloc[-1],
                    'roc20': ind.roc(s, 20).iloc[-1],
                    'vol20': self.fx['vol20'][t].iloc[-1],
                    'dist_max252': self.fx['dist_max252'][t].iloc[-1],
                    'evento_recente': bool(ev),
                    'prob_meta': prob,
                }
            )
        self.tabelas['sinal_atual'] = pd.DataFrame(linhas)


def _risco():
    pan = dados.cotacoes(('acao', 'etf', 'fii'))
    r = pan['retorno']
    ibov = dados.benchmark('IBOV')
    r = r.join(ibov.pct_change().rename('IBOV'), how='left')
    diario, resumo = [], []
    for t in r.columns:
        s = r[t].dropna()
        if len(s) < 300:
            continue
        v = {
            ('historico', 0.99): risco.var_historico(s, 0.99),
            ('historico', 0.95): risco.var_historico(s, 0.95),
            ('ewma', 0.99): risco.var_ewma(s, 0.99),
            ('ewma', 0.95): risco.var_ewma(s, 0.95),
            ('fhs', 0.99): risco.var_fhs(s, 0.99),
            ('fhs', 0.95): risco.var_fhs(s, 0.95),
        }
        es = risco.es_historico(s, 0.975)
        d = pd.DataFrame(
            {
                'ticker': t,
                'data': s.index,
                'retorno': s.values,
                'var99_historico': v[('historico', 0.99)].values,
                'var95_historico': v[('historico', 0.95)].values,
                'var99_ewma': v[('ewma', 0.99)].values,
                'var95_ewma': v[('ewma', 0.95)].values,
                'var99_fhs': v[('fhs', 0.99)].values,
                'var95_fhs': v[('fhs', 0.95)].values,
                'es975_historico': es.values,
            }
        )
        diario.append(d[d['data'] >= INICIO_AMOSTRA])
        for (metodo, nivel), serie in v.items():
            resumo.append({'ticker': t, 'metodo': metodo, 'nivel': nivel, **risco.backtest(s, serie, nivel)})
    return pd.concat(diario, ignore_index=True), pd.DataFrame(resumo), r


def _fatores(ret_diario):
    cdi_m = db.consultar('select mes, cdi_mes from core.fato_macro_mensal')
    cdi_m = cdi_m.set_index(pd.to_datetime(cdi_m['mes']))['cdi_mes'].astype(float)
    fat = fatores.construir(cdi_m)
    cont = ret_diario.notna().resample('MS').sum()
    ret_m = ((1 + ret_diario.fillna(0)).resample('MS').prod() - 1).where(cont > 0)
    exp = fatores.exposicoes(ret_m, cdi_m, fat)
    return fat, fatores.resumo(fat), exp, fatores.correlacao(fat)


@tarefa('Laboratório quant (B3, BCB)', 'quant.*')
def _gravar(tabelas):
    n = 0
    for nome, df in tabelas.items():
        n += db.gravar(df, nome, schema='quant')
    db.executar('create index on quant.var_diario (ticker, data)')
    return n


def rodar():
    lab = Lab()
    lab.experimento_a()
    lab.cruzamentos()
    lab.experimento_b()
    lab.consolidar()
    lab.sinal_atual()
    log.info('risco')
    var_d, var_b, ret = _risco()
    log.info('fatores')
    fat, fat_res, fat_exp, fat_corr = _fatores(ret)
    tabelas = {
        **lab.tabelas,
        'var_diario': var_d,
        'var_backtest': var_b,
        'fator_mensal': fat,
        'fator_resumo': fat_res,
        'fator_exposicao': fat_exp,
        'fator_correlacao': fat_corr,
    }
    _gravar(tabelas)
