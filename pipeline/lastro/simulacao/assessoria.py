"""Operação SIMULADA de um escritório de assessoria de investimentos.

Nenhum dado aqui é de cliente, assessor ou instituição real. Nomes, clientes,
fluxos e receitas são gerados por regras explícitas (abaixo) com semente fixa.
Os retornos dos produtos, por outro lado, são os retornos reais de mercado do
mês, vindos dos marts (mercado.py). Assim AUC, rentabilidade e efeito mercado
reagem ao ciclo de verdade (Covid em 2020, Selic a 13,75%, o 26/10/2026...).

Identidade garantida por construção e verificada no dbt:
    saldo_final = saldo_inicial + entradas - saídas + rendimento
"""
import logging

import numpy as np
import pandas as pd

from .. import db
from ..registro import tarefa
from . import mercado

log = logging.getLogger('lastro.simulacao')
SEMENTE = 20261130
ORIGEM = 'SIMULADO'

# ---------------------------------------------------------------------------
# produtos: (código, nome, classe, subclasse, fonte do retorno, ROA a.a., receita)
#   fonte: 'cdi:x' (x vezes o CDI), 'cdi+:s' (CDI + s a.a.), 'ltn', 'ntnb', 'ntnb+:s',
#          'ticker:XXXX', 'sim:...' (série sintética marcada como simulada)
#   receita: 'roa' (sobre saldo médio) ou 'upfront' (sobre aplicação, na emissão)
# ---------------------------------------------------------------------------
PRODUTOS_BASE = [
    ('CDB_LIQ', 'CDB liquidez diária', 'Renda fixa pós', 'Bancário', 'cdi:1.00', 0.0030, 'roa'),
    ('CDB_2A', 'CDB 2 anos', 'Renda fixa pós', 'Bancário', 'cdi:1.07', 0.0120, 'upfront'),
    ('LCI_LCA', 'LCI/LCA 1 ano', 'Renda fixa pós', 'Bancário isento', 'cdi:0.93', 0.0080, 'upfront'),
    ('TES_SELIC', 'Tesouro Selic', 'Renda fixa pós', 'Título público', 'cdi:0.998', 0.0005, 'roa'),
    ('FI_CRED', 'Fundo crédito privado CDI+', 'Renda fixa pós', 'Fundo', 'cdi+:0.012', 0.0060, 'roa'),
    ('TES_PRE', 'Tesouro Prefixado (~3 anos)', 'Renda fixa pré', 'Título público', 'ltn', 0.0005, 'roa'),
    ('CDB_PRE', 'CDB prefixado', 'Renda fixa pré', 'Bancário', 'ltn+:0.005', 0.0100, 'upfront'),
    ('TES_IPCA', 'Tesouro IPCA+ (~5 anos)', 'Renda fixa inflação', 'Título público', 'ntnb', 0.0005, 'roa'),
    ('DEB_INC', 'Debênture incentivada IPCA+', 'Renda fixa inflação', 'Crédito privado isento', 'ntnb+:0.009', 0.0200, 'upfront'),
    ('MM_MACRO', 'Multimercado macro', 'Multimercado', 'Fundo', 'sim:mm_macro', 0.0080, 'roa'),
    ('MM_QUANT', 'Multimercado quantitativo', 'Multimercado', 'Fundo', 'sim:mm_quant', 0.0070, 'roa'),
    ('FIA_LO', 'Fundo de ações long only', 'Renda variável', 'Fundo de ações', 'sim:fia', 0.0090, 'roa'),
    ('PREV_MOD', 'Previdência moderada (PGBL/VGBL)', 'Previdência', 'Fundo previdenciário', 'sim:prev', 0.0070, 'roa'),
]
CLASSES = ['Renda fixa pós', 'Renda fixa pré', 'Renda fixa inflação', 'Multimercado',
           'Renda variável', 'Fundos imobiliários', 'Internacional', 'Previdência']

# alocação-alvo por perfil de suitability (soma 1)
ALOCACAO = {
    'Conservador': [0.70, 0.05, 0.15, 0.05, 0.00, 0.00, 0.00, 0.05],
    'Moderado':    [0.45, 0.08, 0.15, 0.10, 0.10, 0.05, 0.02, 0.05],
    'Arrojado':    [0.25, 0.08, 0.15, 0.12, 0.25, 0.07, 0.05, 0.03],
    'Agressivo':   [0.12, 0.05, 0.10, 0.10, 0.45, 0.08, 0.08, 0.02],
}

