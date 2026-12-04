// Dados da Reunião Semanal — visão TECH (developers).
//
// O dev não tem meta comercial: o acompanhamento é por TAREFAS (mesma fonte
// da Reunião Diária / DeveloperCard). Aqui compilamos a semana fechada
// (seg–sex) de cada developer: as tarefas do check-out de cada dia
// (feitas/não feitas + extras) e o total da semana.

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toISODate, type ISODate } from '@/lib/businessDays';
import { lastClosedFriday, weeksOfMonth } from '@/lib/weeklyReview';
import { parseJsonField } from '@/lib/parseJsonField';
import {
  type DevSubtask,
  isDevTaskEntry,
  parseForecastHistory,
  parseSubtasks,
  parseTaskStatus,
  subtaskProgress,
} from '@/lib/devSubtasks';
import { type DevMetricSource, isDevMetricSource, metricSourceLabel } from '@/lib/devMetricSources';
import type { CustomTableClient } from './dbTypeBoundary';

// types.ts ainda não conhece as tabelas de métrica (migration 20260730120000).
const db = supabase as unknown as CustomTableClient;

interface DeveloperMetricRow {
  id: string;
  user_id: string;
  metric_source: string;
  daily_target: number | null;
}

interface DeveloperMetricEntryRow {
  metric_id: string;
  user_id: string;
  log_date: string;
  value: number | string | null;
  target: number | string | null;
}

export interface DevTaskVM {
  id: string;
  title: string;
  status: 'done' | 'in_progress' | 'not_done' | 'planned';
  /** Previsão de conclusão quando a tarefa ficou "em andamento". */
  forecastDate: string | null;
  /** Previsões anteriores — vazio quando nunca foi editada. */
  forecastHistory: string[];
  isExtra: boolean;
  // Recorte do dia dentro do tema (ver src/lib/devSubtasks.ts). É aqui que a
  // semana ganha granularidade: "3 tarefas" vira "3 tarefas, 11 entregas".
  subtasks: DevSubtask[];
}

export interface DevDayVM {
  logDate: ISODate;
  hasLog: boolean;
  hasCheckout: boolean;
  tasks: DevTaskVM[];
  doneCount: number;
  notDoneCount: number;
  inProgressCount: number;
  subtasksDone: number;
  subtasksTotal: number;
}

export interface DevWeekVM {
  userId: string;
  name: string;
  days: DevDayVM[]; // sempre seg–sex da semana fechada
  weekDone: number;
  weekNotDone: number;
  weekInProgress: number;
  weekTotal: number;
  weekSubtasksDone: number;
  weekSubtasksTotal: number;
  /** Métricas do dev somadas na semana fechada (ver devMetricSources.ts). */
  metrics: DevWeekMetricVM[];
}

export interface DevWeekMetricVM {
  metricSource: DevMetricSource;
  label: string;
  /** Soma dos valores congelados no check-out de cada dia da semana. */
  weekTotal: number;
  /** Alvo da semana = alvo diário × dias com valor registrado; null se sem alvo. */
  weekTarget: number | null;
}

export interface WeeklyTechData {
  weekStart: ISODate;
  reviewWeekEnd: ISODate;
  devs: DevWeekVM[];
}

function mondayOf(iso: ISODate): ISODate {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
}

