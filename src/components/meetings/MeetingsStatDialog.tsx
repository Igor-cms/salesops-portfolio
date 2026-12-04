import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { supabase } from '@/integrations/supabase/client';

export type StatFilterKey = 'total' | 'completed' | 'pending' | 'noShow' | 'salesRepMissed' | 'rescheduled' | 'companies';

interface MeetingsStatDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filterKey: StatFilterKey | null;
  dateRange: { from: Date; to: Date } | null;
  userId: string;
  clientId: string;
  currentUserId: string;
  // client_id -> nome do cliente, para exibir de qual conta foi a reunião.
  clientNames: Record<string, string>;
}

const FILTER_LABELS: Record<StatFilterKey, string> = {
  total: 'Todas as Reuniões',
  completed: 'Reuniões Realizadas',
  pending: 'Reuniões Pendentes',
  noShow: 'Reuniões No Show',
  salesRepMissed: 'Vendedor Faltou',
  rescheduled: 'Reuniões Remarcadas',
  companies: 'Empresas Únicas',
};

const STATUS_MAP: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  completed: { label: 'Realizada', variant: 'default' },
  scheduled: { label: 'Pendente', variant: 'outline' },
  pending: { label: 'Pendente', variant: 'outline' },
  no_show: { label: 'No Show', variant: 'destructive' },
  sales_rep_missed: { label: 'Vendedor faltou', variant: 'destructive' },
  rescheduled: { label: 'Remarcada', variant: 'secondary' },
};

export default function MeetingsStatDialog({
  open,
  onOpenChange,
  filterKey,
  dateRange,
  userId,
  clientId,
  currentUserId,
  clientNames,
}: MeetingsStatDialogProps) {
  const { data: meetings = [], isLoading } = useQuery({
    queryKey: ['meetings-stat-dialog', filterKey, dateRange, userId, clientId, currentUserId],
    queryFn: async () => {
      if (!filterKey) return [];

      let query = supabase
        .from('meetings')
        .select('id, guest_name, guest_company, guest_email, scheduled_at, status, client_id');

      if (dateRange) {
        query = query
          .gte('scheduled_at', dateRange.from.toISOString())
          .lte('scheduled_at', dateRange.to.toISOString());
      }

      if (userId === 'mine' && currentUserId) {
        query = query.or(`performer_user_id.eq.${currentUserId},scheduled_by_user_id.eq.${currentUserId}`);
      } else if (userId !== 'all' && userId !== 'mine') {
        query = query.or(`performer_user_id.eq.${userId},scheduled_by_user_id.eq.${userId}`);
      }

      if (clientId !== 'all') {
        query = query.eq('client_id', clientId);
      }

      if (filterKey === 'completed') {
        query = query.eq('status', 'completed');
      } else if (filterKey === 'pending') {
        query = query.in('status', ['scheduled', 'pending']);
      } else if (filterKey === 'noShow') {
        query = query.eq('status', 'no_show');
      } else if (filterKey === 'salesRepMissed') {
        query = query.eq('status', 'sales_rep_missed');
      } else if (filterKey === 'rescheduled') {
        query = query.eq('status', 'rescheduled');
      }

      query = query.order('scheduled_at', { ascending: false }).limit(200);

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: open && !!filterKey,
  });

  const isCompaniesView = filterKey === 'companies';

  const companiesData = isCompaniesView
    ? Array.from(
        meetings.reduce((map, m) => {
          const key = m.guest_company?.trim().toLowerCase();
          if (!key) return map;
          if (!map.has(key)) {
            map.set(key, { name: m.guest_company!, count: 0 });
          }
          map.get(key)!.count++;
          return map;
        }, new Map<string, { name: string; count: number }>())
      )
        .map(([, v]) => v)
        .sort((a, b) => b.count - a.count)
    : [];

  const statusBadge = (status: string | null) => {
    const s = status === 'scheduled' || !status ? 'pending' : status;
    const info = STATUS_MAP[s] || { label: s, variant: 'outline' as const };
    return <Badge variant={info.variant}>{info.label}</Badge>;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>{filterKey ? FILTER_LABELS[filterKey] : ''}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          {isLoading ? (
            <div className="space-y-3 p-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : isCompaniesView ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead className="text-right">Reuniões</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companiesData.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={2} className="text-center text-muted-foreground py-8">
                      Nenhuma empresa encontrada
                    </TableCell>
                  </TableRow>
                ) : (
                  companiesData.map((c) => (
                    <TableRow key={c.name}>
                      <TableCell className="font-medium">{c.name}</TableCell>
                      <TableCell className="text-right">{c.count}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Contato</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {meetings.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                      Nenhuma reunião encontrada
                    </TableCell>
                  </TableRow>
                ) : (
                  meetings.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-medium">{m.guest_company || '—'}</TableCell>
                      <TableCell>{m.guest_name || '—'}</TableCell>
                      <TableCell>{(m.client_id && clientNames[m.client_id]) || '—'}</TableCell>
                      <TableCell>
                        {format(new Date(m.scheduled_at), 'dd/MM/yyyy HH:mm', { locale: ptBR })}
                      </TableCell>
                      <TableCell>{statusBadge(m.status)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
