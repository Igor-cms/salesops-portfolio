// Reunião Semanal — nova estrutura, POR CONTA.
//
// Pauta na ordem da tela: tendência de receita 3 meses → receita semana/mês e
// pedidos (meta + projetado) → quebra por funil (pedidos da semana + plano de
// ação por funil) e week-over-week → bloco New Clients (marcadas, leads,
// realizadas/no-show) → check-outs da semana dos SDRs da conta.
import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AccountReviewCards } from '@/components/weekly-review/AccountReviewCards';
import { TechCheckoutsWeek } from '@/components/weekly-review/TechCheckoutsWeek';
import { useActiveAccounts, useWeeklyAccountReview } from '@/hooks/useWeeklyAccount';
import { useWeeklyTechReview } from '@/hooks/useWeeklyTech';

// Opção especial do dropdown: visão do time TECH (developers), que não é uma
// conta — mostra as tarefas da semana de cada dev em vez de metas comerciais.
const TECH_OPTION = '__tech__';

export function WeeklyAccountView({ referenceDate }: { referenceDate?: string } = {}) {
  const { data: accounts = [], isLoading: loadingAccounts } = useActiveAccounts();
  const [clientId, setClientId] = useState<string | null>(null);

  // Seleciona a primeira conta assim que a lista chega.
  useEffect(() => {
    if (!clientId && accounts.length > 0) setClientId(accounts[0].id);
  }, [accounts, clientId]);

  const isTech = clientId === TECH_OPTION;
  const {
    data,
    isLoading,
    refetch: refetchAccount,
    isFetching: fetchingAccount,
  } = useWeeklyAccountReview(isTech ? null : clientId, referenceDate);
  const {
    data: techData,
    isLoading: loadingTech,
    refetch: refetchTech,
    isFetching: fetchingTech,
  } = useWeeklyTechReview(isTech, referenceDate);

  // Atualiza a query ativa (conta ou Tech) — mesmo comportamento do botão de
  // refresh da apresentação diária: recarrega os dados sem F5, mostrando
  // check-outs feitos durante a reunião.
  const refresh = () => (isTech ? refetchTech() : refetchAccount());
  const isFetching = isTech ? fetchingTech : fetchingAccount;

  if (loadingAccounts) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        Carregando contas…
      </div>
    );
  }

  return (
    <div className="space-y-4 overflow-auto pb-6">
      {/* Cabeçalho: conta + semana */}
      <div className="flex flex-wrap items-center gap-3">
        <Select value={clientId ?? undefined} onValueChange={setClientId}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Conta" />
          </SelectTrigger>
          <SelectContent>
            {accounts.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
            <SelectItem value={TECH_OPTION}>Tech</SelectItem>
          </SelectContent>
        </Select>
        {isTech && techData && (
          <p className="text-sm text-muted-foreground">
            Semana{' '}
            <span className="tabular-nums">
              {techData.weekStart.slice(8, 10)}/{techData.weekStart.slice(5, 7)}–
              {techData.reviewWeekEnd.slice(8, 10)}/{techData.reviewWeekEnd.slice(5, 7)}
            </span>
          </p>
        )}
        {!isTech && data && (
          <p className="text-sm text-muted-foreground">
            Semana {data.weekIndex} ·{' '}
            <span className="tabular-nums">
              {data.weekStart.slice(8, 10)}/{data.weekStart.slice(5, 7)}–
              {data.reviewWeekEnd.slice(8, 10)}/{data.reviewWeekEnd.slice(5, 7)}
            </span>{' '}
            · <span className="capitalize">{data.monthLabel}</span>
          </p>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          onClick={() => refresh()}
          disabled={isFetching}
          title="Atualizar dados (mostra check-outs feitos durante a reunião)"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {isTech ? (
        loadingTech || !techData ? (
          <div className="flex h-64 items-center justify-center text-muted-foreground">
            Fechando a semana do time Tech…
          </div>
        ) : (
          <TechCheckoutsWeek devs={techData.devs} />
        )
      ) : isLoading || !data ? (
        <div className="flex h-64 items-center justify-center text-muted-foreground">
          Fechando a semana com os dados do sistema…
        </div>
      ) : (
        <AccountReviewCards data={data} />
      )}
    </div>
  );
}
