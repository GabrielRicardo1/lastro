{# the combination of columns identifies a single row (the model's grain) #}
{% test chave_unica(model, colunas) %}
select {{ colunas | join(', ') }}, count(*) as linhas
from {{ model }}
group by {{ colunas | join(', ') }}
having count(*) > 1
{% endtest %}
