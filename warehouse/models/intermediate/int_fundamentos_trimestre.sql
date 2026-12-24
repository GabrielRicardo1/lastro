-- Standardized lines by company and quarter.
-- Accounts are identified by description and level, not by code:
-- the chart of accounts of banks and insurers differs from other companies'
-- (net income is 3.11 at an industrial company and 3.09 at a bank, for example).
--
-- Flows (income statement, cash flow) are quarterly: in the ITR the CVM reports the quarter (3 months) and
-- the year to date; the 4th quarter has no ITR and comes from the annual DFP minus the
-- year to date through September. The cash flow statement is only year-to-date, so the quarter is the difference
-- between consecutive year-to-date figures.
--
-- Net income to controlling shareholders equal to zero with nonzero consolidated net income is
-- a filing error (e.g. Renner, DFP 2016, booked everything as non-controlling
-- interests). In those cases consolidated net income is used.
with d as (
    select * from {{ ref('stg_cvm__demonstracoes') }}
),

-- ---- income statement ----------------------------------------------------
dre as (
    select
        cd_cvm, documento, data_referencia, inicio_periodo, fim_periodo,
        max(valor) filter (where nivel = 2 and cd_conta = '3.01')                                   as receita,
        max(valor) filter (where nivel = 2 and ds_conta ilike 'Resultado Bruto%')                     as resultado_bruto,
        max(valor) filter (where nivel = 2 and ds_conta ilike 'Resultado Antes do Resultado Financeiro%') as ebit,
        max(valor) filter (where nivel = 2 and (ds_conta ilike 'Lucro%Preju%Consolidado do Per%'
                                                or ds_conta ilike 'Lucro ou Preju%zo L%quido Consolidado%'
                                                or ds_conta ilike 'Lucro/Preju%zo do Per%odo'
                                                or ds_conta ilike 'Lucro ou Preju%zo do Per%odo'))   as lucro_liquido,
        max(valor) filter (where nivel = 3 and ds_conta ilike 'Atribu%do a S%cios da Empresa Controladora%') as lucro_controladores
    from d
    where demonstracao = 'DRE'
    group by 1, 2, 3, 4, 5
),
dre_trimestral as (
    -- ITR: 3-month lines
    select cd_cvm, fim_periodo as trimestre, receita, resultado_bruto, ebit, lucro_liquido,
           coalesce(nullif(lucro_controladores, 0), lucro_liquido) as lucro_controladores
    from dre
    where documento = 'ITR' and inicio_periodo = date_trunc('quarter', fim_periodo)::date
),
dre_anual as (
    select cd_cvm, fim_periodo as trimestre, receita, resultado_bruto, ebit, lucro_liquido,
           coalesce(nullif(lucro_controladores, 0), lucro_liquido) as lucro_controladores
    from dre
    where documento = 'DFP' and extract(month from fim_periodo) = 12
),
q4 as (
    select a.cd_cvm, a.trimestre,
           a.receita - sum(t.receita) as receita,
           a.resultado_bruto - sum(t.resultado_bruto) as resultado_bruto,
           a.ebit - sum(t.ebit) as ebit,
           a.lucro_liquido - sum(t.lucro_liquido) as lucro_liquido,
           a.lucro_controladores - sum(t.lucro_controladores) as lucro_controladores,
           count(*) as trimestres_no_ano
    from dre_anual a
    join dre_trimestral t
      on t.cd_cvm = a.cd_cvm
     and date_trunc('year', t.trimestre) = date_trunc('year', a.trimestre)
     and t.trimestre < a.trimestre
    -- only when the company did not file a 4th-quarter ITR (rare, but it happens)
    where not exists (select 1 from dre_trimestral x where x.cd_cvm = a.cd_cvm and x.trimestre = a.trimestre)
    group by a.cd_cvm, a.trimestre, a.receita, a.resultado_bruto, a.ebit, a.lucro_liquido, a.lucro_controladores
    having count(*) = 3
),
fluxos as (
    select cd_cvm, trimestre, receita, resultado_bruto, ebit, lucro_liquido, lucro_controladores from dre_trimestral
    union all
    select cd_cvm, trimestre, receita, resultado_bruto, ebit, lucro_liquido, lucro_controladores from q4
),

