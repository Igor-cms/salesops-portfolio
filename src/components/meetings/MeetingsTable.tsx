import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { ArrowDown, ArrowUp, ArrowUpDown, Building2, ChevronLeft, ChevronRight, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { format, isToday } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toZonedTime } from 'date-fns-tz';
import { cn } from '@/lib/utils';
import MeetingEditDialog, { MeetingEditData } from './MeetingEditDialog';

export interface MeetingRow {
  id: string;
  guest_name: string | null;
  guest_company: string | null;
  guest_email: string | null;
  scheduled_at: string;
  created_at: string;
  duration_minutes: number;
  timezone: string;
  status: string | null;
  notes: string | null;
  client_id: string | null;
  client_name?: string;
  scheduled_by_user_id: string;
  sales_rep_name?: string;
  performer_user_id: string;
  booked_by_name?: string;
  additional_guests?: string[];
  funnel_tag?: string | null;
}

// Funis marcáveis numa reunião. null/'' = aquisição padrão (New Client).
const FUNNEL_TAG_OPTIONS = [
  { value: 'none', label: 'New Client' },
  { value: 'cs', label: 'CS' },
  { value: 'reactivation', label: 'Reactivation' },
  { value: 'samples', label: 'Samples' },
  { value: 'wallet', label: 'Wallet' },
];

interface MeetingsTableProps {
  meetings: MeetingRow[];
  loading?: boolean;
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onStatusChange?: (meetingId: string, newStatus: string) => void;
  onFunnelChange?: (meetingId: string, funnelTag: string | null) => void;
  canEditStatus: (meeting: MeetingRow) => boolean;
  canDelete?: boolean;
  onDelete?: (meetingId: string) => void;
  onEdit?: (meetingId: string, data: MeetingEditData) => Promise<void>;
  canEdit?: (meeting: MeetingRow) => boolean;
  isEditing?: boolean;
  sortField: SortField;
  sortDirection: SortDirection;
  onSortChange: (field: SortField, direction: SortDirection) => void;
}

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendente', variant: 'outline' as const, className: '' },
  { value: 'completed', label: 'Realizada', variant: 'default' as const, className: 'bg-green-600 hover:bg-green-700 text-white border-green-600' },
  { value: 'no_show', label: 'No Show', variant: 'destructive' as const, className: '' },
  { value: 'sales_rep_missed', label: 'Vendedor faltou', variant: 'outline' as const, className: 'bg-red-400/80 hover:bg-red-400 text-white border-red-400' },
  { value: 'rescheduled', label: 'Remarcada', variant: 'secondary' as const, className: '' },
];

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

const extractMeetingLink = (notes: string | null): string | null => {
  if (!notes) return null;
  const match = notes.match(/Meet Link:\s*(https?:\/\/[^\s]+)/i);
  return match ? match[1] : null;
};

// Normalize DB status to UI status (scheduled → pending)
const normalizeStatus = (status: string | null): string => {
  if (!status || status === 'scheduled' || status === 'pending') return 'pending';
  return status;
};

const getUserTimezone = (): string => {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
};

type SortField = 'scheduled_at' | 'created_at';
type SortDirection = 'asc' | 'desc';

