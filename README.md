# Lastro

**English** · [Português](README.pt-BR.md) · [Live site](https://gabrielricardo1.github.io/lastro/)

[![testes](https://github.com/GabrielRicardo1/lastro/actions/workflows/testes.yml/badge.svg)](https://github.com/GabrielRicardo1/lastro/actions/workflows/testes.yml)
[![site](https://github.com/GabrielRicardo1/lastro/actions/workflows/pages.yml/badge.svg)](https://github.com/GabrielRicardo1/lastro/actions/workflows/pages.yml)

Investment analytics platform for people who work in the Brazilian market: financial advisors, equity specialists, wealth managers and sales leads. It combines public market data from B3 (the Brazilian exchange), CVM (the securities regulator), the Central Bank and the National Treasury with a simulated advisory business and a quantitative research lab.

It covers the whole path from ingestion to screen: Python downloads and loads the sources, dbt models and tests them in Postgres, an export step writes static JSON, and a React + TypeScript front end reads those files. The interface has Portuguese and English versions, with a PT-BR/EN toggle in the header.

![Overview](docs/img/visao.png)

## The problem

Market data in Brazil is public but scattered: daily quotes come in fixed-width files from B3, financial statements in CVM zip archives, rates from the Central Bank API and the yield curve from the Treasury. Putting them together in a way that a professional can trust needs adjusted prices, point-in-time fundamentals (no look-ahead), and checks against an external source.

On the advisory side, the questions are about flows rather than prices: how much of AUC growth came from net new money and how much from market performance, which teams convert opportunities, which clients sit outside their risk profile. Real data for that is confidential, so this project simulates it with explicit rules and labels every row as simulated.

## What is in it

| Screen | What it answers |
|---|---|
| **Overview** | Ibovespa, CDI, 2y rate, USD/BRL, market breadth (% above the 200-day average), asset classes rebased to 100, top movers, sectors and the yield curve. |
| **Market** | Monitor with filters, screener with presets (value, dividends, quality, trend, low vol) and free fields, sector performance and 12-month dividends. |
| **Asset** | Candles with moving averages, performance against Ibovespa and CDI, drawdown, quarterly fundamentals (TTM), multiples history with interquartile band, dividends, VaR with backtest and factor betas. |
| **Compare** | Up to 5 assets on aligned dates: return, CAGR, vol, Sharpe, drawdown, beta, VaR, ES, correlation and fundamentals. |
| **Portfolio** | Users build their own portfolio (or import a CSV) and see history, risk, each asset's risk contribution, concentration and estimated dividends. Stays in the browser. |
| **Wealth** | AUC, net new money, market effect, revenue and ROA by team; AUC bridge for the year; return by risk profile against CDI; clients outside their profile. **Simulated data.** |
| **Advisors** | Scorecard, monthly AUC decomposition, opportunity funnel, open pipeline and retention by cohort. **Simulated data.** |
| **Macro** | Nominal, real and breakeven curves, vertex history, slope, Focus survey, ex-post real rate, classes by year and global indices. |
| **Lab** | A Kaggle notebook reproduced and critiqued, meta-labeling, walk-forward backtest with yearly retraining and Deflated Sharpe, historical/EWMA/FHS VaR and NEFIN-style factors. |
| **Method** | Sources, lineage of the 60 dbt models, metrics dictionary, reconciliation with an external source and limitations. |

| | |
|---|---|
| ![Asset](docs/img/ativo.png) | ![Compare](docs/img/comparar.png) |
| ![Portfolio](docs/img/carteira.png) | ![Wealth](docs/img/wealth.png) |
| ![Lab](docs/img/lab.png) | ![Lineage](docs/img/linhagem.png) |
| ![Screener](docs/img/mercado.png) | ![Macro](docs/img/macro.png) |

## Lab results

The starting point was the Kaggle notebook *Building an Asset Trading Strategy*, which predicts whether the 10-day moving average is above the 60-day one and reports more than 90% accuracy. Applied to B3 stocks:

- A random forest gets **96.4%** of the target right in walk-forward, but gets the **20-day price direction right only 50.0%** of the time, against 54.1% for always guessing up. The target is almost a function of same-day features.
- Using the notebook rule as the primary model and a meta-model to filter its signals (CUSUM, triple barrier, uniqueness weights), AUC drops from 0.560 with shuffled k-fold to 0.523 in walk-forward. A small signal is left.
- In the backtest from 2018 on, the main configuration (horizon 20, probability 0.50) improves on the primary model it filters (Sharpe from -0.06 to 0.17), but not on the simple 10/60 rule: 17.9% vol against 13.2%, -32.9% max drawdown against -24.9%, Sharpe 0.17 against 0.18. A 10% vol and a -10% drawdown only show up in the best of the 6 variants (h10 p0.55), picked after seeing the results, and its **Deflated Sharpe** is 60%: consistent with luck. Against an Ibovespa and CDI mix with the same vol as the main configuration, the gap is small: 10.9% against 10.5% a year, worst drawdown of -32.9% against -37.2%.
- The universe is today's, picked by current liquidity: companies that left the exchange during the period (Cielo, BR Malls, SulAmérica) are not in it, and 11 of the 81 stocks only started trading after 2018. The backtest carries that survivorship bias.
- For 99% VaR, filtered historical simulation (FHS) is rejected by the Kupiec test in 1% of assets. Historical and EWMA, in about 70%.

Details in [docs/laboratorio.md](docs/laboratorio.md) (in Portuguese).

## Architecture

```mermaid
flowchart LR
    subgraph SRC[Public sources]
        B3[B3 COTAHIST<br/>and corporate events]
        CVM[CVM DFP / ITR]
        BCB[Central Bank<br/>SGS and Focus]
        TES[Treasury rates]
        YF[Yahoo Finance]
    end
    SRC --> ING[Python ingestion<br/>pipeline/lastro/sources]
    ING --> RAW[(Postgres<br/>raw)]
    RAW --> DBT[dbt<br/>staging > intermediate > core]
    DBT --> SIM[Advisory simulation<br/>lastro/simulation]
    DBT --> QNT[Quant lab<br/>lastro/quant]
    SIM --> MARTS[(dbt marts<br/>consumo)]
    QNT --> MARTS
    DBT --> MARTS
    MARTS --> EXP[JSON export]
    MARTS --> API[FastAPI]
    EXP --> WEB[React + TypeScript<br/>GitHub Pages]
```

- **pipeline/**: ingestion (`lastro/sources`), simulation (`lastro/simulation`), lab (`lastro/quant`), queries and export.
- **warehouse/**: dbt project with staging, intermediate, core and consumption layers. The core layer follows dimensional modeling: on the market side, 3 dimensions (`dim_ativo`, `dim_empresa`, `dim_calendario`) and 8 fact tables; the simulated advisory business has its own dimensions and facts. 99 data tests, including the accounting identity of the simulation and no look-ahead in the multiples.
- **api/**: FastAPI that serves the same packages as the export, straight from the database.
- **web/**: Vite, React 19, TypeScript, React Router and Lightweight Charts. The other charts are hand-written SVG.

More in [docs/arquitetura.md](docs/arquitetura.md) (in Portuguese).

## Data in numbers

- 98 liquid assets: 81 stocks, 12 REITs (FIIs) and 5 ETFs, daily since 2014.
- 60 dbt models and 99 data tests.
- About 1 GB of raw files from B3 and CVM on the first load, cached afterwards.

## Example queries

The marts live in the `consumo` schema. Dividend screener with quality and liquidity filters:

```sql
select ticker, setor, p_l, dy_12m, roe, vol_12m
from consumo.equity_painel
where classe = 'acao'
  and p_l between 0 and 10
  and dy_12m >= 0.06
  and roe >= 0.15
  and volume_medio_21d >= 20e6   -- BRL 20 mn a day
order by dy_12m desc;
```

Net new money against market effect by year, in the simulated business:

```sql
select extract(year from mes)::int as ano,
       round(sum(captacao_liquida)::numeric / 1e6) as captacao_liquida_mi,
       round(sum(efeito_mercado)::numeric / 1e6)   as efeito_mercado_mi
from consumo.wm_auc_mensal
where id_equipe = 'TOTAL'
group by 1 order by 1;
```

Strategies ranked by Deflated Sharpe:

```sql
select estrategia, cagr, sharpe, dsr
from quant.estrategia_metricas
where dsr is not null
order by dsr desc;
```

## Sources

| Source | Use |
|---|---|
| B3, COTAHIST files | Daily quotes for stocks, REITs and ETFs since 2014 |
| B3, corporate events | Dividends, interest on equity, splits and reverse splits |
| CVM, DFP and ITR | Quarterly statements and share count |
| Central Bank (SGS and Focus) | CDI, Selic, IPCA, USD/BRL, expectations |
| Tesouro Transparente | Indicative rates for LTN, NTN-F and NTN-B to build the curve |
| Yahoo Finance | Ibovespa level, global indices and reconciliation |

Small caps, dividends, S&P 500 in BRL and gold benchmarks use B3 ETFs (SMAL11, DIVO11, IVVB11, GOLD11) to get total return.

## Simulated data

The **Wealth** and **Advisors** screens use a fully simulated advisory business: clients, advisors, teams, flows, opportunities and revenue are generated by explicit rules with a fixed seed, and every row carries `origem = 'SIMULADO'`. No data comes from a real institution or client.

What is real is the market: CDI, Treasury bonds, stocks, REITs and ETFs return what they actually returned each month. Multi-asset funds, equity funds and pension plans use synthetic series built from those, and are labeled as such. Rules in [docs/simulacao.md](docs/simulacao.md) (in Portuguese).

## Running it

### Site only

The exported JSON files are already in `web/public/data`:

```bash
cd web
npm install
npm run dev
```

Or with Docker: `docker compose up web` and open `http://localhost:8080`.

### Full pipeline

Needs Postgres. With Docker:

```bash
cp .env.example .env
docker compose up -d db
docker compose --profile pipeline run --rm pipeline
```

Without Docker, with a local Postgres and Python 3.11+:

```bash
cd pipeline
pip install -e ".[api,dev]"
export LASTRO_DB_URL=postgresql://lastro:lastro@localhost:5433/lastro
python -m lastro tudo   # or: python -m lastro all
```

Each step also runs on its own. The original Portuguese names still work, and each has an English alias:

| Step | Command | Alias |
|---|---|---|
| Load the sources into `raw` | `carregar` | `load` |
| dbt seed and build | `transformar` | `transform` |
| Advisory simulation | `simular` | `simulate` |
| Quant lab | `quant` | `quant` |
| JSON export | `exportar` | `export` |
| Every step in order | `tudo` | `all` |

The first load downloads about 1 GB of B3 and CVM files and takes a while; after that everything is cached in `dados/`.

Tests: `pytest` in `pipeline/` and `dbt build` in `warehouse/`.

### Updating the data

The published data ends on 2026-11-30. To add a month, wait for the month-end data to come out (for December 2026, from 2027-01-02) and then:

1. Set `END` and `BASE_DATE` in `pipeline/lastro/config.py` to the new month-end, for example `date(2026, 12, 31)`.
2. Set `data_base` in `warehouse/dbt_project.yml` to the same date (`'2026-12-31'`).
3. Run the full pipeline: `python -m lastro tudo` (or `all`). It downloads what is new, rebuilds the warehouse, redraws the simulation up to the new month and rewrites `web/public/data`.
4. Commit the new JSON files. The site workflow publishes them on push.

## Quality

- **dbt:** 99 data tests (uniqueness, nulls, relationships, ranges, accounting identity of the simulation, reconciliation with an external source).
- **Python:** unit tests with pytest, lint and formatting with Ruff, pre-commit hooks.
- **CI on GitHub Actions:**
  - pipeline lint and tests;
  - `dbt parse` to validate every model;
  - front-end lint and build;
  - site deploy to GitHub Pages.
- **Reproducibility:** source cache in `dados/`, fixed seed in the simulation, Python versions pinned in `pipeline/constraints.txt` (used by CI), settings in `.env.example` and Docker Compose for the whole stack.

## Limitations

- The universe is 98 liquid assets (81 stocks, 12 REITs and 5 ETFs), not the whole exchange.
- The universe was picked by today's liquidity. Companies that left the exchange during the period (Cielo, BR Malls, SulAmérica) or lost liquidity after collapsing (Americanas) are left out, and stocks listed after 2018 are in. That flatters past returns, the backtest included (survivorship bias).
- Banks and insurers do not follow the same chart of accounts, so margins and debt/EBITDA do not apply to them.
- Market cap before 2020 is estimated from reported share capital.
- The backtest is long only (cash sits in CDI) and does not model market impact beyond the 0.10% cost per side.

Nothing here is investment advice.

## Roadmap

- Scheduled daily refresh (GitHub Actions or a cloud job) instead of running the pipeline by hand.
- Pipeline integration test against a CI Postgres with a small data sample.
- Wider universe: every stock above a minimum liquidity.

## Credits

- Kaggle notebook *Building an Asset Trading Strategy*, the starting point for the lab.
- López de Prado, *Advances in Financial Machine Learning* (2018), and Bailey and López de Prado, *The Deflated Sharpe Ratio* (2014).
- Factor methodology inspired by NEFIN (FEA-USP).
- Candlestick charts with [Lightweight Charts](https://github.com/tradingview/lightweight-charts), Apache 2.0 license.

## License

[MIT](LICENSE)
