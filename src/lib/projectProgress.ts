// Progresso e saúde de um projeto: o motor da parte "gamificada" da página
// Projetos.
//
// A gamificação aqui é deliberadamente leve: nada de pontos, moedas ou
// punição, porque em ferramenta de trabalho isso vira ansiedade. O que motiva é
// FEEDBACK IMEDIATO: o anel de progresso enche a cada checkbox, o semáforo
// diz se o ritmo está bom, e concluir celebra. O mesmo vocabulário de cores
// que o time já lê nas metas comerciais (verde/âmbar/vermelho).
//
// Puro de propósito (sem React, sem supabase): dá para testar com um runner
// simples e reusar em qualquer tela.

export interface TaskNode {
  id: string;
  parent_id: string | null;
  done: boolean;
  position: number;
  title: string;
}

/** % concluído: toda tarefa pesa igual, em qualquer nível. Simples de todo
 *  mundo prever. Pesos por profundidade parecem espertos e ninguém entende
 *  por que o número mudou. Sem tarefas = 0 (projeto ainda não destrinchado). */
export function projectProgress(tasks: Pick<TaskNode, 'done'>[]): number {
  if (tasks.length === 0) return 0;
  const done = tasks.filter((t) => t.done).length;
  return Math.round((done / tasks.length) * 100);
}

export type ProjectHealth = 'verde' | 'ambar' | 'vermelho' | 'neutro';

/**
 * Saúde = progresso comparado ao tempo decorrido (pacing, como o "esperado
 * até hoje" das metas):
 *
 *   ritmo = progresso ÷ % do prazo decorrido
 *   verde ≥ 0.9 · âmbar ≥ 0.6 · vermelho abaixo
 *
 * neutro quando não há régua: sem datas, projeto futuro/pausado, ou ainda
 * antes do início. Concluído é sempre verde. Prazo estourado sem conclusão é
 * vermelho direto, porque não existe ritmo bom depois do fim.
 */
export function projectHealth(args: {
  progress: number;
  status: string;
  startDate: string | null;
  dueDate: string | null;
  today: string; // yyyy-MM-dd
}): ProjectHealth {
  const { progress, status, startDate, dueDate, today } = args;
  if (status === 'concluido') return 'verde';
  if (status !== 'ativo') return 'neutro';
  if (!startDate || !dueDate || dueDate <= startDate) return 'neutro';
  if (today < startDate) return 'neutro';
  if (today > dueDate) return progress >= 100 ? 'verde' : 'vermelho';

  const dias = (a: string, b: string) =>
    Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000);
  const decorrido = dias(startDate, today) / dias(startDate, dueDate);
  const esperado = decorrido * 100;
  if (esperado <= 0) return 'neutro';

  const ritmo = progress / esperado;
  if (ritmo >= 0.9) return 'verde';
  if (ritmo >= 0.6) return 'ambar';
  return 'vermelho';
}

/** Monta a árvore (até qualquer profundidade) a partir da lista chata do
 *  banco, ordenando irmãos por position. */
export interface TaskTreeNode extends TaskNode {
  children: TaskTreeNode[];
}

export function buildTaskTree(tasks: TaskNode[]): TaskTreeNode[] {
  const nodes = new Map<string, TaskTreeNode>();
  for (const t of tasks) nodes.set(t.id, { ...t, children: [] });
  const roots: TaskTreeNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parent_id ? nodes.get(n.parent_id) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n); // pai apagado ou raiz; nunca some da tela
  }
  const sort = (list: TaskTreeNode[]) => {
    list.sort((a, b) => a.position - b.position);
    list.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

/** Profundidade de um nó (0 = raiz). A UI usa para travar em 3 níveis. */
export function taskDepth(tasks: TaskNode[], id: string): number {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  let depth = 0;
  let cur = byId.get(id);
  while (cur?.parent_id && depth < 10) {
    cur = byId.get(cur.parent_id);
    depth++;
  }
  return depth;
}
