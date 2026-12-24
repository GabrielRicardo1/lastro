-- Total return computed from B3 data x Yahoo adjusted price.
-- Fails if fewer than 85% of assets are within 2 p.p. of annualized return.
-- The ones outside are explained in consumo.qualidade_conciliacao.
{{ config(severity='warn') }}
select * from (
    select avg((abs(diferenca_cagr) <= 0.02)::int) as fracao_ok
    from {{ ref('qualidade_conciliacao') }}
) x
where fracao_ok < 0.85
