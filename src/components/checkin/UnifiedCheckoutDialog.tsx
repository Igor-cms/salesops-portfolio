import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Moon, Target, TrendingUp, TrendingDown, Minus, CheckCircle2, Calendar, Users, Activity, Building2, Loader2, ListChecks, Plus, X, AlertTriangle, Zap, ChevronDown, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { STD_ATIVIDADES, resolveStdTarget, subGoalIds, sumAchieved } from '@/lib/checkinStdGoals';
import { parseJsonField } from "@/lib/parseJsonField";
import {
  type DevSubtask,
  type DevTaskStatus,
  TASK_STATUS_LABEL,
  applyForecastChange,
  clearForecast,
  deriveTaskStatus,
  makeSubtask,
  parseForecastHistory,
  parseSubtasks,
  parseTaskStatus,
  previousForecast,
  shortForecast,
  subtaskProgress,
} from "@/lib/devSubtasks";
import { notifyCheckinCompleted } from "@/lib/notaFiscalUpload";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { fromZonedTime } from "date-fns-tz";
import { ProspectBreakdownBadge } from "@/components/meetings/ProspectBreakdownBadge";
import { PendingMeetingsGateDialog, type PendingMeeting } from "./PendingMeetingsGateDialog";
import { ForecastDatePicker } from "./ForecastDatePicker";
import {
  type DevMetricDay,
  devMetricLabel,
  loadDevMetricsForDay,
  saveDevMetricEntries,
} from "@/lib/devMetricSources";
import { DevMetricAccountsTable } from "@/components/checkin/DevMetricAccountsTable";
import { parseCheckinJsonRecords } from "./checkinJson";

// Legacy "Reuniões Feitas" custom goal: meetings-done is now computed automatically
// from the real meeting records (see Goals → "Visão por Período"). The rep must NOT
// declare it by hand at check-out, so we strip any custom goal with this name from the
// check-out — it is neither rendered nor persisted. `.includes('...feita')` (no trailing
// "s") covers both "Reuniões Feita" and "Reuniões Feitas" typo variants found in prod.
const isReunioesFeitasGoal = (name?: string | null): boolean => {
  const n = (name || "").toLowerCase();
  return n.includes("reuniões feita") || n.includes("reunioes feita");
};

interface CustomGoalTarget {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  parent_goal_id?: string | null;
  parent_std_metric?: string | null;
}

interface DeveloperTask {
  id: string;
  title: string;
  status: DevTaskStatus;
  is_extra?: boolean;
  /** Previsão de conclusão; obrigatória quando o status é 'in_progress'. */
  forecast_date?: string | null;
  /** Previsões anteriores — o que permite mostrar "editada, antes era X". */
  forecast_history?: string[];
  /** Recorte do dia planejado no check-in — ver src/lib/devSubtasks.ts. */
  subtasks?: DevSubtask[];
}

interface CheckinLog {
  id: string;
  client_id: string;
  checkin_at: string | null;
  daily_revenue_target: number | null;
  daily_meetings_target: number | null;
  daily_orders_target: number | null;
  custom_goals_targets?: unknown;
  priorities?: unknown;
  checkout_custom_goals_achieved?: unknown;
}

function isPriorityRecord(value: Record<string, unknown>): value is Record<string, unknown> & { id: string; title: string } {
  return typeof value.id === "string" && typeof value.title === "string";
}

interface ClientCheckoutData {
  clientId: string;
  clientName: string;
  checkinLog: CheckinLog | null;
  isDeveloper: boolean;
  actuals: {
    meetings_scheduled: number;
    prospections: number;
    activities: number;
  };
  meetingsAchieved: string;
  prospectionsAchieved: string;
  activitiesAchieved: string;
  customGoalsAchieved: Record<string, string>;
  developerTasks: DeveloperTask[];
  /** Ids das submetas penduradas em "Atividades". Vazio = campo manual. */
  subAtividades: string[];
  /** A linha do dia ainda NÃO existe no banco: as metas vieram da configuração
   *  viva (seedTargets) e serão gravadas junto no submit. */
  seeded: boolean;
  extraTaskTitle: string;
  /** Rascunho do input de subtarefa extra, por id da tarefa. */
  subtaskDrafts: Record<string, string>;
}

interface UnifiedCheckoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userClients: Array<{ id: string; name: string }>;
  onComplete: () => void;
  targetDate?: string;
  /** Metas da configuração viva, por client_id, para quem vai registrar SÓ o
   *  check-out e por isso não tem linha de check-in no dia. Alimentam a tela e
   *  entram no upsert do submit — a linha só nasce quando a pessoa salva, para
   *  um diálogo abandonado não deixar um dia zerado no histórico. */
  seedTargets?: Record<string, {
    daily_meetings_target: number;
    daily_orders_target: number;
    daily_revenue_target: number;
    custom_goals_targets: CustomGoalTarget[];
    manager_direction: string | null;
    manager_question: string | null;
  }>;
}

