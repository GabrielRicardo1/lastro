{{ config(severity='warn') }}
-- When estimated share capital gives way to the count reported to the CVM, market cap
-- should not jump: a large jump = a relevant issuance or buyback before 2020.
with v as (
    select ticker, data, valor_mercado, capital_estimado,
           lag(valor_mercado) over (partition by ticker order by data)    as vm_anterior,
           lag(capital_estimado) over (partition by ticker order by data) as estimado_anterior,
           fechamento / lag(fechamento) over (partition by ticker order by data) as variacao_preco
    from {{ ref('fato_multiplo_diario') }}
)
select ticker, data, vm_anterior, valor_mercado,
       valor_mercado / vm_anterior / variacao_preco - 1 as salto_sem_efeito_preco
from v
where estimado_anterior and not capital_estimado
  and abs(valor_mercado / vm_anterior / variacao_preco - 1) > 0.15
