-- Dividends and corporate actions placed on the ex-date (first trading session
-- of the asset after the record date).
--
-- Sources, in order of priority:
--   1. B3: cash dividends and events from the company record;
--   2. Yahoo: events missing from the B3 record (common before 2020). They
--      only count if there is no B3 event within 7 days and the COTAHIST price
--      jump confirms the factor (with the event applied, the day's move gets
--      smaller and below 25%);
--   3. seed ajustes_eventos: cases without a structured source, documented one by one.
with pregoes as (
    select ticker, data, fechamento,
           lag(fechamento) over (partition by ticker order by data) as fechamento_anterior
    from {{ ref('int_cotacao_continua') }}
),
suc as (
    select ticker, ticker_origem, valido_de, valido_ate, relacao_troca from {{ ref('sucessao_codigos') }}
),

-- ---- B3 dividends --------------------------------------------------------------
proventos as (
    select row_number() over () as id, *
    from (
        -- the same dividend does not count twice if it comes from two records
        select distinct
               coalesce(s.ticker, p.ticker) as ticker, p.data_com, p.tipo,
               p.valor_por_acao / coalesce(s.relacao_troca, 1) as valor_por_acao
        from {{ ref('stg_b3__proventos') }} p
        left join suc s on s.ticker_origem = p.ticker and p.data_com between s.valido_de and s.valido_ate
        union all
        -- unit without its own record on the date: sum of the shares that make it up
        select distinct u.ticker, p.data_com, p.tipo,
               sum(p.valor_por_acao * case when p.especie = 'ON' then u.acoes_on else u.acoes_pn end)
                   over (partition by u.ticker, p.data_com, p.tipo, p.fonte) as valor_por_acao
        from {{ ref('stg_b3__proventos') }} p
        join {{ ref('composicao_units') }} u
          on u.emissor = p.emissor and p.especie in ('ON', u.especie_pn)
        where not exists (
            select 1 from {{ ref('stg_b3__proventos') }} x
            where x.ticker = u.ticker and x.data_com = p.data_com and x.tipo = p.tipo)
    ) x
),
proventos_ex as (
    select p.id, p.ticker, p.tipo, p.valor_por_acao, min(g.data) as data_ex
    from proventos p
    join pregoes g on g.ticker = p.ticker and g.data > p.data_com
    group by 1, 2, 3, 4, p.data_com
    -- ex-date = session after the record date. A dividend whose record date is before
    -- the start of the series (or while the stock was suspended) cannot fall on the first session
    having min(g.data) - p.data_com <= 15
),

-- ---- B3 events ----------------------------------------------------------------
eventos_b3 as (
    select row_number() over () as id, *
    from (
        select distinct coalesce(s.ticker, e.ticker) as ticker, e.data_com, e.tipo, e.multiplicador_acoes
        from {{ ref('stg_b3__eventos_acao') }} e
        left join suc s on s.ticker_origem = e.ticker and e.data_com between s.valido_de and s.valido_ate
    ) x
),
eventos_b3_ex as (
    select e.id, e.ticker, e.tipo, e.multiplicador_acoes, min(g.data) as data_ex
    from eventos_b3 e
    join pregoes g on g.ticker = e.ticker and g.data > e.data_com
    group by 1, 2, 3, 4, e.data_com
    having min(g.data) - e.data_com <= 15
),

-- ---- Yahoo events, validated by price ------------------------------------------
yahoo as (
    select y.ticker, y.multiplicador, min(g.data) as data_ex
    from {{ ref('stg_yahoo__eventos') }} y
    join pregoes g on g.ticker = y.ticker and g.data >= y.data_ex
    group by 1, 2, y.data_ex
    having min(g.data) - y.data_ex <= 15
),
yahoo_validado as (
    select y.ticker, y.data_ex, y.multiplicador
    from yahoo y
    join pregoes g on g.ticker = y.ticker and g.data = y.data_ex
    where not exists (
            select 1 from eventos_b3_ex b
            where b.ticker = y.ticker and abs(b.data_ex - y.data_ex) <= 7)
      and abs(ln(y.multiplicador * g.fechamento / g.fechamento_anterior)) < 0.25
      -- the event has to explain the day's jump. The half-factor tolerance accommodates
      -- small stock dividends, which blend in with the stock's normal fluctuation
      and (abs(ln(y.multiplicador * g.fechamento / g.fechamento_anterior))
              < abs(ln(g.fechamento / g.fechamento_anterior)) + 0.5 * abs(ln(y.multiplicador)))
),

-- ---- consolidation by day --------------------------------------------------------
eventos_todos as (
    select ticker, data_ex, tipo, multiplicador_acoes as multiplicador, 'B3' as fonte from eventos_b3_ex
    union all
    select ticker, data_ex,
           case when multiplicador < 1 then 'GRUPAMENTO'
                when multiplicador >= 1.5 then 'DESDOBRAMENTO' else 'BONIFICACAO' end,
           multiplicador, 'Yahoo (validado)' from yahoo_validado
    union all
    select ticker, data_ex, 'AJUSTE', multiplicador, fonte
    from {{ ref('ajustes_eventos') }} where multiplicador <> 1
),
ev_dia as (
    select ticker, data_ex,
           exp(sum(ln(multiplicador))) as multiplicador_acoes,
           string_agg(distinct tipo, ', ') as tipos_evento,
           string_agg(distinct fonte, ', ') as fontes_evento
    from eventos_todos
    group by 1, 2
),
-- FIIs: history before the first distribution exposed by B3 comes from Yahoo
yahoo_fii as (
    select y.ticker, min(g.data) as data_ex, 'RENDIMENTO' as tipo, y.valor_por_acao, 'Yahoo (FII)' as fonte
    from {{ ref('stg_yahoo__proventos') }} y
    join pregoes g on g.ticker = y.ticker and g.data >= y.data_ex
    where y.data_ex < coalesce((select min(p.data_ex) from proventos_ex p where p.ticker = y.ticker), date '2100-01-01')
    group by y.ticker, y.data_ex, y.valor_por_acao
),
prov_todos as (
    select ticker, data_ex, tipo, valor_por_acao, 'B3' as fonte from proventos_ex
    union all
    select ticker, data_ex, tipo, valor_por_acao, fonte from yahoo_fii
    union all
    select ticker, data_ex, 'EM ESPECIE', valor_por_acao, fonte
    from {{ ref('ajustes_eventos') }} where valor_por_acao > 0
),
prov_dia as (
    select ticker, data_ex,
           sum(valor_por_acao) as provento_por_acao,
           sum(valor_por_acao) filter (where tipo = 'JCP') as jcp_por_acao,
           sum(valor_por_acao) filter (where tipo = 'EM ESPECIE') as em_especie_por_acao,
           string_agg(distinct tipo, ', ') as tipos_provento
    from prov_todos
    group by 1, 2
)
select
    coalesce(p.ticker, e.ticker)       as ticker,
    coalesce(p.data_ex, e.data_ex)     as data_ex,
    coalesce(p.provento_por_acao, 0)   as provento_por_acao,
    coalesce(p.jcp_por_acao, 0)        as jcp_por_acao,
    coalesce(p.em_especie_por_acao, 0) as em_especie_por_acao,
    coalesce(e.multiplicador_acoes, 1) as multiplicador_acoes,
    p.tipos_provento,
    e.tipos_evento,
    e.fontes_evento
from prov_dia p
full join ev_dia e on e.ticker = p.ticker and e.data_ex = p.data_ex
