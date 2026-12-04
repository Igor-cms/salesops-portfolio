import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ExternalLink, Loader2, AlertTriangle, CalendarClock } from 'lucide-react';
import { useTodayAlerts, type TodayAlert } from '@/hooks/sales-planning/useTodayAlerts';

interface Props {
  clientId: string;
  pipelineId: string;
}

const TYPE_LABELS: Record<TodayAlert['type'], string> = {
  meeting_today: 'Reunião hoje',
  meeting_tomorrow: 'Reunião amanhã',
  proposal_stalled: 'Proposta parada',
  response_no_followup: 'Sem follow-up',
  deal_stagnant: 'Deal estagnado',
  no_first_contact: 'Sem primeiro contato',
};

const TYPE_VARIANT: Record<TodayAlert['type'], 'default' | 'destructive' | 'secondary' | 'outline'> = {
  meeting_today: 'default',
  meeting_tomorrow: 'secondary',
  proposal_stalled: 'destructive',
  response_no_followup: 'destructive',
  deal_stagnant: 'outline',
  no_first_contact: 'secondary',
};

export function TodayTab({ clientId, pipelineId }: Props) {
  const { data, isLoading } = useTodayAlerts(clientId, pipelineId);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Calculando alertas…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <CalendarClock className="h-4 w-4" />
            Gap diário — entrada de novos deals
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Hoje</div>
              <div className="text-2xl font-semibold">{data?.gap.new_deals_today ?? 0}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Média 14d</div>
              <div className="text-2xl font-semibold">{data?.gap.avg_new_deals_per_day_last_14d ?? 0}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Déficit</div>
              <div className={`text-2xl font-semibold ${(data?.gap.deficit ?? 0) > 0 ? 'text-destructive' : 'text-emerald-500'}`}>
                {data?.gap.deficit ?? 0}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Alertas priorizados ({data?.alerts.length ?? 0})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!data || data.alerts.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              Nenhum alerta no momento. Bom trabalho! 🎯
            </p>
          ) : (
            <div className="space-y-2">
              {data.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between p-3 rounded-md bg-muted/30 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={TYPE_VARIANT[alert.type]} className="text-[10px]">
                        {TYPE_LABELS[alert.type]}
                      </Badge>
                      <span className="font-medium text-sm truncate">{alert.deal_title}</span>
                      {alert.organization && (
                        <span className="text-xs text-muted-foreground">· {alert.organization}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                      <span>{alert.suggested_action}</span>
                      <span>· {alert.due_label}</span>
                      {alert.amount ? (
                        <span>
                          ·{' '}
                          {alert.amount.toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                            maximumFractionDigits: 0,
                          })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {alert.pipedrive_url && (
                    <Button variant="ghost" size="icon" asChild>
                      <a href={alert.pipedrive_url} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
