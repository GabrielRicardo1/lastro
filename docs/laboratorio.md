# Laboratório quant

Ponto de partida: o notebook público *Building an Asset Trading Strategy* (Kaggle), que treina classificadores para prever se a média móvel de 10 dias está acima da de 60 e chega a acurácias acima de 90%. A pergunta aqui é se isso vira estratégia quando aplicado às ações da B3 com o cuidado que um gestor exigiria.

Código em `pipeline/lastro/quant/`. Resultados no schema `quant`, testados pelo dbt e mostrados na tela Laboratório.

## Experimento A: o notebook na B3

Mesmas features (razões de EMA 10/30/200, ROC 10/30, IFR 10/30/200, estocástico %K/%D 10/30/200, razões de média 21/63/252) e o mesmo alvo, nas ações do universo desde 2015.

| Random forest | k-fold embaralhado | walk-forward |
|---|---|---|
| Acurácia no alvo (SMA10 > SMA60) | 97,0% | 96,4% |
| AUC no alvo | 0,997 | 0,995 |
| Acerto da direção do preço em 20 pregões | 50,1% | 50,0% |
| Taxa de alta em 20 pregões (chutar sempre alta) | 54,1% | 54,1% |

A acurácia não vem de vazamento entre treino e teste (o walk-forward dá o mesmo número). Vem de tautologia: o alvo é praticamente uma função das features do mesmo dia. Como previsão de preço, o modelo empata com uma moeda e perde para apostar sempre em alta.

## Experimento B: meta-rotulagem

A regra do notebook vira o **modelo primário** e um segundo modelo decide se vale seguir cada sinal (López de Prado, 2018).

1. **Eventos** pelo filtro CUSUM simétrico, limiar de 2 volatilidades diárias.
2. **Lado**: compra se SMA10 > SMA60 no evento.
3. **Rótulo** por barreira tripla: lucro e stop a 1 vol x raiz do horizonte, saída por tempo em 10 ou 20 pregões.
4. **Meta-modelo**: random forest (300 árvores, profundidade 6, folha mínima 50, classes balanceadas) com as features do notebook e de contexto (vol de 20 dias e sua razão com a de 252, retornos de 5/20/60 dias, distância da máxima de 252, z-score do volume, Ibovespa acima da média de 200, retorno do Ibovespa em 20 dias).
5. **Pesos por unicidade** dos rótulos sobrepostos.
6. **Validação** comparando k-fold embaralhado, k-fold purgado com embargo e walk-forward.

| Validação | AUC | Precisão | Taxa base |
|---|---|---|---|
| k-fold embaralhado | 0,560 | 57,7% | 53,4% |
| k-fold purgado + embargo | 0,529 | 56,0% | 53,4% |
| walk-forward | 0,523 | 55,5% | 53,4% |

Embaralhar infla a AUC porque rótulos vizinhos compartilham o mesmo trecho de preço. Purgando, sobra um sinal pequeno, de 2 a 3 pontos de precisão acima da taxa base.

O sinal também não é estável no tempo: na dobra mais recente (o trecho final da amostra), a AUC fica abaixo de 0,5 nos dois esquemas que respeitam a ordem dos dados, 0,478 no walk-forward e 0,488 no k-fold purgado.

## Backtest fora da amostra

Retreino a cada janeiro a partir de 2018, só com rótulos já encerrados. Carteira de até 20 posições, só comprada, caixa remunerado a CDI, 0,10% de custo por lado. A configuração principal usa horizonte de 20 pregões, o mesmo da direção medida no experimento A, e probabilidade mínima de 0,50, o corte padrão do classificador. As outras cinco combinações de horizonte (10 ou 20) e corte (0,50, 0,55 ou 0,60) são variantes e entram como tentativas no DSR. O laboratório entrou no repositório num commit só, então o histórico do git não registra a ordem em que as configurações foram rodadas. Cada retreino só vê o passado, mas a lista de variantes e o universo de ações foram definidos com o período inteiro à vista; o DSR desconta as tentativas, não o viés do universo.

| Estratégia | CAGR | Vol | Sharpe | Drawdown | DSR |
|---|---|---|---|---|---|
| Meta h10 p0,55 (melhor variante) | 12,0% | 10,2% | 0,29 | -10,1% | 60% |
| Igual ponderada (todas as ações) | 13,5% | 25,2% | 0,28 | -48,5% | - |
| Melhor cruzamento 5/60 (de 16) | 11,9% | 13,1% | 0,25 | -23,1% | 58% |
| Notebook 10/60 | 11,0% | 13,2% | 0,18 | -24,9% | 51% |
| Meta h20 p0,50 (principal) | 10,9% | 17,9% | 0,17 | -32,9% | 46% |
| Ibovespa + CDI com a vol da principal | 10,5% | 17,9% | 0,15 | -37,2% | - |
| Ibovespa | 10,1% | 23,6% | 0,15 | -46,8% | - |
| CDI | 9,3% | 0,3% | - | 0,0% | - |

