// Sincronização espelhada entre o histórico de check-ins ("Editar Check-in/
// Check-out") e a aba "Configurações" de check-in. As duas áreas compartilham um
// conjunto de campos comuns (direcionamento, pergunta e as metas padrão).
//
// Modelo de dados:
//  - daily_checkin_settings = config viva do usuário (vale para dias FUTUROS).
//  - daily_checkin_logs      = retrato (snapshot) gravado no momento do check-in.
//
// Regras de sincronização (decisão de produto):
//  - Check-in COM check-out fica congelado: mudança em Configurações não o altera.
//  - Salvar em Configurações reflete apenas no log AINDA ABERTO do dia atual
//    (nunca em dias anteriores).
//  - Salvar no modal de edição grava os campos comuns de volta nas Configurações
//    (metas viram override diário, desligando o cálculo automático).
//  - O dono do check-in recebe o alerta "Seu check-in foi atualizado" quando
//    outra pessoa altera os campos (mesma fila do CheckinEditedAlert).
import { supabase } from "@/integrations/supabase/client";
import { indexSubtasksByTask, parseTaskStatus } from "@/lib/devSubtasks";

export interface CheckinCommonFields {
  manager_direction: string | null;
  manager_question: string | null;
  daily_meetings_target: number;
  daily_orders_target: number;
  daily_revenue_target: number;
}

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

const txt = (v: unknown) => (v == null ? "" : String(v)).trim();
const num = (v: unknown) => Number(v) || 0;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// Data de hoje (YYYY-MM-DD) no fuso configurado para o check-in.
export function todayInTimezone(timezone?: string | null): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Intl.DateTimeFormat("en-CA").format(new Date());
  }
}

// Diferenças entre dois conjuntos de campos comuns, no formato que o
// CheckinEditedAlert já sabe renderizar (text_changes: field/from/to).
export function diffCommonFields(
  before: CheckinCommonFields,
  after: CheckinCommonFields,
): FieldChange[] {
  const changes: FieldChange[] = [];
  if (txt(before.manager_direction) !== txt(after.manager_direction)) {
    changes.push({ field: "Direcionamento do dia", from: txt(before.manager_direction), to: txt(after.manager_direction) });
  }
  if (txt(before.manager_question) !== txt(after.manager_question)) {
    changes.push({ field: "Pergunta do gestor", from: txt(before.manager_question), to: txt(after.manager_question) });
  }
  if (num(before.daily_meetings_target) !== num(after.daily_meetings_target)) {
    changes.push({ field: "Meta de Reuniões Marcadas", from: String(num(before.daily_meetings_target)), to: String(num(after.daily_meetings_target)) });
  }
  if (num(before.daily_orders_target) !== num(after.daily_orders_target)) {
    changes.push({ field: "Meta de Leads Validados", from: String(num(before.daily_orders_target)), to: String(num(after.daily_orders_target)) });
  }
  if (num(before.daily_revenue_target) !== num(after.daily_revenue_target)) {
    changes.push({ field: "Meta de Atividades", from: String(num(before.daily_revenue_target)), to: String(num(after.daily_revenue_target)) });
  }
  return changes;
}

// Grava os campos comuns na config viva. As metas viram override diário e o
// cálculo automático é desligado para que o valor passe a valer nos próximos dias.
// O upsert parcial preserva horários/fuso da linha existente.
export async function pushCommonFieldsToSettings(
  userId: string,
  clientId: string,
  c: CheckinCommonFields,
): Promise<void> {
  if (!userId || !clientId) return;
  const { error } = await supabase
    .from("daily_checkin_settings")
    .upsert(
      {
        user_id: userId,
        client_id: clientId,
        manager_direction: c.manager_direction || null,
        manager_question: c.manager_question || null,
        override_daily_meetings: String(num(c.daily_meetings_target)),
        override_daily_orders: String(num(c.daily_orders_target)),
        override_daily_revenue: String(num(c.daily_revenue_target)),
        use_auto_calculated_meetings: "false",
        use_auto_calculated_orders: "false",
        use_auto_calculated_revenue: "false",
      },
      { onConflict: "user_id,client_id" },
    );
  if (error) throw error;
}

// Grava apenas direcionamento e pergunta na config viva (usado para developers,
// que não têm metas padrão). Upsert parcial preserva os demais campos.
export async function pushManagerFieldsToSettings(
  userId: string,
  clientId: string,
  managerDirection: string | null,
  managerQuestion: string | null,
): Promise<void> {
  if (!userId || !clientId) return;
  const { error } = await supabase
    .from("daily_checkin_settings")
    .upsert(
      {
        user_id: userId,
        client_id: clientId,
        manager_direction: managerDirection || null,
        manager_question: managerQuestion || null,
      },
      { onConflict: "user_id,client_id" },
    );
  if (error) throw error;
}

