# Simplificação da navegação e unificação de metas

Decisões do Demo Person (2026-07-06):

1. **Estratégia Anual: aposentada de vez** (dados ficam no banco; tela e nav
   somem; rota redireciona).
2. **Planejamento (SalesPlanning) vira a ferramenta de ESTRUTURAR metas**:
   Safras e Funil continuam, mas o funil pré-popula e projeta a **receita do
   próximo mês bottom-up** — receita esperada dos deals JÁ EXISTENTES no funil
   (valor × probabilidade por etapa, taxas reais), não extrapolação. A projeção
   alimenta a definição da meta do mês seguinte (pré-popular monthly_planning).
3. **Check-out Semanal funde na Reunião Diária**: abas Diária | Semanal |
   Mensal. Semanal é toda sexta (auto-sugerida); na última sexta do mês a view
   **Mensal** também entra. Modo semanal = mesmos cards + por conta: decisões
   estratégicas (monthly_decisions), compromissos, plano de recuperação e
   tickets de suporte abertos.

Diagnóstico que embasa (exploração 2026-07-06): `monthly_planning` é a tabela
central — editada em StrategyExecution E MeetingMetrics, alocada em Goals
(user_goals), lida por tudo. MeetingMetrics (4.2k linhas) é o motor e o mais
usado. AnnualStrategy é ilha isolada (3 tabelas próprias que ninguém lê).
SalesPlanning é analytics read-only (100 linhas, sem dependências).

## Fases

1. **Rituais** ✦: Reunião Diária ganha abas Diária/Semanal/Mensal (Semanal =
   conteúdo do WeeklyReview embutido + decisões estratégicas + suporte por
   conta; Mensal = metas do mês vs realizado + decisões + compromissos do mês;
   default: sexta→Semanal, última sexta→Mensal em destaque). "Check-out
   Semanal" sai do nav; `/weekly-review` redireciona. Estratégia Anual sai do
   nav; `/annual-strategy` redireciona pra Métricas.
2. **Metas num lugar só** ✦ (PR da Fase 2): aba "Metas & Planejamento" nas Métricas Reuniões —
   criar/editar monthly_planning (metas, objetivo do mês, retro simples) +
   alocação por pessoa (reuso do PlanningGoalAllocation do Goals). Depois
   disso, Execução Estratégica sai do nav; `/strategy-execution` e `/planning`
   redirecionam. Cards da Reunião Diária mostram meta diária/semanal da pessoa
   (user_goals) ao lado do realizado.
3. **Planejamento como estruturador** ✦: projeção bottom-up do funil (deals
   abertos × taxa por etapa via sp_expected_rates/taxas reais) com "usar como
   meta do próximo mês" (pré-popula monthly_planning do mês seguinte).
4. **Limpeza** ✦: StrategyExecution e AnnualStrategy apagadas + 23 componentes
   órfãos (components/planning, strategy-execution, strategy) + hook
   useKeyBusinessMetrics. Redirects mantidos como rede de segurança
   (/strategy-execution, /planning, /annual-strategy, /weekly-review).
   Dados intactos no banco (monthly_planning, hypotheses, annual_*).

Fora de escopo por ora (a confirmar com o Demo Person): embutir Check-ins e Meus
Impedimentos na Reunião Diária (−2 itens de nav).

Sidebar alvo: "Meu Espaço" 16 → ~12 itens; "Por Cliente" 7 → 5.