-- ---- cash flow: depreciation and amortization (year to date) -------------
da_acumulado as (
    select cd_cvm, fim_periodo as trimestre,
           sum(valor) as da_acumulado
    from d
    where demonstracao in ('DFC_MI', 'DFC_MD')
      and cd_conta like '6.01.01.%'
      and (ds_conta ilike '%deprecia%' or ds_conta ilike '%amortiza%' or ds_conta ilike '%exaust%')
      and ds_conta not ilike '%juros%'
      and ds_conta not ilike '%principal%'
      and ds_conta not ilike '%arrendamento%'
    group by 1, 2
),
da as (
    select cd_cvm, trimestre,
           da_acumulado - coalesce(lag(da_acumulado) over (
               partition by cd_cvm, date_trunc('year', trimestre) order by trimestre), 0) as depreciacao_amortizacao
    from da_acumulado
),

-- ---- balance sheet (position on the date) --------------------------------
balanco as (
    select
        cd_cvm, data_referencia as trimestre,
        max(valor) filter (where cd_conta = '1')                                                     as ativo_total,
        max(valor) filter (where nivel = 3 and cd_conta like '1.01.%' and ds_conta ilike 'Caixa e Equivalentes%') as caixa,
        max(valor) filter (where nivel = 3 and cd_conta like '1.01.%' and ds_conta ilike 'Aplica%es Financeiras%') as aplicacoes_cp,
        max(valor) filter (where nivel = 3 and cd_conta like '2.01.%' and ds_conta ilike 'Empr%stimos e Financiamentos%') as divida_cp,
        max(valor) filter (where nivel = 3 and cd_conta like '2.02.%' and ds_conta ilike 'Empr%stimos e Financiamentos%') as divida_lp,
        max(valor) filter (where nivel = 2 and cd_conta like '2.%' and ds_conta ilike 'Patrim%nio L%quido%') as patrimonio_liquido,
        max(valor) filter (where nivel = 3 and cd_conta like '2.%' and ds_conta ilike '%Atribu%do aos Controladores%') as pl_controladores_cons
    from d
    where demonstracao in ('BPA', 'BPP')
      and documento = case when extract(month from data_referencia) = 12 then 'DFP' else 'ITR' end
    group by 1, 2
),

-- ---- filing: date the document reached the CVM (original version) --------
entrega as (
    select cd_cvm, dt_refer::date as trimestre, min(dt_receb::date) as data_divulgacao
    from {{ source('raw', 'cvm_documento') }}
    group by 1, 2
)

select
    b.cd_cvm,
    b.trimestre,
    e.data_divulgacao,
    f.receita, f.resultado_bruto, f.ebit, f.lucro_liquido, f.lucro_controladores,
    da.depreciacao_amortizacao,
    f.ebit + abs(da.depreciacao_amortizacao)                         as ebitda,
    b.ativo_total, b.caixa, b.aplicacoes_cp, b.divida_cp, b.divida_lp,
    coalesce(b.divida_cp, 0) + coalesce(b.divida_lp, 0)                as divida_bruta,
    coalesce(b.divida_cp, 0) + coalesce(b.divida_lp, 0)
      - coalesce(b.caixa, 0) - coalesce(b.aplicacoes_cp, 0)            as divida_liquida,
    b.patrimonio_liquido,
    coalesce(b.pl_controladores_cons, b.patrimonio_liquido)           as pl_controladores
from balanco b
left join fluxos f using (cd_cvm, trimestre)
left join da using (cd_cvm, trimestre)
left join entrega e using (cd_cvm, trimestre)
