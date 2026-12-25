"""Quant lab. Writes the `quant` schema.

Experiment A: the notebook "Building an Asset Trading Strategy" taken to B3.
    The target is the moving-average crossover itself (SMA 10 > SMA 60) and the
    features are averages, oscillators and ROC. The high accuracy is real, but the
    model only learns to reproduce a rule that is already in the features. What
    matters is whether the signal beats CDI after costs, and how many rules were
    tried before finding the best one (deflated Sharpe).

Experiment B: the same crossover idea as the primary model, with events from
    the CUSUM filter, triple-barrier labels, meta-labeling (a classifier decides
    whether to take the signal), uniqueness weights, purged validation with
    embargo and an out-of-sample backtest, year by year.

Risk: historical, EWMA and FHS VaR and 1-day ES per asset, with Kupiec and
    Christoffersen backtests.
Factors: MKT, SMB, HML, WML and IML built on the universe; per-asset exposures
    in the four-factor model (Carhart) and market beta.

Strategy, model and column names are stored data and stay in Portuguese.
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
from ..config import BASE_DATE
from ..runlog import task
from . import backtest as bt
from . import data, factors, labeling, risk
from . import indicators as ind
from . import validation as val

log = logging.getLogger('lastro.quant')
SEED = 7
SAMPLE_START = pd.Timestamp('2015-01-01')
OOS_START = pd.Timestamp('2018-01-01')
SHORT_WINDOWS, LONG_WINDOWS = [5, 10, 20, 50], [60, 100, 150, 200]
HORIZONS, THRESHOLDS = [10, 20], [0.50, 0.55, 0.60]
# main configuration: 20-session horizon, the same used for the 20-day direction
# in experiment A, and 0.50, the classifier's default cut. The other horizon and
# thresholds are variants and count as trials in the deflated Sharpe.
MAIN_CONFIG = (20, 0.50)
SLOTS = 20
VOL_MATCHED = 'ibovespa_cdi_mesma_vol'


class Lab:
    def __init__(self):
        log.info('reading panels')
        self.panels = data.prices(('acao',))
        self.cdi = data.daily_cdi()
        self.ibov = data.benchmark('IBOV')
        self.dates = self.panels['fechamento'].index
        self.ibov_aligned = self.ibov.reindex(self.dates).ffill()
        f = self.panels['fechamento']
        self.fk = ind.kaggle_features(f, self.panels['minima'], self.panels['maxima'])
        self.fx = ind.extra_features(f, self.panels['retorno'], self.panels['volume'], self.ibov_aligned)
        self.tables = {}

    # ------------------------------------------------------------------ A
    def experiment_a(self):
        f = self.panels['fechamento']
        X = ind.stack_panels(self.fk)
        y = ind.crossover_signal(f, 10, 60).stack(future_stack=True).rename('alvo')
        fwd = (f.shift(-20) / f - 1).stack(future_stack=True).rename('fwd20')
        df = X.join(y).join(fwd).dropna(subset=[*X.columns, 'alvo'])
        # one session in five: neighbors are nearly identical and the cost drops 5x
        sample = self.dates[self.dates >= SAMPLE_START][::5]
        df = df[df.index.get_level_values('data').isin(sample)]
        cols = list(X.columns)
        models = {
            'regressao_logistica': make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000)),
            'lda': make_pipeline(StandardScaler(), LinearDiscriminantAnalysis()),
            'arvore': DecisionTreeClassifier(random_state=SEED),
            'random_forest': RandomForestClassifier(n_estimators=150, n_jobs=-1, random_state=SEED),
        }
        t = df.index.get_level_values('data').values
        schemes = {
            'kfold_embaralhado': list(val.shuffled_folds(len(df), 5, SEED)),
            'walk_forward': list(val.purged_folds(t, t, n_folds=6, walk_forward=True)),
        }
        rows = []
        for name, model in models.items():
            for scheme, folds in schemes.items():
                for k, (tr, te) in enumerate(folds):
                    m = clone(model).fit(df[cols].values[tr], df['alvo'].values[tr])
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
                        rows.append(('A_notebook', name, scheme, k, mt, float(v), len(te)))
                log.info('A %s %s ok', name, scheme)
        self.validation_rows = rows

    def crossovers(self):
        f, r = self.panels['fechamento'], self.panels['retorno']
        oos = self.dates >= OOS_START
        res, srs = {}, []
        for c in SHORT_WINDOWS:
            for lg in LONG_WINDOWS:
                if c >= lg:
                    continue
                rr, turnover = bt.crossover(ind.crossover_signal(f, c, lg), r, self.cdi)
                rr, turnover = rr[oos], turnover[oos]
                res[(c, lg)] = (rr, turnover)
                srs.append(bt.daily_sr(rr, self.cdi))
        grid = []
        for (c, lg), (rr, turnover) in res.items():
            m = bt.metrics(rr, self.cdi, turnover)
            grid.append(
                {
                    'curto': c,
                    'longo': lg,
                    **{k: m[k] for k in ('cagr', 'volatilidade', 'sharpe', 'max_drawdown', 'giro_anual', 'psr')},
                }
            )
        grid = pd.DataFrame(grid)
        best = grid.sort_values('sharpe', ascending=False).iloc[0]
        self.tables['cruzamento_grade'] = grid.assign(
            escolhida=lambda d: (d['curto'] == best['curto']) & (d['longo'] == best['longo']),
            notebook=lambda d: (d['curto'] == 10) & (d['longo'] == 60),
        )
        self.crossover_srs = srs
        self.curves = {
            'cruzamento_10_60': res[(10, 60)],
            f'cruzamento_{int(best.curto)}_{int(best.longo)}_melhor': res[(int(best.curto), int(best.longo))],
        }
        log.info('crossover grid: best %s/%s, sharpe %.2f', best.curto, best.longo, best.sharpe)

    # ------------------------------------------------------------------ B
    def events(self, horizon):
        f = self.panels['fechamento']
        vol = labeling.daily_volatility(f)
        signal = ind.crossover_signal(f, 10, 60)
        parts = []
        for t in f.columns:
            p = f[t].values
            v = vol[t].values
            ev = labeling.cusum(np.log(p), 2 * v)
            ev = ev[signal[t].values[ev] == 1]  # primary model: long
            ev = ev[self.dates[ev] >= SAMPLE_START]
            labels = labeling.triple_barrier(p, ev, v[ev] * np.sqrt(horizon), horizon)
            if labels.empty:
                continue
            labels['peso'] = labeling.average_uniqueness(labels['i0'].values, labels['i1'].values, len(p))
            labels['ticker'] = t
            parts.append(labels)
        e = pd.concat(parts, ignore_index=True)
        e['t0'] = self.dates[e['i0'].values]
        e['t1'] = self.dates[e['i1'].values]
        e['y'] = (e['retorno'] > 2 * bt.COST_PER_SIDE).astype(int)
        X = ind.stack_panels({**self.fk, **self.fx})
        e = e.join(X, on=['t0', 'ticker'])
        self.meta_cols = list(X.columns)
        e = e.dropna(subset=self.meta_cols).sort_values('t0').reset_index(drop=True)
        return e

    @staticmethod
    def meta_model():
        return RandomForestClassifier(
            n_estimators=300,
            max_depth=6,
            min_samples_leaf=50,
            max_features='sqrt',
            class_weight='balanced_subsample',
            n_jobs=-1,
            random_state=SEED,
        )

    def validate_meta(self, e):
        X, y, w = e[self.meta_cols].values, e['y'].values, e['peso'].values
        t0, t1 = e['t0'].values, e['t1'].values
        schemes = {
            'kfold_embaralhado': val.shuffled_folds(len(e), 5, SEED),
            'kfold_purgado_embargo': val.purged_folds(t0, t1, 5, embargo=0.01),
            'walk_forward': val.purged_folds(t0, t1, 6, walk_forward=True),
        }
        for scheme, folds in schemes.items():
            for k, (tr, te) in enumerate(folds):
                m = self.meta_model().fit(X[tr], y[tr], sample_weight=w[tr])
                p = m.predict_proba(X[te])[:, 1]
                met = {
                    'auc': roc_auc_score(y[te], p),
                    'acuracia': accuracy_score(y[te], p > 0.5),
                    'precisao': precision_score(y[te], p > 0.5, zero_division=0),
                    'taxa_base': float(y[te].mean()),
                }
                for mt, v in met.items():
                    self.validation_rows.append(('B_meta_rotulagem', 'random_forest', scheme, k, mt, float(v), len(te)))
            log.info('B validation %s ok', scheme)

    def yearly_oos(self, e):
        """Retrains at the start of each year using only labels that have already closed."""
        e = e.copy()
        e['prob'] = np.nan
        X, y, w = e[self.meta_cols].values, e['y'].values, e['peso'].values
        latest = None
        for year in range(OOS_START.year, pd.Timestamp(BASE_DATE).year + 1):
            first = pd.Timestamp(f'{year}-01-01')
            tr = (e['t1'] < first).values
            te = ((e['t0'] >= first) & (e['t0'] < pd.Timestamp(f'{year + 1}-01-01'))).values
            if not te.any():
                continue
            m = self.meta_model().fit(X[tr], y[tr], sample_weight=w[tr])
            e.loc[te, 'prob'] = m.predict_proba(X[te])[:, 1]
            latest = (m, X[te], y[te])  # model of the last year and only the events it has not seen
        return e, latest

    @staticmethod
    def without_overlap(ops):
        """One open trade per asset: new signals on the same stock are ignored."""
        keep = []
        for _, g in ops.sort_values('i0').groupby('ticker'):
            end = -1
            for idx, i0, i1 in zip(g.index, g['i0'], g['i1'], strict=True):
                if i0 > end:
                    keep.append(idx)
                    end = i1
        return ops.loc[keep]

    def experiment_b(self):
        r = self.panels['retorno']
        oos = self.dates >= OOS_START
        strategies, meta_srs, primary_srs = {}, [], []
        for h in HORIZONS:
            e = self.events(h)
            log.info('B horizon %s: %s events, %.1f%% positive', h, len(e), 100 * e['y'].mean())
            if h == MAIN_CONFIG[0]:
                self.validate_meta(e)
                self.main_events = e
            e, latest = self.yearly_oos(e)
            e = e[e['t0'] >= OOS_START]
            ops = self.without_overlap(e)
            rr, turnover = bt.trade_portfolio(ops, r, self.cdi, SLOTS)
            strategies[f'primario_h{h}'] = (rr[oos], turnover[oos])
            primary_srs.append(bt.daily_sr(rr[oos], self.cdi))
            for lim in THRESHOLDS:
                ops = self.without_overlap(e[e['prob'] >= lim])
                rr, turnover = bt.trade_portfolio(ops, r, self.cdi, SLOTS)
                strategies[f'meta_h{h}_p{int(lim * 100):03d}'] = (rr[oos], turnover[oos])
                meta_srs.append(bt.daily_sr(rr[oos], self.cdi))
            if h == MAIN_CONFIG[0]:
                self.importances(*latest)
        self.strategies_b = strategies
        self.meta_srs, self.primary_srs = meta_srs, primary_srs

    def importances(self, model, X_test, y_test):
        """MDI of the most recent model and permutation importance (drop in AUC)
        measured on the last year's events, outside that model's training set."""
        pi = permutation_importance(
            model, X_test, y_test, scoring='roc_auc', n_repeats=10, random_state=SEED, n_jobs=-1
        )
        self.tables['importancia_feature'] = pd.DataFrame(
            {
                'feature': self.meta_cols,
                'origem': ['notebook' if c in self.fk else 'extra' for c in self.meta_cols],
                'importancia_mdi': model.feature_importances_,
                'importancia_permutacao_auc': pi.importances_mean,
                'desvio_permutacao': pi.importances_std,
            }
        ).sort_values('importancia_permutacao_auc', ascending=False)

    # ------------------------------------------------------------- results
    def consolidate(self):
        oos = self.dates >= OOS_START
        r = self.panels['retorno']
        cdi = self.cdi.reindex(self.dates).fillna(0)
        base = {
            'cdi': (cdi[oos], None),
            'ibovespa': (self.ibov.pct_change().reindex(self.dates)[oos], None),
            'igual_ponderada': (bt.equal_weight(r)[oos], None),
        }
        everything = {**base, **self.curves, **self.strategies_b}
        h, lim = MAIN_CONFIG
        main = f'meta_h{h}_p{int(lim * 100):03d}'
        # Ibovespa + CDI with the main configuration's volatility: the strategy spends
        # part of the time in CDI, so the plain Ibovespa is a riskier benchmark
        main_r = everything[main][0].dropna()
        ibov_weight, matched = bt.vol_matched_mix(
            base['ibovespa'][0].reindex(main_r.index).fillna(0), cdi.reindex(main_r.index), main_r.std(ddof=1)
        )
        everything[VOL_MATCHED] = (matched, None)
        log.info('Ibovespa + CDI with the main vol: %.1f%% in Ibovespa', 100 * ibov_weight)
        # descriptions are published in quant/estrategias.json and stay in Portuguese
        desc = {
            'cdi': 'CDI diário',
            'ibovespa': 'Ibovespa (índice de preço)',
            'igual_ponderada': 'Todas as ações do universo, peso igual, rebalanceio diário',
            'cruzamento_10_60': 'Regra do notebook: comprado se SMA10 > SMA60, senão CDI',
            VOL_MATCHED: (
                f'Ibovespa e CDI em pesos fixos ({ibov_weight:.0%} em Ibovespa, rebalanceio diário), '
                'com a mesma volatilidade da configuração principal'
            ),
        }
        rows = []
        for name, (rr, turnover) in everything.items():
            if name.startswith('cruzamento'):
                srs = self.crossover_srs
            elif name.startswith('meta'):
                srs = self.meta_srs
            elif name.startswith('primario'):
                srs = self.primary_srs
            else:
                srs = None
            m = bt.metrics(rr, self.cdi, turnover, srs)
            description = desc.get(name)
            if description is None:
                if name.endswith('_melhor'):
                    description = 'Melhor par de médias entre 16 testados (seleção dentro da amostra)'
                elif name.startswith('primario'):
                    description = f'Eventos CUSUM com SMA10 > SMA60, saída por barreira tripla de {name[10:]} pregões'
                else:
                    description = 'Primário filtrado pelo meta-modelo (probabilidade mínima no nome)'
            rows.append({'estrategia': name, 'descricao': description, 'principal': name == main, **m})
        self.tables['estrategia_metricas'] = pd.DataFrame(rows)
        curves = []
        for name in [
            'cdi',
            'ibovespa',
            VOL_MATCHED,
            'igual_ponderada',
            'cruzamento_10_60',
            next(k for k in self.curves if k.endswith('_melhor')),
            f'primario_h{h}',
            main,
        ]:
            rr = everything[name][0].fillna(0)
            curves.append(pd.DataFrame({'data': rr.index, 'estrategia': name, 'indice': (1 + rr).cumprod().values}))
        self.tables['estrategia_curva'] = pd.concat(curves, ignore_index=True)
        self.tables['experimento_validacao'] = pd.DataFrame(
            self.validation_rows,
            columns=['experimento', 'modelo', 'validacao', 'dobra', 'metrica', 'valor', 'amostras'],
        )

    def current_signal(self):
        """Technical snapshot of each stock on the base date and the meta-model
        probability for the latest event (if there was one in the last 10 sessions)."""
        f = self.panels['fechamento']
        signal = ind.crossover_signal(f, 10, 60)
        changed = signal.diff().abs() > 0
        last = f.index[-1]
        e = self.main_events
        model = self.meta_model().fit(e[self.meta_cols].values, e['y'].values, sample_weight=e['peso'].values)
        X = ind.stack_panels({**self.fk, **self.fx})
        vol = labeling.daily_volatility(f)
        rows = []
        for t in f.columns:
            s = f[t].dropna()
            if s.empty or s.index[-1] != last:
                continue
            ev = labeling.cusum(np.log(f[t].values), 2 * vol[t].values)
            ev = [i for i in ev if i >= len(f) - 10 and signal[t].iloc[i] == 1]
            prob = None
            if ev:
                x = X.loc[(f.index[ev[-1]], t), self.meta_cols]
                if x.notna().all():
                    prob = float(model.predict_proba(x.values.reshape(1, -1))[0, 1])
            cross = changed[t][changed[t]]
            rows.append(
                {
                    'ticker': t,
                    'data': last.date(),
                    'fechamento_ajustado': s.iloc[-1],
                    'sma10': ind.sma(s, 10).iloc[-1],
                    'sma60': ind.sma(s, 60).iloc[-1],
                    'comprado': bool(signal[t].iloc[-1] == 1),
                    'pregoes_desde_cruzamento': int(len(f.loc[cross.index[-1] :]) - 1) if len(cross) else None,
                    'rsi14': ind.rsi(s, 14).iloc[-1],
                    'estocastico_k14': ind.stochastic(
                        s, self.panels['minima'][t].dropna(), self.panels['maxima'][t].dropna(), 14
                    )[0].iloc[-1],
                    'roc20': ind.roc(s, 20).iloc[-1],
                    'vol20': self.fx['vol20'][t].iloc[-1],
                    'dist_max252': self.fx['dist_max252'][t].iloc[-1],
                    'evento_recente': bool(ev),
                    'prob_meta': prob,
                }
            )
        self.tables['sinal_atual'] = pd.DataFrame(rows)


def _risk():
    pan = data.prices(('acao', 'etf', 'fii'))
    r = pan['retorno']
    ibov = data.benchmark('IBOV')
    r = r.join(ibov.pct_change().rename('IBOV'), how='left')
    daily, summary = [], []
    for t in r.columns:
        s = r[t].dropna()
        if len(s) < 300:
            continue
        v = {
            ('historico', 0.99): risk.historical_var(s, 0.99),
            ('historico', 0.95): risk.historical_var(s, 0.95),
            ('ewma', 0.99): risk.ewma_var(s, 0.99),
            ('ewma', 0.95): risk.ewma_var(s, 0.95),
            ('fhs', 0.99): risk.fhs_var(s, 0.99),
            ('fhs', 0.95): risk.fhs_var(s, 0.95),
        }
        es = risk.historical_es(s, 0.975)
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
        daily.append(d[d['data'] >= SAMPLE_START])
        for (method, level), series in v.items():
            summary.append({'ticker': t, 'metodo': method, 'nivel': level, **risk.backtest(s, series, level)})
    return pd.concat(daily, ignore_index=True), pd.DataFrame(summary), r


def _factors(daily_returns):
    cdi_m = db.query('select mes, cdi_mes from core.fato_macro_mensal')
    cdi_m = cdi_m.set_index(pd.to_datetime(cdi_m['mes']))['cdi_mes'].astype(float)
    fac = factors.build(cdi_m)
    count = daily_returns.notna().resample('MS').sum()
    ret_m = ((1 + daily_returns.fillna(0)).resample('MS').prod() - 1).where(count > 0)
    exp = factors.exposures(ret_m, cdi_m, fac)
    return fac, factors.summary(fac), exp, factors.correlation(fac)


@task('Laboratório quant (B3, BCB)', 'quant.*', name='laboratorio_quant')
def _write(tables):
    n = 0
    for name, df in tables.items():
        n += db.write(df, name, schema='quant')
    db.execute('create index on quant.var_diario (ticker, data)')
    return n


def run():
    lab = Lab()
    lab.experiment_a()
    lab.crossovers()
    lab.experiment_b()
    lab.consolidate()
    lab.current_signal()
    log.info('risk')
    var_d, var_b, ret = _risk()
    log.info('factors')
    fac, fac_sum, fac_exp, fac_corr = _factors(ret)
    tables = {
        **lab.tables,
        'var_diario': var_d,
        'var_backtest': var_b,
        'fator_mensal': fac,
        'fator_resumo': fac_sum,
        'fator_exposicao': fac_exp,
        'fator_correlacao': fac_corr,
    }
    _write(tables)
