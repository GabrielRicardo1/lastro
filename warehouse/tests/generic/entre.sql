{# values outside the plausible range (nulls are ignored) #}
{% test entre(model, column_name, minimo, maximo) %}
select {{ column_name }} from {{ model }}
where {{ column_name }} < {{ minimo }} or {{ column_name }} > {{ maximo }}
{% endtest %}