function dateLabel(d: string): string {
  const [, m, day] = (d || "").split("-");
  return day && m ? `${day}/${m}` : d;
}

export interface DevTaskItem {
  id: string;
  title: string;
  start_time?: string | null;
  end_time?: string | null;
}

function parseArr(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
}

function taskItems(value: unknown): DevTaskItem[] {
  return parseArr(value)
    .filter(isRecord)
    .filter((item) => item.id != null)
    .map((item) => ({
      id: String(item.id),
      title: String(item.title ?? ""),
      start_time: typeof item.start_time === "string" ? item.start_time : null,
      end_time: typeof item.end_time === "string" ? item.end_time : null,
    }));
}

const taskTitle = (t: string | null | undefined) => (t || "").trim() || "Sem título";

// Diferenças de lista de tarefas (adicionadas/removidas/renomeadas) no formato que
// o CheckinEditedAlert renderiza nativamente.
export function devTaskChanges(before: DevTaskItem[], after: DevTaskItem[]) {
  const bMap = new Map(before.map((t) => [t.id, t]));
  const aMap = new Map(after.map((t) => [t.id, t]));
  const added = after.filter((t) => !bMap.has(t.id)).map((t) => ({ title: taskTitle(t.title) }));
  const removed = before.filter((t) => !aMap.has(t.id)).map((t) => ({ title: taskTitle(t.title) }));
  const renamed: { from: string; to: string }[] = [];
  after.forEach((t) => {
    const b = bMap.get(t.id);
    if (b && txt(b.title) !== txt(t.title)) renamed.push({ from: taskTitle(b.title), to: taskTitle(t.title) });
  });
  return { added, removed, renamed };
}

// Aplica ao modelo reutilizável (developer_checkin_tasks) as mudanças feitas na
// sessão de edição do dia: insere/atualiza as tarefas atuais e remove APENAS as que
// estavam na edição e foram tiradas. Tarefas do modelo que nem apareceram na edição
// (ex.: não selecionadas naquele dia) ficam intactas — evita apagar o modelo todo.
export async function applyDevTaskSessionToTemplate(
  userId: string,
  clientId: string,
  before: DevTaskItem[],
  after: DevTaskItem[],
): Promise<void> {
  if (!userId || !clientId) return;
  const afterIds = new Set(after.map((t) => t.id));
  const removedIds = before.filter((t) => !afterIds.has(t.id)).map((t) => t.id);
  if (removedIds.length) {
    await supabase.from("developer_checkin_tasks").delete().in("id", removedIds);
  }
  for (let i = 0; i < after.length; i++) {
    const t = after[i];
    const { error } = await supabase.from("developer_checkin_tasks").upsert(
      {
        id: t.id,
        user_id: userId,
        client_id: clientId,
        title: taskTitle(t.title),
        sort_order: i,
        start_time: t.start_time || null,
        end_time: t.end_time || null,
        is_active: true,
      },
      { onConflict: "id" },
    );
    if (error) throw error;
  }
}

