// Submetas penduradas na meta padrão "Atividades".
//
// Quem tem submetas de Atividades cadastradas (Fups de initial outreach,
// Atividades: lead replied, e afins) não deve digitar o total: ele é a soma das
// partes. Antes, o total era um campo à parte, e o número saía diferente do que
// a Reunião Diária calculava para o mesmo dia.
//
// A hierarquia é lida da configuração VIVA (daily_checkin_goals), e não do
// snapshot do log. O snapshot não é confiável para isso: "Recalcular" e a edição
// do gestor regravam custom_goals_targets sem copiar parent_std_metric, então na
// prática nenhum log tem o campo. A Reunião Diária já lê da config viva pelo
// mesmo motivo (ver useDailyMeeting.ts).
//
// Escopo: só "Atividades". "Leads Validados" tem a mesma estrutura e ficou de
// fora por decisão; por isso a meta-mãe é parâmetro, e não constante.

/** Valor de parent_std_metric que corresponde à meta padrão "Atividades". */
export const STD_ATIVIDADES = 'revenue';

interface GoalConfig {
  id: string;
  parent_std_metric?: string | null;
}

interface GoalTarget {
  id: string;
  daily_target?: number | string | null;
}

/** Ids das submetas de uma meta padrão, a partir da configuração viva. */
export function subGoalIds(goals: GoalConfig[], std: string = STD_ATIVIDADES): string[] {
  return goals.filter((g) => g.parent_std_metric === std).map((g) => g.id);
}

/**
 * Soma do REALIZADO das submetas.
 *
 * O mapa vem dos inputs da tela, então os valores são string e podem estar
 * vazios enquanto a pessoa digita.
 */
export function sumAchieved(ids: string[], achieved: Record<string, string>): number {
  return ids.reduce((total, id) => total + (parseFloat(achieved[id] || '0') || 0), 0);
}

/**
 * Soma das METAS das submetas, sobre o snapshot do dia.
 *
 * Usa o snapshot (e não a config viva) de propósito: a meta do dia é o que foi
 * combinado naquele dia, mesmo que o gestor tenha mudado depois.
 */
export function sumTargets(ids: string[], targets: GoalTarget[]): number {
  return targets
    .filter((t) => ids.includes(t.id))
    .reduce((total, t) => total + (Number(t.daily_target) || 0), 0);
}

/**
 * Meta a exibir para uma meta padrão: a soma das submetas quando existem, e o
 * valor configurado quando não existem.
 */
export function resolveStdTarget(
  ids: string[],
  targets: GoalTarget[],
  configurada: number | string | null | undefined,
): number {
  if (ids.length > 0) return sumTargets(ids, targets);
  return Number(configurada) || 0;
}
