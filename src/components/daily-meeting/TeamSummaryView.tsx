// Visão-resumo do time: todos (SDRs e AEs) em uma tela, status + motivo em
// uma frase. Abre e encerra a reunião em 30 segundos.
//
// Ordem da fila: "Status" (vermelhos primeiro, automático) ou "Personalizada"
// (o gestor arrasta para definir e a ordem fica salva para o time). O modo é
// escolhido no topo; em modo personalizado cada linha ganha alça de arrastar.

import { ArrowRight, GripVertical, MessagesSquare, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
import type { PersonEntry, MeetingMode } from '@/hooks/useDailyMeeting';
import { STATUS_DOT, STATUS_LABEL } from './statusVisuals';

export type QueueSortMode = 'status' | 'custom';

function PersonRow({
  entry,
  index,
  draggable,
  onOpen,
}: {
  entry: PersonEntry;
  index: number;
  draggable: boolean;
  onOpen: () => void;
}) {
  const sortable = useSortable({ id: entry.key, disabled: !draggable });
  const style = draggable
    ? { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }
    : undefined;

  return (
    <div
      ref={draggable ? sortable.setNodeRef : undefined}
      style={style}
      className={`group flex items-center gap-3 rounded-xl border bg-card p-4 ${
        sortable.isDragging ? 'z-10 opacity-80 shadow-lg' : ''
      }`}
    >
      {draggable && (
        <button
          type="button"
          className="shrink-0 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
          {...sortable.attributes}
          {...sortable.listeners}
          aria-label="Arrastar para reordenar"
        >
          <GripVertical className="h-5 w-5" />
        </button>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="flex flex-1 items-center gap-3 text-left"
      >
        <span className={`h-3.5 w-3.5 shrink-0 rounded-full ${STATUS_DOT[entry.status.color]}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold leading-tight">
            {entry.name}{' '}
            <span className="text-sm font-normal text-muted-foreground">
              {entry.role === 'developer' ? 'DEV' : entry.role.toUpperCase()} · {entry.clientName}
            </span>
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {STATUS_LABEL[entry.status.color]}
            {entry.status.color !== 'green' && ` — ${entry.status.reason}`}
          </p>
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">{index + 1}</span>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
      </button>
    </div>
  );
}

interface Props {
  entries: PersonEntry[];
  mode: MeetingMode;
  dateLabel: string;
  sortMode: QueueSortMode;
  onChangeSortMode: (m: QueueSortMode) => void;
  onReorder: (orderedKeys: string[]) => void;
  onStart: () => void;
  onOpenPerson: (index: number) => void;
}

export function TeamSummaryView({
  entries,
  mode,
  dateLabel,
  sortMode,
  onChangeSortMode,
  onReorder,
  onStart,
  onOpenPerson,
}: Props) {
  const oneOnOnes = entries.filter((e) => e.oneOnOneToday);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = entries.findIndex((e) => e.key === active.id);
    const newIndex = entries.findIndex((e) => e.key === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    onReorder(arrayMove(entries, oldIndex, newIndex).map((e) => e.key));
  };

  const draggable = sortMode === 'custom';

  return (
    <div className="flex h-full flex-col">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">
            {mode === 'checkin' ? 'Check-in' : 'Check-out'} do time · {dateLabel}
          </h1>
          <p className="text-muted-foreground">
            {entries.length} pessoas na fila ·{' '}
            {draggable ? 'ordem personalizada (arraste para reordenar)' : 'vermelhos primeiro'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Toggle de ordem */}
          <div className="flex rounded-lg border p-0.5 text-sm">
            <button
              type="button"
              onClick={() => onChangeSortMode('status')}
              className={`rounded-md px-3 py-1.5 ${
                sortMode === 'status' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              Status
            </button>
            <button
              type="button"
              onClick={() => onChangeSortMode('custom')}
              className={`rounded-md px-3 py-1.5 ${
                sortMode === 'custom' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
              }`}
            >
              Personalizada
            </button>
          </div>
          <Button size="lg" onClick={onStart} disabled={entries.length === 0}>
            <Play className="mr-2 h-5 w-5" /> Iniciar fila
          </Button>
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="text-muted-foreground">
          Ninguém habilitado para o check-in (Check-ins → Configurações).
        </p>
      ) : draggable ? (
        <div className="flex-1 overflow-auto">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={entries.map((e) => e.key)} strategy={verticalListSortingStrategy}>
              <div className="grid auto-rows-min grid-cols-2 gap-3">
                {entries.map((e, i) => (
                  <PersonRow key={e.key} entry={e} index={i} draggable onOpen={() => onOpenPerson(i)} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      ) : (
        <div className="grid flex-1 auto-rows-min grid-cols-2 gap-3 overflow-auto">
          {entries.map((e, i) => (
            <PersonRow key={e.key} entry={e} index={i} draggable={false} onOpen={() => onOpenPerson(i)} />
          ))}
        </div>
      )}

      {oneOnOnes.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="flex items-center gap-2 font-medium text-amber-900">
            <MessagesSquare className="h-4 w-4" />
            Conversas 1:1 para hoje: {oneOnOnes.map((e) => e.name).join(', ')}
          </p>
        </div>
      )}
    </div>
  );
}
