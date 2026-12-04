// Plano de ação por funil: lista de atividades (o que vai fazer, qual métrica
// muda, responsável, quando, cadência diária ou feito/não-feito), reordenável
// por importância arrastando. Gestores editam; demais veem.
import { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useBookableUsers } from '@/hooks/useBookableUsers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface FunnelActivity {
  id: string;
  client_id: string;
  pipeline_pipedrive_id: string | null;
  target_metric: string | null;
  activity: string | null;
  /** Texto livre legado — só exibido enquanto não há responsável escolhido. */
  responsible: string | null;
  responsible_user_id: string | null;
  due_date: string | null;
  kind: string;
  daily_target: number | null;
  done: boolean;
  sort_order: number;
}

const NO_OWNER = '__none__';

function ActivityRow({
  activity,
  canEdit,
  people,
  onSave,
  onDelete,
}: {
  activity: FunnelActivity;
  canEdit: boolean;
  people: { id: string; label: string }[];
  onSave: (id: string, patch: Partial<FunnelActivity>) => void;
  onDelete: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: activity.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  return (
    <div ref={setNodeRef} style={style} className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-start gap-2">
        {canEdit && (
          <button {...attributes} {...listeners} className="mt-1 cursor-grab touch-none text-muted-foreground" aria-label="Reordenar">
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <div className="flex-1 space-y-2">
          <Input
            defaultValue={activity.activity ?? ''}
            placeholder="O que vou fazer (atividade)"
            disabled={!canEdit}
            onBlur={(e) => e.target.value !== (activity.activity ?? '') && onSave(activity.id, { activity: e.target.value || null })}
            className="h-8 font-medium"
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              defaultValue={activity.target_metric ?? ''}
              placeholder="Métrica que vai mudar"
              disabled={!canEdit}
              onBlur={(e) => e.target.value !== (activity.target_metric ?? '') && onSave(activity.id, { target_metric: e.target.value || null })}
              className="h-8"
            />
            <Select
              value={activity.responsible_user_id ?? NO_OWNER}
              disabled={!canEdit}
              onValueChange={(v) =>
                onSave(activity.id, { responsible_user_id: v === NO_OWNER ? null : v })
              }
            >
              <SelectTrigger className="h-8">
                <SelectValue
                  placeholder={activity.responsible ? `${activity.responsible} (texto antigo)` : 'Responsável'}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_OWNER}>
                  {activity.responsible ? `${activity.responsible} — sem pessoa vinculada` : 'Sem responsável'}
                </SelectItem>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Input
              type="date"
              defaultValue={activity.due_date ?? ''}
              disabled={!canEdit}
              onChange={(e) => onSave(activity.id, { due_date: e.target.value || null })}
              className="h-8"
            />
            <Select value={activity.kind} disabled={!canEdit} onValueChange={(v) => onSave(activity.id, { kind: v })}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="quantitative">Quantitativo (por dia)</SelectItem>
                <SelectItem value="binary">Feito / não feito</SelectItem>
              </SelectContent>
            </Select>
            {activity.kind === 'quantitative' ? (
              <Input
                type="number"
                min={0}
                defaultValue={activity.daily_target ?? ''}
                placeholder="Qtd por dia"
                disabled={!canEdit}
                onBlur={(e) => onSave(activity.id, { daily_target: e.target.value ? Number(e.target.value) : null })}
                className="h-8"
              />
            ) : (
              <label className="flex h-8 items-center gap-2 text-sm">
                <Checkbox checked={activity.done} disabled={!canEdit} onCheckedChange={(c) => onSave(activity.id, { done: Boolean(c) })} />
                {activity.done ? 'Feito' : 'Não feito'}
              </label>
            )}
          </div>
        </div>
        {canEdit && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-destructive" onClick={() => onDelete(activity.id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function FunnelActivities({
  clientId,
  pipelineId,
}: {
  clientId: string;
  pipelineId: string | null;
}) {
  const { isManager, user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['funnel-activities', clientId, pipelineId];
  const { bookableUsers } = useBookableUsers();
  // Mesma lista de pessoas do gestor de tarefas — o responsável aqui tem que
  // ser alguém que consiga receber a tarefa lá.
  const people = useMemo(
    () =>
      [...bookableUsers]
        .map((u) => ({ id: u.id, label: u.full_name || u.email }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [bookableUsers],
  );

  /**
   * Espelha a atividade do plano numa tarefa da pessoa (tabela `tasks`), que é
   * onde ela acompanha o que tem para fazer. Sem responsável, a tarefa
   * espelhada é removida. Sincronização de mão única: a atividade manda na
   * tarefa — assim não há dois donos da verdade.
   */
  const syncMirroredTask = async (a: FunnelActivity) => {
    const sb = supabase as any;
    if (!a.responsible_user_id) {
      await sb.from('tasks').delete().eq('funnel_activity_id', a.id);
      return;
    }
    const fields = {
      client_id: a.client_id,
      assigned_to: a.responsible_user_id,
      title: a.activity?.trim() || 'Atividade do plano de ação',
      description: a.target_metric?.trim() ? `Métrica que deve mudar: ${a.target_metric.trim()}` : null,
      due_date: a.due_date,
      status: a.done ? 'completed' : 'pending',
      completed_at: a.done ? new Date().toISOString() : null,
    };
    const { data: existing } = await sb
      .from('tasks')
      .select('id')
      .eq('funnel_activity_id', a.id)
      .maybeSingle();
    const { error } = existing
      ? await sb.from('tasks').update(fields).eq('id', existing.id)
      : await sb.from('tasks').insert({
          ...fields,
          funnel_activity_id: a.id,
          created_by: user?.id ?? null,
          priority: 'medium',
          position: 0,
        });
    if (error) throw error;
  };

  const { data: activities = [] } = useQuery({
    queryKey,
    queryFn: async () => {
      // `as any`: responsible_user_id é coluna nova, ainda não está nos types
      // gerados pelo Lovable (padrão já usado nas outras tabelas recentes).
      let q = (supabase as any).from('funnel_activities').select('*').eq('client_id', clientId).order('sort_order');
      q = pipelineId ? q.eq('pipeline_pipedrive_id', pipelineId) : q.is('pipeline_pipedrive_id', null);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as FunnelActivity[];
    },
  });

  // Ordem local para o drag (espelha o servidor, atualiza ao soltar).
  const [items, setItems] = useState<FunnelActivity[]>(activities);
  useEffect(() => { setItems(activities); }, [activities]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey });

  const addMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('funnel_activities').insert({
        client_id: clientId,
        pipeline_pipedrive_id: pipelineId,
        kind: 'binary',
        sort_order: items.length,
      });
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: () => toast.error('Erro ao adicionar atividade'),
  });

  const saveMutation = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<FunnelActivity> }) => {
      const { error } = await (supabase as any).from('funnel_activities').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
      // Título, prazo, métrica e conclusão também viajam para a tarefa da pessoa.
      const current = items.find((i) => i.id === id);
      if (current) await syncMirroredTask({ ...current, ...patch });
    },
    onSuccess: invalidate,
    onError: () => toast.error('Erro ao salvar'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('funnel_activities').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: () => toast.error('Erro ao remover'),
  });

  const reorderMutation = useMutation({
    mutationFn: async (ordered: FunnelActivity[]) => {
      await Promise.all(ordered.map((a, i) =>
        supabase.from('funnel_activities').update({ sort_order: i }).eq('id', a.id)));
    },
    onSuccess: invalidate,
    onError: () => toast.error('Erro ao reordenar'),
  });

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((i) => i.id === active.id);
    const newIndex = items.findIndex((i) => i.id === over.id);
    const next = arrayMove(items, oldIndex, newIndex);
    setItems(next);
    reorderMutation.mutate(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-foreground">Atividades — plano de ação (ordem = importância)</h4>
        {isManager && (
          <Button variant="outline" size="sm" onClick={() => addMutation.mutate()} disabled={addMutation.isPending}>
            <Plus className="mr-1 h-4 w-4" /> Adicionar
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma atividade. {isManager ? 'Clique em Adicionar.' : ''}</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {items.map((a) => (
                <ActivityRow
                  key={a.id}
                  activity={a}
                  canEdit={isManager}
                  people={people}
                  onSave={(id, patch) => saveMutation.mutate({ id, patch })}
                  onDelete={(id) => deleteMutation.mutate(id)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}