EQUIPES = [
    # código, nome, perfil de clientes, assessores iniciais, contratações/ano
    ('PRV', 'Private', 'Private', 5, 0.8),
    ('ARC', 'Alta Renda Centro', 'Alta Renda', 7, 1.5),
    ('ARS', 'Alta Renda Sul', 'Alta Renda', 6, 1.2),
    ('DIG', 'Digital', 'Varejo', 6, 2.0),
    ('MRV', 'Mesa de Renda Variável', 'Alta Renda', 4, 0.8),
]

NOMES = ['Ana', 'Bruno', 'Camila', 'Daniel', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique', 'Isabela', 'João',
         'Larissa', 'Lucas', 'Mariana', 'Marcelo', 'Natália', 'Otávio', 'Paula', 'Rafael', 'Renata', 'Rodrigo',
         'Sofia', 'Thiago', 'Vanessa', 'Vinícius', 'Beatriz', 'Caio', 'Fernanda', 'Gustavo', 'Juliana', 'Leonardo',
         'Letícia', 'Mateus', 'Patrícia', 'Pedro', 'Priscila', 'Ricardo', 'Tatiana', 'André', 'Carolina', 'Diego']
SOBRENOMES = ['Almeida', 'Barros', 'Cardoso', 'Duarte', 'Esteves', 'Farias', 'Guimarães', 'Lacerda', 'Machado',
              'Nogueira', 'Pacheco', 'Queiroz', 'Rezende', 'Siqueira', 'Teixeira', 'Valadares', 'Xavier', 'Moura',
              'Prado', 'Vasconcelos', 'Bastos', 'Coelho', 'Fontes', 'Leal', 'Matos', 'Pires', 'Sales', 'Torres']

UFS = ['SP', 'SP', 'SP', 'RJ', 'RJ', 'MG', 'MG', 'PR', 'RS', 'SC', 'DF', 'GO', 'BA', 'PE', 'ES']


