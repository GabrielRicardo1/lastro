-- Shares outstanding per CVM filing, on the right scale.
--
-- Some companies report share capital in thousands of shares and the file does
-- not say so. For each filing the count is compared with a reference: the
-- current count in the B3 company record, unwound through the stock's events
-- (splits, reverse splits, stock dividends) back to the filing date. The scale
-- kept, 1 or 1000, is the one that brings the count closest to the reference in logs.
-- Comparing with today's count, without unwinding events, fails for companies
-- that did a large split or reverse split along the way.
with papel as (
    select emissor, min(ticker) as ticker
    from {{ ref('universo_ativos') }}
    where classe = 'acao'
    group by 1
),
indice as (
    select p.emissor, r.data,
           r.indice_quantidade / last_value(r.indice_quantidade) over (
               partition by r.ticker order by r.data
               rows between unbounded preceding and unbounded following) as razao_eventos
    from {{ ref('int_retorno_diario') }} r
    join papel p using (ticker)
),
referencia as (
    select distinct on (f.cd_cvm, f.data_referencia)
           f.*, e.acoes_total as acoes_b3_hoje, i.razao_eventos
    from {{ ref('stg_cvm__composicao_capital') }} f
    left join {{ ref('stg_b3__empresas') }} e on e.codigo_cvm = f.cd_cvm
    left join indice i on i.emissor = e.emissor and i.data <= f.data_referencia
    order by f.cd_cvm, f.data_referencia, i.data desc
),
escala as (
    select *,
           acoes_b3_hoje * coalesce(razao_eventos, 1) as acoes_referencia,
           case when acoes_b3_hoje > 0
                 and abs(ln(acoes_total * 1000 / (acoes_b3_hoje * coalesce(razao_eventos, 1))))
                   < abs(ln(acoes_total / (acoes_b3_hoje * coalesce(razao_eventos, 1))))
                then 1000 else 1 end as escala
    from referencia
)
select
    cd_cvm, documento, data_referencia, escala,
    acoes_referencia,
    acoes_on * escala                              as acoes_on,
    acoes_pn * escala                              as acoes_pn,
    acoes_total * escala                           as acoes_total,
    (acoes_on - acoes_on_tesouraria) * escala      as acoes_on_circulacao,
    (acoes_pn - acoes_pn_tesouraria) * escala      as acoes_pn_circulacao
from escala
