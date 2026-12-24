{# schemas with clean names (staging, core, consumo), without the target prefix #}
{% macro generate_schema_name(custom_schema_name, node) -%}
    {%- if custom_schema_name is none -%}{{ target.schema }}{%- else -%}{{ custom_schema_name | trim }}{%- endif -%}
{%- endmacro %}

{# dates from the sources arrive as dd/mm/yyyy text #}
{% macro data_br(coluna) -%}
    to_date(nullif(trim({{ coluna }}), ''), 'DD/MM/YYYY')
{%- endmacro %}
