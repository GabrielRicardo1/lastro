# Operação de assessoria (SIMULADA)

Os módulos Wealth management e Advisor BI precisam de clientes, assessores, aportes e oportunidades. Dado real disso não existe em fonte pública (e não deveria). Então a operação é **inteiramente simulada**, com semente fixa e regras explícitas em `pipeline/lastro/simulacao/assessoria.py`. Toda tabela carrega `origem = 'SIMULADO'` e as telas mostram o selo.

O que **não** é inventado é o mercado: cada produto rende o retorno do mês tirado dos marts de mercado. A operação sente a Covid em 2020, a Selic a 13,75% e as quedas da bolsa porque o dinheiro dos clientes está aplicado no mercado de verdade.

## Produtos

| Classe | Produtos | Retorno |
|---|---|---|
| Renda fixa pós | CDB liquidez, CDB 2 anos, LCI/LCA, Tesouro Selic, fundo de crédito | múltiplo do CDI ou CDI + spread |
| Renda fixa pré | Tesouro Prefixado, CDB pré | LTN de prazo constante (~3 anos) pela curva do Tesouro |
| Renda fixa inflação | Tesouro IPCA+, debênture incentivada | NTN-B de prazo constante (~5 anos) |
| Renda variável | ações e ETFs do universo, fundo de ações | retorno total da B3; o fundo é Ibovespa + ruído (sintético) |
| Fundos imobiliários | FIIs do universo | retorno total da B3 |
| Internacional | IVVB11 | retorno total da B3 |
| Multimercado | macro e quantitativo | CDI + prêmio + ruído (sintético) |
| Previdência | previdência moderada | 75% CDI + 25% NTN-B (sintético) |

As três séries sintéticas ficam marcadas em `dim_produto.serie_sintetica`.

## Regras de comportamento

- **Equipes**: Private, Alta Renda Centro, Alta Renda Sul, Digital e Mesa de Renda Variável, com contratações ao longo do tempo. Cerca de 22% dos assessores saem; a carteira é redistribuída na equipe e 30% desses clientes vão embora nos meses seguintes, acompanhando quem saiu.
- **Novos clientes**: processo de Poisson por assessor, mais intenso no varejo e mais raro no private, com rampa nos primeiros 24 meses e um fator de habilidade individual. Perfil de suitability sorteado (22% conservador, 42% moderado, 26% arrojado, 10% agressivo); o cliente traz de 25% a 75% do patrimônio declarado.
- **Alocação**: carteira modelo por perfil (seed `alocacao_perfil`), com desvio individual de até 30% no peso de cada classe. Clientes da mesa de renda variável carregam mais bolsa. Com a Selic a partir de 11%, os aportes novos tiram 35% da renda variável e levam para o pós-fixado.
- **Aportes e resgates**: probabilidade mensal por segmento. Em dezembro, quem tem previdência manda metade do aporte para o PGBL (dedução no IR). Depois de um mês com Ibovespa abaixo de -7%, parte dos clientes vende renda variável (resgate em pânico).
- **Evasão**: risco base de 0,35% ao mês, três vezes maior para quem ficou mais de 4 pontos abaixo do CDI em 12 meses.
- **Receita**: ROA sobre o saldo médio, upfront na emissão de crédito bancário e privado, e corretagem proporcional ao giro em renda variável.
- **Funil**: cada cliente novo e cada aporte grande vira uma oportunidade ganha; o aporte leva o nome da classe que recebeu a maior parte (Renda variável, Previdência ou Aporte genérico). Oportunidades perdidas e em aberto são geradas por assessor, com motivo de perda.

## Garantias

Testadas no dbt (`warehouse/tests/`):

- `saldo_final = saldo_inicial + entradas - saídas + rendimento` em cada posição;
- o saldo final de um mês é o inicial do seguinte;
- as movimentações somam as entradas e saídas das posições (tolerância de R$ 1);
- AUC final = inicial + captação líquida + efeito mercado + transferência interna, por equipe e no total.
