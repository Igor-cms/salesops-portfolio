# Copiloto — Qualidade das Respostas (observabilidade + evals)

Decisão (2026-07-04, conversa com o Demo Person): **NÃO adotar LangGraph agora** — é
framework de orquestração de agentes, não de monitoramento; nossos fluxos são
lineares e controláveis (contexto determinístico + structured output + gate
humano). "Controle de respostas" = **medir e testar**, e isso se constrói aqui.
LangGraph será reavaliado quando nascer a primeira feature genuinamente
agêntica (ver "Converse com o CRM" abaixo).

## Etapa 1 — Rastreamento (traces) ✦

Tabela `copilot_llm_traces`: cada chamada de IA grava prompt (system + user),
resposta bruta, modelo, tokens, custo, latência e vínculos (suggestion_id,
capture_id, client_id, user_id, fn). Escrita pelas functions `copilot-suggest`,
`copilot-ingest` e `meeting-summarize` (service role).

- **Acesso**: SELECT só manager/owner (RLS) + deny RESTRICTIVE p/ cliente
  externo. Conversas de clientes ficam no NOSSO Supabase (por isso não usamos
  SaaS de observabilidade por ora; Langfuse fica como upgrade futuro).
- **Retenção**: job diário (pg_cron) apaga traces > 90 dias.

## Etapa 2 — Painel de qualidade ✦

Página `/copiloto/qualidade` (manager/owner): KPIs de 30 dias (geradas, taxa
de uso, taxa de edição, descartes, custo, latência média), série semanal e
**drill-down**: cada sugestão com prompt, resposta, o que o vendedor mudou
(final_message) e desfecho. Botão "virar caso de teste" → alimenta a Etapa 3.

## Etapa 3 — Golden set + evals ✦

Tabela `copilot_eval_cases`: casos congelados (system_prompt + user_prompt do
trace + critérios de avaliação em texto). Origem: casos reais problemáticos
(descartados/muito editados) promovidos pelo manager no painel.

Script `scripts/copilot_eval.cjs`: roda cada caso contra a API da Anthropic
(mesmos prompts), avalia com LLM-juiz (segue brand voice? responde à conversa?
inventou fato?) e imprime o placar. **Rodar antes de qualquer mudança de
prompt** — mudança de prompt sem eval é voo cego. Requer `ANTHROPIC_API_KEY`
no ambiente. Custa centavos por rodada.

## Próxima evolução aprovada (ordem)

1. Estas 3 etapas. ✦
2. **Piloto de tool-calling na copilot-suggest**: 2–3 tools de LEITURA
   (deals da empresa, mensagens que converteram, histórico completo) que o
   modelo chama se precisar; resposta final continua no structured output
   validado. Evals da Etapa 3 medem se melhorou. SEM framework novo.
3. Reavaliar LangGraph/LangSmith quando o item abaixo sair do papel.

## Futuro — "Converse com o CRM" / Estrategista de Conta (requisitos iniciais)

Visão do Demo Person (2026-07-04): além do chat livre com os dados do CRM, uma
estrutura que ajude a **ajustar a estratégia da conta**: definir metas e
objetivos e apontar os buracos que não estamos vendo.

Esboço (a detalhar quando priorizar):
- **Chat com o CRM**: agente conversacional com tools de leitura sobre a
  réplica (deals, atividades, funil, histórico, canvas) — "quais deals da
  etapa X estão parados há mais de N dias?", "o que aconteceu com a conta Y?".
- **Diagnóstico de conta (buracos)**: análise periódica ou sob demanda que
  cruza funil real × metas do planejamento (monthly_planning/sp_planning) ×
  cadências configuradas e aponta lacunas: etapas com conversão fora da meta,
  deals órfãos, cadências sem uso, mix de atividades desequilibrado, contas
  sem próxima ação.
- **Metas e objetivos**: propor/revisar metas por conta a partir do histórico
  (won/lost, lead time, ticket) e acompanhar no tempo — integrando com o que
  já existe em Planejamento/Metas em vez de criar sistema paralelo.
- Arquitetura: genuinamente agêntica (multi-etapas) → aqui sim avaliar
  LangGraph vs. tool-loop puro vs. Claude Agent SDK, com os dados de custo/
  qualidade das etapas 1–3 na mão.

## Prompts editáveis (2026-07-06)

Tabela `copilot_prompts` (versionada; global com override por conta; uma
versão ativa por escopo) + editor em **/copiloto/prompts** (manager). As 3
functions de IA leem o prompt ativo (override > global > fallback no código);
os `{{placeholders}}` continuam preenchidos pelo código — o editável é o
"como se comportar", os dados do deal não. Editar = publicar versão nova na
hora (histórico com restaurar 1-clique). Fluxo recomendado: editar →
`node scripts/copilot_eval.cjs` → manter ou restaurar.

Preparado p/ o agente futuro: cada tool/etapa do "Converse com o CRM" ganha
uma `prompt_key` própria e herda editor + versionamento + override de graça
(helper em `supabase/functions/_shared/prompts.ts`).

Acesso: botão fixo "Qualidade" no header do /copiloto (manager) → painel →
"Editar prompts".
