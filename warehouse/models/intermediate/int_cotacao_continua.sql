-- Continuous series for each asset in the universe. When the stock changed its
-- ticker (ELET3 -> AXIA3, CCRO3 -> MOTV3...), the sessions of the old ticker come in
-- under the current ticker, converted by the exchange ratio.
with uni as (
    select ticker from {{ ref('universo_ativos') }}
),
suc as (
    select ticker, ticker_origem, valido_de, valido_ate, relacao_troca
    from {{ ref('sucessao_codigos') }}
),
mapa as (
    select u.ticker, u.ticker as ticker_origem,
           date '2000-01-01' as valido_de, date '2099-12-31' as valido_ate, 1::numeric as relacao_troca
    from uni u
    where not exists (select 1 from suc s where s.ticker = u.ticker)
    union all
    select s.* from suc s join uni u using (ticker)
)
select
    m.ticker,
    c.data,
    c.ticker                         as codigo_negociado,
    c.isin,
    c.especificacao,
    c.abertura   / m.relacao_troca   as abertura,
    c.maxima     / m.relacao_troca   as maxima,
    c.minima     / m.relacao_troca   as minima,
    c.fechamento / m.relacao_troca   as fechamento,
    c.negocios,
    c.quantidade * m.relacao_troca   as quantidade,
    c.volume_financeiro
from mapa m
join {{ ref('stg_b3__cotacoes') }} c
  on c.ticker = m.ticker_origem
 and c.data between m.valido_de and m.valido_ate
