import { format, parseISO, isValid } from 'date-fns';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { LeadDetail } from '@/hooks/useCommissionData';
import { formatCurrency } from './commissionFormat';

interface LeadsDetailTableProps {
  leads: LeadDetail[];
  showClient?: boolean;
  clientNames?: Record<string, string>;
}

export function LeadsDetailTable({ leads, showClient = false, clientNames = {} }: LeadsDetailTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Data</TableHead>
          {showClient && <TableHead>Cliente</TableHead>}
          <TableHead>Quantidade</TableHead>
          <TableHead className="text-right">Valor</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {leads.map(lead => {
          const leadDate = parseISO(lead.date);
          return (
            <TableRow key={lead.id}>
              <TableCell className="font-medium text-foreground">
                {isValid(leadDate) ? format(leadDate, 'dd/MM/yy') : lead.date}
              </TableCell>
              {showClient && (
                <TableCell className="text-foreground">{clientNames[lead.client_id] || '-'}</TableCell>
              )}
              <TableCell className="text-foreground">{lead.count} leads</TableCell>
              <TableCell className="text-right text-success">{formatCurrency(lead.commission)}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
