import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar, Building2, ExternalLink, ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { format, toZonedTime } from 'date-fns-tz';
import { useMemo, useState } from 'react';

export interface TodayMeetingRow {
  id: string;
  guest_name: string | null;
  guest_company: string | null;
  scheduled_at: string;
  status: string | null;
  notes: string | null;
  client_id: string;
  client_name?: string;
  scheduled_by_user_id: string;
  sales_rep_name?: string;
  performer_user_id: string;
  booked_by_name?: string;
}

interface TodayMeetingsTableCardProps {
  meetings: TodayMeetingRow[];
  showClientColumn?: boolean;
  onStatusChange?: (meetingId: string, newStatus: string) => void;
}

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendente', variant: 'outline' as const, className: '' },
  { value: 'completed', label: 'Realizada', variant: 'default' as const, className: 'bg-green-600 hover:bg-green-700 text-white border-green-600' },
  { value: 'no_show', label: 'No Show', variant: 'destructive' as const, className: '' },
  { value: 'rescheduled', label: 'Remarcada', variant: 'secondary' as const, className: '' },
];

// Normalize DB status to UI status (scheduled → pending)
const normalizeStatus = (status: string | null): string => {
  if (!status || status === 'scheduled' || status === 'pending') return 'pending';
  return status;
};

// Extract meeting link from notes field (format: "...\n\nMeet Link: https://...")
const extractMeetingLink = (notes: string | null): string | null => {
  if (!notes) return null;
  const match = notes.match(/Meet Link:\s*(https?:\/\/[^\s]+)/i);
  return match ? match[1] : null;
};

// Get user's local timezone from browser
const getUserTimezone = (): string => {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
};

type SortKey = 'company' | 'time' | 'client' | 'booked' | 'rep' | 'status';
type SortDir = 'asc' | 'desc';

// Padrão: horário crescente. Fica em estado local de propósito — sair da página
// e voltar remonta o card e traz o padrão de volta, como pedido.
const DEFAULT_SORT: { key: SortKey; dir: SortDir } = { key: 'time', dir: 'asc' };

export default function TodayMeetingsTableCard({ 
  meetings, 
  showClientColumn = false,
  onStatusChange,
}: TodayMeetingsTableCardProps) {
  const [sort, setSort] = useState(DEFAULT_SORT);

  const toggleSort = (key: SortKey) =>
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  const sortedMeetings = useMemo(() => {
    const value = (m: TodayMeetingRow): string | number => {
      switch (sort.key) {
        case 'company': return m.guest_company ?? '';
        case 'client': return m.client_name ?? '';
        case 'booked': return m.booked_by_name ?? '';
        case 'rep': return m.sales_rep_name ?? '';
        // Pela ordem do fluxo (Pendente → Realizada → No Show → Remarcada),
        // que diz mais do que a ordem alfabética dos rótulos.
        case 'status': return STATUS_OPTIONS.findIndex((o) => o.value === normalizeStatus(m.status));
        default: return m.scheduled_at;
      }
    };
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...meetings].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      // Vazio sempre no fim, nas duas direções: inverter a ordem não deveria
      // encher o topo da tabela de traços.
      if (va === '' && vb !== '') return 1;
      if (vb === '' && va !== '') return -1;
      const cmp =
        typeof va === 'number' && typeof vb === 'number'
          ? va - vb
          : String(va).localeCompare(String(vb), 'pt-BR');
      // Empate volta para o horário: muita reunião cai no mesmo 13:00, e sem
      // isso a ordem delas mudaria a cada clique.
      return cmp !== 0 ? cmp * dir : a.scheduled_at.localeCompare(b.scheduled_at);
    });
  }, [meetings, sort]);

  const sortableHead = (key: SortKey, label: string, className?: string) => (
    <TableHead className={className} aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className="inline-flex items-center gap-1 hover:text-foreground"
      >
        {label}
        {sort.key === key ? (
          sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </TableHead>
  );

  const getStatusLabel = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find(opt => opt.value === normalized);
    return option?.label || 'Pendente';
  };

  const getStatusVariant = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find(opt => opt.value === normalized);
    return option?.variant || 'outline';
  };

  const getStatusClassName = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find(opt => opt.value === normalized);
    return option?.className || '';
  };

  if (meetings.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calendar className="h-5 w-5 text-primary" />
              Reuniões de Hoje
            </CardTitle>
          </div>
          <CardDescription>
            Reuniões agendadas para hoje
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-4">
            Nenhuma reunião agendada para hoje
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Calendar className="h-5 w-5 text-primary" />
            Reuniões de Hoje
          </CardTitle>
          <Badge variant="secondary" className="gap-1">
            {meetings.length} {meetings.length === 1 ? 'reunião' : 'reuniões'}
          </Badge>
        </div>
        <CardDescription>
          Reuniões agendadas para hoje
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {sortableHead('company', 'Empresa')}
                {sortableHead('time', 'Horário', 'text-center')}
                <TableHead className="text-center">Link</TableHead>
                {showClientColumn && sortableHead('client', 'Cliente', 'text-center')}
                {sortableHead('booked', 'Quem marcou')}
                {sortableHead('rep', 'Vendedor')}
                {sortableHead('status', 'Status')}
              </TableRow>
            </TableHeader>
            <TableBody>
            {sortedMeetings.map((meeting) => {
              const userTimezone = getUserTimezone();
              const zonedTime = toZonedTime(new Date(meeting.scheduled_at), userTimezone);
              const meetingLink = extractMeetingLink(meeting.notes);
              
              return (
                <TableRow key={meeting.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      {meeting.guest_company || '—'}
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <span className="font-medium">{format(zonedTime, 'HH:mm')}</span>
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
                  {showClientColumn && (
                    <TableCell className="text-center">
                      <Badge variant="outline">{meeting.client_name || '—'}</Badge>
                    </TableCell>
                  )}
                  {/* Quem marcou = quem agendou a reunião (booked_by) */}
                  <TableCell>
                    {meeting.booked_by_name || '—'}
                  </TableCell>
                  {/* Vendedor = quem vai fazer/atender a reunião (sales_rep) */}
                  <TableCell>
                    {meeting.sales_rep_name || '—'}
                  </TableCell>
                  <TableCell>
                    {onStatusChange ? (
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
                </TableRow>
              );
            })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
