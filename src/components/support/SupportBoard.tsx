import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import SupportCard from './SupportCard';
import { SUPPORT_COLUMNS, SupportColumn } from './supportMeta';
import type { SupportStatus, SupportTicket } from '@/hooks/useSupportTickets';

interface SupportBoardProps {
  tickets: SupportTicket[];
  clientNames?: Map<string, string>;
  dealTitles?: Map<string, string>;
  onTicketClick?: (ticket: SupportTicket) => void;
  onMove: (ticketId: string, status: SupportStatus) => Promise<void>;
}

function Column({
  column,
  tickets,
  isOver,
  clientNames,
  dealTitles,
  onTicketClick,
}: {
  column: SupportColumn;
  tickets: SupportTicket[];
  isOver: boolean;
  clientNames?: Map<string, string>;
  dealTitles?: Map<string, string>;
  onTicketClick?: (ticket: SupportTicket) => void;
}) {
  const { setNodeRef } = useDroppable({ id: column.id });
  return (
    <div className="flex w-[300px] shrink-0 flex-col">
      <div className={cn('mb-2 flex items-center justify-between rounded-md border-b-2 px-1 pb-1.5', column.accent)}>
        <span className="text-sm font-semibold">{column.label}</span>
        <span className="text-xs text-muted-foreground">{tickets.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          'flex flex-1 flex-col gap-2 rounded-lg p-1.5 transition-colors',
          isOver ? 'bg-primary/5 ring-1 ring-primary/30' : 'bg-muted/20',
        )}
      >
        {tickets.map((t) => (
          <SupportCard
            key={t.id}
            ticket={t}
            clientName={clientNames?.get(t.client_id)}
            dealTitle={t.deal_pipedrive_id ? dealTitles?.get(`${t.client_id}:${t.deal_pipedrive_id}`) : null}
            onClick={onTicketClick}
          />
        ))}
        {tickets.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">Sem cards</p>
        )}
      </div>
    </div>
  );
}

export default function SupportBoard({
  tickets,
  clientNames,
  dealTitles,
  onTicketClick,
  onMove,
}: SupportBoardProps) {
  const { toast } = useToast();
  const [local, setLocal] = useState(tickets);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);

  // Sincroniza quando a query atualiza.
  useMemo(() => setLocal(tickets), [tickets]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const byColumn = useMemo(() => {
    const grouped: Record<string, SupportTicket[]> = {};
    SUPPORT_COLUMNS.forEach((c) => {
      grouped[c.id] = local.filter((t) => t.status === c.id);
    });
    return grouped;
  }, [local]);

  const activeTicket = activeId ? local.find((t) => t.id === activeId) ?? null : null;

  const resolveColumn = (overId: string): SupportStatus | null => {
    if (SUPPORT_COLUMNS.some((c) => c.id === overId)) return overId as SupportStatus;
    const overTicket = local.find((t) => t.id === overId);
    return overTicket ? overTicket.status : null;
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverColumn(null);
    if (!over) return;

    const ticket = local.find((t) => t.id === active.id);
    if (!ticket) return;
    const target = resolveColumn(over.id as string);
    if (!target || target === ticket.status) return;

    const prevStatus = ticket.status;
    setLocal((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, status: target } : t)));
    try {
      await onMove(ticket.id, target);
    } catch {
      setLocal((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, status: prevStatus } : t)));
      toast({ title: 'Erro', description: 'Não foi possível mover o card.', variant: 'destructive' });
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={(e: DragStartEvent) => setActiveId(e.active.id as string)}
      onDragOver={(e: DragOverEvent) =>
        setOverColumn(e.over ? resolveColumn(e.over.id as string) : null)
      }
      onDragEnd={handleDragEnd}
    >
      <div className="w-full overflow-x-auto pb-4">
        <div className="flex gap-4" style={{ minWidth: `${SUPPORT_COLUMNS.length * 316}px` }}>
          {SUPPORT_COLUMNS.map((column) => (
            <Column
              key={column.id}
              column={column}
              tickets={byColumn[column.id] || []}
              isOver={overColumn === column.id}
              clientNames={clientNames}
              dealTitles={dealTitles}
              onTicketClick={onTicketClick}
            />
          ))}
        </div>
      </div>

      <DragOverlay>
        {activeTicket ? (
          <div className="w-[280px]">
            <SupportCard
              ticket={activeTicket}
              clientName={clientNames?.get(activeTicket.client_id)}
              dealTitle={activeTicket.deal_pipedrive_id ? dealTitles?.get(`${activeTicket.client_id}:${activeTicket.deal_pipedrive_id}`) : null}
              isDragging
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