export default function MeetingsTable({
  meetings,
  loading,
  page,
  pageSize,
  totalCount,
  onPageChange,
  onPageSizeChange,
  onStatusChange,
  onFunnelChange,
  canEditStatus,
  canDelete = false,
  onDelete,
  onEdit,
  canEdit,
  isEditing = false,
  sortField,
  sortDirection,
  onSortChange,
}: MeetingsTableProps) {
  const totalPages = Math.ceil(totalCount / pageSize);
  const userTimezone = getUserTimezone();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingMeeting, setEditingMeeting] = useState<MeetingRow | null>(null);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      onSortChange(field, sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      onSortChange(field, 'desc');
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 ml-1 opacity-40" />;
    return sortDirection === 'asc'
      ? <ArrowUp className="h-3 w-3 ml-1" />
      : <ArrowDown className="h-3 w-3 ml-1" />;
  };

  const handleDelete = (meetingId: string) => {
    if (onDelete) {
      onDelete(meetingId);
      setDeletingId(null);
    }
  };

  const handleEditClick = (meeting: MeetingRow) => {
    setEditingMeeting(meeting);
  };

  const handleEditSave = async (meetingId: string, data: MeetingEditData) => {
    if (onEdit) {
      await onEdit(meetingId, data);
    }
  };

  const getStatusLabel = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find((opt) => opt.value === normalized);
    return option?.label || 'Pendente';
  };

  const getStatusVariant = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find((opt) => opt.value === normalized);
    return option?.variant || 'outline';
  };

  const getStatusClassName = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find((opt) => opt.value === normalized);
    return option?.className || '';
  };

  const getRowClassName = (scheduledAt: string) => {
    const date = new Date(scheduledAt);
    if (isToday(date)) return 'bg-primary/10 border-l-2 border-l-primary';
    return '';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-pulse text-muted-foreground">Carregando reuniões...</div>
      </div>
    );
  }

  if (meetings.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Building2 className="h-12 w-12 mb-4 opacity-50" />
        <p>Nenhuma reunião encontrada</p>
        <p className="text-sm">Tente ajustar os filtros</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="text-foreground font-semibold">Empresa</TableHead>
              <TableHead className="text-center text-foreground font-semibold cursor-pointer select-none" onClick={() => toggleSort('scheduled_at')}>
                <span className="inline-flex items-center">Data<SortIcon field="scheduled_at" /></span>
              </TableHead>
              <TableHead className="text-center text-foreground font-semibold">Horário</TableHead>
              <TableHead className="text-center text-foreground font-semibold cursor-pointer select-none" onClick={() => toggleSort('created_at')}>
                <span className="inline-flex items-center">Criada em<SortIcon field="created_at" /></span>
              </TableHead>
              <TableHead className="text-center text-foreground font-semibold">Link</TableHead>
              <TableHead className="text-foreground font-semibold">Cliente</TableHead>
              <TableHead className="text-foreground font-semibold">Quem marcou</TableHead>
              <TableHead className="text-foreground font-semibold">Vendedor</TableHead>
              <TableHead className="text-foreground font-semibold">Status</TableHead>
              {onFunnelChange && <TableHead className="text-foreground font-semibold">Funil</TableHead>}
              {(canEdit || canDelete) && <TableHead className="text-center text-foreground font-semibold">Ações</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {meetings.map((meeting) => {
              const zonedTime = toZonedTime(new Date(meeting.scheduled_at), userTimezone);
              const meetingLink = extractMeetingLink(meeting.notes);
              const canEditStatusForMeeting = canEditStatus(meeting);
              const canEditMeeting = canEdit ? canEdit(meeting) : false;

              return (
                <TableRow key={meeting.id} className={cn(getRowClassName(meeting.scheduled_at))}>
                  <TableCell className="font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary flex-shrink-0" />
                      <div>
                        <p className="font-medium text-foreground">{meeting.guest_company || '—'}</p>
                        {meeting.guest_name && (
                          <p className="text-xs text-muted-foreground">{meeting.guest_name}</p>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-center text-foreground">
                    <div className="flex flex-col items-center">
                      <span className="font-medium text-foreground">
                        {format(zonedTime, 'dd/MM/yyyy', { locale: ptBR })}
                      </span>
                      {isToday(new Date(meeting.scheduled_at)) && (
                        <Badge variant="outline" className="text-[10px] mt-1">
                          Hoje
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-center text-foreground">
                    <span className="font-medium text-foreground">{format(zonedTime, 'HH:mm')}</span>
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="text-xs text-muted-foreground/60">
                      {meeting.created_at ? format(new Date(meeting.created_at), 'dd/MM/yy', { locale: ptBR }) : '—'}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    {meetingLink ? (
                      <a
                        href={meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        Link
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{meeting.client_name || '—'}</Badge>
                  </TableCell>
                  <TableCell className="text-foreground">{meeting.booked_by_name || '—'}</TableCell>
                  <TableCell className="text-foreground">{meeting.sales_rep_name || '—'}</TableCell>
                  <TableCell>
                    {canEditStatusForMeeting && onStatusChange ? (
                      <Select
                        value={normalizeStatus(meeting.status)}
                        onValueChange={(value) => onStatusChange(meeting.id, value)}
                      >
                        <SelectTrigger className="w-[130px]">
                          <Badge variant={getStatusVariant(meeting.status)} className={getStatusClassName(meeting.status)}>
                            {getStatusLabel(meeting.status)}
                          </Badge>
                        </SelectTrigger>
                        <SelectContent>
                          {STATUS_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              <Badge variant={option.variant} className={option.className}>{option.label}</Badge>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant={getStatusVariant(meeting.status)} className={getStatusClassName(meeting.status)}>
                        {getStatusLabel(meeting.status)}
                      </Badge>
                    )}
                  </TableCell>
                  {onFunnelChange && (
                    <TableCell>
                      <Select
                        value={meeting.funnel_tag ? meeting.funnel_tag.toLowerCase() : 'none'}
                        onValueChange={(value) => onFunnelChange(meeting.id, value === 'none' ? null : value)}
                      >
                        <SelectTrigger className="w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FUNNEL_TAG_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                  )}
                  {(canEdit || canDelete) && (
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-1">
                        {canEditMeeting && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => handleEditClick(meeting)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        {canDelete && (
                          <AlertDialog open={deletingId === meeting.id} onOpenChange={(open) => !open && setDeletingId(null)}>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={() => setDeletingId(meeting.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Tem certeza que deseja apagar a reunião com <strong>{meeting.guest_company || meeting.guest_name}</strong>?
                                  Esta ação não pode ser desfeita.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  onClick={() => handleDelete(meeting.id)}
                                >
                                  Apagar
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Exibindo</span>
          <Select
            value={pageSize.toString()}
            onValueChange={(v) => onPageSizeChange(parseInt(v))}
          >
            <SelectTrigger className="w-[70px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size} value={size.toString()}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span>de {totalCount} reuniões</span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {page} de {totalPages || 1}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
          >
            Próxima
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Edit Dialog */}
      <MeetingEditDialog
        open={!!editingMeeting}
        onOpenChange={(open) => !open && setEditingMeeting(null)}
        meeting={editingMeeting}
        onSave={handleEditSave}
        isSaving={isEditing}
      />
    </div>
  );
}
