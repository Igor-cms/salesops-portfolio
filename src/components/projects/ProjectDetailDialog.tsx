// Detalhe do projeto: onde o acompanhamento acontece no dia a dia.
// Três abas: Atividades (a árvore com checklist), Equipe & alocação,
// Andamento (objetivo, próximos passos, observações).
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  CalendarDays, Clock, HelpCircle, ListChecks, Loader2, Pencil, Plus,
  Save, Trash2, Users,
} from 'lucide-react';
import { ProgressRing } from './ProgressRing';
import { TaskTree } from './TaskTree';
import { projectHealth, projectProgress, type ProjectHealth } from '@/lib/projectProgress';
import {
  PRIORITY_LABEL, STATUS_LABEL, useDeleteProject, useSaveMembers,
  type AllocationCadence, type Project, type ProjectMember, type ProjectTask,
  type TeamPerson,
} from '@/hooks/useProjectsHub';

const SAUDE_LABEL: Record<ProjectHealth, string> = {
  verde: 'No ritmo',
  ambar: 'Atenção ao ritmo',
  vermelho: 'Abaixo do ritmo',
  neutro: 'Sem régua de ritmo',
};

const SAUDE_BADGE: Record<ProjectHealth, string> = {
  verde: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  ambar: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  vermelho: 'bg-red-500/15 text-red-600 dark:text-red-400',
  neutro: 'bg-muted text-muted-foreground',
};

const dataCurta = (iso: string | null) =>
  iso ? format(new Date(`${iso}T12:00:00`), 'dd/MM/yyyy') : '—';

interface Props {
  project: Project | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (p: Project) => void;
  tasks: ProjectTask[];
  members: ProjectMember[];
  people: TeamPerson[];
}

