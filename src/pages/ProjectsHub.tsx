// Projetos (menu Gestão): o radar de iniciativas internas.
//
// Por que existe: melhorias importantes que ainda não começaram somem de
// vista até virarem urgência. Aqui cada uma é um projeto com dono, prazo,
// equipe alocada e progresso, inclusive as futuras.
//
// Acesso: developer-only por decisão de produto (o time de tech estreia e
// calibra o fluxo). O RLS das tabelas espelha a mesma regra.
import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import AppLayout from '@/components/layout/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useUrlTab } from '@/hooks/useUrlState';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ArrowUpDown, CalendarDays, FolderKanban, GripVertical, Loader2, Plus, Trophy, Users,
} from 'lucide-react';
import { ProgressRing } from '@/components/projects/ProgressRing';
import { ProjectFormDialog } from '@/components/projects/ProjectFormDialog';
import { ProjectDetailDialog } from '@/components/projects/ProjectDetailDialog';
import { ProjectsOnboarding } from '@/components/projects/ProjectsOnboarding';
import { projectHealth, projectProgress } from '@/lib/projectProgress';
import {
  PRIORITY_LABEL, PRIORITY_ORDER, STATUS_LABEL, projetosVisitadoKey, useProjectMembers, useProjects, useReorderProjects,
  useProjectTasks, useTeamPeople, type Project, type ProjectStatus,
} from '@/hooks/useProjectsHub';

const dataCurta = (iso: string | null) =>
  iso ? iso.split('-').reverse().slice(0, 2).join('/') : null;

