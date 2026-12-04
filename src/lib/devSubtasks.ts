// Subtarefas do dia de uma tarefa de developer.
//
// A tarefa do developer (developer_checkin_tasks) é um TEMA contínuo e amplo —
// "melhoria da automação de prospecção". Ela não fecha em um dia, então marcar
// "feita/não feita" diz pouco. A subtarefa é o RECORTE DO DIA: o que exatamente
// se pretende entregar hoje dentro daquele tema ("conferir as URLs", "ajustar a
// lógica dos nodes"). É o equivalente, para o dev, da meta numérica do SDR.
//
// Por isso a subtarefa NÃO vive no modelo reutilizável (developer_checkin_tasks),
// e sim no log do dia, dentro do próprio item de tarefa:
//   daily_checkin_logs.priorities[]                  → planejadas no check-in
//   daily_checkin_logs.checkout_custom_goals_achieved[] → concluídas no check-out
// ambas no campo `subtasks`. As duas colunas são TEXT/JSONB lidas via
// parseJsonField, e os triggers de dev task (stamp_dev_task_done_at,
// notify_on_dev_task_completed) usam jsonb_set por chave, preservando `subtasks`
// intacto — nenhuma migration é necessária.

export interface DevSubtask {
  id: string;
  title: string;
  done: boolean;
  /** Veio pendente do dia anterior (badge "de ontem"). */
  carried_over?: boolean;
  /** Adicionada no check-out, fora do que foi planejado no check-in. */
  is_extra?: boolean;
}

/**
 * Estado da tarefa no check-out.
 *
 * `in_progress` existe porque o tema quase nunca fecha em um dia: entregar duas
 * das três subtarefas não é "feita" (verde) nem "não feita" (vermelho) — é
 * andamento (laranja). Quem escolhe `in_progress` deve dizer até quando pretende
 * fechar (`forecast_date`), senão o laranja viraria um limbo permanente.
 *
 * Compatibilidade: logs antigos só têm 'done' | 'not_done'. Todo leitor deve
 * tratar qualquer valor diferente de 'done'/'in_progress' como 'not_done', e
 * contar "não concluídas" como `status !== 'done'` — foi assim que os contadores
 * existentes (cor do card na reunião diária, PerformanceDashboard) continuaram
 * corretos sem precisar de migração de dados.
 */
export type DevTaskStatus = 'done' | 'in_progress' | 'not_done';

/**
 * `checkout_custom_goals_achieved` do dev carrega DOIS tipos de item: tarefas do
 * dia e métricas customizadas (ver DeveloperGoalsSection). O discriminador é a
 * chave `status`, que só a tarefa tem — mesmo critério que
 * PerformanceDashboard.isDeveloperLog já usava para identificar log de dev.
 *
 * Todo leitor do array PRECISA filtrar com isto: sem o filtro, uma métrica vira
 * uma "tarefa não feita" fantasma nos contadores e na reunião diária.
 */
export function isDevTaskEntry(item: unknown): boolean {
  return !!item && typeof item === 'object' && 'status' in (item as Record<string, unknown>);
}

export function isDevMetricEntry(item: unknown): boolean {
  return (
    !!item &&
    typeof item === 'object' &&
    !('status' in (item as Record<string, unknown>)) &&
    'achieved' in (item as Record<string, unknown>)
  );
}

export function parseTaskStatus(raw: unknown): DevTaskStatus {
  if (raw === 'done') return 'done';
  if (raw === 'in_progress') return 'in_progress';
  return 'not_done';
}

/** Item de tarefa de dev como gravado no log do dia (priorities / checkout). */
export interface DevTaskWithSubtasks {
  id: string;
  title: string;
  status?: DevTaskStatus;
  /** Previsão de conclusão (ISO yyyy-mm-dd), obrigatória quando in_progress. */
  forecast_date?: string | null;
  /** Previsões anteriores, da mais antiga para a mais recente. Ver applyForecastChange. */
  forecast_history?: string[];
  subtasks?: DevSubtask[];
  [key: string]: unknown;
}

/**
 * Estado sugerido a partir do recorte do dia: tudo feito → feita; parte feita →
 * em andamento; nada feito → não feita. Sem subtarefas não há o que inferir, e
 * mantemos o que o usuário já escolheu.
 */
export function deriveTaskStatus(
  subtasks: DevSubtask[] | null | undefined,
  current: DevTaskStatus,
): DevTaskStatus {
  const list = subtasks ?? [];
  if (list.length === 0) return current;
  const done = list.filter((s) => s.done).length;
  if (done === list.length) return 'done';
  if (done === 0) return current === 'in_progress' ? 'in_progress' : 'not_done';
  return 'in_progress';
}

export const TASK_STATUS_LABEL: Record<DevTaskStatus, string> = {
  done: 'Feita',
  in_progress: 'Em andamento',
  not_done: 'Não feita',
};

/** Data ISO → 'dd/MM' para os selos compactos. */
export function shortForecast(iso?: string | null): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  return m ? `${m[3]}/${m[2]}` : String(iso);
}