export function ProjectDetailDialog({ project, onOpenChange, onEdit, tasks, members, people }: Props) {
  const deleteProject = useDeleteProject();
  const saveMembers = useSaveMembers();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const projTasks = useMemo(
    () => tasks.filter((t) => t.project_id === project?.id),
    [tasks, project?.id],
  );
  const progress = projectProgress(projTasks);
  const health = project
    ? projectHealth({
        progress,
        status: project.status,
        startDate: project.start_date,
        dueDate: project.due_date,
        today: new Date().toISOString().slice(0, 10),
      })
    : 'neutro';

  // ---- equipe & alocação (edição local, salva de uma vez) -----------------
  type Row = { user_id: string; hours: string; cadence: AllocationCadence };
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    if (!project) return;
    setRows(
      members
        .filter((m) => m.project_id === project.id)
        .map((m) => ({ user_id: m.user_id, hours: String(m.hours), cadence: m.cadence })),
    );
  }, [project, members]);

  const nome = (id: string | null) => {
    const p = people.find((x) => x.id === id);
    return p ? p.full_name || p.email : '—';
  };
  const disponiveis = people.filter((p) => !rows.some((r) => r.user_id === p.id));

  // Carga total normalizada para h/semana (diária ×5). É o número que diz se o
  // projeto está sub ou super-alocado.
  const horasSemana = rows.reduce(
    (acc, r) => acc + (Number(r.hours.replace(',', '.')) || 0) * (r.cadence === 'diaria' ? 5 : 1),
    0,
  );

  const salvarEquipe = async () => {
    if (!project) return;
    try {
      await saveMembers.mutateAsync({
        projectId: project.id,
        members: rows.map((r) => ({
          user_id: r.user_id,
          hours: Number(r.hours.replace(',', '.')) || 0,
          cadence: r.cadence,
        })),
      });
      toast.success('Equipe e alocação salvas.');
    } catch (e) {
      toast.error('Não foi possível salvar a equipe.', { description: (e as Error).message });
    }
  };

  const apagar = async () => {
    if (!project) return;
    try {
      await deleteProject.mutateAsync(project.id);
      toast.success('Projeto removido.');
      setConfirmDelete(false);
      onOpenChange(false);
    } catch (e) {
      toast.error('Não foi possível remover.', { description: (e as Error).message });
    }
  };

  if (!project) return null;

  return (
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[88vh] flex-col overflow-hidden p-0 sm:max-w-2xl">
          <DialogHeader className="space-y-3 px-6 pt-6">
            <div className="flex items-start justify-between gap-4 pr-6">
              <div className="min-w-0 space-y-1">
                <DialogTitle className="leading-snug">{project.name}</DialogTitle>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">{STATUS_LABEL[project.status]}</Badge>
                  <Badge variant="secondary">Prioridade {PRIORITY_LABEL[project.priority]}</Badge>
                  {project.area && <Badge variant="secondary">{project.area}</Badge>}
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SAUDE_BADGE[health]}`}>
                    {SAUDE_LABEL[health]}
                  </span>
                </div>
              </div>
              <ProgressRing progress={progress} health={health} size={52} />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Responsável: <strong className="text-foreground">{nome(project.owner_user_id)}</strong></span>
              <span className="flex items-center gap-1">
                <CalendarDays className="h-3 w-3" />
                {dataCurta(project.start_date)} → {dataCurta(project.due_date)}
              </span>
              {project.estimated_days != null && <span>{project.estimated_days} dias úteis estimados</span>}
              <span>Atualizado {format(new Date(project.updated_at), "dd/MM 'às' HH:mm", { locale: ptBR })}</span>
            </div>
          </DialogHeader>

          <Tabs defaultValue="atividades" className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-6 mt-3 w-fit">
              <TabsTrigger value="atividades" className="gap-1.5">
                <ListChecks className="h-4 w-4" /> Atividades
              </TabsTrigger>
              <TabsTrigger value="equipe" className="gap-1.5">
                <Users className="h-4 w-4" /> Equipe
              </TabsTrigger>
              <TabsTrigger value="andamento" className="gap-1.5">
                <Clock className="h-4 w-4" /> Andamento
              </TabsTrigger>
            </TabsList>

            <TabsContent value="atividades" className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <TaskTree projectId={project.id} tasks={projTasks} />
            </TabsContent>

            <TabsContent value="equipe" className="mt-0 min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Quanto tempo cada pessoa dedica a este projeto.
                <Tooltip>
                  <TooltipTrigger asChild>
                    <HelpCircle className="h-3.5 w-3.5" />
                  </TooltipTrigger>
                  <TooltipContent className="max-w-64 text-xs">
                    Alocação realista vale mais que otimista: 2h/semana cumpridas
                    movem mais um projeto do que 2h/dia prometidas.
                  </TooltipContent>
                </Tooltip>
              </p>
              {rows.length === 0 && (
                <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                  Ninguém alocado ainda.
                </p>
              )}
              {rows.map((r, i) => (
                <div key={r.user_id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{nome(r.user_id)}</span>
                  <Input
                    inputMode="decimal"
                    value={r.hours}
                    onChange={(e) =>
                      setRows((prev) => prev.map((x, j) => (j === i ? { ...x, hours: e.target.value } : x)))
                    }
                    className="h-8 w-20 text-sm"
                  />
                  <Select
                    value={r.cadence}
                    onValueChange={(v) =>
                      setRows((prev) =>
                        prev.map((x, j) => (j === i ? { ...x, cadence: v as AllocationCadence } : x)),
                      )
                    }
                  >
                    <SelectTrigger className="h-8 w-32 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="diaria">h / dia</SelectItem>
                      <SelectItem value="semanal">h / semana</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost" size="icon" className="h-8 w-8 text-destructive/70"
                    onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                    title="Tirar do projeto"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 pt-1">
                {disponiveis.length > 0 ? (
                  <Select
                    value=""
                    onValueChange={(id) =>
                      setRows((prev) => [...prev, { user_id: id, hours: '2', cadence: 'semanal' }])
                    }
                  >
                    <SelectTrigger className="h-8 w-56 text-sm">
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      <SelectValue placeholder="Adicionar pessoa" />
                    </SelectTrigger>
                    <SelectContent>
                      {disponiveis.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.full_name || p.email}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : <span />}
                <span className="text-xs text-muted-foreground">
                  ≈ {horasSemana.toLocaleString('pt-BR')} h/semana no total
                </span>
              </div>
              <div className="flex justify-end border-t pt-3">
                <Button size="sm" onClick={salvarEquipe} disabled={saveMembers.isPending}>
                  {saveMembers.isPending ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="mr-1 h-4 w-4" />
                  )}
                  Salvar equipe
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="andamento" className="mt-0 min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
              <Secao titulo="Objetivo" vazio="Sem descrição. Edite o projeto para registrar o objetivo.">
                {project.description}
              </Secao>
              <Secao titulo="Próximos passos" vazio="Nenhum próximo passo definido. Projeto sem próximo passo tende a parar.">
                {project.next_steps}
              </Secao>
              <Secao titulo="Observações" vazio="Sem observações.">
                {project.notes}
              </Secao>
            </TabsContent>
          </Tabs>

          <div className="flex items-center justify-between border-t px-6 py-3">
            <Button
              variant="ghost" size="sm"
              className="text-destructive/80 hover:text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="mr-1 h-4 w-4" /> Apagar
            </Button>
            <Button variant="outline" size="sm" onClick={() => onEdit(project)}>
              <Pencil className="mr-1 h-4 w-4" /> Editar projeto
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar "{project.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Vão junto {projTasks.length} atividade{projTasks.length === 1 ? '' : 's'} e a
              alocação da equipe. Isso não pode ser desfeito. Se o projeto só
              perdeu prioridade, pausar preserva o histórico.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={apagar} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Apagar projeto
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Secao({ titulo, vazio, children }: { titulo: string; vazio: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{titulo}</p>
      {children ? (
        <p className="whitespace-pre-wrap text-sm text-muted-foreground">{children}</p>
      ) : (
        <p className="text-sm italic text-muted-foreground/70">{vazio}</p>
      )}
    </div>
  );
}
