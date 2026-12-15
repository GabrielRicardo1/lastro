{# a combinação de colunas identifica uma única linha (o grão do modelo) #}
{% test chave_unica(model, colunas) %}
select {{ colunas | join(', ') }}, count(*) as linhas
from {{ model }}
group by {{ colunas | join(', ') }}
having count(*) > 1
{% endtest %}
