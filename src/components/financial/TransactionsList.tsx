import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Pencil, Trash2, MoreHorizontal, CheckCircle, Clock, XCircle, ArrowUpCircle, ArrowDownCircle } from 'lucide-react';
import { Transaction } from './TransactionsTab';
import { cn } from '@/lib/utils';

interface TransactionsListProps {
  transactions: Transaction[];
  onEdit: (transaction: Transaction) => void;
  onDelete: (transaction: Transaction) => void;
  onStatusChange: (transaction: Transaction, status: Transaction['status']) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  salary: 'Salário',
  commission: 'Comissão',
  service: 'Serviço',
  subscription: 'Assinatura',
  equipment: 'Equipamento',
  rent: 'Aluguel',
  utilities: 'Utilidades',
  marketing: 'Marketing',
  travel: 'Viagem',
  taxes: 'Impostos',
  other: 'Outros',
};

export function TransactionsList({
  transactions,
  onEdit,
  onDelete,
  onStatusChange,
}: TransactionsListProps) {
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  const getStatusBadge = (status: string, type: string) => {
    switch (status) {
      case 'pending':
        return (
          <Badge variant="secondary">
            <Clock className="h-3 w-3 mr-1" />
            Pendente
          </Badge>
        );
      case 'paid':
      case 'received':
        return (
          <Badge variant="outline" className="border-primary/30 text-primary">
            <CheckCircle className="h-3 w-3 mr-1" />
            {type === 'income' ? 'Recebido' : 'Pago'}
          </Badge>
        );
      case 'cancelled':
        return (
          <Badge variant="destructive">
            <XCircle className="h-3 w-3 mr-1" />
            Cancelado
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Tipo</TableHead>
          <TableHead>Descrição</TableHead>
          <TableHead>Categoria</TableHead>
          <TableHead>Data Prevista</TableHead>
          <TableHead className="text-right">Valor</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-center">Ações</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {transactions.map((transaction) => (
          <TableRow key={transaction.id}>
            <TableCell>
              {transaction.type === 'income' ? (
                <div className="flex items-center gap-1 text-primary">
                  <ArrowUpCircle className="h-4 w-4" />
                  <span className="text-xs">Entrada</span>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-destructive">
                  <ArrowDownCircle className="h-4 w-4" />
                  <span className="text-xs">Saída</span>
                </div>
              )}
            </TableCell>
            <TableCell>
              <div>
                <p className="font-medium">{transaction.description}</p>
                {transaction.notes && (
                  <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                    {transaction.notes}
                  </p>
                )}
              </div>
            </TableCell>
            <TableCell>
              <Badge variant="outline">
                {CATEGORY_LABELS[transaction.category] || transaction.category}
              </Badge>
            </TableCell>
            <TableCell>
              {format(parseISO(transaction.expected_date), 'dd/MM/yyyy', { locale: ptBR })}
            </TableCell>
            <TableCell className="text-right">
              <span
                className={cn(
                  'font-medium',
                  transaction.type === 'income' ? 'text-primary' : 'text-destructive'
                )}
              >
                {formatCurrency(transaction.amount)}
              </span>
            </TableCell>
            <TableCell>{getStatusBadge(transaction.status, transaction.type)}</TableCell>
            <TableCell>
              <div className="flex items-center justify-center">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onEdit(transaction)}>
                      <Pencil className="h-4 w-4 mr-2" />
                      Editar
                    </DropdownMenuItem>
                    {transaction.status === 'pending' && (
                      <DropdownMenuItem
                        onClick={() =>
                          onStatusChange(
                            transaction,
                            transaction.type === 'income' ? 'received' : 'paid'
                          )
                        }
                      >
                        <CheckCircle className="h-4 w-4 mr-2 text-primary" />
                        Marcar como {transaction.type === 'income' ? 'recebido' : 'pago'}
                      </DropdownMenuItem>
                    )}
                    {(transaction.status === 'paid' || transaction.status === 'received') && (
                      <DropdownMenuItem
                        onClick={() => onStatusChange(transaction, 'pending')}
                      >
                        <Clock className="h-4 w-4 mr-2" />
                        Marcar como pendente
                      </DropdownMenuItem>
                    )}
                    {transaction.status !== 'cancelled' && (
                      <DropdownMenuItem
                        onClick={() => onStatusChange(transaction, 'cancelled')}
                      >
                        <XCircle className="h-4 w-4 mr-2 text-destructive" />
                        Cancelar
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      onClick={() => onDelete(transaction)}
                      className="text-destructive"
                    >
                      <Trash2 className="h-4 w-4 mr-2" />
                      Excluir
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </TableCell>
          </TableRow>
        ))}
        {transactions.length === 0 && (
          <TableRow>
            <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
              Nenhuma transação encontrada
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
