// Métricas do developer em um dia, somente leitura.
//
// Usado ao abrir um check-in/check-out pelo histórico (visualizar e editar).
// As métricas não moram no log: elas são da pessoa e somam o que o TIME
// declarou naquele dia (ver src/lib/devMetricSources.ts). Por isso são buscadas
// por (usuário, data) e aparecem mesmo em um log sem check-out — o número dos
// outros já existe antes de você fechar o seu dia.

import { useEffect, useState } from 'react';
import { Label } from '@/components/ui/label';
import { Loader2, Target } from 'lucide-react';
import { type DevMetricDay, devMetricLabel, loadDevMetricsForDay } from '@/lib/devMetricSources';
import { DevMetricAccountsTable } from '@/components/checkin/DevMetricAccountsTable';

interface Props {
  userId?: string | null;
  logDate?: string | null;
}

export function DevMetricsPanel({ userId, logDate }: Props) {
  const [metrics, setMetrics] = useState<DevMetricDay[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!userId || !logDate) {
      setMetrics([]);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setFailed(false);
    loadDevMetricsForDay(userId, logDate)
      .then((rows) => {
        if (!cancelled) setMetrics(rows);
      })
      .catch((e) => {
        console.error('Erro ao carregar métricas do developer:', e);
        if (!cancelled) {
          setMetrics([]);
          setFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, logDate]);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" />
        Carregando métricas...
      </div>
    );
  }

  // Falha é dita em voz alta: lista vazia silenciosa faz parecer que não há
  // métrica configurada quando na verdade a busca quebrou.
  if (failed) {
    return (
      <div className="border-t pt-3 text-xs text-destructive">
        Não foi possível carregar as métricas deste dia.
      </div>
    );
  }

  if (metrics.length === 0) return null;

  return (
    <div className="space-y-2 border-t pt-3">
      <Label className="flex items-center gap-2 text-sm">
        <Target className="h-4 w-4" />
        Métricas
        <span className="text-xs font-normal text-muted-foreground">
          (declaradas pelo time, todas as contas)
        </span>
      </Label>
      {metrics.map((m) => {
        const below = m.target !== null && m.value < m.target;
        return (
          <div key={m.id} className="rounded-lg bg-muted px-3 py-2">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{devMetricLabel(m)}</div>
                <div className="text-[11px] text-muted-foreground">
                  {m.target !== null ? `Meta do dia: ${m.target}` : 'Sem meta — acompanhamento'}
                </div>
              </div>
              {m.resolved ? (
                <span
                  className={`shrink-0 text-lg font-semibold tabular-nums ${
                    below ? 'text-destructive' : ''
                  }`}
                >
                  {m.value}
                  {m.target !== null && (
                    <span className="text-xs font-normal text-muted-foreground"> / {m.target}</span>
                  )}
                </span>
              ) : (
                <span className="shrink-0 text-xs text-destructive">não foi possível calcular</span>
              )}
            </div>

            {/* Leads validados vem por conta e pede tabela; as demais métricas
                continuam como linhas pessoa/valor. */}
            {m.accounts ? (
              <DevMetricAccountsTable accounts={m.accounts} />
            ) : m.breakdown.length > 0 ? (
              <div className="mt-1.5 space-y-0.5 border-t pt-1.5">
                {m.breakdown.map((c) => (
                  <div key={c.userId} className="flex items-center gap-2 text-[11px]">
                    <span className="flex-1 truncate text-muted-foreground">{c.name}</span>
                    <span className="shrink-0 tabular-nums">{c.value}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
