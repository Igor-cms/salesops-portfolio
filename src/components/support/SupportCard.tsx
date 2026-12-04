import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Link2, Building2 } from 'lucide-react';
import { SUPPORT_PRIORITY } from './supportMeta';
import type { SupportTicket } from '@/hooks/useSupportTickets';

interface SupportCardProps {
  ticket: SupportTicket;
  /** Nome do cliente — mostrado no board interno (todos os clientes). */
  clientName?: string;
  dealTitle?: string | null;
  onClick?: (ticket: SupportTicket) => void;
  isDragging?: boolean;
}

export default function SupportCard({ ticket, clientName, dealTitle, onClick, isDragging }: SupportCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging: dndDragging } = useDraggable({
    id: ticket.id,
    data: { ticket },
  });

  const priority = SUPPORT_PRIORITY[ticket.priority] ?? SUPPORT_PRIORITY.medium;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      {...listeners}
      {...attributes}
      onClick={() => onClick?.(ticket)}
      className={cn(
        'cursor-grab active:cursor-grabbing rounded-lg border border-border bg-card p-3 text-left shadow-sm transition-colors hover:border-primary/50',
        (isDragging || dndDragging) && 'opacity-50',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium leading-snug line-clamp-2">{ticket.title}</p>
        <Badge variant="secondary" className={cn('shrink-0 text-[10px]', priority.className)}>
          {priority.label}
        </Badge>
      </div>

      {ticket.problem && (
        <p className="mt-1.5 text-xs text-muted-foreground line-clamp-2">{ticket.problem}</p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {clientName && (
          <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Building2 className="h-3 w-3" />
            {clientName}
          </span>
        )}
        {ticket.deal_pipedrive_id && (
          <span className="flex items-center gap-1 truncate text-[11px] text-primary/80">
            <Link2 className="h-3 w-3 shrink-0" />
            {dealTitle || `Deal #${ticket.deal_pipedrive_id}`}
          </span>
        )}
      </div>
    </div>
  );
}
