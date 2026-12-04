import * as XLSX from 'xlsx';
import type { Database } from '@/integrations/supabase/types';

// Exportacao dos check-ins do periodo para .xlsx.
//
// Duas visoes:
//   - 'main': uma linha por check-in com as metas principais (Reunioes
//     Marcadas, Leads Validados, Atividades), metas x resultados e horarios;
//   - 'full': planilha completa, com todos os campos de check-in/check-out mais
//     abas separadas para metas personalizadas/submetas e tarefas — esses dois
//     variam por linha, entao nao cabem em colunas fixas.
//
// Colunas legadas reaproveitadas pelo produto (nao renomeadas no banco):
//   daily_orders_target / checkout_orders_achieved   -> "Leads Validados"
//   daily_revenue_target / checkout_revenue_achieved -> "Atividades"
// As colunas activities_* existem no schema mas estao mortas (zero linhas
// preenchidas em producao), por isso nao entram na planilha.
//
// Formatos no banco (validados em producao):
//   priorities (jsonb):            [{ id, type, title, start_time, end_time }]
//   custom_goals_targets (text):   [{ id, goal_name, goal_type, daily_target,
//                                     parent_goal_id, parent_std_metric }]
//   checkout_custom_goals_achieved (text) tem DUAS formas:
//     - metas:   { id, goal_name, goal_type, daily_target, achieved }
//     - tarefas: { id, title, status, done_at }

export type CheckinExportScope = 'main' | 'full';

type DailyCheckinLog = Database['public']['Tables']['daily_checkin_logs']['Row'];

// Row bruta de daily_checkin_logs (select *) + client_name resolvido.
export type CheckinLogRow = Pick<DailyCheckinLog, 'user_id' | 'log_date'> &
  Partial<DailyCheckinLog> & { client_name?: string | null };

interface ExportOptions {
  logs: CheckinLogRow[];
  scope: CheckinExportScope;
  /** Resolve o nome exibido do usuario a partir do user_id. */
  resolveUserName: (userId: string) => string;
  /** Periodo filtrado, usado no nome do arquivo (yyyy-MM-dd). */
  startDate: string;
  endDate: string;
}

const STD_METRIC_LABELS: Record<string, string> = {
  orders: 'Leads Validados',
  meetings: 'Reuniões Marcadas',
  revenue: 'Receita',
};

const TASK_STATUS_LABELS: Record<string, string> = {
  done: 'Concluída',
  not_done: 'Não concluída',
  pending: 'Pendente',
};

/** Campos TEXT/numeric que guardam numero; devolve 0 quando vazio/invalido. */
function num(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}