export function UnifiedCheckoutDialog({
  open,
  onOpenChange,
  userId,
  userClients,
  onComplete,
  targetDate,
  seedTargets
}: UnifiedCheckoutDialogProps) {
  const [comments, setComments] = useState("");
  const [differenceExplanation, setDifferenceExplanation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [clientsData, setClientsData] = useState<Map<string, ClientCheckoutData>>(new Map());
  const [activeTab, setActiveTab] = useState<string>("");
  const [pendingMeetings, setPendingMeetings] = useState<PendingMeeting[]>([]);
  const [gateOpen, setGateOpen] = useState(false);
  const [gateAcknowledged, setGateAcknowledged] = useState(false);
  const [isSalesRep, setIsSalesRep] = useState(false);
  // Métricas do dev: uma lista só, fora das abas por conta — elas são da pessoa
  // e somam todas as contas (ver src/lib/devMetricSources.ts).
  const [devMetrics, setDevMetrics] = useState<DevMetricDay[]>([]);
  // Tarefas com o detalhe aberto (por id). Fechadas por padrão — o check-out é
  // sobre marcar o resultado, não sobre reeditar tudo.
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(new Set());

  const toggleTaskExpanded = (taskId: string) => {
    setExpandedTasks(prev => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  useEffect(() => {
    if (!open || !userId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);
      if (cancelled) return;
      const roles = (data || []).map((roleRow) => roleRow.role);
      setIsSalesRep(roles.includes("sales_rep"));
    })();
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  // Reset gate state whenever the dialog is reopened
  useEffect(() => {
    if (open) {
      setGateAcknowledged(false);
      setPendingMeetings([]);
    }
  }, [open]);

  const fetchPendingMeetings = async (): Promise<PendingMeeting[]> => {
    const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("meetings")
      .select("id, guest_name, guest_company, scheduled_at, status, client_id")
      .eq("scheduled_by_user_id", userId)
      .lte("scheduled_at", cutoff)
      .order("scheduled_at", { ascending: false });
    if (error) {
      console.error("Error loading pending meetings:", error);
      return [];
    }
    return (data || [])
      .filter((meeting) => !meeting.status || meeting.status === "scheduled" || meeting.status === "pending")
      .map((meeting) => ({
        id: meeting.id,
        guest_name: meeting.guest_name,
        guest_company: meeting.guest_company,
        scheduled_at: meeting.scheduled_at,
        client_id: meeting.client_id,
      }));
  };

  useEffect(() => {
    if (userClients.length > 0 && !activeTab) {
      setActiveTab(userClients[0].id);
    }
  }, [userClients, activeTab]);

  useEffect(() => {
    if (open && userId && userClients.length > 0) {
      fetchAllClientsData();
    }
  }, [open, userId, userClients]);

  const fetchAllClientsData = async () => {
    setIsLoading(true);
    const newClientsData = new Map<string, ClientCheckoutData>();
    const dateToUse = targetDate || format(new Date(), 'yyyy-MM-dd');

    // As métricas são da PESSOA e não dependem de nenhuma conta, então carregam
    // ANTES do laço e em try próprio. Quando ficavam depois, qualquer falha no
    // processamento de uma conta pulava esta linha e a seção sumia inteira —
    // era esse o motivo de a métrica aparecer no check-in e não aqui.
    try {
      setDevMetrics(await loadDevMetricsForDay(userId, dateToUse));
    } catch (metricsError) {
      console.error('Erro ao carregar métricas do developer:', metricsError);
      setDevMetrics([]);
      toast.error('Não foi possível carregar suas métricas.');
    }

    try {
      for (const client of userClients) {
        const { data: logData } = await supabase
          .from('daily_checkin_logs')
          .select('*')
          .eq('user_id', userId)
          .eq('client_id', client.id)
          .eq('log_date', dateToUse)
          .maybeSingle();

        // Sem linha no dia e com metas semeadas: monta um log virtual só para a
        // tela ter contra o que comparar. Ele não está no banco ainda.
        const seed = !logData ? seedTargets?.[client.id] : undefined;
        const effectiveLog: CheckinLog | null = logData ? {
          id: logData.id,
          client_id: logData.client_id,
          checkin_at: logData.checkin_at,
          daily_meetings_target: logData.daily_meetings_target,
          daily_orders_target: logData.daily_orders_target,
          daily_revenue_target: logData.daily_revenue_target,
          custom_goals_targets: logData.custom_goals_targets,
          priorities: logData.priorities,
          checkout_custom_goals_achieved: logData.checkout_custom_goals_achieved,
        } : (seed ? {
          id: '',
          client_id: client.id,
          checkin_at: null,
          daily_meetings_target: seed.daily_meetings_target,
          daily_orders_target: seed.daily_orders_target,
          daily_revenue_target: seed.daily_revenue_target,
          custom_goals_targets: seed.custom_goals_targets,
          priorities: [],
          checkout_custom_goals_achieved: null,
        } : null);

        const priorities = parseCheckinJsonRecords(effectiveLog?.priorities).filter(isPriorityRecord);
        const isDevCheckin = priorities.some((priority) => priority.type === 'dev_task' || 'selected' in priority);

        const actuals = isDevCheckin ? { meetings_scheduled: 0, prospections: 0, activities: 0 } : await fetchActuals(client.id, dateToUse);

        // Reconcile the frozen check-in snapshot against the user's CURRENT active
        // config. The snapshot (daily_checkin_logs.custom_goals_targets) can carry
        // goals that were later removed (soft-delete only sets deleted_at, keeping
        // is_active=true) or that a manager "recalculate" re-injected. We only keep
        // custom goals still configured (active AND not soft-deleted) for this
        // user+client, so the rep never fills metrics that aren't in their config.
        const { data: activeGoals } = await supabase
          .from('daily_checkin_goals')
          .select('id, parent_std_metric')
          .eq('user_id', userId)
          .eq('client_id', client.id)
          .eq('is_active', true)
          .is('deleted_at', null);
        const activeGoalIds = new Set((activeGoals || []).map((goal) => goal.id));
        // A hierarquia vem da config VIVA, não do snapshot: o snapshot perdeu
        // parent_std_metric para "Recalcular" e para a edição do gestor, então
        // nenhum log tem o campo. Ver src/lib/checkinStdGoals.ts.
        const subAtividades = subGoalIds(activeGoals || [], STD_ATIVIDADES);

        const snapshotTargets = parseJsonField<CustomGoalTarget>(effectiveLog?.custom_goals_targets)
          .filter(goal => activeGoalIds.has(goal.id));
        if (effectiveLog) {
          // Persist the cleaned list back onto the in-memory log so render, gap
          // detection and submit all read the same reconciled set.
          effectiveLog.custom_goals_targets = snapshotTargets;
        }

        const customGoalsTargets = snapshotTargets
          .filter(goal => !isReunioesFeitasGoal(goal.goal_name));
        const initialCustom: Record<string, string> = {};
        customGoalsTargets.forEach(goal => {
          initialCustom[goal.id] = "0";
        });

        // Estado já gravado num check-out anterior do mesmo dia. Sem isto,
        // reabrir o check-out apagaria a previsão e seu histórico — e aí trocar
        // o prazo nunca apareceria como edição.
        const savedById = new Map<string, Record<string, unknown>>(
          parseCheckinJsonRecords(effectiveLog?.checkout_custom_goals_achieved)
            .filter((task) => typeof task.id === "string")
            .map((task) => [String(task.id), task]),
        );

        // Initialize developer tasks from checkin priorities
        const devTasks: DeveloperTask[] = isDevCheckin
          ? priorities
              .filter((priority) => priority.type === 'dev_task' || Boolean(priority.selected))
              .map((p) => {
                const saved = savedById.get(String(p.id));
                const savedSubs = parseSubtasks(saved?.subtasks);
                return {
                  id: p.id,
                  title: typeof saved?.title === "string" ? saved.title : p.title,
                  status: parseTaskStatus(saved?.status),
                  // A previsão vem do check-out se já houve um; senão, da que o
                  // dev definiu de manhã no check-in. Sem esse fallback, a data
                  // sumiria toda tarde e nunca haveria "previsão anterior".
                  forecast_date: typeof saved?.forecast_date === "string"
                    ? saved.forecast_date
                    : typeof p.forecast_date === "string" ? p.forecast_date : null,
                  forecast_history: parseForecastHistory(
                    saved?.forecast_history ?? p.forecast_history,
                  ),
                  // O recorte do dia vem do check-out quando já existe (traz o
                  // que foi marcado); senão, do planejado no check-in.
                  subtasks: savedSubs.length > 0
                    ? savedSubs
                    : parseSubtasks(p.subtasks).map(s => ({ ...s, done: false })),
                };
              })
          : [];

        newClientsData.set(client.id, {
          clientId: client.id,
          clientName: client.name,
          checkinLog: effectiveLog,
          seeded: !logData && !!seed,
          isDeveloper: isDevCheckin,
          actuals,
          meetingsAchieved: actuals.meetings_scheduled.toString(),
          prospectionsAchieved: actuals.prospections.toString(),
          // Com submetas, o total é derivado delas e este valor nunca é usado.
          // Pré-preencher seria pior que inútil: fetchActuals conta as atividades
          // do CLIENTE inteiro, não as da pessoa.
          activitiesAchieved: subAtividades.length > 0 ? '0' : actuals.activities.toString(),
          subAtividades,
          customGoalsAchieved: initialCustom,
          developerTasks: devTasks,
          extraTaskTitle: "",
          subtaskDrafts: {},
        });
      }

      setClientsData(newClientsData);
    } catch (error) {
      console.error('Error fetching checkout data:', error);
      const errorMessage = error instanceof Error ? error.message : 'Desconhecido';
      toast.error(`Erro ao carregar dados: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchActuals = async (clientId: string, dateToUse: string) => {
    try {
      const { data: meetingsData, error: meetingsError } = await supabase
        .from('meetings')
        .select('id')
        .eq('performer_user_id', userId)
        .eq('client_id', clientId)
        .gte('created_at', `${dateToUse}T00:00:00`)
        .lte('created_at', `${dateToUse}T23:59:59`);

      if (meetingsError) throw new Error(`Meetings query failed: ${meetingsError.message}`);

      const { data: stagesData, error: stagesError } = await supabase
        .from('pipedrive_stages')
        .select('pipedrive_id')
        .eq('client_id', clientId)
        .ilike('name', '%initial outreach%');

      if (stagesError) throw new Error(`Stages query failed: ${stagesError.message}`);

      let prospectionsCount = 0;
      if (stagesData && stagesData.length > 0) {
        const initialOutreachStageIds = stagesData.map(s => s.pipedrive_id);
        const { data: dealsData, error: dealsError } = await supabase
          .from('pipedrive_deals')
          .select('id, pipedrive_stage_change_time, pipedrive_add_time')
          .eq('client_id', clientId)
          .in('stage_id', initialOutreachStageIds);

        if (dealsError) throw new Error(`Deals query failed: ${dealsError.message}`);

        const dayStart = new Date(`${dateToUse}T00:00:00`);
        const dayEnd = new Date(`${dateToUse}T23:59:59`);

        prospectionsCount = (dealsData || []).filter(deal => {
          const stageChangeTime = deal.pipedrive_stage_change_time ? new Date(deal.pipedrive_stage_change_time) : null;
          const addTime = deal.pipedrive_add_time ? new Date(deal.pipedrive_add_time) : null;
          const relevantTime = stageChangeTime || addTime;
          if (!relevantTime) return false;
          return relevantTime >= dayStart && relevantTime <= dayEnd;
        }).length;
      }

      const { data: activitiesData, error: activitiesError } = await supabase
        .from('pipedrive_activities')
        .select('id')
        .eq('client_id', clientId)
        .eq('done', true)
        .eq('due_date', dateToUse);

      if (activitiesError) throw new Error(`Activities query failed: ${activitiesError.message}`);

      return {
        meetings_scheduled: meetingsData?.length || 0,
        prospections: prospectionsCount,
        activities: activitiesData?.length || 0
      };
    } catch (error) {
      console.error('Error in fetchActuals:', error);
      throw error;
    }
  };

  const updateClientField = (clientId: string, field: string, value: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, { ...clientData, [field]: value });
      return newMap;
    });
  };

  const updateCustomGoal = (clientId: string, goalId: string, value: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        customGoalsAchieved: { ...clientData.customGoalsAchieved, [goalId]: value }
      });
      return newMap;
    });
  };

  // Escolher "Feita" fecha junto todo o recorte do dia e descarta a previsão.
  // Sair de "Feita" NÃO limpa as subtarefas: o dev pode ter entregue tudo que
  // planejou para hoje e ainda assim considerar o tema inacabado — "4/4
  // subtarefas · Em andamento" é legítimo e é o que o gestor precisa enxergar.
  const setDevTaskStatus = (clientId: string, taskId: string, status: DevTaskStatus) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.map(t => {
          if (t.id !== taskId) return t;
          return {
            ...t,
            status,
            // A previsão só zera quando a tarefa é CONCLUÍDA. Marcar "não feita"
            // mantém o prazo: a tarefa continua aberta e volta amanhã com ele.
            ...(status === 'done'
              ? clearForecast()
              : { forecast_date: t.forecast_date ?? null, forecast_history: t.forecast_history ?? [] }),
            subtasks: status === 'done'
              ? (t.subtasks || []).map(s => ({ ...s, done: true }))
              : t.subtasks,
          };
        })
      });
      return newMap;
    });
  };

  // A primeira previsão é só a previsão; da segunda em diante guardamos a
  // anterior, senão empurrar o prazo dia após dia ficaria invisível.
  const setDevTaskForecast = (clientId: string, taskId: string, value: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.map(t =>
          t.id === taskId
            ? { ...t, ...applyForecastChange(t.forecast_date, t.forecast_history, value || null) }
            : t
        )
      });
      return newMap;
    });
  };

  // Marcar/desmarcar subtarefa reavalia o estado da tarefa: tudo feito → feita,
  // parte feita → em andamento, nada feito → não feita. O dev pode sobrescrever
  // depois nos botões.
  const toggleDevSubtask = (clientId: string, taskId: string, subtaskId: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.map(t => {
          if (t.id !== taskId) return t;
          const subtasks = (t.subtasks || []).map(s =>
            s.id === subtaskId ? { ...s, done: !s.done } : s
          );
          const status = deriveTaskStatus(subtasks, t.status);
          return {
            ...t,
            subtasks,
            status,
            ...(status === 'done' ? clearForecast() : {}),
          };
        })
      });
      return newMap;
    });
  };

  const setSubtaskDraft = (clientId: string, taskId: string, value: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        subtaskDrafts: { ...clientData.subtaskDrafts, [taskId]: value },
      });
      return newMap;
    });
  };

  // Subtarefa criada no check-out = algo que apareceu no meio do caminho dentro
  // daquele tema. Entra já concluída, como as tarefas extras.
  const addDevSubtask = (clientId: string, taskId: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      const title = (clientData.subtaskDrafts[taskId] || "").trim();
      if (!title) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.map(t => {
          if (t.id !== taskId) return t;
          const subtasks = [...(t.subtasks || []), makeSubtask(title, { done: true, is_extra: true })];
          const status = deriveTaskStatus(subtasks, t.status);
          return {
            ...t,
            subtasks,
            status,
            ...(status === 'done' ? clearForecast() : {}),
          };
        }),
        subtaskDrafts: { ...clientData.subtaskDrafts, [taskId]: "" },
      });
      return newMap;
    });
  };

  // Edição no popup da tarde: o dev ajusta o texto do que registrou sem ter que
  // sair para outra tela. Vale só para o log do dia.
  const renameDevTask = (clientId: string, taskId: string, title: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.map(t =>
          t.id === taskId ? { ...t, title } : t
        )
      });
      return newMap;
    });
  };

  const renameDevSubtask = (clientId: string, taskId: string, subtaskId: string, title: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.map(t =>
          t.id === taskId
            ? { ...t, subtasks: (t.subtasks || []).map(s => (s.id === subtaskId ? { ...s, title } : s)) }
            : t
        )
      });
      return newMap;
    });
  };

  const removeDevSubtask = (clientId: string, taskId: string, subtaskId: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.map(t =>
          t.id === taskId ? { ...t, subtasks: (t.subtasks || []).filter(s => s.id !== subtaskId) } : t
        )
      });
      return newMap;
    });
  };

  const addDevExtraTask = (clientId: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData || !clientData.extraTaskTitle.trim()) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: [...clientData.developerTasks, {
          id: `extra-${Date.now()}`,
          title: clientData.extraTaskTitle.trim(),
          status: 'done' as const,
          is_extra: true,
        }],
        extraTaskTitle: "",
      });
      return newMap;
    });
  };

  const removeDevExtraTask = (clientId: string, taskId: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, {
        ...clientData,
        developerTasks: clientData.developerTasks.filter(t => t.id !== taskId)
      });
      return newMap;
    });
  };

  const updateExtraTaskTitle = (clientId: string, value: string) => {
    setClientsData(prev => {
      const newMap = new Map(prev);
      const clientData = newMap.get(clientId);
      if (!clientData) return prev;
      newMap.set(clientId, { ...clientData, extraTaskTitle: value });
      return newMap;
    });
  };

  const getPerformanceIcon = (achieved: number, target: number) => {
    if (target === 0) return <Minus className="h-4 w-4 text-muted-foreground" />;
    const ratio = achieved / target;
    if (ratio >= 1) return <TrendingUp className="h-4 w-4 text-green-500" />;
    if (ratio >= 0.7) return <Minus className="h-4 w-4 text-yellow-500" />;
    return <TrendingDown className="h-4 w-4 text-red-500" />;
  };

  const getPerformanceClass = (achieved: number, target: number) => {
    if (target === 0) return "text-muted-foreground";
    const ratio = achieved / target;
    if (ratio >= 1) return "text-green-500";
    if (ratio >= 0.7) return "text-yellow-500";
    return "text-red-500";
  };

  const customGoalsWithGap = (clientData: ClientCheckoutData) =>
    parseJsonField<CustomGoalTarget>(clientData.checkinLog?.custom_goals_targets)
      .filter(goal => !isReunioesFeitasGoal(goal.goal_name))
      .some(goal => {
        const achieved = parseFloat(clientData.customGoalsAchieved[goal.id] || "0");
        return achieved < goal.daily_target;
      });

  // A métrica do dev só cobra explicação se tiver alvo. Sem alvo é
  // acompanhamento — mostrar o número é o objetivo, não bater um valor.
  const devMetricsWithGap = () =>
    devMetrics.some(m => m.resolved && m.target !== null && m.value < m.target);

  const hasAnyGap = () => {
    if (devMetricsWithGap()) return true;
    for (const clientData of clientsData.values()) {
      if (clientData.isDeveloper) {
        if (clientData.developerTasks.some(t => t.status === 'not_done')) return true;
        continue;
      }

      const meetings = parseInt(clientData.meetingsAchieved) || 0;
      const activities = parseInt(clientData.activitiesAchieved) || 0;

      const hasStandardGap =
        meetings < (clientData.checkinLog?.daily_meetings_target || 0) ||
        activities < (clientData.checkinLog?.daily_revenue_target || 0);

      if (hasStandardGap) return true;

      if (customGoalsWithGap(clientData)) return true;
    }
    return false;
  };

  const handleSubmit = async () => {
    // "Em andamento" só faz sentido com uma data: sem isso o laranja vira um
    // limbo que ninguém cobra. É o preço de não ser vermelho.
    for (const clientData of clientsData.values()) {
      if (!clientData.isDeveloper) continue;
      const missing = clientData.developerTasks.find(
        t => t.status === 'in_progress' && !t.forecast_date
      );
      if (missing) {
        toast.error(`Informe a previsão de conclusão de "${missing.title}".`);
        setActiveTab(clientData.clientId);
        return;
      }
    }

    // Gate: sales reps must review meetings they booked that are >30min past
    // start and still pending. Skippable, runs once per dialog open.
    if (isSalesRep && !gateAcknowledged) {
      const pending = await fetchPendingMeetings();
      if (pending.length > 0) {
        setPendingMeetings(pending);
        setGateOpen(true);
        return;
      }
      setGateAcknowledged(true);
    }

    setIsSubmitting(true);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const dateToUse = targetDate || today;

      // Extemporaneous close: the session was started on an earlier day and is only
      // being closed now. Anchoring checkout_at to "now" would put it on a different
      // calendar day than log_date, producing logs where the check-out reads earlier
      // (HH:mm) than the check-in. Instead we anchor checkout_at to the session's own
      // day at its configured checkout_time (per client timezone).
      const isLateClose = dateToUse < today;
      const checkoutSettings = new Map<string, { checkout_time: string; timezone: string }>();
      if (isLateClose) {
        const { data: settingsRows } = await supabase
          .from('daily_checkin_settings')
          .select('client_id, checkout_time, timezone')
          .eq('user_id', userId)
          .in('client_id', Array.from(clientsData.keys()));
        (settingsRows || []).forEach((setting) => checkoutSettings.set(setting.client_id, setting));
      }

      const resolveCheckoutAt = (clientId: string, checkinAt?: string | null): string => {
        if (!isLateClose) return new Date().toISOString();
        const s = checkoutSettings.get(clientId);
        const tz = s?.timezone || 'America/Sao_Paulo';
        const time = (s?.checkout_time || '23:59:59').slice(0, 8);
        let instant = fromZonedTime(`${dateToUse}T${time}`, tz);
        // Guard: checkout must never precede check-in (e.g. checkout_time set earlier
        // than the actual check-in hour). Fall back to end of the log day.
        if (checkinAt && instant.getTime() <= new Date(checkinAt).getTime()) {
          instant = fromZonedTime(`${dateToUse}T23:59:59`, tz);
        }
        return instant.toISOString();
      };

      for (const [clientId, clientData] of clientsData) {
        if (!clientData.checkinLog) continue;

        const checkoutAt = resolveCheckoutAt(clientId, clientData.checkinLog.checkin_at);

        // A linha nasce neste upsert quando veio de semente. As metas precisam
        // ir junto: gravar só o realizado deixaria meta 0 no banco, e aí
        // qualquer número apareceria como meta batida na Reunião Diária.
        const metasSemeadas = clientData.seeded && seedTargets?.[clientId]
          ? {
              daily_meetings_target: seedTargets[clientId].daily_meetings_target,
              daily_orders_target: seedTargets[clientId].daily_orders_target,
              daily_revenue_target: seedTargets[clientId].daily_revenue_target,
              // Lista já reconciliada contra a configuração ativa (snapshotTargets),
              // e não a semente crua: uma meta desativada entre o carregamento e o
              // salvamento não pode voltar ao banco.
              custom_goals_targets: clientData.checkinLog.custom_goals_targets ?? [],
              manager_direction: seedTargets[clientId].manager_direction,
              manager_question: seedTargets[clientId].manager_question,
            }
          : {};

        if (clientData.isDeveloper) {
          const { error } = await supabase
            .from('daily_checkin_logs')
            .upsert({
              user_id: userId,
              client_id: clientId,
              log_date: dateToUse,
              ...metasSemeadas,
              checkout_at: checkoutAt,
              checkout_comments: comments || null,
              checkout_difference_explanation: differenceExplanation || null,
              checkout_custom_goals_achieved: clientData.developerTasks,
            } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Insert"], {
              onConflict: 'user_id,client_id,log_date',
            });

          if (error) throw error;
        } else {
          const customGoalsTargets = parseJsonField<CustomGoalTarget>(clientData.checkinLog.custom_goals_targets)
            .filter(goal => !isReunioesFeitasGoal(goal.goal_name));
          const customAchieved = customGoalsTargets.map(goal => ({
            id: goal.id,
            goal_name: goal.goal_name,
            goal_type: goal.goal_type,
            daily_target: goal.daily_target,
            achieved: parseFloat(clientData.customGoalsAchieved[goal.id] || "0")
          }));

          const { error } = await supabase
            .from('daily_checkin_logs')
            .upsert({
              user_id: userId,
              client_id: clientId,
              log_date: dateToUse,
              ...metasSemeadas,
              checkout_at: checkoutAt,
              checkout_meetings_achieved: parseInt(clientData.meetingsAchieved) || 0,
              checkout_revenue_achieved: atividadesDoCliente(clientData),
              checkout_orders_achieved: parseInt(clientData.prospectionsAchieved) || 0,
              checkout_comments: comments || null,
              checkout_difference_explanation: differenceExplanation || null,
              checkout_custom_goals_achieved: customAchieved
            } as unknown as Database["public"]["Tables"]["daily_checkin_logs"]["Insert"], {
              onConflict: 'user_id,client_id,log_date',
            });

          if (error) throw error;
        }
      }

      // Métricas do dev: gravadas uma vez, no nível da pessoa. As automáticas
      // também são persistidas, para o histórico não depender de recalcular
      // dados que podem mudar depois (uma reunião vira no-show amanhã).
      // Só congela o que foi de fato calculado — gravar 0 de uma métrica que
      // falhou viraria um dado falso no histórico.
      const toFreeze = devMetrics.filter(m => m.resolved);
      if (toFreeze.length > 0) {
        await saveDevMetricEntries(
          userId,
          dateToUse,
          toFreeze.map(m => ({ metricId: m.id, value: m.value, target: m.target })),
        );
      }

      toast.success("Check-out registrado com sucesso!");
      onComplete();
      // Avisa quem não é o pai deste diálogo — a página de Check-ins monta o
      // próprio e não passa pelo onComplete do popup automático.
      notifyCheckinCompleted('checkout');
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving checkout:', error);
      toast.error("Erro ao salvar check-out");
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderDeveloperSection = (clientData: ClientCheckoutData) => {
    const regularTasks = clientData.developerTasks.filter(t => !t.is_extra);
    const extraTasks = clientData.developerTasks.filter(t => t.is_extra);
    const doneCount = clientData.developerTasks.filter(t => t.status === 'done').length;
    const inProgressCount = clientData.developerTasks.filter(t => t.status === 'in_progress').length;
    const notDoneCount = clientData.developerTasks.filter(t => t.status === 'not_done').length;
    const allSubtasks = clientData.developerTasks.flatMap(t => t.subtasks || []);
    const subsOverall = subtaskProgress(allSubtasks);

    return (
      <div className="space-y-3">
        {/* Summary */}
        <div className="grid grid-cols-4 gap-2">
          <div className="bg-muted rounded-lg p-2 text-center">
            <div className="text-xs text-muted-foreground">Total</div>
            <div className="font-semibold">{clientData.developerTasks.length}</div>
          </div>
          <div className="bg-green-500/10 rounded-lg p-2 text-center">
            <div className="text-xs text-muted-foreground">Feitas</div>
            <div className="font-semibold text-green-600">{doneCount}</div>
          </div>
          <div className={`rounded-lg p-2 text-center ${inProgressCount > 0 ? 'bg-amber-500/10' : 'bg-muted'}`}>
            <div className="text-xs text-muted-foreground">Em andamento</div>
            <div className={`font-semibold ${inProgressCount > 0 ? 'text-amber-600' : ''}`}>{inProgressCount}</div>
          </div>
          <div className={`rounded-lg p-2 text-center ${notDoneCount > 0 ? 'bg-destructive/10' : 'bg-muted'}`}>
            <div className="text-xs text-muted-foreground">Não feitas</div>
            <div className={`font-semibold ${notDoneCount > 0 ? 'text-destructive' : ''}`}>{notDoneCount}</div>
          </div>
        </div>

        {subsOverall.total > 0 && (
          <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-1.5 text-xs">
            <span className="text-muted-foreground">Subtarefas concluídas</span>
            <span className="font-semibold tabular-nums">{subsOverall.label}</span>
          </div>
        )}

        {/* Task Checklist */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2 text-sm">
            <ListChecks className="h-4 w-4" />
            Tarefas
          </Label>
          {regularTasks.map((task) => {
            const subs = task.subtasks || [];
            const prog = subtaskProgress(subs);
            return (
              <div
                key={task.id}
                className={`rounded-lg px-3 py-2 ${
                  task.status === 'in_progress' ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-muted'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Input
                    value={task.title}
                    onChange={(e) => renameDevTask(clientData.clientId, task.id, e.target.value)}
                    className="h-7 flex-1 bg-background text-sm"
                  />
                  {prog.total > 0 && (
                    <Badge variant="secondary" className="text-[10px] tabular-nums">
                      {prog.label}
                    </Badge>
                  )}
                  {task.forecast_date && !expandedTasks.has(task.id) && (
                    <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-700">
                      até {shortForecast(task.forecast_date)}
                    </Badge>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 shrink-0"
                    onClick={() => toggleTaskExpanded(task.id)}
                    title={expandedTasks.has(task.id) ? 'Fechar detalhes' : 'Abrir detalhes'}
                  >
                    {expandedTasks.has(task.id) ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </Button>
                </div>

                {/* Três estados: o tema raramente fecha em um dia, então
                    "em andamento" é um resultado válido — não um fracasso. */}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {(['done', 'in_progress', 'not_done'] as DevTaskStatus[]).map((s) => {
                    const active = task.status === s;
                    const tone =
                      s === 'done'
                        ? 'bg-green-500/15 text-green-700 border-green-500/40'
                        : s === 'in_progress'
                          ? 'bg-amber-500/15 text-amber-700 border-amber-500/40'
                          : 'bg-destructive/10 text-destructive border-destructive/40';
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setDevTaskStatus(clientData.clientId, task.id, s)}
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          active ? tone : 'border-border text-muted-foreground hover:bg-background'
                        }`}
                      >
                        {TASK_STATUS_LABEL[s]}
                      </button>
                    );
                  })}
                </div>

                {/* Detalhe: previsão e recorte do dia ficam atrás do dropdown
                    para a lista não virar um muro de campos. */}
                {expandedTasks.has(task.id) && (
                <>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Label className="text-[11px] text-muted-foreground">Previsão de conclusão</Label>
                  <ForecastDatePicker
                    value={task.forecast_date}
                    onChange={(value) => setDevTaskForecast(clientData.clientId, task.id, value)}
                  />
                  {/* Rastro do prazo: sem isso, empurrar a data todo dia some. */}
                  {previousForecast(task.forecast_history) && (
                    <span
                      className="rounded border border-amber-500/40 px-1.5 text-[10px] text-amber-700"
                      title={`Previsões anteriores: ${(task.forecast_history ?? []).map(shortForecast).join(' → ')}`}
                    >
                      editada · antes {shortForecast(previousForecast(task.forecast_history))}
                      {(task.forecast_history?.length ?? 0) > 1 &&
                        ` · ${task.forecast_history!.length} alterações`}
                    </span>
                  )}
                </div>

                <div className="mt-2 ml-6 space-y-1 border-l-2 border-border pl-3">
                  {subs.map((sub) => (
                    <div key={sub.id} className="flex items-center gap-2 group">
                      <Checkbox
                        checked={sub.done}
                        onCheckedChange={() => toggleDevSubtask(clientData.clientId, task.id, sub.id)}
                        className="h-3.5 w-3.5"
                      />
                      <Input
                        value={sub.title}
                        onChange={(e) =>
                          renameDevSubtask(clientData.clientId, task.id, sub.id, e.target.value)
                        }
                        className={`h-6 flex-1 bg-background px-1.5 text-xs ${
                          sub.done ? '' : 'text-muted-foreground'
                        }`}
                      />
                      {sub.is_extra && (
                        <Badge variant="outline" className="shrink-0 text-[9px]">extra</Badge>
                      )}
                      {sub.carried_over && !sub.is_extra && (
                        <Badge variant="outline" className="shrink-0 text-[9px] text-amber-600 border-amber-600/40">
                          de ontem
                        </Badge>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-destructive"
                        onClick={() => removeDevSubtask(clientData.clientId, task.id, sub.id)}
                        title="Remover subtarefa"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex gap-1 pt-0.5">
                    <Input
                      value={clientData.subtaskDrafts[task.id] || ""}
                      onChange={(e) => setSubtaskDraft(clientData.clientId, task.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addDevSubtask(clientData.clientId, task.id);
                        }
                      }}
                      placeholder={subs.length === 0 ? "O que você fez nessa tarefa?" : "Fiz também..."}
                      className="h-7 text-xs"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      onClick={() => addDevSubtask(clientData.clientId, task.id)}
                      disabled={!(clientData.subtaskDrafts[task.id] || "").trim()}
                      title="Adicionar subtarefa concluída"
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                </>
                )}
              </div>
            );
          })}
        </div>

        {/* Extra Tasks */}
        <div className="space-y-2">
          <Label className="flex items-center gap-2 text-sm">
            <Plus className="h-4 w-4" />
            Extras
          </Label>
          {extraTasks.map((task) => (
            <div key={task.id} className="flex items-center gap-3 bg-primary/5 rounded-lg px-3 py-2">
              <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
              <span className="text-sm flex-1">{task.title}</span>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => removeDevExtraTask(clientData.clientId, task.id)}>
                <X className="h-3 w-3" />
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Input
              placeholder="Tarefa extra..."
              value={clientData.extraTaskTitle}
              onChange={(e) => updateExtraTaskTitle(clientData.clientId, e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addDevExtraTask(clientData.clientId)}
              className="h-8"
            />
            <Button variant="outline" size="sm" onClick={() => addDevExtraTask(clientData.clientId)} disabled={!clientData.extraTaskTitle.trim()}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    );
  };

  /**
   * Realizado de "Atividades": a soma das submetas quando existem, o valor
   * digitado quando não existem. Uma função só, usada pelo render e pelo
   * submit, para a tela e o banco nunca discordarem.
   */
  const atividadesDoCliente = (clientData: ClientCheckoutData): number =>
    clientData.subAtividades.length > 0
      ? sumAchieved(clientData.subAtividades, clientData.customGoalsAchieved)
      : parseInt(clientData.activitiesAchieved) || 0;

  const renderSalesSection = (clientData: ClientCheckoutData) => {
    if (!clientData.checkinLog) {
      return (
        <div className="text-center py-4 text-muted-foreground">
          Nenhum check-in registrado hoje para este cliente
        </div>
      );
    }

    const meetings = parseInt(clientData.meetingsAchieved) || 0;
    const leads = parseInt(clientData.prospectionsAchieved) || 0;
    const customGoalsTargets = parseJsonField<CustomGoalTarget>(clientData.checkinLog.custom_goals_targets)
      .filter(goal => !isReunioesFeitasGoal(goal.goal_name));

    // "Atividades" é o total das suas submetas, não um número à parte. Quem tem
    // submetas cadastradas não digita aqui: o valor sobe a cada dígito lá
    // embaixo. Sem submetas, segue manual como sempre foi.
    const temSubAtividades = clientData.subAtividades.length > 0;
    const activities = atividadesDoCliente(clientData);
    const metaAtividades = resolveStdTarget(
      clientData.subAtividades,
      customGoalsTargets,
      clientData.checkinLog.daily_revenue_target,
    );
    const metaReunioes = Number(clientData.checkinLog.daily_meetings_target) || 0;
    const metaLeads = Number(clientData.checkinLog.daily_orders_target) || 0;

    return (
      <div className="space-y-3">
        <Label className="flex items-center gap-2 text-sm">
          <Target className="h-4 w-4" />
          Resultados vs Metas
        </Label>
        
        {/* Meetings */}
        <div className="grid grid-cols-[1fr,auto,1fr] gap-2 items-center">
          <div className="bg-muted rounded-lg p-2 text-center">
            <Calendar className="h-3 w-3 mx-auto mb-1 text-primary" />
            <div className="text-[10px] text-muted-foreground">Meta Reuniões Marcadas</div>
            <div className="font-semibold text-sm">{metaReunioes}</div>
          </div>
          {getPerformanceIcon(meetings, metaReunioes)}
          <div>
            <Label className="text-xs">Alcançado</Label>
            <Input
              type="number"
              value={clientData.meetingsAchieved}
              onChange={(e) => updateClientField(clientData.clientId, 'meetingsAchieved', e.target.value)}
              className={`h-8 ${getPerformanceClass(meetings, metaReunioes)}`}
            />
          </div>
        </div>

        {/* Activities */}
        <div className="grid grid-cols-[1fr,auto,1fr] gap-2 items-center">
          <div className="bg-muted rounded-lg p-2 text-center">
            <Activity className="h-3 w-3 mx-auto mb-1 text-green-500" />
            <div className="text-[10px] text-muted-foreground">Meta Atividades</div>
            <div className="font-semibold text-sm">{metaAtividades}</div>
          </div>
          {getPerformanceIcon(activities, metaAtividades)}
          <div>
            <Label className="text-xs">
              {temSubAtividades ? 'Soma das submetas' : 'Alcançado'}
            </Label>
            <Input
              type="number"
              value={temSubAtividades ? String(activities) : clientData.activitiesAchieved}
              onChange={(e) => updateClientField(clientData.clientId, 'activitiesAchieved', e.target.value)}
              readOnly={temSubAtividades}
              tabIndex={temSubAtividades ? -1 : undefined}
              className={`h-8 ${getPerformanceClass(activities, metaAtividades)} ${temSubAtividades ? 'cursor-default opacity-90' : ''}`}
            />
          </div>
        </div>

        {/* Leads Validados */}
        <div className="grid grid-cols-[1fr,auto,1fr] gap-2 items-center">
          <div className="bg-muted rounded-lg p-2 text-center">
            <Users className="h-3 w-3 mx-auto mb-1 text-blue-500" />
            <div className="text-[10px] text-muted-foreground">Meta Leads Validados</div>
            <div className="font-semibold text-sm">{metaLeads}</div>
          </div>
          {getPerformanceIcon(leads, metaLeads)}
          <div>
            <Label className="text-xs">Alcançado</Label>
            <Input
              type="number"
              value={clientData.prospectionsAchieved}
              onChange={(e) => updateClientField(clientData.clientId, 'prospectionsAchieved', e.target.value)}
              className={`h-8 ${getPerformanceClass(leads, metaLeads)}`}
            />
          </div>
        </div>
        <ProspectBreakdownBadge
          clientId={clientData.clientId}
          start={format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd')}
          end={format(new Date(), 'yyyy-MM-dd')}
        />

        {/* Custom Goals — submetas com input próprio; o pai mostra a SOMA */}
        {(() => {
          const all = customGoalsTargets as CustomGoalTarget[];
          const childrenOf = (id: string) => all.filter((g) => g.parent_goal_id === id);
          const topLevel = all.filter((g) => !g.parent_goal_id);
          const inputRow = (goal: CustomGoalTarget, indent = false) => {
            const achieved = parseFloat(clientData.customGoalsAchieved[goal.id] || '0');
            return (
              <div key={goal.id} className={`grid grid-cols-[1fr,auto,1fr] gap-2 items-center ${indent ? 'pl-3' : ''}`}>
                <div className="bg-muted rounded-lg p-2 text-center">
                  <div className="text-[10px] text-muted-foreground truncate">Meta {goal.goal_name}</div>
                  <div className="font-semibold text-sm">{goal.daily_target}</div>
                </div>
                {getPerformanceIcon(achieved, goal.daily_target)}
                <div>
                  <Label className="text-xs">Alcançado</Label>
                  <Input
                    type="number"
                    value={clientData.customGoalsAchieved[goal.id] || '0'}
                    onChange={(e) => updateCustomGoal(clientData.clientId, goal.id, e.target.value)}
                    className={`h-8 ${getPerformanceClass(achieved, goal.daily_target)}`}
                  />
                </div>
              </div>
            );
          };
          return topLevel.map((goal) => {
            const children = childrenOf(goal.id);
            if (children.length === 0) return inputRow(goal);
            const sumTarget = children.reduce((s, c) => s + (Number(c.daily_target) || 0), 0);
            const sumAchieved = children.reduce(
              (s, c) => s + parseFloat(clientData.customGoalsAchieved[c.id] || '0'),
              0,
            );
            return (
              <div key={goal.id} className="space-y-1.5 rounded-lg border p-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Meta {goal.goal_name} (soma das submetas)</span>
                  <span className={`tabular-nums text-sm font-semibold ${getPerformanceClass(sumAchieved, sumTarget)}`}>
                    {sumAchieved} / {sumTarget}
                  </span>
                </div>
                {children.map((c) => inputRow(c, true))}
              </div>
            );
          });
        })()}
      </div>
    );
  };

  // As métricas são do TIME e não dependem do check-in/check-out desta pessoa —
  // elas somam o que os SDRs declararam. Por isso são renderizadas mesmo quando
  // não há check-in do dia: bloqueá-las junto com o resto escondia justamente o
  // número que já existe antes de você fechar o seu dia.
  const renderDevMetricsSection = () => {
    if (devMetrics.length === 0) return null;
    return (
      <div className="space-y-2 border-t pt-4">
        <Label className="flex items-center gap-2 text-sm">
          <Target className="h-4 w-4" />
          Minhas métricas
          <span className="text-xs font-normal text-muted-foreground">
            (declaradas pelo time, todas as contas)
          </span>
        </Label>
        {devMetrics.map((m) => {
          const below = m.target !== null && m.value < m.target;
          return (
            <div key={m.id} className="rounded-lg bg-muted px-3 py-2">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{devMetricLabel(m)}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {m.target !== null ? `Meta do dia: ${m.target}` : 'Sem meta — acompanhamento'}
                  </div>
                </div>
                {/* Não deu para calcular ≠ deu zero: dizemos qual dos dois. */}
                {m.resolved ? (
                  <span
                    className={`shrink-0 text-lg font-semibold tabular-nums ${
                      below ? 'text-destructive' : ''
                    }`}
                  >
                    {m.value}
                    {m.target !== null && (
                      <span className="text-xs font-normal text-muted-foreground">
                        {' '}/ {m.target}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-destructive">
                    não foi possível calcular
                  </span>
                )}
              </div>

              {/* Quem declarou o quê: o total sozinho não diz de onde veio. */}
              {/* Leads validados vem por conta e pede tabela; as demais
                  métricas continuam como linhas pessoa/valor. */}
              {m.accounts ? (
                <DevMetricAccountsTable accounts={m.accounts} />
              ) : m.breakdown.length > 0 ? (
                <div className="mt-1.5 space-y-0.5 border-t pt-1.5">
                  {m.breakdown.map((c) => (
                    <div key={c.userId} className="flex items-center gap-2 text-[11px]">
                      <span className="flex-1 truncate text-muted-foreground">{c.name}</span>
                      <span className="shrink-0 tabular-nums">{c.value}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  const renderClientSection = (clientData: ClientCheckoutData) => {
    if (!clientData.checkinLog) {
      return (
        <div className="text-center py-4 text-muted-foreground">
          Nenhum check-in registrado hoje para este cliente
        </div>
      );
    }

    return clientData.isDeveloper 
      ? renderDeveloperSection(clientData) 
      : renderSalesSection(clientData);
  };

  const hasAnyCheckin = Array.from(clientsData.values()).some(c => c.checkinLog !== null);

  // Parse the target log_date ("yyyy-MM-dd") as a LOCAL calendar day. Using `new Date(str)`
  // would interpret it as UTC midnight and shift to the previous day in negative timezones.
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const resolvedDateStr = targetDate || todayStr;
  const [ty, tm, td] = resolvedDateStr.split('-').map(Number);
  const targetDateObj = new Date(ty, tm - 1, td);
  const isLateClose = resolvedDateStr < todayStr;

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Moon className="h-5 w-5 text-primary" />
            <span>
              Check-out do Dia
              <span className="block text-xs font-normal text-muted-foreground capitalize">
                {format(targetDateObj, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })}
              </span>
            </span>
          </DialogTitle>
          <DialogDescription>
            {isLateClose
              ? 'Fechamento de uma sessão de dia anterior que ficou em aberto. Registre os resultados referentes a essa data.'
              : 'Registre os resultados do dia para todos os seus clientes'}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span className="ml-2">Carregando dados...</span>
          </div>
        ) : !hasAnyCheckin ? (
          <div className="space-y-4 py-4">
            <div className="text-center text-muted-foreground">
              Nenhum check-in registrado hoje. Faça o check-in primeiro.
            </div>
            {renderDevMetricsSection()}
          </div>
        ) : (
          <div className="space-y-4 py-4">
            {userClients.length === 1 ? (
              clientsData.get(userClients[0].id) && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Building2 className="h-4 w-4 text-primary" />
                    {userClients[0].name}
                  </div>
                  {renderClientSection(clientsData.get(userClients[0].id)!)}
                </div>
              )
            ) : (
              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className="w-full flex-wrap h-auto gap-1">
                  {userClients.map((client) => (
                    <TabsTrigger 
                      key={client.id} 
                      value={client.id}
                      className="flex items-center gap-1 text-xs"
                    >
                      <Building2 className="h-3 w-3" />
                      {client.name}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {userClients.map((client) => (
                  <TabsContent key={client.id} value={client.id}>
                    {clientsData.get(client.id) && renderClientSection(clientsData.get(client.id)!)}
                  </TabsContent>
                ))}
              </Tabs>
            )}

            {renderDevMetricsSection()}

            {/* Difference Explanation */}
            {hasAnyGap() && (
              <div className="space-y-2 border-t pt-4">
                <Label htmlFor="difference" className="text-amber-600 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  O que aconteceu? Explique a diferença
                </Label>
                <Textarea
                  id="difference"
                  placeholder="Explique por que não alcançou a meta ou não concluiu as tarefas..."
                  value={differenceExplanation}
                  onChange={(e) => setDifferenceExplanation(e.target.value)}
                  rows={3}
                />
              </div>
            )}

            {/* Comments */}
            <div className="space-y-2 border-t pt-4">
              <Label htmlFor="comments">Comentários gerais</Label>
              <Textarea
                id="comments"
                placeholder="Outros comentários sobre o dia..."
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                rows={2}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button 
            onClick={handleSubmit} 
            disabled={isSubmitting || isLoading || !hasAnyCheckin} 
            className="w-full"
          >
            <CheckCircle2 className="h-4 w-4 mr-2" />
            {isSubmitting ? "Salvando..." : `Confirmar Check-out${userClients.length > 1 ? ` (${userClients.length} clientes)` : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <PendingMeetingsGateDialog
      open={gateOpen}
      onOpenChange={setGateOpen}
      meetings={pendingMeetings}
      onContinue={() => {
        setGateOpen(false);
        setGateAcknowledged(true);
        // Continue checkout in next tick to allow state to settle
        setTimeout(() => {
          handleSubmit();
        }, 0);
      }}
    />
    </>
  );
}