Sharpe sobre o excesso ao CDI. O **Deflated Sharpe Ratio** (Bailey e López de Prado, 2014) compara cada Sharpe com o máximo esperado entre N tentativas sem habilidade. Nenhuma variante passa de 95%: o melhor resultado é compatível com sorte dada a quantidade de configurações testadas.

O que a meta-rotulagem fez, linha a linha:

- **Contra o primário que ela filtra**, melhora. O primário h20 sozinho (todos os eventos CUSUM com SMA10 > SMA60) tem Sharpe de -0,06, CAGR de 5,8%, vol de 20,4% e drawdown de -36,7%. Filtrado pela configuração principal, vai a Sharpe de 0,17 e drawdown de -32,9%.
- **Contra a regra simples do notebook**, não melhora. A configuração principal tem vol de 17,9%, drawdown de -32,9% e Sharpe de 0,17; o cruzamento 10/60, sem modelo nenhum, tem vol de 13,2%, drawdown de -24,9% e Sharpe de 0,18.
- **Vol de 10% e queda de -10%** só aparecem na melhor variante (h10 p0,55), escolhida depois de ver as seis. É exatamente o caso que o DSR desconta, e ela fica em 60%.

O Ibovespa puro é um termo de comparação injusto para essas linhas, porque elas ficam parte do tempo no CDI. A comparação de mesmo risco é uma carteira de pesos fixos, 76% em Ibovespa e 24% em CDI, rebalanceada todo dia, com a mesma vol de 17,9% da configuração principal (`ibovespa_cdi_mesma_vol` em `quant.estrategia_metricas` e nas curvas). Ela rende 10,5% ao ano com pior queda de -37,2%; a principal rende 10,9% com -32,9%. O peso é calculado com a vol do período inteiro, então essa carteira serve de régua, não de estratégia que alguém poderia ter seguido desde 2018.

**Viés de sobrevivência.** O universo (`warehouse/seeds/universo_ativos.csv`) foi escolhido pela liquidez de hoje. Ficam de fora empresas que saíram da bolsa no período, como Cielo (2024), BR Malls (2023) e SulAmérica (2022), e as que perderam liquidez depois de quebrar, como Americanas. Entram 11 das 81 ações que só começaram a negociar depois de janeiro de 2018 (Rede D'Or, Assaí, Hapvida e outras). Isso tende a melhorar todas as linhas da tabela, inclusive a igual ponderada, e o backtest deve ser lido com esse desconto.

## Risco

VaR de 1 dia por ativo, sempre com dados até a véspera:

- **Histórico**: quantil dos últimos 250 retornos.
- **EWMA**: normal com volatilidade RiskMetrics (λ = 0,94).
- **FHS**: retornos padronizados pela vol EWMA, quantil empírico, reescalado pela vol do dia.

Backtest em todo o universo desde 2014 (VaR 99%):

| Método | Taxa de exceção | Rejeita Kupiec | Zonas de Basileia (verde/amarela/vermelha) |
|---|---|---|---|
| Histórico | 1,48% | 68% | 34 / 62 / 3 |
| EWMA | 1,54% | 72% | 47 / 52 / 0 |
| FHS | 1,19% | 1% | 81 / 18 / 0 |

O histórico é lento para mudar de regime e o EWMA subestima a cauda. A FHS resolve as duas coisas.

## Fatores

MKT, SMB, HML, WML e IML construídos no próprio universo (tercis igual-ponderados, uma ação por empresa, no estilo do NEFIN), mensais desde 2015. Com ~75 empresas, SMB e IML têm correlação de 0,74; com os dois na mesma regressão os betas explodem em sinais opostos. Por isso as exposições por ativo usam Carhart (MKT, SMB, HML, WML) em janelas de 60 meses, e o IML fica só como série.

## Referências

- López de Prado, M. (2018). *Advances in Financial Machine Learning*. Wiley.
- Bailey, D. e López de Prado, M. (2014). The Deflated Sharpe Ratio. *Journal of Portfolio Management*.
- Kupiec, P. (1995). Techniques for verifying the accuracy of risk measurement models.
- Christoffersen, P. (1998). Evaluating interval forecasts.
- Carhart, M. (1997). On persistence in mutual fund performance.
