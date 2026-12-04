import { format } from 'date-fns';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { DealDetail } from '@/hooks/useCommissionData';
import { formatCurrency } from './commissionFormat';

interface DealsDetailTableProps {
  deals: DealDetail[];
  revenueTotalBonus?: number;
  showClient?: boolean;
  clientNames?: Record<string, string>;
}

export function DealsDetailTable({
  deals,
  revenueTotalBonus = 0,
  showClient = false,
  clientNames = {},
}: DealsDetailTableProps) {
  const colSpan = showClient ? 4 : 3;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Deal</TableHead>
          {showClient && <TableHead>Cliente</TableHead>}
          <TableHead>Data</TableHead>
          <TableHead className="text-right">Valor</TableHead>
          <TableHead className="text-right">Comissão</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {deals.map(deal => (
          <TableRow
            key={deal.id}
            className={deal.commission === 0 ? 'opacity-60' : ''}
            title={deal.commission === 0 ? 'Sem comissão para este deal: nenhuma regra ativa aplicável (ou usuário excluído da regra).' : undefined}
          >
            <TableCell className="font-medium text-foreground">{deal.title}</TableCell>
            {showClient && (
              <TableCell className="text-foreground">{clientNames[deal.client_id] || '-'}</TableCell>
            )}
            <TableCell className="text-foreground">
              {deal.won_date ? format(new Date(deal.won_date + 'T12:00:00'), 'dd/MM/yy') : '-'}
            </TableCell>
            <TableCell className="text-right text-foreground">
              {formatCurrency(deal.amountOriginal, deal.currency)}
            </TableCell>
            <TableCell className={`text-right ${deal.commission > 0 ? 'text-success' : 'text-muted-foreground'}`}>
              {formatCurrency(deal.commission)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      {revenueTotalBonus > 0 && (
        <TableFooter>
          <TableRow>
            <TableCell colSpan={colSpan} className="text-right text-muted-foreground italic">
              Bônus (% sobre receita total)
            </TableCell>
            <TableCell className="text-right text-success font-medium">
              {formatCurrency(revenueTotalBonus)}
            </TableCell>
          </TableRow>
        </TableFooter>
      )}
    </Table>
  );
}
