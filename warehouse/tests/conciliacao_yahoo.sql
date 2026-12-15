-- Retorno total calculado com dados da B3 x preço ajustado do Yahoo.
-- Falha se menos de 85% dos ativos ficam a até 2 p.p. de retorno anualizado.
-- Os que ficam fora estão explicados em consumo.qualidade_conciliacao.
{{ config(severity='warn') }}
select * from (
    select avg((abs(diferenca_cagr) <= 0.02)::int) as fracao_ok
    from {{ ref('qualidade_conciliacao') }}
) x
where fracao_ok < 0.85
