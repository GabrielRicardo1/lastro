-- One row per asset on the base date: price, returns by window (total return),
-- risk, liquidity, technicals and multiples. It is the table behind the Market Watch and the screener.
{% set base = var('data_base') %}
with cal as (
    select data, numero_pregao from {{ ref('dim_calendario') }}
),
n0 as (select numero_pregao as n from cal where data = date '{{ base }}'),
r as (
    select r.*, c.numero_pregao
    from {{ ref('int_retorno_diario') }} r
    join cal c using (data)
    where c.numero_pregao > (select n from n0) - 260 and r.data <= date '{{ base }}'
),
ibov as (
    select b.data, b.retorno as rm from {{ ref('fato_benchmark_diario') }} b where benchmark = 'IBOV'
),
janelas as (
    select ticker,
        max(indice_rt) filter (where numero_pregao = (select n from n0))       as i0,
        max(indice_rt) filter (where numero_pregao = (select n from n0) - 1)   as i1d,
        max(indice_rt) filter (where numero_pregao = (select n from n0) - 5)   as i1s,
        max(indice_rt) filter (where numero_pregao = (select n from n0) - 21)  as i1m,
        max(indice_rt) filter (where numero_pregao = (select n from n0) - 63)  as i3m,
        max(indice_rt) filter (where numero_pregao = (select n from n0) - 126) as i6m,
        max(indice_rt) filter (where numero_pregao = (select n from n0) - 252) as i12m,
        max(fechamento) filter (where numero_pregao = (select n from n0))      as fechamento,
        max(fechamento) filter (where numero_pregao = (select n from n0) - 1)  as fechamento_anterior,
        max(data) as ultimo_pregao
    from r group by 1
),
ytd as (
    select r.ticker, max(r.indice_rt) filter (
        where r.data = (select max(data) from cal where data < date_trunc('year', date '{{ base }}'))) as iano
    from r group by 1
),
risco as (
    select r.ticker,
        stddev_samp(r.retorno_total) filter (where r.numero_pregao > (select n from n0) - 252) * sqrt(252) as vol_12m,
        stddev_samp(r.retorno_total) filter (where r.numero_pregao > (select n from n0) - 63) * sqrt(252)  as vol_3m,
        covar_samp(r.retorno_total, i.rm) filter (where r.numero_pregao > (select n from n0) - 252)
          / nullif(var_samp(i.rm) filter (where r.numero_pregao > (select n from n0) - 252), 0)          as beta_12m,
        corr(r.retorno_total, i.rm) filter (where r.numero_pregao > (select n from n0) - 252)             as correlacao_ibov_12m,
        avg(r.volume_financeiro) filter (where r.numero_pregao > (select n from n0) - 21)                as volume_medio_21d,
        avg(r.negocios) filter (where r.numero_pregao > (select n from n0) - 21)                         as negocios_medio_21d,
        sum((r.volume_financeiro > 0)::int) filter (where r.numero_pregao > (select n from n0) - 63) / 63.0 as presenca_pregoes_3m,
        max(r.fechamento_ajustado) filter (where r.numero_pregao > (select n from n0) - 252)              as maxima_52s,
        min(r.fechamento_ajustado) filter (where r.numero_pregao > (select n from n0) - 252)              as minima_52s,
        avg(r.fechamento_ajustado) filter (where r.numero_pregao > (select n from n0) - 50)               as mm50,
        avg(r.fechamento_ajustado) filter (where r.numero_pregao > (select n from n0) - 200)              as mm200,
        avg(greatest(r.retorno_preco, 0)) filter (where r.numero_pregao > (select n from n0) - 14)        as ganho_medio_14,
        avg(greatest(-r.retorno_preco, 0)) filter (where r.numero_pregao > (select n from n0) - 14)       as perda_media_14
    from r left join ibov i using (data)
    group by 1
),
dd as (
    select ticker, min(indice_rt / pico - 1) as max_drawdown_12m
    from (
        select ticker, indice_rt,
               max(indice_rt) over (partition by ticker order by data) as pico
        from r where numero_pregao > (select n from n0) - 252
    ) x group by 1
),
mult as (
    select * from {{ ref('fato_multiplo_diario') }} where data = date '{{ base }}'
)
select
    a.ticker, a.classe, a.nome, a.setor, a.subsetor, a.especie, a.segmento_listagem,
    a.negociado_na_data_base,
    j.ultimo_pregao,
    j.fechamento,
    j.fechamento / nullif(j.fechamento_anterior, 0) - 1 as variacao_dia_preco,
    j.i0 / nullif(j.i1d, 0) - 1   as retorno_dia,
    j.i0 / nullif(j.i1s, 0) - 1   as retorno_semana,
    j.i0 / nullif(j.i1m, 0) - 1   as retorno_1m,
    j.i0 / nullif(j.i3m, 0) - 1   as retorno_3m,
    j.i0 / nullif(j.i6m, 0) - 1   as retorno_6m,
    j.i0 / nullif(j.i12m, 0) - 1  as retorno_12m,
    j.i0 / nullif(y.iano, 0) - 1  as retorno_ano,
    k.vol_12m, k.vol_3m, k.beta_12m, k.correlacao_ibov_12m, d.max_drawdown_12m,
    k.volume_medio_21d, k.negocios_medio_21d, k.presenca_pregoes_3m,
    k.maxima_52s, k.minima_52s,
    k.mm50, k.mm200,
    case when k.perda_media_14 = 0 then 100
         else 100 - 100 / (1 + k.ganho_medio_14 / k.perda_media_14) end as ifr_14,
    m.valor_mercado, m.p_l, m.p_vp, m.ev_ebitda, m.p_receita, m.dy_12m,
    m.roe,
    case when a.subsetor = 'Holdings' then null else m.margem_bruta end   as margem_bruta,
    case when a.subsetor = 'Holdings' then null else m.margem_ebitda end  as margem_ebitda,
    case when a.subsetor = 'Holdings' then null else m.margem_liquida end as margem_liquida,
    m.divida_liquida_ebitda, m.trimestre_referencia, m.data_divulgacao, m.modelo_contabil
from {{ ref('dim_ativo') }} a
left join janelas j using (ticker)
left join ytd y using (ticker)
left join risco k using (ticker)
left join dd d using (ticker)
left join mult m using (ticker)
