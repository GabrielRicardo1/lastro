# Arquitetura

```mermaid
flowchart LR
    subgraph fontes[Fontes públicas]
        B3[B3<br/>COTAHIST, proventos,<br/>eventos, carteiras]
        CVM[CVM<br/>DFP, ITR,<br/>composição do capital]
        BCB[BCB<br/>SGS e Focus]
        TES[Tesouro<br/>Transparente]
        YF[Yahoo Finance<br/>globais e conferência]
    end

    subgraph pg[Postgres]
        RAW[(raw)]
        STG[(staging)]
        INT[(intermediate)]
        CORE[(core)]
        CONS[(consumo)]
        SIM[(simulado)]
        Q[(quant)]
    end

    fontes -->|pipeline Python| RAW
    RAW -->|dbt| STG --> INT --> CORE --> CONS
    CORE -->|retornos do mês| SIMU[Simulação da<br/>assessoria]
    SIMU --> SIM -->|dbt| CORE
    CORE --> LAB[Laboratório quant]
    LAB --> Q -->|dbt testa| CONS
    CONS --> EXP[Exportador]
    CONS --> API[FastAPI]
    EXP -->|JSON estático| WEB[Site React]
    API -.->|VITE_API=1| WEB
```

## Etapas

| Etapa | Comando | O que faz |
|---|---|---|
| Carga | `python -m lastro carregar` | Baixa cada fonte, guarda o bruto em `dados/brutos/` e grava no schema `raw`. Cada tarefa fica registrada em `meta.execucao` com início, fim, status e linhas. |
| Transformação | `python -m lastro transformar` | `dbt seed` e `dbt build` das camadas de mercado. |
| Simulação | `python -m lastro simular` | Gera a operação de assessoria (schema `simulado`) e roda os modelos `pos_simulacao`. |
| Laboratório | `python -m lastro quant` | Treina e testa os modelos, grava `quant` e roda os testes `pos_quant`. |
| Exportação | `python -m lastro exportar` | Gera `web/public/data/*.json` a partir das mesmas consultas da API. |
| Tudo | `python -m lastro tudo` | Todas as etapas em ordem. |

Cada etapa também aceita o nome em inglês: `load`, `transform`, `simulate`, `quant`, `export` e `all`.

## Camadas do dbt

- **staging**: tipos, nomes e limpeza de cada fonte, um modelo por tabela bruta.
- **intermediate**: as partes difíceis. Sucessão de códigos (ex.: troca de ticker), eventos na data ex com prioridade B3 > Yahoo confirmado pelo salto de preço > ajuste manual documentado, retorno total diário, escala do capital social por documento, trimestres desacumulados.
- **core**: fatos e dimensões. Cotação diária com preço ajustado, proventos, fundamentos trimestrais, múltiplos diários sem olhar o futuro, benchmarks, curva de juros, macro.
- **consumo**: o que as telas leem. Painel de ações, setores, retorno por classe e ano, conciliação com o Yahoo, e os marts de wealth e BI da operação simulada.

## Por que JSON estático

O site não precisa de servidor: o exportador grava um pacote por tela e um por ativo, e o build do Vite publica tudo junto. A API existe para quem quiser consultar os marts direto; ela chama a mesma função (`lastro.export.package`), então os dois caminhos não divergem.

## Docker

```bash
docker compose up -d db                       # Postgres na porta 5433
docker compose --profile pipeline run pipeline # carga completa (demora: baixa ~12 anos de COTAHIST)
docker compose up -d api web                   # API em :8000 e site em :8080
```
