# Lastro

[English](README.md) · **Português** · [Site no ar](https://gabrielricardo1.github.io/lastro/)

Plataforma de análise de investimentos pensada para quem trabalha com isso: assessor, especialista de renda variável, wealth manager, gestor comercial. Junta dados públicos de mercado da B3, CVM, Banco Central e Tesouro com uma operação de assessoria simulada e um laboratório quantitativo.

O projeto vai da ingestão até a tela: Python baixa e carrega as fontes, dbt modela e testa no Postgres, um export gera JSON estático e o front em React + TypeScript lê esses arquivos. A interface tem versão em português e em inglês, com a troca PT-BR/EN no topo.

![Visão geral](docs/img/visao.png)

## O problema

Os dados de mercado no Brasil são públicos, mas espalhados: a cotação diária vem em arquivos de largura fixa da B3, as demonstrações em zips da CVM, as taxas na API do Banco Central e a curva de juros no Tesouro. Juntar tudo de um jeito em que um profissional confie exige preço ajustado, fundamentos na data em que foram divulgados (sem olhar o futuro) e conferência contra uma fonte externa.

Do lado da assessoria, as perguntas são de fluxo, não de preço: quanto do crescimento do AUC veio de captação líquida e quanto do mercado, quais equipes convertem oportunidades, quais clientes estão fora do perfil de risco. O dado real disso é confidencial, então o projeto simula a operação com regras explícitas e marca cada linha como simulada.

## O que tem

| Tela | Para que serve |
|---|---|
| **Visão geral** | Ibovespa, CDI, pré de 2 anos, dólar, amplitude do mercado (% acima da MM200), classes em base 100, maiores altas e baixas, setores e curva de juros. |
| **Mercado** | Monitor com filtros, screener com presets (valor, dividendos, qualidade, tendência, baixa vol) e campos livres, desempenho por setor e proventos dos últimos 12 meses. |
| **Ativo** | Candles com médias, desempenho contra Ibovespa e CDI, drawdown, fundamentos trimestrais (TTM), histórico de múltiplos com faixa interquartil, proventos, VaR com backtest e betas de fatores. |
| **Comparador** | Até 5 ativos lado a lado em datas alinhadas: retorno, CAGR, vol, Sharpe, drawdown, beta, VaR, ES, correlação e fundamentos. |
| **Carteira** | O usuário monta a própria carteira (ou importa CSV) e vê histórico, risco, contribuição de cada ativo para o risco, concentração e proventos estimados. Fica só no navegador. |
| **Wealth** | AUC, captação líquida, efeito mercado, receita e ROA por equipe; ponte do AUC no ano; rentabilidade por perfil contra o CDI; clientes fora do perfil de risco. **Dados simulados.** |
| **Assessores** | Scorecard, decomposição mensal do AUC, funil de oportunidades, pipeline aberto e retenção por safra. **Dados simulados.** |
| **Macro** | Curva nominal, real e inflação implícita, histórico dos vértices, inclinação, Focus, juro real ex-post, classes por ano e índices globais. |
| **Laboratório** | O notebook do Kaggle reproduzido e criticado, meta-rotulagem, backtest walk-forward com retreino anual e Deflated Sharpe, VaR histórico/EWMA/FHS e fatores no estilo NEFIN. |
| **Método** | Fontes, linhagem dos 60 modelos dbt, dicionário de métricas, conciliação com fonte externa e limitações. |

| | |
|---|---|
| ![Ativo](docs/img/ativo.png) | ![Comparador](docs/img/comparar.png) |
| ![Carteira](docs/img/carteira.png) | ![Wealth](docs/img/wealth.png) |
| ![Laboratório](docs/img/lab.png) | ![Linhagem](docs/img/linhagem.png) |
| ![Screener](docs/img/mercado.png) | ![Macro](docs/img/macro.png) |

## Laboratório: o que deu

O ponto de partida foi o notebook *Building an Asset Trading Strategy*, que prevê se a média de 10 dias está acima da de 60 e chega a mais de 90% de acurácia. Aplicado às ações da B3:

- O random forest acerta **96,4%** do alvo no walk-forward, mas acerta a **direção do preço em 20 pregões só 50,0%** das vezes, contra 54,1% de quem chuta sempre alta. O alvo é quase uma função das features do mesmo dia.
- Com a regra do notebook como modelo primário e um meta-modelo filtrando os sinais (CUSUM, barreira tripla, pesos por unicidade), a AUC cai de 0,560 no k-fold embaralhado para 0,523 no walk-forward. Sobra um sinal pequeno.
- No backtest de 2018 em diante, a configuração principal (horizonte 20, probabilidade 0,50) melhora o primário que ela filtra (Sharpe de -0,06 para 0,17), mas não a regra simples 10/60: vol de 17,9% contra 13,2%, drawdown de -32,9% contra -24,9%, Sharpe de 0,17 contra 0,18. Vol de 10% e drawdown de -10% só aparecem na melhor das 6 variantes (h10 p0,55), escolhida depois de ver o resultado, e o **Deflated Sharpe** dela fica em 60%: compatível com sorte. Contra uma carteira de Ibovespa e CDI com a mesma vol da principal, a diferença é pequena: 10,9% contra 10,5% ao ano, pior queda de -32,9% contra -37,2%.
- O universo é o de hoje, escolhido pela liquidez atual: quem saiu da bolsa no período (Cielo, BR Malls, SulAmérica) não está nele, e 11 das 81 ações só começaram a negociar depois de 2018. O backtest carrega esse viés de sobrevivência.
- No VaR 99%, a simulação histórica filtrada (FHS) é rejeitada pelo teste de Kupiec em 1% dos ativos. Histórico e EWMA, em cerca de 70%.

Detalhes em [docs/laboratorio.md](docs/laboratorio.md).

## Arquitetura

```mermaid
flowchart LR
    subgraph SRC[Fontes públicas]
        B3[B3 COTAHIST<br/>e eventos corporativos]
        CVM[CVM DFP / ITR]
        BCB[Banco Central<br/>SGS e Focus]
        TES[Taxas do Tesouro]
        YF[Yahoo Finance]
    end
    SRC --> ING[Ingestão em Python<br/>pipeline/lastro/sources]
    ING --> RAW[(Postgres<br/>raw)]
    RAW --> DBT[dbt<br/>staging > intermediate > core]
    DBT --> SIM[Simulação da assessoria<br/>lastro/simulation]
    DBT --> QNT[Laboratório quant<br/>lastro/quant]
    SIM --> MARTS[(marts do dbt<br/>consumo)]
    QNT --> MARTS
    DBT --> MARTS
    MARTS --> EXP[Export JSON]
    MARTS --> API[FastAPI]
    EXP --> WEB[React + TypeScript<br/>GitHub Pages]
```

- **pipeline/**: ingestão (`lastro/sources`), simulação (`lastro/simulation`), laboratório (`lastro/quant`), consultas e export.
- **warehouse/**: projeto dbt com staging, intermediate, core e consumo. A camada core segue modelagem dimensional (fatos e dimensões): na parte de mercado, 3 dimensões (`dim_ativo`, `dim_empresa`, `dim_calendario`) e 8 tabelas fato; a assessoria simulada tem as suas próprias dimensões e fatos. 99 testes de dados, incluindo identidade contábil da simulação e ausência de look-ahead nos múltiplos.
- **api/**: FastAPI que serve os mesmos pacotes do export direto do banco.
- **web/**: Vite, React 19, TypeScript, React Router e Lightweight Charts. Os outros gráficos são SVG próprios.

Mais em [docs/arquitetura.md](docs/arquitetura.md).

## Os dados em números

- 98 ativos líquidos: 81 ações, 12 FIIs e 5 ETFs, diários desde 2014.
- 60 modelos dbt e 99 testes de dados.
- Cerca de 1 GB de arquivos brutos da B3 e da CVM na primeira carga, em cache depois.

## Exemplos de consulta

Os marts ficam no schema `consumo`. Screener de dividendos com qualidade e liquidez:

```sql
select ticker, setor, p_l, dy_12m, roe, vol_12m
from consumo.equity_painel
where classe = 'acao'
  and p_l between 0 and 10
  and dy_12m >= 0.06
  and roe >= 0.15
  and volume_medio_21d >= 20e6   -- R$ 20 mi por dia
order by dy_12m desc;
```

Captação líquida contra efeito mercado por ano, na operação simulada:

```sql
select extract(year from mes)::int as ano,
       round(sum(captacao_liquida)::numeric / 1e6) as captacao_liquida_mi,
       round(sum(efeito_mercado)::numeric / 1e6)   as efeito_mercado_mi
from consumo.wm_auc_mensal
where id_equipe = 'TOTAL'
group by 1 order by 1;
```

Estratégias ordenadas pelo Deflated Sharpe:

```sql
select estrategia, cagr, sharpe, dsr
from quant.estrategia_metricas
where dsr is not null
order by dsr desc;
```

## Fontes

| Fonte | Uso |
|---|---|
| B3, arquivos COTAHIST | Cotações diárias de ações, FIIs e ETFs desde 2014 |
| B3, proventos e eventos | Dividendos, JCP, desdobramentos e grupamentos |
| CVM, DFP e ITR | Demonstrações trimestrais e composição do capital |
| Banco Central (SGS e Focus) | CDI, Selic, IPCA, dólar, expectativas |
| Tesouro Transparente | Taxas indicativas de LTN, NTN-F e NTN-B para a curva |
| Yahoo Finance | Nível do Ibovespa, índices globais e conciliação |

Os benchmarks de small caps, dividendos, S&P 500 em reais e ouro usam ETFs da B3 (SMAL11, DIVO11, IVVB11, GOLD11) para ter retorno total.

## Dados simulados

As telas **Wealth** e **Assessores** usam uma operação de assessoria inteiramente simulada: clientes, assessores, equipes, fluxos, oportunidades e receitas são gerados por regras explícitas com semente fixa, e toda linha carrega `origem = 'SIMULADO'`. Nenhum dado vem de instituição ou cliente real.

O que é real é o mercado: CDI, Tesouro, ações, FIIs e ETFs rendem o que renderam de fato em cada mês. Multimercado, fundo de ações e previdência usam séries sintéticas montadas a partir dessas, e estão marcadas como tal. Regras em [docs/simulacao.md](docs/simulacao.md).

## Como rodar

### Só o site

Os JSON já exportados estão em `web/public/data`, então basta:

```bash
cd web
npm install
npm run dev
```

Ou com Docker: `docker compose up web` e abrir `http://localhost:8080`.

### Pipeline completo

Precisa de Postgres. Com Docker:

```bash
cp .env.example .env
docker compose up -d db
docker compose --profile pipeline run --rm pipeline
```

Sem Docker, com um Postgres local e Python 3.11+:

```bash
cd pipeline
pip install -e ".[api,dev]"
export LASTRO_DB_URL=postgresql://lastro:lastro@localhost:5433/lastro
python -m lastro tudo   # ou: python -m lastro all
```

Cada etapa também roda sozinha: `carregar`, `transformar`, `simular`, `quant`, `exportar`. Os mesmos comandos têm apelidos em inglês: `load`, `transform`, `simulate`, `quant`, `export` e `all` (para `tudo`). A primeira carga baixa cerca de 1 GB de arquivos da B3 e da CVM e leva um bom tempo; depois fica tudo em cache em `dados/`.

Testes: `pytest` em `pipeline/` e `dbt build` em `warehouse/`.

### Atualizar os dados

Os dados publicados vão até 2026-11-30. Para incluir um mês, espere sair o dado de fim de mês (para dezembro de 2026, a partir de 2027-01-02) e então:

1. Mude `END` e `BASE_DATE` em `pipeline/lastro/config.py` para o novo fim de mês, por exemplo `date(2026, 12, 31)`.
2. Mude `data_base` em `warehouse/dbt_project.yml` para a mesma data (`'2026-12-31'`).
3. Rode o pipeline completo: `python -m lastro tudo` (ou `all`). Ele baixa o que é novo, reconstrói o warehouse, refaz a simulação até o novo mês e regrava `web/public/data`.
4. Faça commit dos JSON novos. O workflow do site publica no push.

## Qualidade

- **dbt:** 99 testes de dados (unicidade, nulos, relações, faixas, identidade contábil da simulação, conciliação com fonte externa).
- **Python:** testes unitários com pytest, lint e formatação com Ruff, hooks de pre-commit.
- **CI no GitHub Actions:**
  - lint e testes do pipeline;
  - `dbt parse` para validar todos os modelos;
  - lint e build do front;
  - deploy do site no GitHub Pages.
- **Reprodutibilidade:** cache das fontes em `dados/`, semente fixa na simulação, versões do Python fixadas em `pipeline/constraints.txt` (usadas no CI), variáveis em `.env.example` e Docker Compose para subir tudo.

## Limitações

- O universo tem 98 ativos líquidos (81 ações, 12 FIIs e 5 ETFs), não a bolsa inteira.
- O universo foi escolhido pela liquidez de hoje. Empresas que saíram da bolsa no período (Cielo, BR Malls, SulAmérica) ou perderam liquidez depois de quebrar (Americanas) ficam de fora, e ações que abriram capital depois de 2018 entram. Isso favorece os retornos passados, inclusive no backtest (viés de sobrevivência).
- Fundamentos de bancos e seguradoras não seguem o mesmo plano de contas; margens e dívida/EBITDA não se aplicam a eles.
- Valor de mercado antes de 2020 é estimado a partir do capital social informado.
- O backtest é só comprado (o caixa fica no CDI) e não modela impacto de mercado além do custo de 0,10% por lado.

Nada aqui é recomendação de investimento.

## Próximos passos

- Atualização diária agendada (GitHub Actions ou um job na nuvem) em vez de rodar o pipeline à mão.
- Teste de integração do pipeline contra um Postgres de CI com uma amostra pequena de dados.
- Ampliar o universo para todas as ações com liquidez mínima.

## Créditos

- Notebook *Building an Asset Trading Strategy* (Kaggle), ponto de partida do laboratório.
- López de Prado, *Advances in Financial Machine Learning* (2018), e Bailey e López de Prado, *The Deflated Sharpe Ratio* (2014).
- Metodologia de fatores inspirada no NEFIN (FEA-USP).
- Gráficos de candle com [Lightweight Charts](https://github.com/tradingview/lightweight-charts), licença Apache 2.0.

## Licença

[MIT](LICENSE)
