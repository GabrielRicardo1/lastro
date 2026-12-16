-- Foto de cada cliente ativo na data-base: concentração, aderência ao perfil,
-- rentabilidade de 12 meses contra o CDI, receita e participação no patrimônio.
with base as (
    select p.id_cliente, p.id_assessor, p.id_produto, p.classe, p.saldo_final
    from {{ ref('fato_posicao_mensal') }} p
    where p.mes = {{ mes_base() }} and p.saldo_final > 0
),
pesos as (
    select *, saldo_final / sum(saldo_final) over (partition by id_cliente) as w
    from base
),
por_classe as (
    select id_cliente, classe, sum(w) as w from pesos group by 1, 2
),
cli as (
    select id_cliente, max(id_assessor) as id_assessor, sum(saldo_final) as auc,
           count(*) as n_produtos, sum(w * w) as hhi_produto
    from pesos group by 1
),
classes as (
    select id_cliente,
           sum(w * w) as hhi_classe,
           coalesce(sum(w) filter (where classe = 'Renda variável'), 0) as peso_rv,
           coalesce(sum(w) filter (where classe in ('Renda variável', 'Fundos imobiliários', 'Internacional')), 0) as peso_risco
    from por_classe group by 1
),
aderencia as (
    -- metade da soma dos desvios por classe = fração da carteira que precisaria ser realocada
    select c.id_cliente,
           0.5 * sum(abs(coalesce(pc.w, 0) - ap.peso_alvo)) as distancia_modelo,
           max(ap.limite_risco_perfil) as limite_risco
    from cli c
    join {{ ref('dim_cliente') }} d using (id_cliente)
    join {{ ref('alocacao_perfil') }} ap on ap.perfil = d.perfil_suitability
    left join por_classe pc on pc.id_cliente = c.id_cliente and pc.classe = ap.classe
    group by 1
),
janela as (
    select p.id_cliente,
           p.mes,
           sum(p.rendimento) as rendimento, sum(p.saldo_inicial) as saldo_inicial,
           sum(p.saldo_final) as saldo_final, sum(p.receita) as receita
    from {{ ref('fato_posicao_mensal') }} p
    where p.mes > ({{ mes_base() }} - interval '12 months') and p.mes <= {{ mes_base() }}
    group by 1, 2
),
twr as (
    select id_cliente,
           exp(sum(ln(1 + rendimento / saldo_inicial)) filter (where saldo_inicial > 0)) - 1 as twr_12m,
           count(*) filter (where saldo_inicial > 0) as meses_com_saldo,
           sum(receita) as receita_12m,
           avg((saldo_inicial + saldo_final) / 2) as auc_medio_12m
    from janela group by 1
),
cdi as (
    select exp(sum(ln(1 + cdi_mes))) - 1 as cdi_12m
    from {{ ref('fato_macro_mensal') }}
    where mes > ({{ mes_base() }} - interval '12 months') and mes <= {{ mes_base() }}
)
select
    c.id_cliente, c.id_assessor, d.perfil_suitability, d.segmento, d.faixa_patrimonio,
    c.auc, d.patrimonio_declarado,
    c.auc / nullif(d.patrimonio_declarado, 0) as participacao_patrimonio,
    c.n_produtos, c.hhi_produto, 1 / c.hhi_produto as n_efetivo_produtos,
    k.hhi_classe, k.peso_rv, k.peso_risco, a.limite_risco,
    k.peso_risco > a.limite_risco as desenquadrado,
    a.distancia_modelo,
    case when t.meses_com_saldo = 12 then t.twr_12m end as twr_12m,
    cdi.cdi_12m,
    case when t.meses_com_saldo = 12 then t.twr_12m - cdi.cdi_12m end as excesso_cdi_12m,
    t.receita_12m,
    t.receita_12m / nullif(t.auc_medio_12m, 0) as roa_12m,
    'SIMULADO' as origem
from cli c
join {{ ref('dim_cliente') }} d using (id_cliente)
join classes k using (id_cliente)
join aderencia a using (id_cliente)
left join twr t using (id_cliente)
cross join cdi
