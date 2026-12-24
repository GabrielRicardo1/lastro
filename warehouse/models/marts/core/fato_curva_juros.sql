-- Yield curve from Tesouro Direto indicative rates.
-- Nominal: Tesouro Prefixado (LTN) and Prefixado com juros (NTN-F).
-- Real: Tesouro IPCA+ (NTN-B Principal) and IPCA+ com juros (NTN-B).
-- Fixed vertices linearly interpolated in rate between the two closest
-- maturities; breakeven inflation from the Fisher relation at the same vertex.
-- For coupon bonds the rate is the bond's own yield (an approximation of the zero curve).
with t as (
    select data,
           case when titulo in ('LTN', 'NTN-F') then 'nominal'
                when titulo in ('NTN-B Principal', 'NTN-B') then 'real' end as curva,
           (vencimento - data) / 365.25 as prazo_anos,
           coalesce(nullif(taxa_compra, 0), taxa_venda) / 100 as taxa
    from {{ ref('stg_tesouro__taxas') }}
    where titulo in ('LTN', 'NTN-F', 'NTN-B Principal', 'NTN-B')
      and vencimento > data + 60
      and data >= date '2015-01-01'
      and data <= date '{{ var("data_base") }}'
),
t2 as (
    select data, curva, prazo_anos, avg(taxa) as taxa
    from t where taxa > 0 group by 1, 2, 3
),
vertices as (select unnest(array[0.5, 1, 2, 3, 5, 7, 10]::numeric[]) as vertice),
pares as (
    select t2.data, t2.curva, v.vertice,
           max(t2.prazo_anos) filter (where t2.prazo_anos <= v.vertice) as p0,
           min(t2.prazo_anos) filter (where t2.prazo_anos >= v.vertice) as p1
    from t2 cross join vertices v
    group by 1, 2, 3
),
interp as (
    select p.data, p.curva, p.vertice,
        case
            when p.p0 is null or p.p1 is null then null
            when p.p0 = p.p1 then a.taxa
            else a.taxa + (b.taxa - a.taxa) * (p.vertice - p.p0) / (p.p1 - p.p0)
        end as taxa
    from pares p
    left join t2 a on a.data = p.data and a.curva = p.curva and a.prazo_anos = p.p0
    left join t2 b on b.data = p.data and b.curva = p.curva and b.prazo_anos = p.p1
)
select
    n.data,
    n.vertice                                 as prazo_anos,
    n.taxa                                    as taxa_nominal,
    r.taxa                                    as taxa_real,
    (1 + n.taxa) / (1 + r.taxa) - 1           as inflacao_implicita
from interp n
left join interp r on r.data = n.data and r.vertice = n.vertice and r.curva = 'real'
where n.curva = 'nominal' and (n.taxa is not null or r.taxa is not null)
