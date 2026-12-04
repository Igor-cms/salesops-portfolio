import type { SupportStatus, SupportPriority } from '@/hooks/useSupportTickets';

export interface SupportColumn {
  id: SupportStatus;
  label: string;
  /** Tailwind text/border accent for the column header. */
  accent: string;
}

export const SUPPORT_COLUMNS: SupportColumn[] = [
  { id: 'open', label: 'Aberto', accent: 'text-sky-400 border-sky-500/40' },
  { id: 'in_progress', label: 'Em andamento', accent: 'text-amber-400 border-amber-500/40' },
  { id: 'waiting_client', label: 'Aguardando cliente', accent: 'text-purple-400 border-purple-500/40' },
  { id: 'resolved', label: 'Resolvido', accent: 'text-emerald-400 border-emerald-500/40' },
  { id: 'closed', label: 'Fechado', accent: 'text-muted-foreground border-border' },
];

export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = SUPPORT_COLUMNS.reduce(
  (acc, c) => ({ ...acc, [c.id]: c.label }),
  {} as Record<SupportStatus, string>,
);

export const SUPPORT_PRIORITY: Record<
  SupportPriority,
  { label: string; className: string }
> = {
  low: { label: 'Baixa', className: 'bg-muted text-muted-foreground' },
  medium: { label: 'Média', className: 'bg-sky-500/15 text-sky-300' },
  high: { label: 'Alta', className: 'bg-amber-500/15 text-amber-300' },
  urgent: { label: 'Urgente', className: 'bg-red-500/15 text-red-300' },
};