// Reconstrói as prioridades do check-in ABERTO de hoje a partir do modelo ativo,
// preservando o status de conclusão por id. Retorna o diff (antes/depois) e o id do
// log para o aviso, ou null se não há check-in aberto hoje.
export async function syncTemplateToOpenDevLog(
  userId: string,
  clientId: string,
  timezone?: string | null,
): Promise<{ logId: string; logDate: string; before: DevTaskItem[]; after: DevTaskItem[] } | null> {
  if (!userId || !clientId) return null;
  const today = todayInTimezone(timezone);
  const { data: log } = await supabase
    .from("daily_checkin_logs")
    .select("id, log_date, priorities, checkout_custom_goals_achieved")
    .eq("user_id", userId)
    .eq("client_id", clientId)
    .eq("log_date", today)
    .is("checkout_at", null)
    .order("checkin_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!log) return null;

  const { data: tmpl } = await supabase
    .from("developer_checkin_tasks")
    .select("id, title, start_time, end_time, sort_order")
    .eq("user_id", userId)
    .eq("client_id", clientId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  const before = taskItems(log.priorities);

  // As subtarefas são o recorte do DIA e não existem no modelo reutilizável —
  // reconstruir as prioridades a partir dele apagaria o que o dev escreveu no
  // check-in. Reanexamos por id (ver src/lib/devSubtasks.ts).
  const prevSubtasks = indexSubtasksByTask(
    log.priorities,
    log.checkout_custom_goals_achieved,
  );

  const newPriorities = (tmpl || []).map((t) => ({
    id: t.id,
    title: t.title,
    type: "dev_task",
    start_time: t.start_time || null,
    end_time: t.end_time || null,
    subtasks: prevSubtasks.get(t.id) ?? [],
  }));

  // Preserva o status de conclusão (inclusive "em andamento" e sua previsão)
  // das tarefas que sobreviveram.
  const prevDone = new Map(
    parseArr(log.checkout_custom_goals_achieved)
      .filter(isRecord)
      .filter((item) => item.id != null)
      .map((item) => [String(item.id), item] as const),
  );
  const newDone = newPriorities.map((p) => {
    const prev = prevDone.get(p.id);
    const status = parseTaskStatus(prev?.status);
    const forecastHistory = Array.isArray(prev?.forecast_history)
      ? prev.forecast_history.filter((date): date is string => typeof date === "string")
      : [];
    return {
      id: p.id,
      title: p.title,
      status,
      // O prazo pertence à tarefa ABERTA: só some quando ela é concluída.
      forecast_date:
        status === "done"
          ? null
          : typeof prev?.forecast_date === "string"
            ? prev.forecast_date
            : null,
      forecast_history: status === "done" ? [] : forecastHistory,
      is_extra: false,
      start_time: p.start_time,
      end_time: p.end_time,
      subtasks: p.subtasks,
    };
  });

  await supabase
    .from("daily_checkin_logs")
    .update({
      priorities: newPriorities,
      checkout_custom_goals_achieved: JSON.stringify(newDone),
    })
    .eq("id", log.id);

  return {
    logId: log.id,
    logDate: log.log_date,
    before,
    after: newPriorities.map((p) => ({ id: p.id, title: p.title, start_time: p.start_time, end_time: p.end_time })),
  };
}

export interface CheckinChanges {
  added?: { title: string }[];
  removed?: { title: string }[];
  renamed?: { from: string; to: string }[];
  status_changed?: { title: string; done: boolean }[];
  time_changes?: { title: string; from: string; to: string }[];
  reordered?: boolean;
  text_changes?: FieldChange[];
}

// Insere a notificação "checkin_edited" para o dono do check-in. Não notifica
// quando o editor é o próprio dono nem quando nada mudou. Tolerante à ausência da
// coluna `data` (migração não aplicada): reinsere sem o payload estruturado.
export async function insertCheckinEditedNotification(opts: {
  ownerId: string;
  editorId?: string | null;
  editorName: string;
  logId?: string | null;
  logDate: string;
  clientName?: string | null;
  changes: CheckinChanges;
}): Promise<void> {
  const { ownerId, editorId, editorName, logId, logDate, clientName } = opts;
  if (!ownerId) return;
  if (editorId && editorId === ownerId) return;

  const c = {
    added: opts.changes.added || [],
    removed: opts.changes.removed || [],
    renamed: opts.changes.renamed || [],
    status_changed: opts.changes.status_changed || [],
    time_changes: opts.changes.time_changes || [],
    reordered: !!opts.changes.reordered,
    text_changes: opts.changes.text_changes || [],
  };
  const total =
    c.added.length + c.removed.length + c.renamed.length + c.status_changed.length +
    c.time_changes.length + c.text_changes.length + (c.reordered ? 1 : 0);
  if (total === 0) return;

  const parts: string[] = [];
  if (c.added.length) parts.push(`${c.added.length} adicionada(s)`);
  if (c.removed.length) parts.push(`${c.removed.length} removida(s)`);
  if (c.renamed.length) parts.push(`${c.renamed.length} renomeada(s)`);
  c.text_changes.forEach((t) => parts.push(`${(t.field || "campo").toLowerCase()} alterado`));

  const baseRow = {
    user_id: ownerId,
    type: "checkin_edited",
    title: "Seu check-in foi atualizado",
    message: `${editorName} atualizou seu check-in de ${dateLabel(logDate)}: ${parts.join(", ")}.`,
    reference_id: logId || null,
    reference_type: "checkin_log",
  };
  const dataPayload = {
    editor_name: editorName,
    log_date: logDate,
    client_name: clientName || null,
    changes: c,
  };

  const { error } = await supabase.from("notifications").insert({ ...baseRow, data: dataPayload });
  if (error) {
    const retry = await supabase.from("notifications").insert(baseRow);
    if (retry.error) throw retry.error;
  }
}

// Atalho para notificações que só têm mudanças de campos de texto (metas/
// direcionamento/pergunta).
export async function notifyCheckinOwner(opts: {
  ownerId: string;
  editorId?: string | null;
  editorName: string;
  logId?: string | null;
  logDate: string;
  clientName?: string | null;
  changes: FieldChange[];
}): Promise<void> {
  return insertCheckinEditedNotification({ ...opts, changes: { text_changes: opts.changes } });
}
