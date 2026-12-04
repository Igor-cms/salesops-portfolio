// Árvore de atividades de um projeto: atividade → sub → sub-sub (3 níveis).
//
// Cada nível de irmãos é um SortableContext próprio (dnd-kit), então o drag
// reordena DENTRO do nível. Mover entre pais mudaria o significado da
// hierarquia sem o usuário perceber, e fica de fora de propósito.
//
// O checkbox é a unidade da gamificação: cada marcação move o anel de
// progresso do projeto na hora. Quando a marcação fecha 100%, celebra.
import { useMemo, useState } from 'react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { GripVertical, Pencil, Plus, Trash2, CornerDownRight } from 'lucide-react';
import { buildTaskTree, type TaskTreeNode } from '@/lib/projectProgress';
import {
  useDeleteTask,
  useReorderTasks,
  useSaveTask,
  type ProjectTask,
} from '@/hooks/useProjectsHub';

const MAX_DEPTH = 2; // 0=atividade, 1=sub, 2=sub-sub

interface Props {
  projectId: string;
  tasks: ProjectTask[];
}

export function TaskTree({ projectId, tasks }: Props) {
  const saveTask = useSaveTask();
  const deleteTask = useDeleteTask();
  const reorder = useReorderTasks();

  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  // parent_id da nova tarefa; 'root' = nível de cima, null = campo fechado.
  const [adding, setAdding] = useState<{ parent: string | 'root'; title: string } | null>(null);

  const tree = useMemo(() => buildTaskTree(tasks), [tasks]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const toggle = async (task: TaskTreeNode) => {
    try {
      await saveTask.mutateAsync({ id: task.id, project_id: projectId, done: !task.done });
      if (!task.done) {
        const after = tasks.filter((t) => t.id !== task.id).every((t) => t.done);
        if (after && tasks.length > 1) {
          toast.success('🎉 Todas as atividades concluídas!', {
            description: 'Que tal marcar o projeto como Concluído?',
          });
        }
      }
    } catch (e) {
      toast.error('Não foi possível atualizar.', { description: (e as Error).message });
    }
  };

  const submitAdd = async () => {
    if (!adding || !adding.title.trim()) return;
    const parentId = adding.parent === 'root' ? null : adding.parent;
    const siblings = tasks.filter((t) => (t.parent_id ?? null) === parentId);
    try {
      await saveTask.mutateAsync({
        project_id: projectId,
        parent_id: parentId,
        title: adding.title.trim(),
        position: siblings.length,
      });
      // Mantém o campo aberto para adicionar em sequência, que é o fluxo natural de
      // destrinchar um projeto é jogar várias atividades de uma vez.
      setAdding({ parent: adding.parent, title: '' });
    } catch (e) {
      toast.error('Não foi possível criar.', { description: (e as Error).message });
    }
  };

  const submitEdit = async () => {
    if (!editing) return;
    if (!editing.title.trim()) return setEditing(null);
    try {
      await saveTask.mutateAsync({ id: editing.id, project_id: projectId, title: editing.title.trim() });
      setEditing(null);
    } catch (e) {
      toast.error('Não foi possível salvar.', { description: (e as Error).message });
    }
  };

  const onDragEnd = (siblings: TaskTreeNode[]) => (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = siblings.findIndex((s) => s.id === active.id);
    const newIndex = siblings.findIndex((s) => s.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(siblings, oldIndex, newIndex);
    reorder.mutate(next.map((s, i) => ({ id: s.id, position: i })));
  };

  const renderLevel = (nodes: TaskTreeNode[], depth: number) => (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd(nodes)}>
      <SortableContext items={nodes.map((n) => n.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-1">
          {nodes.map((node) => (
            <TaskRow
              key={node.id}
              node={node}
              depth={depth}
              editing={editing}
              setEditing={setEditing}
              submitEdit={submitEdit}
              onToggle={() => toggle(node)}
              onAddChild={depth < MAX_DEPTH ? () => setAdding({ parent: node.id, title: '' }) : undefined}
              onDelete={() => {
                const filhos = tasks.filter((t) => t.parent_id === node.id).length;
                deleteTask.mutate(node.id, {
                  onSuccess: () =>
                    filhos > 0 && toast.info(`Removida com ${filhos} subatividade${filhos > 1 ? 's' : ''}.`),
                  onError: (e) => toast.error('Não foi possível remover.', { description: e.message }),
                });
              }}
            >
              {node.children.length > 0 && renderLevel(node.children, depth + 1)}
              {adding && adding.parent === node.id && (
                <AddField
                  value={adding.title}
                  onChange={(v) => setAdding({ parent: node.id, title: v })}
                  onSubmit={submitAdd}
                  onCancel={() => setAdding(null)}
                  placeholder={depth + 1 === 1 ? 'Nova subatividade…' : 'Nova sub-subatividade…'}
                />
              )}
            </TaskRow>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );

  return (
    <div className="space-y-2">
      {tree.length === 0 && !adding && (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          Nenhuma atividade ainda. Destrinchar o projeto em passos pequenos é o
          que faz o progresso aparecer.
        </p>
      )}
      {renderLevel(tree, 0)}
      {adding && adding.parent === 'root' ? (
        <AddField
          value={adding.title}
          onChange={(v) => setAdding({ parent: 'root', title: v })}
          onSubmit={submitAdd}
          onCancel={() => setAdding(null)}
          placeholder="Nova atividade…"
        />
      ) : (
        <Button variant="outline" size="sm" onClick={() => setAdding({ parent: 'root', title: '' })}>
          <Plus className="mr-1 h-4 w-4" /> Atividade
        </Button>
      )}
    </div>
  );
}

function TaskRow({
  node,
  depth,
  editing,
  setEditing,
  submitEdit,
  onToggle,
  onAddChild,
  onDelete,
  children,
}: {
  node: TaskTreeNode;
  depth: number;
  editing: { id: string; title: string } | null;
  setEditing: (e: { id: string; title: string } | null) => void;
  submitEdit: () => void;
  onToggle: () => void;
  onAddChild?: () => void;
  onDelete: () => void;
  children?: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
  });
  const isEditing = editing?.id === node.id;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? 'opacity-60' : undefined}
    >
      <div className="group flex items-center gap-2 rounded-md px-1 py-1 hover:bg-muted/50">
        <button
          type="button"
          className="cursor-grab text-muted-foreground/50 hover:text-muted-foreground"
          title="Arrastar para reordenar"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
        {depth > 0 && <CornerDownRight className="h-3 w-3 shrink-0 text-muted-foreground/40" />}
        <Checkbox checked={node.done} onCheckedChange={onToggle} />
        {isEditing ? (
          <Input
            autoFocus
            value={editing.title}
            onChange={(e) => setEditing({ id: node.id, title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitEdit();
              if (e.key === 'Escape') setEditing(null);
            }}
            onBlur={submitEdit}
            className="h-7 flex-1 text-sm"
          />
        ) : (
          <span
            className={`flex-1 text-sm ${node.done ? 'text-muted-foreground line-through' : ''}`}
          >
            {node.title}
          </span>
        )}
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          {onAddChild && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={onAddChild}
              title="Adicionar subatividade"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => setEditing({ id: node.id, title: node.title })}
            title="Editar"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-destructive/70 hover:text-destructive"
            onClick={onDelete}
            title="Remover"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
      {children && <div className="ml-7 border-l border-border/50 pl-2">{children}</div>}
    </div>
  );
}

function AddField({
  value,
  onChange,
  onSubmit,
  onCancel,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  placeholder: string;
}) {
  return (
    <div className="flex items-center gap-2 py-1">
      <Input
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSubmit();
          if (e.key === 'Escape') onCancel();
        }}
        placeholder={placeholder}
        className="h-8 text-sm"
      />
      <Button size="sm" className="h-8" onClick={onSubmit} disabled={!value.trim()}>
        Adicionar
      </Button>
      <Button size="sm" variant="ghost" className="h-8" onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}
