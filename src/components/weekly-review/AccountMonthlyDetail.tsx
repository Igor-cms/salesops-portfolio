// Detalhamento por conta dentro da aba Mensal: mesmos cards da apresentação
// semanal, mas ancorados no mês selecionado na visão geral.
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AccountReviewCards } from '@/components/weekly-review/AccountReviewCards';
import { useWeeklyAccountReview } from '@/hooks/useWeeklyAccount';
import { toISODate } from '@/lib/businessDays';

interface Props {
  clientId: string;
  clientName: string;
  monthDate: Date;
  onBack: () => void;
}

// Âncora do mês: hoje quando é o mês corrente, senão o último dia do mês.
function monthAnchorIso(monthDate: Date): string {
  const today = new Date();
  const sameMonth =
    today.getFullYear() === monthDate.getFullYear() && today.getMonth() === monthDate.getMonth();
  if (sameMonth) return toISODate(today);
  return toISODate(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0));
}

export function AccountMonthlyDetail({ clientId, clientName, monthDate, onBack }: Props) {
  const anchor = monthAnchorIso(monthDate) as any;
  // scope 'monthly': receita por mês do ano, check-outs por semana do mês e
  // gráfico de leads por semana — a mesma conta, agregada para o fechamento.
  const { data, isLoading } = useWeeklyAccountReview(clientId, anchor, 'monthly');
  const monthLabel = monthDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-4 overflow-auto pb-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Voltar
        </Button>
        <h2 className="text-xl font-bold">{clientName}</h2>
        <p className="text-sm text-muted-foreground capitalize">{monthLabel}</p>
      </div>

      {isLoading || !data ? (
        <div className="flex h-64 items-center justify-center text-muted-foreground">
          Carregando os dados do mês…
        </div>
      ) : (
        <AccountReviewCards data={data} />
      )}
    </div>
  );
}
