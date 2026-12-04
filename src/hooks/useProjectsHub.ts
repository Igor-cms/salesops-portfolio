// Dados da página Projetos (menu Gestão).
//
// Três tabelas (projects, project_members, project_tasks) carregadas em
// três queries e cruzadas na tela. RLS: developer-only (migration
// 20260821120000). Ver src/lib/projectProgress.ts para progresso/saúde.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TaskNode } from '@/lib/projectProgress';

// As tabelas ainda não estão no types.ts gerado, então o client não conhece
// os nomes nem as colunas: o any aqui é a fronteira dessa lacuna, e os tipos
// voltam a valer nos retornos de cada hook abaixo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (table: string) => any };

export type ProjectStatus = 'futuro' | 'ativo' | 'pausado' | 'concluido';
export type ProjectPriority = 'alta' | 'media' | 'baixa' | 'indefinida';
export type AllocationCadence = 'diaria' | 'semanal';

export interface Project {
  id: string;
  name: string;
  description: string | null;
  owner_user_id: string | null;
  status: ProjectStatus;
  priority: ProjectPriority;
  area: string | null;
  start_date: string | null;
  due_date: string | null;
  estimated_days: number | null;
  notes: string | null;
  next_steps: string | null;
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  hours: number;
  cadence: AllocationCadence;
}

export interface ProjectTask extends TaskNode {
  project_id: string;
}

export interface TeamPerson {
  id: string;
  full_name: string | null;
  email: string;
}

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  futuro: 'Futuro',
  ativo: 'Ativo',
  pausado: 'Pausado',
  concluido: 'Concluído',
};

export const PRIORITY_LABEL: Record<ProjectPriority, string> = {
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
  indefinida: 'Sem prioridade',
};

/** Ordem de exibição quando a lista é ordenada por prioridade. Indefinida vai
 *  para o fim: não é urgência, é decisão pendente. */
export const PRIORITY_ORDER: Record<ProjectPriority, number> = {
  alta: 0,
  media: 1,
  baixa: 2,
  indefinida: 3,
};

export const AREA_OPTIONS = ['Tech', 'Comercial', 'Financeiro', 'Operações', 'Geral'];

/** Chave do "já visitou Projetos" (localStorage, por usuário). A página grava
 *  na primeira visita; a sidebar lê para decidir se mostra o selo "new".
 *  Vive aqui, e não na página, para o AppLayout importar sem ciclo. */
export const projetosVisitadoKey = (userId: string) => `salesops:projetos:visto:${userId}`;

const KEY = {
  projects: ['projects-hub', 'projects'] as const,
  members: ['projects-hub', 'members'] as const,
  tasks: ['projects-hub', 'tasks'] as const,
  people: ['projects-hub', 'people'] as const,
};

// ---------------------------------------------------------------- leitura

export function useProjects() {
  return useQuery({
    queryKey: KEY.projects,
    queryFn: async (): Promise<Project[]> => {
      const { data, error } = await db
        .from('projects')
        .select('*')
        .order('position')
        .order('created_at');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useProjectMembers() {
  return useQuery({
    queryKey: KEY.members,
    queryFn: async (): Promise<ProjectMember[]> => {
      const { data, error } = await db.from('project_members').select('*');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useProjectTasks() {
  return useQuery({
    queryKey: KEY.tasks,
    queryFn: async (): Promise<ProjectTask[]> => {
      const { data, error } = await db
        .from('project_tasks')
        .select('id, project_id, parent_id, title, done, position')
        .order('position');
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Pessoas do time para os selects de dono/envolvidos: aprovadas, ativas e
 *  sem conta de portal de cliente. */
export function useTeamPeople() {
  return useQuery({
    queryKey: KEY.people,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<TeamPerson[]> => {
      const [profilesRes, clientRolesRes] = await Promise.all([
        db
          .from('profiles')
          .select('id, full_name, email, is_active')
          .eq('is_approved', true)
          .order('full_name'),
        db.from('user_roles').select('user_id').eq('role', 'client'),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      const clientIds = new Set(
        ((clientRolesRes.data ?? []) as { user_id: string }[]).map((r) => r.user_id),
      );
      return ((profilesRes.data ?? []) as (TeamPerson & { is_active: unknown })[])
        .filter((p) => !clientIds.has(p.id))
        .filter((p) => p.is_active !== false && p.is_active !== 'false')
        .map(({ id, full_name, email }) => ({ id, full_name, email }));
    },
  });
}

// --------------------------------------------------------------- mutações

function useInvalidate(...keys: (readonly string[])[]) {
  const qc = useQueryClient();
  return () => keys.forEach((k) => qc.invalidateQueries({ queryKey: k as unknown as string[] }));
}

export interface SaveProjectInput extends Partial<Omit<Project, 'created_at' | 'updated_at'>> {
  name: string;
}

export function useSaveProject() {
  const invalidate = useInvalidate(KEY.projects);
  return useMutation({
    mutationFn: async (input: SaveProjectInput): Promise<Project> => {
      const { id, ...fields } = input;
      const patch = { ...fields, updated_at: new Date().toISOString() };
      const q = id
        ? db.from('projects').update(patch).eq('id', id)
        : db.from('projects').insert(patch);
      const { data, error } = await q.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteProject() {
  const invalidate = useInvalidate(KEY.projects, KEY.members, KEY.tasks);
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from('projects').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

/** Substitui a equipe do projeto de uma vez: delete + insert é mais simples de
 *  acertar do que diffs, e a tabela é pequena. */
export function useSaveMembers() {
  const invalidate = useInvalidate(KEY.members);
  return useMutation({
    mutationFn: async (input: {
      projectId: string;
      members: { user_id: string; hours: number; cadence: AllocationCadence }[];
    }) => {
      const { error: delError } = await db
        .from('project_members')
        .delete()
        .eq('project_id', input.projectId);
      if (delError) throw delError;
      if (input.members.length > 0) {
        const { error } = await db
          .from('project_members')
          .insert(input.members.map((m) => ({ ...m, project_id: input.projectId })));
        if (error) throw error;
      }
    },
    onSuccess: invalidate,
  });
}

export function useSaveTask() {
  const invalidate = useInvalidate(KEY.tasks);
  return useMutation({
    mutationFn: async (input: {
      id?: string;
      project_id: string;
      parent_id?: string | null;
      title?: string;
      done?: boolean;
      position?: number;
    }) => {
      const { id, ...fields } = input;
      const q = id
        ? db.from('project_tasks').update(fields).eq('id', id)
        : db.from('project_tasks').insert(fields);
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteTask() {
  const invalidate = useInvalidate(KEY.tasks);
  return useMutation({
    mutationFn: async (id: string) => {
      // Filhos caem por ON DELETE CASCADE.
      const { error } = await db.from('project_tasks').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

/** Regrava as positions dos projetos após o drag na ordem manual. */
export function useReorderProjects() {
  const invalidate = useInvalidate(KEY.projects);
  return useMutation({
    mutationFn: async (ordered: { id: string; position: number }[]) => {
      for (const { id, position } of ordered) {
        const { error } = await db.from('projects').update({ position }).eq('id', id);
        if (error) throw error;
      }
    },
    onSuccess: invalidate,
  });
}

/** Regrava as positions de um grupo de irmãos após o drag. */
export function useReorderTasks() {
  const invalidate = useInvalidate(KEY.tasks);
  return useMutation({
    mutationFn: async (ordered: { id: string; position: number }[]) => {
      for (const { id, position } of ordered) {
        const { error } = await db.from('project_tasks').update({ position }).eq('id', id);
        if (error) throw error;
      }
    },
    onSuccess: invalidate,
  });
}
