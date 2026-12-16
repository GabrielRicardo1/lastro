{{ config(tags=['pos_simulacao']) }}
-- AUC fecha: inicial + transferência interna + captação líquida + mercado = final,
-- e a transferência interna se anula no total do escritório
select mes, id_equipe,
       auc_final - (auc_inicial + captacao_liquida + efeito_mercado) as diferenca,
       transferencia_interna
from {{ ref('wm_auc_mensal') }}
where abs(auc_final - (auc_inicial + captacao_liquida + efeito_mercado)) > 1
   or (id_equipe = 'TOTAL' and abs(transferencia_interna) > 1)
