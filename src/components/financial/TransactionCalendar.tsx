import { useMemo } from 'react';
import { format, parseISO, startOfMonth, endOfMonth, eachDayOfInterval, getDay, isSameDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { ArrowUpCircle, ArrowDownCircle, Plus } from 'lucide-react';
import { Transaction } from './TransactionsTab';

interface TransactionCalendarProps {
  transactions: Transaction[];
  selectedYear: number;
  selectedMonth: number;
  onEdit: (transaction: Transaction) => void;
  onAdd: (date?: Date) => void;
}

export function TransactionCalendar({
  transactions,
  selectedYear,
  selectedMonth,
  onEdit,
  onAdd,
}: TransactionCalendarProps) {
  const calendarDays = useMemo(() => {
    const firstDay = new Date(selectedYear, selectedMonth - 1, 1);
    const lastDay = endOfMonth(firstDay);
    const days = eachDayOfInterval({ start: firstDay, end: lastDay });

    // Add padding days for the start of the month
    const startPadding = getDay(firstDay);
    const paddingDays: (Date | null)[] = Array(startPadding).fill(null);

    return [...paddingDays, ...days];
  }, [selectedYear, selectedMonth]);

  const getTransactionsForDay = (date: Date) => {
    return transactions.filter((t) => {
      const transactionDate = parseISO(t.expected_date);
      return isSameDay(transactionDate, date);
    });
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  const weekDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  return (
    <div className="space-y-4">
      {/* Week header */}
      <div className="grid grid-cols-7 gap-1">
        {weekDays.map((day) => (
          <div
            key={day}
            className="text-center text-xs font-medium text-muted-foreground py-2"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-1">
        {calendarDays.map((day, index) => {
          if (!day) {
            return <div key={`empty-${index}`} className="aspect-square" />;
          }

          const dayTransactions = getTransactionsForDay(day);
          const incomeTotal = dayTransactions
            .filter((t) => t.type === 'income' && t.status !== 'cancelled')
            .reduce((sum, t) => sum + t.amount, 0);
          const expenseTotal = dayTransactions
            .filter((t) => t.type === 'expense' && t.status !== 'cancelled')
            .reduce((sum, t) => sum + t.amount, 0);

          const isToday = isSameDay(day, new Date());

          return (
            <HoverCard key={day.toISOString()} openDelay={200}>
              <HoverCardTrigger asChild>
                <div
                  className={cn(
                    'aspect-square p-1 border rounded-lg cursor-pointer transition-colors hover:bg-accent/50',
                    isToday && 'border-primary bg-primary/5',
                    dayTransactions.length > 0 && 'bg-accent/30'
                  )}
                  onClick={() => {
                    if (dayTransactions.length === 1) {
                      onEdit(dayTransactions[0]);
                    }
                  }}
                >
                  <div className="flex flex-col h-full">
                    <span
                      className={cn(
                        'text-xs font-medium',
                        isToday && 'text-primary'
                      )}
                    >
                      {format(day, 'd')}
                    </span>

                    <div className="flex-1 flex flex-col justify-end gap-0.5 overflow-hidden">
                      {incomeTotal > 0 && (
                        <div className="flex items-center gap-0.5 text-xs">
                          <ArrowUpCircle className="h-3 w-3 text-primary shrink-0" />
                          <span className="text-primary truncate text-[10px]">
                            {formatCurrency(incomeTotal)}
                          </span>
                        </div>
                      )}
                      {expenseTotal > 0 && (
                        <div className="flex items-center gap-0.5 text-xs">
                          <ArrowDownCircle className="h-3 w-3 text-destructive shrink-0" />
                          <span className="text-destructive truncate text-[10px]">
                            {formatCurrency(expenseTotal)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </HoverCardTrigger>
              <HoverCardContent className="w-80" align="start">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold">
                      {format(day, "dd 'de' MMMM", { locale: ptBR })}
                    </h4>
                    <Button size="sm" variant="ghost" onClick={() => onAdd(day)}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  {dayTransactions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhuma transação neste dia
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {dayTransactions.map((transaction) => (
                        <div
                          key={transaction.id}
                          className="flex items-center justify-between p-2 rounded-lg border cursor-pointer hover:bg-accent/50"
                          onClick={() => onEdit(transaction)}
                        >
                          <div className="flex items-center gap-2">
                            {transaction.type === 'income' ? (
                              <ArrowUpCircle className="h-4 w-4 text-primary" />
                            ) : (
                              <ArrowDownCircle className="h-4 w-4 text-destructive" />
                            )}
                            <div>
                              <p className="text-sm font-medium truncate max-w-[150px]">
                                {transaction.description}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {transaction.category}
                              </p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p
                              className={cn(
                                'text-sm font-medium',
                                transaction.type === 'income' ? 'text-primary' : 'text-destructive'
                              )}
                            >
                              {formatCurrency(transaction.amount)}
                            </p>
                            <Badge
                              variant={
                                transaction.status === 'cancelled'
                                  ? 'destructive'
                                  : transaction.status === 'pending'
                                  ? 'secondary'
                                  : 'outline'
                              }
                              className="text-[10px]"
                            >
                              {transaction.status === 'pending' && 'Pendente'}
                              {transaction.status === 'paid' && 'Pago'}
                              {transaction.status === 'received' && 'Recebido'}
                              {transaction.status === 'cancelled' && 'Cancelado'}
                            </Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {(incomeTotal > 0 || expenseTotal > 0) && (
                    <div className="pt-2 border-t space-y-1">
                      {incomeTotal > 0 && (
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Recebimentos:</span>
                          <span className="text-primary font-medium">
                            {formatCurrency(incomeTotal)}
                          </span>
                        </div>
                      )}
                      {expenseTotal > 0 && (
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Pagamentos:</span>
                          <span className="text-destructive font-medium">
                            {formatCurrency(expenseTotal)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </HoverCardContent>
            </HoverCard>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex items-center justify-center gap-6 pt-4 border-t">
        <div className="flex items-center gap-2 text-sm">
          <ArrowUpCircle className="h-4 w-4 text-primary" />
          <span className="text-muted-foreground">Recebimento</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <ArrowDownCircle className="h-4 w-4 text-destructive" />
          <span className="text-muted-foreground">Pagamento</span>
        </div>
      </div>
    </div>
  );
}
