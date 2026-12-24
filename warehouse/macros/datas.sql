{# first day of the base-date month (monthly grain of the simulation) #}
{% macro mes_base() %}date_trunc('month', date '{{ var("data_base") }}')::date{% endmacro %}