async function loadWeeklyTech(today: ISODate): Promise<WeeklyTechData> {
  const reviewWeekEnd = lastClosedFriday(today);
  const weekStart = mondayOf(reviewWeekEnd);

  // Os 5 dias úteis (seg–sex) da semana fechada — cards fixos, com ou sem log.
  const weekDays: ISODate[] = Array.from({ length: 5 }, (_, i) => {
    const d = new Date(`${weekStart}T12:00:00`);
    d.setDate(d.getDate() + i);
    return toISODate(d);
  });

  // Quem é developer (mesma fonte da Reunião Diária: user_roles.role='developer').
  const { data: devRoleRows, error: rolesError } = await supabase
    .from('user_roles')
    .select('user_id')
    .eq('role', 'developer');
  if (rolesError) throw rolesError;
  const roleIds = [...new Set((devRoleRows ?? []).map((r) => r.user_id))];
  if (roleIds.length === 0) return { weekStart, reviewWeekEnd, devs: [] };

  // Só devs ATIVOS: desligados mantêm a role em user_roles, mas o perfil fica
  // is_active=false. Mesmo filtro da Reunião Diária (boolean no banco, mas o
  // types.ts o tipa como string — cobrimos os dois casos).
  const { data: profileRows, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name, email, is_active')
    .in('id', roleIds);
  if (profilesError) throw profilesError;
  const isActiveProfile = (v: unknown) => v !== false && v !== 'false';
  const activeProfiles = (profileRows ?? []).filter((p) => isActiveProfile(p.is_active));
  const devIds = activeProfiles.map((p) => p.id);
  if (devIds.length === 0) return { weekStart, reviewWeekEnd, devs: [] };

  const logsRes = await supabase
    .from('daily_checkin_logs')
    .select(
      'user_id, client_id, log_date, checkin_at, checkout_at, priorities, checkout_custom_goals_achieved',
    )
    .in('user_id', devIds)
    .gte('log_date', weekStart)
    .lte('log_date', reviewWeekEnd);
  if (logsRes.error) throw logsRes.error;

  const profileById = new Map(activeProfiles.map((p) => [p.id, p]));

  // Métricas da semana: lemos os valores CONGELADOS no check-out de cada dia
  // (developer_metric_entries), não recalculamos. Recalcular mostraria o estado
  // de hoje, não o que a pessoa fechou naquele dia.
  const metricsByUser = new Map<string, DevWeekMetricVM[]>();
  {
    const [defsRes, entriesRes] = await Promise.all([
      db
        .from<DeveloperMetricRow>('developer_metrics')
        .select('id, user_id, metric_source, daily_target')
        .in('user_id', devIds)
        .eq('is_active', true),
      db
        .from<DeveloperMetricEntryRow>('developer_metric_entries')
        .select('metric_id, user_id, log_date, value, target')
        .in('user_id', devIds)
        .gte('log_date', weekStart)
        .lte('log_date', reviewWeekEnd),
    ]);

    const defs = defsRes.data ?? [];
    const entries = entriesRes.data ?? [];

    for (const def of defs) {
      if (!isDevMetricSource(def.metric_source)) continue;
      const mine = entries.filter((e) => e.metric_id === def.id);
      if (mine.length === 0) continue;
      const total = mine.reduce((s, e) => s + (Number(e.value) || 0), 0);
      // Meta da semana = soma das metas que valiam em cada dia (definidas no
      // check-in), não o padrão × nº de dias: a meta muda de um dia para o outro.
      const withTarget = mine.filter(
        (e) => e.target !== null && e.target !== undefined,
      );
      const target =
        withTarget.length === 0
          ? null
          : withTarget.reduce((s, e) => s + (Number(e.target) || 0), 0);
      const list = metricsByUser.get(def.user_id) ?? [];
      list.push({
        metricSource: def.metric_source,
        label: metricSourceLabel(def.metric_source) ?? 'Métrica',
        weekTotal: total,
        weekTarget: target,
      });
      metricsByUser.set(def.user_id, list);
    }
  }

  // Um dev pode ter log em mais de uma conta no mesmo dia — mesclamos tudo.
  type LogRow = NonNullable<typeof logsRes.data>[number];
  const logsByUserDay = new Map<string, LogRow[]>();
  for (const log of logsRes.data ?? []) {
    const key = `${log.user_id}:${log.log_date}`;
    const arr = logsByUserDay.get(key) ?? [];
    arr.push(log);
    logsByUserDay.set(key, arr);
  }

  const devs: DevWeekVM[] = devIds
    .map((userId) => {
      const days: DevDayVM[] = weekDays.map((logDate) => {
        const dayLogs = logsByUserDay.get(`${userId}:${logDate}`) ?? [];
        const hasLog = dayLogs.length > 0;
        const hasCheckout = dayLogs.some((l) => l.checkout_at);

        // Tarefas do check-out (feita/não feita + extras) — mesma leitura do
        // DeveloperCard. Sem check-out, mostramos as planejadas do check-in.
        const tasks: DevTaskVM[] = [];
        for (const log of dayLogs) {
          const achieved = parseJsonField<{
            id?: string;
            title?: string;
            status?: string;
            is_extra?: boolean;
            subtasks?: unknown;
            forecast_date?: string | null;
          }>(log.checkout_custom_goals_achieved);
          const achievedTasks = achieved.filter(isDevTaskEntry);
          if (achievedTasks.length > 0) {
            for (const t of achievedTasks) {
              if (!t?.id) continue;
              tasks.push({
                id: String(t.id),
                title: t.title ?? '',
                status: parseTaskStatus(t.status),
                forecastDate: t.forecast_date ?? null,
                forecastHistory: parseForecastHistory(
                  (t as { forecast_history?: unknown }).forecast_history,
                ),
                isExtra: !!t.is_extra,
                subtasks: parseSubtasks(t.subtasks),
              });
            }
          } else {
            const planned = parseJsonField<{ id?: string; title?: string; subtasks?: unknown }>(
              log.priorities,
            );
            for (const p of planned) {
              if (!p?.id) continue;
              tasks.push({
                id: String(p.id),
                title: p.title ?? '',
                status: 'planned',
                forecastDate: null,
                forecastHistory: [],
                isExtra: false,
                subtasks: parseSubtasks(p.subtasks),
              });
            }
          }
        }

        // Só contamos subtarefas de dias fechados: no dia sem check-out elas
        // ainda são plano, e entrariam como 0/N inflando o denominador.
        const daySubs = subtaskProgress(
          tasks.filter((t) => t.status !== 'planned').flatMap((t) => t.subtasks),
        );

        return {
          logDate,
          hasLog,
          hasCheckout,
          tasks,
          doneCount: tasks.filter((t) => t.status === 'done').length,
          notDoneCount: tasks.filter((t) => t.status === 'not_done').length,
          inProgressCount: tasks.filter((t) => t.status === 'in_progress').length,
          subtasksDone: daySubs.done,
          subtasksTotal: daySubs.total,
        };
      });

      const weekDone = days.reduce((s, d) => s + d.doneCount, 0);
      const weekNotDone = days.reduce((s, d) => s + d.notDoneCount, 0);
      const weekInProgress = days.reduce((s, d) => s + d.inProgressCount, 0);
      const weekTotal = days.reduce(
        (s, d) => s + d.tasks.filter((t) => t.status !== 'planned').length,
        0,
      );
      const weekSubtasksDone = days.reduce((s, d) => s + d.subtasksDone, 0);
      const weekSubtasksTotal = days.reduce((s, d) => s + d.subtasksTotal, 0);

      const profile = profileById.get(userId);
      return {
        userId,
        name: profile?.full_name ?? profile?.email ?? 'Developer',
        days,
        weekDone,
        weekNotDone,
        weekInProgress,
        weekTotal,
        weekSubtasksDone,
        weekSubtasksTotal,
        metrics: metricsByUser.get(userId) ?? [],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return { weekStart, reviewWeekEnd, devs };
}

export function useWeeklyTechReview(enabled: boolean, referenceDate?: ISODate) {
  const today = referenceDate ?? toISODate(new Date());
  return useQuery({
    queryKey: ['weekly-tech', today],
    enabled,
    // staleTime 0: mesma lógica da visão por conta — ao selecionar Tech no
    // dropdown, recarrega para refletir check-outs feitos durante a reunião.
    staleTime: 0,
    queryFn: () => loadWeeklyTech(today),
  });
}

// ---------------------------------------------------------------------------
// Visão MENSAL do time Tech: as semanas (seg–sex) do mês, cada uma compilada
// com a mesma função da semanal, mais o total do mês.
// ---------------------------------------------------------------------------

export interface TechMonthWeek {
  index: number;
  start: ISODate;
  end: ISODate;
  data: WeeklyTechData;
}

export interface MonthlyTechData {
  weeks: TechMonthWeek[];
  monthDone: number;
  monthNotDone: number;
  monthInProgress: number;
  monthTotal: number;
  monthSubtasksDone: number;
  monthSubtasksTotal: number;
}

export function useMonthlyTechReview(enabled: boolean, year: number, month: number) {
  return useQuery({
    queryKey: ['monthly-tech', year, month],
    enabled,
    staleTime: 0,
    queryFn: async (): Promise<MonthlyTechData> => {
      const monthStart = toISODate(new Date(year, month - 1, 1, 12));
      const monthEnd = toISODate(new Date(year, month, 0, 12));
      const ref = toISODate(new Date());
      const monthWeeks = weeksOfMonth(monthStart, monthEnd, ref);

      const weeks = await Promise.all(
        monthWeeks.map(async (w) => {
          // loadWeeklyTech ancora na última sexta ≤ referência: passamos a
          // sexta da semana (segunda + 4) para compilar exatamente essa semana.
          const friday = new Date(`${w.start}T12:00:00`);
          friday.setDate(friday.getDate() - ((friday.getDay() + 6) % 7) + 4);
          const data = await loadWeeklyTech(toISODate(friday));
          return { index: w.index, start: w.start, end: w.end, data };
        }),
      );

      const sum = (pick: (d: DevWeekVM) => number) =>
        weeks.reduce((s, w) => s + w.data.devs.reduce((x, d) => x + pick(d), 0), 0);

      return {
        weeks,
        monthDone: sum((d) => d.weekDone),
        monthNotDone: sum((d) => d.weekNotDone),
        monthInProgress: sum((d) => d.weekInProgress),
        monthTotal: sum((d) => d.weekTotal),
        monthSubtasksDone: sum((d) => d.weekSubtasksDone),
        monthSubtasksTotal: sum((d) => d.weekSubtasksTotal),
      };
    },
  });
}