class Escritorio:
    def __init__(self):
        self.rng = np.random.default_rng(SEMENTE)
        self.meses = mercado.meses()
        self._carregar_mercado()
        self._montar_produtos()

    # ---- mercado ----------------------------------------------------------------
    def _carregar_mercado(self):
        macro = mercado.cdi_mensal()
        ret, vol = mercado.ativos_mensais()
        ltn = mercado.tesouro_prazo_constante('LTN', 3)
        ntnb = mercado.tesouro_prazo_constante('NTN-B Principal', 5)
        m = self.meses
        self.cdi = macro['cdi_mes'].reindex(m).fillna(0).values
        self.selic = macro['selic_meta_fim'].reindex(m).ffill().values
        self.ret_ativos = ret.reindex(m)
        self.vol_ativos = vol.reindex(m)
        self.ltn = ltn.reindex(m).fillna(pd.Series(self.cdi, index=m)).values
        self.ntnb = ntnb.reindex(m).fillna(pd.Series(self.cdi, index=m)).values
        self.ibov = self.ret_ativos['BOVA11'].fillna(0).values
        self.ivvb = self.ret_ativos['IVVB11'].fillna(0).values
        # séries sintéticas (marcadas SIMULADO no dim_produto)
        r = self.rng
        n = len(m)
        self.sinteticas = {
            'mm_macro': self.cdi + 0.0015 + 0.20 * (self.ibov - self.cdi) + r.normal(0, 0.012, n),
            'mm_quant': self.cdi + 0.0008 + r.normal(0, 0.009, n),
            'fia': self.ibov - 0.0004 + r.normal(0, 0.018, n),
            'prev': 0.75 * self.cdi + 0.25 * self.ntnb - 0.0006,
        }

    def _retorno_fonte(self, fonte):
        tipo, _, arg = fonte.partition(':')
        if tipo == 'cdi':
            return self.cdi * float(arg)
        if tipo == 'cdi+':
            return (1 + self.cdi) * (1 + float(arg)) ** (1 / 12) - 1
        if tipo == 'ltn':
            return self.ltn
        if tipo == 'ltn+':
            return (1 + self.ltn) * (1 + float(arg)) ** (1 / 12) - 1
        if tipo == 'ntnb':
            return self.ntnb
        if tipo == 'ntnb+':
            return (1 + self.ntnb) * (1 + float(arg)) ** (1 / 12) - 1
        if tipo == 'ticker':
            return self.ret_ativos[arg].values  # NaN antes do primeiro pregão
        if tipo == 'sim':
            return self.sinteticas[arg]
        raise ValueError(fonte)

    def _montar_produtos(self):
        uni = pd.read_csv(__import__('lastro.config', fromlist=['x']).WAREHOUSE / 'seeds' / 'universo_ativos.csv')
        linhas = list(PRODUTOS_BASE)
        for t, classe, setor in uni[['ticker', 'classe', 'setor']].itertuples(index=False):
            if t not in self.ret_ativos.columns:
                continue
            if classe == 'acao':
                linhas.append((t, t, 'Renda variável', 'Ações', f'ticker:{t}', 0.0045, 'corretagem'))
            elif classe == 'fii':
                linhas.append((t, t, 'Fundos imobiliários', 'FII', f'ticker:{t}', 0.0040, 'corretagem'))
            elif t in ('IVVB11',):
                linhas.append((t, t, 'Internacional', 'ETF', f'ticker:{t}', 0.0030, 'corretagem'))
            elif t in ('GOLD11',):
                linhas.append((t, t, 'Internacional', 'ETF ouro', f'ticker:{t}', 0.0030, 'corretagem'))
            else:
                linhas.append((t, t, 'Renda variável', 'ETF', f'ticker:{t}', 0.0030, 'corretagem'))
        self.produtos = pd.DataFrame(linhas, columns=['codigo', 'nome', 'classe', 'subclasse', 'fonte', 'roa', 'receita'])
        self.produtos['id_produto'] = np.arange(1, len(self.produtos) + 1)
        self.ret_produtos = np.vstack([self._retorno_fonte(f) for f in self.produtos['fonte']]).T  # meses x produtos
        self.disponivel = ~np.isnan(self.ret_produtos)
        self.ret_produtos = np.nan_to_num(self.ret_produtos)

    # ---- pessoas ----------------------------------------------------------------
    def _nome(self):
        return f"{self.rng.choice(NOMES)} {self.rng.choice(SOBRENOMES)}"

    def gerar(self):
        r = self.rng
        P = len(self.produtos)
        nm = len(self.meses)
        classe_idx = self.produtos['classe'].map({c: i for i, c in enumerate(CLASSES)}).values

        assessores, equipes = [], []
        id_ass = 0
        for cod, nome, perfil, n0, contrat in EQUIPES:
            equipes.append({'id_equipe': cod, 'equipe': nome, 'publico_alvo': perfil,
                            'gestor': self._nome(), 'origem': ORIGEM})
            for _ in range(n0):
                id_ass += 1
                assessores.append(self._novo_assessor(id_ass, cod, 0, senior=True))
            # contratações ao longo do tempo
            for t in range(1, nm):
                if r.random() < contrat / 12:
                    id_ass += 1
                    assessores.append(self._novo_assessor(id_ass, cod, t))
        ass = pd.DataFrame(assessores)
        # algumas saídas (assessor deixa o escritório)
        for i in ass.index:
            if r.random() < 0.22:
                ass.loc[i, 'mes_saida'] = int(r.integers(ass.loc[i, 'mes_entrada'] + 12, nm + 30))
        ass['mes_saida'] = ass['mes_saida'].where(ass['mes_saida'] < nm)

        # ---- estado da simulação ----
        clientes = []
        saldo = np.zeros((0, P))
        cli_ass = []            # assessor atual de cada cliente
        cli_ativo = []
        cli_alvo = []           # pesos-alvo por produto
        cli_W = []              # patrimônio total declarado (dentro e fora do escritório)
        cli_ini_12 = []         # para rentabilidade móvel
        movs, posicoes, receitas, historico, oport = [], [], [], [], []

        def ativos_no_mes(t):
            return ass[(ass['mes_entrada'] <= t) & (ass['mes_saida'].isna() | (ass['mes_saida'] > t))]

        for t, mes in enumerate(self.meses):
            data_mes = mes.to_timestamp(how='end').normalize()
            ret = self.ret_produtos[t]
            disp = self.disponivel[t]
            saldo_ini = saldo.copy()
            entradas = np.zeros_like(saldo)
            saidas = np.zeros_like(saldo)
            n_cli = saldo.shape[0]

            # 1. saídas de assessores: carteira redistribuída na equipe
            sairam = ass[ass['mes_saida'] == t]
            for _, a in sairam.iterrows():
                ficam = ativos_no_mes(t)
                ficam = ficam[(ficam['id_equipe'] == a['id_equipe']) & (ficam['id_assessor'] != a['id_assessor'])]
                if ficam.empty:
                    ficam = ativos_no_mes(t)
                for c in [i for i in range(n_cli) if cli_ass[i] == a['id_assessor'] and cli_ativo[i]]:
                    novo = int(r.choice(ficam['id_assessor'].values))
                    historico.append({'id_cliente': c + 1, 'id_assessor_anterior': a['id_assessor'],
                                      'id_assessor_novo': novo, 'data': data_mes, 'motivo': 'saída do assessor'})
                    cli_ass[c] = novo
                    # parte da carteira acompanha o assessor que saiu nos meses seguintes
                    if r.random() < 0.30:
                        clientes[c]['churn_programado'] = t + int(r.integers(1, 7))

            # 2. novos clientes (captação por transferência de outra instituição)
            for _, a in ativos_no_mes(t).iterrows():
                lam = {'Private': 0.9, 'Alta Renda': 2.2, 'Varejo': 4.5}[a['publico']]
                lam *= min(1.0, 0.4 + (t - a['mes_entrada']) / 24)  # rampa do assessor novo
                for _ in range(r.poisson(lam * a['habilidade'])):
                    c = len(clientes)
                    perfil = r.choice(list(ALOCACAO), p=[0.22, 0.42, 0.26, 0.10])
                    W = self._patrimonio(a['publico'])
                    clientes.append({
                        'id_cliente': c + 1, 'id_assessor_origem': a['id_assessor'],
                        'perfil_suitability': perfil, 'segmento': self._segmento(W),
                        'patrimonio_declarado': round(W, 2), 'uf': r.choice(UFS),
                        'faixa_etaria': r.choice(['18-29', '30-39', '40-49', '50-59', '60+'], p=[.14, .27, .25, .19, .15]),
                        'canal_aquisicao': r.choice(['Indicação', 'Evento', 'Digital', 'Portabilidade'], p=[.42, .14, .26, .18]),
                        'data_inicio': data_mes, 'data_saida': None, 'origem': ORIGEM,
                        'churn_programado': None,
                    })
                    cli_ass.append(a['id_assessor'])
                    cli_ativo.append(True)
                    cli_W.append(W)
                    cli_alvo.append(self._alvo(perfil, a['id_equipe'], t, disp, classe_idx))
                    saldo = np.vstack([saldo, np.zeros(P)])
                    saldo_ini = np.vstack([saldo_ini, np.zeros(P)])
                    entradas = np.vstack([entradas, np.zeros(P)])
                    saidas = np.vstack([saidas, np.zeros(P)])
                    cli_ini_12.append([])
                    v = W * r.uniform(0.25, 0.75)
                    aloc = v * cli_alvo[c]
                    entradas[c] += aloc
                    for p in np.nonzero(aloc)[0]:
                        movs.append((c + 1, cli_ass[c], int(self.produtos['id_produto'][p]),
                                     self._dia(mes), 'transferencia_entrada', aloc[p]))
                    # oportunidade ganha que originou o cliente
                    oport.append(self._oportunidade(c + 1, a['id_assessor'], mes, 'Novo cliente', v, 'ganha'))
            n_cli = saldo.shape[0]
            if n_cli == 0:
                continue
            ativos = np.array(cli_ativo)

            # 3. rendimento do mês sobre o saldo inicial (fluxos no fim do mês)
            rend = saldo_ini * ret

            # 4. aportes e resgates
            queda = self.ibov[t] < -0.07
            for c in np.nonzero(ativos)[0]:
                if clientes[c]['data_inicio'] == data_mes:
                    continue
                W = cli_W[c]
                seg = clientes[c]['segmento']
                p_aporte = {'Varejo': 0.20, 'Alta Renda': 0.24, 'Private': 0.27}[seg]
                if r.random() < p_aporte:
                    v = W * r.lognormal(np.log(0.025), 0.7)
                    alvo = self._inclinacao_macro(cli_alvo[c], t, classe_idx)
                    aloc = v * alvo
                    entradas[c] += aloc
                    for p in np.nonzero(aloc)[0]:
                        movs.append((c + 1, cli_ass[c], int(self.produtos['id_produto'][p]), self._dia(mes), 'aporte', aloc[p]))
                    if v > 200_000:
                        oport.append(self._oportunidade(c + 1, cli_ass[c], mes, 'Aporte', v, 'ganha'))
                base = saldo_ini[c] + rend[c] + entradas[c]
                tot = base.sum()
                if tot <= 0:
                    continue
                p_resg = 0.08
                frac = r.uniform(0.03, 0.22)
                rv = classe_idx == CLASSES.index('Renda variável')
                if queda and base[rv].sum() > 0 and r.random() < 0.25:
                    # resgate em pânico: vende parte da renda variável depois de um mês ruim
                    v_rv = base * rv * r.uniform(0.2, 0.6)
                    saidas[c] += v_rv
                    for p in np.nonzero(v_rv)[0]:
                        movs.append((c + 1, cli_ass[c], int(self.produtos['id_produto'][p]), self._dia(mes), 'resgate', v_rv[p]))
                elif r.random() < p_resg:
                    v_res = base * frac
                    saidas[c] += v_res
                    for p in np.nonzero(v_res > 1)[0]:
                        movs.append((c + 1, cli_ass[c], int(self.produtos['id_produto'][p]), self._dia(mes), 'resgate', v_res[p]))

            # 5. evasão (cliente leva tudo para outra instituição)
            for c in np.nonzero(ativos)[0]:
                if clientes[c]['data_inicio'] == data_mes:
                    continue
                hist = cli_ini_12[c]
                perdeu_cdi = len(hist) >= 12 and (np.prod([1 + x for x in hist[-12:]]) - 1) < (np.prod(1 + self.cdi[t - 12:t]) - 1) - 0.04
                hazard = 0.0035 * (3 if perdeu_cdi else 1)
                if clientes[c]['churn_programado'] == t or r.random() < hazard:
                    resto = saldo_ini[c] + rend[c] + entradas[c] - saidas[c]
                    saidas[c] += resto
                    for p in np.nonzero(resto > 1)[0]:
                        movs.append((c + 1, cli_ass[c], int(self.produtos['id_produto'][p]), self._dia(mes), 'transferencia_saida', resto[p]))
                    cli_ativo[c] = False
                    clientes[c]['data_saida'] = data_mes
                    clientes[c]['motivo_saida'] = ('acompanhou assessor' if clientes[c]['churn_programado'] == t
                                                   else 'desempenho' if perdeu_cdi else 'outros')

            # 6. fechamento do mês
            saldo = saldo_ini + rend + entradas - saidas
            saldo[np.abs(saldo) < 0.005] = 0
            for c in range(n_cli):
                if saldo_ini[c].sum() > 0:
                    cli_ini_12[c].append(rend[c].sum() / saldo_ini[c].sum())

            # receita do escritório
            medio = (saldo_ini + saldo) / 2
            roa = self.produtos['roa'].values
            tipo_rec = self.produtos['receita'].values
            giro = 0.08 + 1.5 * abs(self.ibov[t])
            rec = np.where(tipo_rec == 'roa', medio * roa / 12, 0)
            rec += np.where(tipo_rec == 'corretagem', medio * giro * 0.0025 + medio * roa / 12 * 0.2, 0)
            rec += np.where(tipo_rec == 'upfront', entradas * roa, 0)

            cs, ps = np.nonzero((saldo_ini > 0) | (saldo > 0) | (entradas > 0) | (saidas > 0))
            for c, p in zip(cs, ps):
                posicoes.append((data_mes, c + 1, cli_ass[c], int(self.produtos['id_produto'][p]),
                                 saldo_ini[c, p], entradas[c, p], saidas[c, p], rend[c, p], saldo[c, p], rec[c, p]))

            # oportunidades perdidas e em aberto (o funil não é só de ganhos)
            for _, a in ativos_no_mes(t).iterrows():
                for _ in range(r.poisson(3.0 / a['habilidade'])):
                    tipo = r.choice(['Novo cliente', 'Aporte', 'Renda variável', 'Previdência'], p=[.45, .25, .2, .1])
                    est = 'perdida' if t < nm - 3 else r.choice(['perdida', 'proposta', 'reunião', 'prospecção'])
                    oport.append(self._oportunidade(None, a['id_assessor'], mes, tipo,
                                                    self._patrimonio(a['publico']) * r.uniform(0.1, 0.6), est))
            if t % 12 == 0:
                log.info('%s: %s clientes ativos, AUC R$ %.0f mi', mes, sum(cli_ativo), saldo.sum() / 1e6)

        self._gravar(equipes, ass, clientes, movs, posicoes, historico, oport)

    # ---- regras auxiliares ----------------------------------------------------------
    def _novo_assessor(self, id_, equipe, mes, senior=False):
        r = self.rng
        publico = next(e[2] for e in EQUIPES if e[0] == equipe)
        if equipe == 'PRV':
            publico = 'Private'
        return {'id_assessor': id_, 'nome': self._nome(), 'id_equipe': equipe, 'publico': publico,
                'mes_entrada': mes, 'mes_saida': None,
                'senioridade': 'Sênior' if senior else r.choice(['Júnior', 'Pleno', 'Sênior'], p=[.5, .35, .15]),
                'certificacao': 'CNPI' if equipe == 'MRV' else r.choice(['AAI', 'CEA', 'CFP'], p=[.5, .35, .15]),
                'habilidade': float(np.clip(r.lognormal(0, 0.35), 0.4, 2.5)),
                'meta_captacao_mensal': {'PRV': 6e6, 'ARC': 2.5e6, 'ARS': 2.5e6, 'DIG': 8e5, 'MRV': 2e6}[equipe]}

    def _patrimonio(self, publico):
        mu, s = {'Private': (np.log(6e6), 0.7), 'Alta Renda': (np.log(9e5), 0.6), 'Varejo': (np.log(1.2e5), 0.8)}[publico]
        return float(self.rng.lognormal(mu, s))

    @staticmethod
    def _segmento(W):
        return 'Private' if W >= 3e6 else 'Alta Renda' if W >= 3e5 else 'Varejo'

    def _alvo(self, perfil, equipe, t, disp, classe_idx):
        """Pesos-alvo por produto: classe pelo perfil, produtos sorteados dentro da classe."""
        r = self.rng
        w_classe = np.array(ALOCACAO[perfil], dtype=float)
        if equipe == 'MRV':  # clientes da mesa de RV carregam mais bolsa
            mov = min(0.15, w_classe[0])
            w_classe[0] -= mov
            w_classe[CLASSES.index('Renda variável')] += mov
        w_classe = np.clip(w_classe * r.uniform(0.7, 1.3, len(w_classe)), 0, None)
        w_classe /= w_classe.sum()
        alvo = np.zeros(len(self.produtos))
        vol = self.vol_ativos.iloc[t]
        for k, classe in enumerate(CLASSES):
            if w_classe[k] == 0:
                continue
            cand = np.nonzero((classe_idx == k) & disp)[0]
            if len(cand) == 0:
                continue
            if classe in ('Renda variável', 'Fundos imobiliários'):
                # ações e FIIs mais líquidos têm mais chance; 3 a 8 papéis
                liq = np.array([np.sqrt(vol.get(self.produtos['codigo'][p], 0) or 0) + 1 for p in cand])
                n = min(len(cand), int(r.integers(3, 9)))
                esc = r.choice(cand, size=n, replace=False, p=liq / liq.sum())
            else:
                esc = r.choice(cand, size=min(len(cand), int(r.integers(1, 3))), replace=False)
            pesos = r.dirichlet(np.ones(len(esc)))
            alvo[esc] += w_classe[k] * pesos
        return alvo / alvo.sum()

    def _inclinacao_macro(self, alvo, t, classe_idx):
        """Com Selic alta, o aporte novo vai mais para renda fixa pós."""
        a = alvo.copy()
        if self.selic[t] >= 11:
            rv = classe_idx == CLASSES.index('Renda variável')
            pos = classe_idx == CLASSES.index('Renda fixa pós')
            mov = a[rv].sum() * 0.35
            if mov > 0 and a[pos].sum() > 0:
                a[rv] *= 0.65
                a[pos] += mov * a[pos] / a[pos].sum()
        return a / a.sum()

    def _dia(self, mes):
        return (mes.to_timestamp() + pd.Timedelta(days=int(self.rng.integers(0, 27)))).normalize()

    def _oportunidade(self, id_cliente, id_assessor, mes, tipo, valor, estagio):
        r = self.rng
        fim = mes.to_timestamp(how='end').normalize()
        criada = fim - pd.Timedelta(days=int(r.integers(10, 90)))
        return {'id_cliente': id_cliente, 'id_assessor': id_assessor, 'tipo': tipo,
                'valor_estimado': round(valor * r.uniform(0.8, 1.3), 2),
                'valor_realizado': round(valor, 2) if estagio == 'ganha' else None,
                'estagio': estagio, 'data_criacao': criada,
                'data_fechamento': fim if estagio in ('ganha', 'perdida') else None,
                'motivo_perda': r.choice(['Taxa/condição', 'Concorrência', 'Timing', 'Sem retorno do cliente'])
                if estagio == 'perdida' else None, 'origem': ORIGEM}

    @tarefa('Simulação (SIMULADO)', 'simulado.*')
    def _gravar(self, equipes, ass, clientes, movs, posicoes, historico, oport):
        n = 0
        prod = self.produtos.assign(origem=ORIGEM)
        prod['serie_sintetica'] = prod['fonte'].str.startswith('sim:')
        n += db.gravar(prod.drop(columns=['fonte']), 'produto', schema='simulado')
        n += db.gravar(pd.DataFrame(equipes), 'equipe', schema='simulado')
        a = ass.copy()
        idx = self.meses
        a['data_entrada'] = [idx[int(m)].to_timestamp().normalize() for m in a['mes_entrada']]
        a['data_saida'] = [idx[int(m)].to_timestamp(how='end').normalize() if pd.notna(m) else None for m in a['mes_saida']]
        a['origem'] = ORIGEM
        n += db.gravar(a.drop(columns=['mes_entrada', 'mes_saida', 'publico']), 'assessor', schema='simulado')
        cli = pd.DataFrame(clientes).drop(columns=['churn_programado'])
        n += db.gravar(cli, 'cliente', schema='simulado')
        mv = pd.DataFrame(movs, columns=['id_cliente', 'id_assessor', 'id_produto', 'data', 'tipo', 'valor'])
        mv['valor'] = mv['valor'].round(2)
        mv = mv[mv['valor'] > 0]
        mv.insert(0, 'id_movimentacao', np.arange(1, len(mv) + 1))
        mv['origem'] = ORIGEM
        n += db.gravar(mv, 'movimentacao', schema='simulado')
        pos = pd.DataFrame(posicoes, columns=['mes', 'id_cliente', 'id_assessor', 'id_produto', 'saldo_inicial',
                                              'entradas', 'saidas', 'rendimento', 'saldo_final', 'receita'])
        for c in ['saldo_inicial', 'entradas', 'saidas', 'rendimento', 'saldo_final', 'receita']:
            pos[c] = pos[c].astype(float)
        pos['origem'] = ORIGEM
        n += db.gravar(pos, 'posicao_mensal', schema='simulado')
        n += db.gravar(pd.DataFrame(historico, columns=['id_cliente', 'id_assessor_anterior', 'id_assessor_novo', 'data', 'motivo'])
                       .assign(origem=ORIGEM), 'troca_assessor', schema='simulado')
        op = pd.DataFrame(oport)
        op.insert(0, 'id_oportunidade', np.arange(1, len(op) + 1))
        n += db.gravar(op, 'oportunidade', schema='simulado')
        return n


def gerar():
    Escritorio().gerar()
