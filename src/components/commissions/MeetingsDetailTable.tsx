import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { isNonCommissionableMeeting, type MeetingDetail } from '@/hooks/useCommissionData';
import { formatCurrency, MEETING_STATUS_LABEL } from './commissionFormat';

interface MeetingsDetailTableProps {
  meetings: MeetingDetail[];
}

export function MeetingsDetailTable({ meetings }: MeetingsDetailTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Empresa</TableHead>
          <TableHead>Contato</TableHead>
          <TableHead>Data</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Valor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {meetings.map(meeting => {
          const nonCommissionable = isNonCommissionableMeeting(meeting.status);
          const isRescheduled = meeting.status === 'rescheduled';
          const statusLabel = MEETING_STATUS_LABEL[meeting.status] || meeting.status;
          const rowTitle = nonCommissionable
            ? `Reunião não gera comissão: status "${statusLabel}". Apenas reuniões concluídas pagam comissão.`
            : undefined;
          return (
            <TableRow key={meeting.id} className={nonCommissionable ? 'opacity-60' : ''} title={rowTitle}>
              <TableCell className="font-medium text-foreground">{meeting.guest_company || '-'}</TableCell>
              <TableCell className="text-foreground">{meeting.guest_name || '-'}</TableCell>
              <TableCell className="text-foreground whitespace-nowrap">
                {format(new Date(meeting.scheduled_at), 'dd/MM/yy HH:mm')}
              </TableCell>
              <TableCell>
                <Badge variant={nonCommissionable ? (isRescheduled ? 'secondary' : 'destructive') : 'secondary'} className="text-xs">
                  {statusLabel}
                </Badge>
              </TableCell>
              <TableCell className={`text-right ${nonCommissionable ? 'text-muted-foreground' : 'text-success'}`}>
                {formatCurrency(meeting.commission)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
