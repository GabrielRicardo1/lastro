{# primeiro dia do mês da data-base (grão mensal da simulação) #}
{% macro mes_base() %}date_trunc('month', date '{{ var("data_base") }}')::date{% endmacro %}
