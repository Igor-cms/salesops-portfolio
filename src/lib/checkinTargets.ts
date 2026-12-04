// Metas do dia a partir da configuração viva do usuário.
//
// No fluxo normal quem congela as metas na linha de daily_checkin_logs é o
// check-in da manhã. Quem registra SÓ o check-out (gestor, para quem o check-in
// não é obrigatório) não passa por lá: sem esta função a tela de check-out
// abriria sem meta nenhuma para comparar, e o dia entraria no banco com meta
// zero, o que faria qualquer resultado parecer meta batida.
//
// A conta é a mesma do UnifiedCheckinDialog.getGoalsForClient, sobre as mesmas
// três fontes: daily_checkin_settings (overrides e direcionamento),
// user_goal_allocations (meta mensal alocada) e daily_checkin_goals (métricas
// personalizadas ativas).
import { supabase } from '@/integrations/supabase/client';
import { STD_ATIVIDADES, resolveStdTarget, subGoalIds } from '@/lib/checkinStdGoals';

/** Divisor de dias úteis usado para diluir a meta mensal alocada em meta diária.
 *  Mesmo número que o check-in usa, para as duas telas nunca divergirem. */
const DIAS_UTEIS_NO_MES = 22;

/** As colunas `numeric` chegam do PostgREST como string. Sem esta coerção, uma
 *  meta de 12 viraria "12" e qualquer comparação com número daria falso. */
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export interface CheckinGoalTarget {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  parent_goal_id: string | null;
  parent_std_metric: string | null;
}

export interface CheckinDayTargets {
  daily_meetings_target: number;
  daily_orders_target: number;
  daily_revenue_target: number;
  custom_goals_targets: CheckinGoalTarget[];
  manager_direction: string | null;
  manager_question: string | null;
}

const VAZIO: CheckinDayTargets = {
  daily_meetings_target: 0,
  daily_orders_target: 0,
  daily_revenue_target: 0,
  custom_goals_targets: [],
  manager_direction: null,
  manager_question: null,
};

export async function fetchCheckinDayTargets(
  userId: string,
  clientId: string,
): Promise<CheckinDayTargets> {
  const [settingsRes, goalsRes, allocationsRes] = await Promise.all([
    supabase
      .from('daily_checkin_settings')
      .select('*')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .maybeSingle(),
    supabase
      .from('daily_checkin_goals')
      .select('*')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true }),
    supabase
      .from('user_goal_allocations')
      .select('meetings_allocation, revenue_allocation')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .maybeSingle(),
  ]);

  const settings = settingsRes.data;
  if (!settings) return VAZIO;

  const alloc = allocationsRes.data;
  const autoReunioes = alloc ? Math.ceil(num(alloc.meetings_allocation) / DIAS_UTEIS_NO_MES) : 0;
  const autoAtividades = alloc ? Math.ceil(num(alloc.revenue_allocation) / DIAS_UTEIS_NO_MES) : 0;

  // O auto-cálculo só vence quando está ligado E produziu um número. Sem valor
  // ele cai no override do gestor, senão a meta sumiria em contas sem alocação.
  const reunioes = settings.use_auto_calculated_meetings && autoReunioes
    ? autoReunioes
    : Math.round(num(settings.override_daily_meetings));

  const atividades = settings.use_auto_calculated_revenue && autoAtividades
    ? autoAtividades
    : Math.round(num(settings.override_daily_revenue));

  // Leads Validados não tem auto-cálculo hoje; fica o override do gestor.
  const leads = Math.round(num(settings.override_daily_orders));

  const custom: CheckinGoalTarget[] = (goalsRes.data ?? []).map((g) => ({
    id: g.id,
    goal_name: g.goal_name,
    goal_type: g.goal_type,
    daily_target: num(g.daily_target),
    parent_goal_id: g.parent_goal_id ?? null,
    parent_std_metric: g.parent_std_metric ?? null,
  }));

  // Com submetas penduradas em Atividades, a meta e a soma delas. Mesma regra
  // do check-in e da Reuniao Diaria.
  const subAtividades = subGoalIds(goalsRes.data ?? [], STD_ATIVIDADES);

  return {
    daily_meetings_target: reunioes,
    daily_orders_target: leads,
    daily_revenue_target: resolveStdTarget(subAtividades, custom, atividades),
    custom_goals_targets: custom,
    manager_direction: settings.manager_direction || null,
    manager_question: settings.manager_question || null,
  };
}