export function parseForecastHistory(raw: unknown): string[] {
  let arr: unknown = raw;
  if (typeof arr === 'string') {
    try {
      arr = JSON.parse(arr);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr.filter((d): d is string => typeof d === 'string' && d.length > 0);
}

/**
 * Aplica uma nova previsão preservando o rastro das anteriores.
 *
 * A primeira previsão é apenas a previsão — não sinaliza nada. A partir da
 * segunda, a data anterior é empilhada em `forecast_history`, para a UI poder
 * dizer "editada, antes era X". Sem esse rastro, empurrar o prazo dia após dia
 * fica invisível: cada check-out mostraria só a data mais recente, como se
 * sempre tivesse sido aquela.
 *
 * Três regras que existem por causa do comportamento real do `<input type=date>`
 * e do que conta como "edição" para quem preenche:
 *
 *  1. Valor VAZIO é ignorado. Digitar uma data emite valores incompletos (o
 *     input reporta '' até o ano fechar); tratar isso como "limpou" apagava a
 *     data anterior e, pior, fazia a data seguinte entrar como se fosse a
 *     primeira — o rastro se perdia justamente quando havia edição de verdade.
 *     A previsão só é zerada ao marcar a tarefa como feita (ver clearForecast).
 *
 *  2. Mesma data não é edição. Reabrir o seletor e reconfirmar o mesmo dia não
 *     pode acusar alteração.
 *
 *  3. Voltar para a data imediatamente anterior é DESFAZER, não uma nova
 *     edição: removemos o último item do histórico em vez de empilhar mais um.
 *     Sem isso, corrigir um clique errado deixava a tarefa marcada para sempre
 *     como "editada".
 */
export function applyForecastChange(
  current: string | null | undefined,
  history: string[] | null | undefined,
  next: string | null,
): { forecast_date: string | null; forecast_history: string[] } {
  const prevHistory = history ?? [];
  const prev = current ?? null;
  if (!next) return { forecast_date: prev, forecast_history: prevHistory };
  if (next === prev) return { forecast_date: prev, forecast_history: prevHistory };
  if (!prev) return { forecast_date: next, forecast_history: prevHistory };
  if (next === previousForecast(prevHistory)) {
    return { forecast_date: next, forecast_history: prevHistory.slice(0, -1) };
  }
  return { forecast_date: next, forecast_history: [...prevHistory, prev] };
}

/**
 * Zera a previsão e o rastro. Só deve ser chamado quando a tarefa é concluída:
 * o prazo deixa de existir junto com o tema, e guardar o histórico de uma
 * tarefa fechada só polui a tela do dia seguinte.
 */
export function clearForecast(): { forecast_date: null; forecast_history: string[] } {
  return { forecast_date: null, forecast_history: [] };
}

/** Previsão imediatamente anterior à atual, ou null se nunca foi editada. */
export function previousForecast(history?: string[] | null): string | null {
  const list = history ?? [];
  return list.length > 0 ? list[list.length - 1] : null;
}

const newId = (): string => {
  try {
    return crypto.randomUUID();
  } catch {
    return `st-${Math.random().toString(36).slice(2)}-${performance.now().toString(36)}`;
  }
};

/** Lê o campo `subtasks` de um item de tarefa, tolerando null/string/lixo. */
export function parseSubtasks(raw: unknown): DevSubtask[] {
  let arr: unknown = raw;
  if (typeof arr === 'string') {
    try {
      arr = JSON.parse(arr);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .map((s) => ({
      id: String(s.id ?? newId()),
      title: String(s.title ?? '').trim(),
      done: s.done === true || s.done === 'true' || s.status === 'done',
      carried_over: s.carried_over === true || undefined,
      is_extra: s.is_extra === true || undefined,
    }))
    .filter((s) => s.title.length > 0);
}

export function makeSubtask(title: string, extra?: Partial<DevSubtask>): DevSubtask {
  return { id: newId(), title: title.trim(), done: false, ...extra };
}

export interface SubtaskProgress {
  done: number;
  total: number;
  /** Só é `true` quando existe ao menos uma subtarefa e todas estão feitas. */
  allDone: boolean;
  /** Rótulo curto para badges: "2/5". Vazio quando não há subtarefas. */
  label: string;
}

export function subtaskProgress(subtasks?: DevSubtask[] | null): SubtaskProgress {
  const list = subtasks ?? [];
  const done = list.filter((s) => s.done).length;
  return {
    done,
    total: list.length,
    allDone: list.length > 0 && done === list.length,
    label: list.length > 0 ? `${done}/${list.length}` : '',
  };
}

/**
 * Indexa as subtarefas de um array de tarefas do log por id da tarefa.
 * Usado para PRESERVAR as subtarefas em todo caminho que reescreve
 * `priorities` / `checkout_custom_goals_achieved` a partir de outra fonte
 * (sync do modelo, edição do gestor) — sem isso, salvar apagaria o recorte
 * do dia que o dev escreveu.
 */
export function indexSubtasksByTask(...arrays: unknown[]): Map<string, DevSubtask[]> {
  const map = new Map<string, DevSubtask[]>();
  for (const raw of arrays) {
    const arr = Array.isArray(raw) ? raw : [];
    for (const item of arr) {
      const id = (item as { id?: unknown })?.id;
      if (!id) continue;
      const subs = parseSubtasks((item as { subtasks?: unknown }).subtasks);
      if (subs.length === 0) continue;
      // O check-out é passado depois do check-in e vence: carrega o `done`.
      map.set(String(id), subs);
    }
  }
  return map;
}

/**
 * Subtarefas que ficaram pendentes no dia anterior, por id da tarefa.
 * Viram sugestão pré-preenchida no check-in de hoje (marcadas `carried_over`),
 * para o dev não ter que redigitar o que sobrou de ontem.
 */
export function pendingSubtasksFromPreviousDay(
  checkoutArray: unknown,
  prioritiesArray: unknown,
): Map<string, DevSubtask[]> {
  const source = indexSubtasksByTask(prioritiesArray, checkoutArray);
  const pending = new Map<string, DevSubtask[]>();
  for (const [taskId, subs] of source) {
    const undone = subs
      .filter((s) => !s.done)
      .map((s) => ({ ...s, done: false, carried_over: true }));
    if (undone.length > 0) pending.set(taskId, undone);
  }
  return pending;
}
