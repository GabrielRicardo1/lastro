{# schemas com o nome limpo (staging, core, consumo), sem o prefixo do target #}
{% macro generate_schema_name(custom_schema_name, node) -%}
    {%- if custom_schema_name is none -%}{{ target.schema }}{%- else -%}{{ custom_schema_name | trim }}{%- endif -%}
{%- endmacro %}

{# datas das fontes chegam como texto dd/mm/aaaa #}
{% macro data_br(coluna) -%}
    to_date(nullif(trim({{ coluna }}), ''), 'DD/MM/YYYY')
{%- endmacro %}
