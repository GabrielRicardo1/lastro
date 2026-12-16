{{ config(indexes=[{'columns': ['mes']}, {'columns': ['id_assessor']}]) }}
select * from {{ ref('stg_sim__movimentacao') }}