export default function ProjectsHub() {
  const { user, effectiveIsDeveloper, isLoading } = useAuth();
  const [statusTab, setStatusTab] = useUrlTab('ativo');

  const projects = useProjects();
  const tasks = useProjectTasks();
  const members = useProjectMembers();
  const people = useTeamPeople();

  const reordenar = useReorderProjects();
  const [ordem, setOrdem] = useState<'prioridade' | 'manual'>('prioridade');
  const [formAberto, setFormAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Project | null>(null);
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [onboarding, setOnboarding] = useState(false);

  // Primeira visita: grava o "visto" (apaga o selo new da sidebar na próxima
  // navegação) e abre o onboarding uma única vez.
  useEffect(() => {
    if (!user?.id) return;
    const key = projetosVisitadoKey(user.id);
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, new Date().toISOString());
      setOnboarding(true);
    }
  }, [user?.id]);

  const hoje = new Date().toISOString().slice(0, 10);
  const lista = useMemo(() => projects.data ?? [], [projects.data]);
  const allTasks = useMemo(() => tasks.data ?? [], [tasks.data]);
  const allMembers = useMemo(() => members.data ?? [], [members.data]);

  const enriquecidos = useMemo(
    () =>
      lista.map((p) => {
        const pt = allTasks.filter((t) => t.project_id === p.id);
        const progress = projectProgress(pt);
        return {
          project: p,
          progress,
          taskCount: pt.length,
          doneCount: pt.filter((t) => t.done).length,
          memberCount: allMembers.filter((m) => m.project_id === p.id).length,
          health: projectHealth({
            progress, status: p.status,
            startDate: p.start_date, dueDate: p.due_date, today: hoje,
          }),
        };
      }),
    [lista, allTasks, allMembers, hoje],
  );

  // Dois modos de ordenação. "Prioridade" é o padrão e responde à pergunta
  // "o que atacar primeiro"; "Manual" deixa arrastar os cards, para quando a
  // ordem certa não cabe em três níveis de prioridade.
  const porStatus = (s: ProjectStatus) => {
    const doStatus = enriquecidos.filter((e) => e.project.status === s);
    if (ordem === 'manual') {
      return [...doStatus].sort((a, b) => a.project.position - b.project.position);
    }
    return [...doStatus].sort((a, b) => {
      const pr = PRIORITY_ORDER[a.project.priority] - PRIORITY_ORDER[b.project.priority];
      if (pr !== 0) return pr;
      const da = a.project.due_date ?? '9999-12-31';
      const db = b.project.due_date ?? '9999-12-31';
      return da === db ? a.project.position - b.project.position : da < db ? -1 : 1;
    });
  };

  // ---- placar (a parte gamificada do topo) --------------------------------
  const ativos = porStatus('ativo');
  const noRitmo = ativos.filter((e) => e.health === 'verde').length;
  const tarefasFeitas = allTasks.filter((t) => t.done).length;
  const concluidos = enriquecidos.filter((e) => e.project.status === 'concluido').length;

  const visiveis = porStatus(statusTab as ProjectStatus);
  const detalhe = lista.find((p) => p.id === detalheId) ?? null;
  const carregando = projects.isLoading || tasks.isLoading || members.isLoading;

  // Arrastar só vale no modo manual; no modo prioridade a ordem é derivada e
  // um drag daria a impressão de ter funcionado antes de sumir no refresh.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const aoArrastar = (event: DragEndEvent) => {
    if (ordem !== 'manual') return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const de = visiveis.findIndex((v) => v.project.id === active.id);
    const para = visiveis.findIndex((v) => v.project.id === over.id);
    if (de < 0 || para < 0) return;
    const nova = arrayMove(visiveis, de, para);
    reordenar.mutate(nova.map((v, i) => ({ id: v.project.id, position: i })));
  };

  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  if (!effectiveIsDeveloper) return <Navigate to="/" replace />;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Cabeçalho + a definição pedida, curta e discreta */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
              <FolderKanban className="h-6 w-6 text-primary" />
              Projetos
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Projeto é um <strong className="font-medium text-foreground/80">esforço com tempo
              determinado para alcançar um objetivo</strong>: uma entrega maior, com responsável,
              envolvidos, prazo e acompanhamento. Atividade é a tarefa menor dentro dele. Ação
              pontual da rotina não precisa virar projeto.
            </p>
          </div>
          <Button onClick={() => { setEmEdicao(null); setFormAberto(true); }}>
            <Plus className="mr-1 h-4 w-4" /> Novo projeto
          </Button>
        </div>

        {/* Placar: progresso visível de relance é o que faz voltar aqui */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Placar titulo="Ativos" valor={String(ativos.length)} />
          <Placar
            titulo="No ritmo"
            valor={ativos.length > 0 ? `${noRitmo}/${ativos.length}` : '—'}
            destaque={ativos.length > 0 && noRitmo === ativos.length}
          />
          <Placar titulo="Atividades concluídas" valor={String(tarefasFeitas)} />
          <Placar titulo="Projetos entregues" valor={String(concluidos)} icone={concluidos > 0} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={statusTab} onValueChange={setStatusTab}>
            <TabsList>
              {(Object.keys(STATUS_LABEL) as ProjectStatus[]).map((s) => {
                const n = enriquecidos.filter((e) => e.project.status === s).length;
                return (
                  <TabsTrigger key={s} value={s} className="gap-1.5">
                    {STATUS_LABEL[s]}
                    {n > 0 && (
                      <span className="rounded-full bg-muted px-1.5 text-[10px] tabular-nums text-muted-foreground">
                        {n}
                      </span>
                    )}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>

          <Select value={ordem} onValueChange={(v) => setOrdem(v as typeof ordem)}>
            <SelectTrigger className="h-9 w-52 text-sm">
              <ArrowUpDown className="mr-1 h-3.5 w-3.5 shrink-0" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="prioridade">Ordenar por prioridade</SelectItem>
              <SelectItem value="manual">Ordem manual (arrastar)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {carregando ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-40 w-full" />)}
          </div>
        ) : visiveis.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <FolderKanban className="mx-auto mb-3 h-10 w-10 opacity-40" />
              <p className="text-sm">
                {statusTab === 'futuro'
                  ? 'Nenhum projeto no radar. Aquela melhoria que vive sendo adiada? É exatamente ela que entra aqui.'
                  : `Nenhum projeto ${STATUS_LABEL[statusTab as ProjectStatus]?.toLowerCase() ?? ''} no momento.`}
              </p>
            </CardContent>
          </Card>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={aoArrastar}
          >
            <SortableContext
              items={visiveis.map((v) => v.project.id)}
              strategy={rectSortingStrategy}
            >
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {visiveis.map((v) => (
                  <ProjectCard
                    key={v.project.id}
                    dados={v}
                    arrastavel={ordem === 'manual'}
                    donoNome={ownerNome(people.data ?? [], v.project.owner_user_id)}
                    onAbrir={() => setDetalheId(v.project.id)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      <ProjectFormDialog
        open={formAberto}
        onOpenChange={setFormAberto}
        project={emEdicao}
        people={people.data ?? []}
      />

      <ProjectDetailDialog
        project={detalhe}
        onOpenChange={(open) => !open && setDetalheId(null)}
        onEdit={(p) => { setEmEdicao(p); setFormAberto(true); }}
        tasks={allTasks}
        members={allMembers}
        people={people.data ?? []}
      />

      <ProjectsOnboarding open={onboarding} onClose={() => setOnboarding(false)} />
    </AppLayout>
  );
}

function ownerNome(people: { id: string; full_name: string | null; email: string }[], id: string | null) {
  if (!id) return 'Sem responsável';
  const p = people.find((x) => x.id === id);
  return p ? p.full_name || p.email : 'Pessoa removida';
}

/** Card de projeto. Sortable sempre montado (hooks não podem ser condicionais);
 *  o que muda no modo prioridade é que a alça de arrastar some. */
function ProjectCard({
  dados, arrastavel, donoNome, onAbrir,
}: {
  dados: {
    project: Project; progress: number; health: ReturnType<typeof projectHealth>;
    taskCount: number; doneCount: number; memberCount: number;
  };
  arrastavel: boolean;
  donoNome: string;
  onAbrir: () => void;
}) {
  const { project, progress, health, taskCount, doneCount, memberCount } = dados;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: project.id,
    disabled: !arrastavel,
  });

  const semDono = !project.owner_user_id;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? 'opacity-60' : undefined}
    >
      <Card className="cursor-pointer transition-colors hover:border-primary/40" onClick={onAbrir}>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                {arrastavel && (
                  <button
                    type="button"
                    className="cursor-grab text-muted-foreground/50 hover:text-muted-foreground"
                    title="Arrastar para reordenar"
                    onClick={(e) => e.stopPropagation()}
                    {...attributes}
                    {...listeners}
                  >
                    <GripVertical className="h-4 w-4" />
                  </button>
                )}
                <p className="font-medium leading-snug">{project.name}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant={
                    project.priority === 'alta'
                      ? 'destructive'
                      : project.priority === 'indefinida'
                        ? 'outline'
                        : 'secondary'
                  }
                  className="text-[10px]"
                >
                  {PRIORITY_LABEL[project.priority]}
                </Badge>
                {project.area && <Badge variant="outline" className="text-[10px]">{project.area}</Badge>}
              </div>
            </div>
            <ProgressRing progress={progress} health={health} />
          </div>

          {project.description && (
            <p className="line-clamp-2 text-xs text-muted-foreground">{project.description}</p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {/* Projeto ativo sem dono é risco real: ninguém responde por ele.
                No radar (futuro) é normal, então só destaca quando ativo. */}
            <span className={semDono && project.status === 'ativo' ? 'text-amber-600 dark:text-amber-400' : undefined}>
              {donoNome}
            </span>
            {dataCurta(project.due_date) && (
              <span className="flex items-center gap-1">
                <CalendarDays className="h-3 w-3" /> até {dataCurta(project.due_date)}
              </span>
            )}
            {memberCount > 0 && (
              <span className="flex items-center gap-1">
                <Users className="h-3 w-3" /> {memberCount}
              </span>
            )}
            {taskCount > 0 && <span>{doneCount}/{taskCount} atividades</span>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Placar({ titulo, valor, destaque, icone }: {
  titulo: string; valor: string; destaque?: boolean; icone?: boolean;
}) {
  return (
    <Card className={destaque ? 'border-emerald-500/40' : undefined}>
      <CardContent className="p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{titulo}</p>
        <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold text-foreground">
          {valor}
          {icone && <Trophy className="h-4 w-4 text-amber-500" />}
        </p>
      </CardContent>
    </Card>
  );
}