/** Aceita jsonb ja parseado ou string JSON; sempre devolve array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (typeof value !== 'string' || value.trim() === '') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
  } catch {
    return [];
  }
}

/** timestamptz -> HH:mm no fuso local (mesmo criterio da tela). */
function timeOf(ts: unknown): string {
  if (!ts) return '';
  const d = new Date(String(ts));
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 'yyyy-MM-dd' -> 'dd/MM/yyyy' (meio-dia evita deslocamento de fuso). */
function dateBR(value: unknown): string {
  if (!value) return '';
  const d = new Date(`${String(value)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR');
}

function dateTimeBR(ts: unknown): string {
  if (!ts) return '';
  const d = new Date(String(ts));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR');
}

function boolBR(value: unknown): string {
  if (value === true) return 'Sim';
  if (value === false) return 'Não';
  return '';
}

/** Separa os dois formatos de checkout_custom_goals_achieved. */
function splitAchieved(raw: unknown) {
  const items = parseArray(raw);
  const goals = new Map<string, Record<string, unknown>>();
  const tasks = new Map<string, Record<string, unknown>>();
  for (const item of items) {
    if (!item?.id) continue;
    // Metas trazem 'achieved'/'goal_name'; tarefas trazem 'status'/'title'.
    if ('achieved' in item || 'goal_name' in item) goals.set(String(item.id), item);
    else tasks.set(String(item.id), item);
  }
  return { goals, tasks };
}

/** Colunas comuns de identificacao das linhas. */
function identity(log: CheckinLogRow, resolveUserName: (id: string) => string) {
  return {
    'Usuário': resolveUserName(log.user_id) || '',
    'Data': dateBR(log.log_date),
    'Cliente': log.client_name || '',
  };
}

function buildMainRows(logs: CheckinLogRow[], resolveUserName: (id: string) => string) {
  return logs.map(log => ({
    ...identity(log, resolveUserName),
    'Meta Reuniões Marcadas': num(log.daily_meetings_target),
    'Reuniões Marcadas': num(log.checkout_meetings_achieved),
    'Meta Leads Validados': num(log.daily_orders_target),
    'Leads Validados': num(log.checkout_orders_achieved),
    'Meta Atividades': num(log.daily_revenue_target),
    'Atividades Realizadas': num(log.checkout_revenue_achieved),
    'Check-in': timeOf(log.checkin_at),
    'Check-out': timeOf(log.checkout_at),
  }));
}

function buildFullRows(logs: CheckinLogRow[], resolveUserName: (id: string) => string) {
  return logs.map(log => ({
    ...identity(log, resolveUserName),
    'Check-in': timeOf(log.checkin_at),
    'Check-out': timeOf(log.checkout_at),
    'Acredita atingir a meta?': boolBR(log.checkin_can_achieve),
    'Observação do check-in': log.checkin_observation || '',
    'Meta Reuniões Marcadas': num(log.daily_meetings_target),
    'Reuniões Marcadas': num(log.checkout_meetings_achieved),
    'Meta Leads Validados': num(log.daily_orders_target),
    'Leads Validados': num(log.checkout_orders_achieved),
    'Meta Atividades': num(log.daily_revenue_target),
    'Atividades Realizadas': num(log.checkout_revenue_achieved),
    'Receita esperada (texto)': log.expected_daily_revenue || '',
    'Qtd. Metas Personalizadas': parseArray(log.custom_goals_targets).length,
    'Qtd. Tarefas': parseArray(log.priorities).length,
    'Etapas do Funil (qtd)': parseArray(log.selected_funnel_stages).length,
    'Comentários do check-out': log.checkout_comments || '',
    'Explicação da diferença': log.checkout_difference_explanation || '',
    'Direcionamento do gestor': log.manager_direction || '',
    'Pergunta do gestor': log.manager_question || '',
    'Respostas ao gestor': log.manager_questions_answers || '',
    'Criado em': dateTimeBR(log.created_at),
    'Atualizado em': dateTimeBR(log.updated_at),
  }));
}

/** Uma linha por (check-in x meta personalizada/submeta). */
function buildGoalRows(logs: CheckinLogRow[], resolveUserName: (id: string) => string) {
  const rows: Record<string, unknown>[] = [];

  for (const log of logs) {
    const targets = parseArray(log.custom_goals_targets);
    const { goals: achievedById } = splitAchieved(log.checkout_custom_goals_achieved);
    const seen = new Set<string>();

    const linkLabel = (goal: Record<string, unknown>) => {
      if (goal.parent_std_metric) {
        const metric = String(goal.parent_std_metric);
        return `Submeta de ${STD_METRIC_LABELS[metric] || metric}`;
      }
      if (goal.parent_goal_id) {
        const parent = targets.find(t => String(t.id) === String(goal.parent_goal_id));
        return `Submeta de ${parent?.goal_name?.trim() || 'meta personalizada'}`;
      }
      return 'Meta personalizada';
    };

    for (const goal of targets) {
      const id = String(goal.id ?? '');
      seen.add(id);
      const achieved = achievedById.get(id);
      rows.push({
        ...identity(log, resolveUserName),
        'Meta': String(goal.goal_name ?? '').trim(),
        'Vínculo': linkLabel(goal),
        'Tipo': goal.goal_type || '',
        'Alvo': num(goal.daily_target),
        'Alcançado': achieved ? num(achieved.achieved) : '',
      });
    }

    // Metas que so aparecem no check-out (criadas/alteradas depois do check-in).
    for (const [id, achieved] of achievedById) {
      if (seen.has(id)) continue;
      rows.push({
        ...identity(log, resolveUserName),
        'Meta': String(achieved.goal_name ?? '').trim(),
        'Vínculo': 'Registrada no check-out',
        'Tipo': achieved.goal_type || '',
        'Alvo': num(achieved.daily_target),
        'Alcançado': num(achieved.achieved),
      });
    }
  }

  return rows;
}

/** Uma linha por (check-in x tarefa/prioridade). */
function buildTaskRows(logs: CheckinLogRow[], resolveUserName: (id: string) => string) {
  const rows: Record<string, unknown>[] = [];

  for (const log of logs) {
    const { tasks: statusById } = splitAchieved(log.checkout_custom_goals_achieved);
    for (const task of parseArray(log.priorities)) {
      const done = statusById.get(String(task.id ?? ''));
      rows.push({
        ...identity(log, resolveUserName),
        'Tarefa': task.title || '',
        'Tipo': task.type || '',
        'Início': task.start_time || '',
        'Fim': task.end_time || '',
        'Status': done
          ? typeof done.status === 'string'
            ? TASK_STATUS_LABELS[done.status] || done.status
            : ''
          : '',
        'Concluída em': dateTimeBR(done?.done_at),
      });
    }
  }

  return rows;
}

/** Larguras aproximadas a partir do cabecalho + conteudo, para leitura confortavel. */
function autoWidths(rows: Record<string, unknown>[]) {
  if (rows.length === 0) return undefined;
  return Object.keys(rows[0]).map(key => {
    const longest = rows.reduce((max, row) => {
      const len = String(row[key] ?? '').length;
      return len > max ? len : max;
    }, key.length);
    return { wch: Math.min(Math.max(longest + 2, 10), 45) };
  });
}

function appendSheet(workbook: XLSX.WorkBook, name: string, rows: Record<string, unknown>[]) {
  // Aba vazia ainda entra (com aviso) para o arquivo nao "sumir" com a secao.
  const sheet = rows.length
    ? XLSX.utils.json_to_sheet(rows)
    : XLSX.utils.aoa_to_sheet([['Nenhum registro no período filtrado']]);
  const widths = autoWidths(rows);
  if (widths) sheet['!cols'] = widths;
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

export function exportCheckinsToExcel({
  logs,
  scope,
  resolveUserName,
  startDate,
  endDate,
}: ExportOptions): void {
  // Mais antigo -> mais recente facilita leitura cronologica na planilha.
  const ordered = [...logs].sort((a, b) => String(a.log_date).localeCompare(String(b.log_date)));

  const workbook = XLSX.utils.book_new();

  if (scope === 'main') {
    appendSheet(workbook, 'Check-ins', buildMainRows(ordered, resolveUserName));
  } else {
    appendSheet(workbook, 'Check-ins', buildFullRows(ordered, resolveUserName));
    appendSheet(workbook, 'Metas e Submetas', buildGoalRows(ordered, resolveUserName));
    appendSheet(workbook, 'Tarefas', buildTaskRows(ordered, resolveUserName));
  }

  const suffix = scope === 'main' ? 'metas-principais' : 'completo';
  const period = startDate === endDate ? startDate : `${startDate}_a_${endDate}`;
  XLSX.writeFile(workbook, `checkins_${suffix}_${period}.xlsx`);
}
