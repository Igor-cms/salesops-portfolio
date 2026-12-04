import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Compass, LifeBuoy } from 'lucide-react';

// Blocos extras do modo Semanal/Mensal da reunião (decisão 2026-07-06):
// na conta, além dos cards, mostrar as DECISÕES ESTRATÉGICAS do mês
// (monthly_decisions do planning vigente) e os TICKETS DE SUPORTE abertos.

const TICKET_STATUS: Record<string, string> = {
  open: 'Aberto',
  in_progress: 'Em andamento',
  waiting_client: 'Aguardando cliente',
};

export function AccountStrategicExtras({ clientId }: { clientId: string }) {
  const { data } = useQuery({
    queryKey: ['account-strategic-extras', clientId],
    queryFn: async () => {
      const now = new Date();
      const [planningRes, ticketsRes] = await Promise.all([
        (supabase as any)
          .from('monthly_planning')
          .select('id')
          .eq('client_id', clientId)
          .eq('year', now.getFullYear())
          .eq('month', now.getMonth() + 1)
          .maybeSingle(),
        (supabase as any)
          .from('support_tickets')
          .select('id, title, status, priority')
          .eq('client_id', clientId)
          .in('status', ['open', 'in_progress', 'waiting_client'])
          .order('priority', { ascending: false })
          .limit(8),
      ]);
      let decisions: { id: string; decision: string | null; recommendation: string | null }[] = [];
      if (planningRes.data?.id) {
        const { data: decs } = await (supabase as any)
          .from('monthly_decisions')
          .select('id, decision, recommendation')
          .eq('planning_id', planningRes.data.id)
          .order('sort_order');
        decisions = decs || [];
      }
      return { decisions, tickets: ticketsRes.data || [] };
    },
  });

  const decisions = data?.decisions ?? [];
  const tickets = data?.tickets ?? [];
  if (decisions.length === 0 && tickets.length === 0) return null;

  return (
    <div className="grid grid-cols-2 gap-4">
      {decisions.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <p className="mb-2 text-base font-medium flex items-center gap-2">
            <Compass className="h-4 w-4" />
            Decisões estratégicas do mês
          </p>
          <div className="space-y-2">
            {decisions.map(d => (
              <div key={d.id} className="border-t pt-2 first:border-t-0 first:pt-0 text-sm">
                <p>{d.decision}</p>
                {d.recommendation && (
                  <p className="text-xs text-muted-foreground mt-0.5">{d.recommendation}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {tickets.length > 0 && (
        <div className={`rounded-xl border bg-card p-4 ${decisions.length === 0 ? 'col-span-2' : ''}`}>
          <p className="mb-2 text-base font-medium flex items-center gap-2">
            <LifeBuoy className="h-4 w-4" />
            Suporte em aberto ({tickets.length})
          </p>
          <div className="space-y-2">
            {tickets.map((t: any) => (
              <div key={t.id} className="flex items-center justify-between gap-2 border-t pt-2 first:border-t-0 first:pt-0 text-sm">
                <span className="truncate">{t.title}</span>
                <Badge variant={t.priority === 'urgent' || t.priority === 'high' ? 'destructive' : 'secondary'} className="shrink-0 text-[10px]">
                  {TICKET_STATUS[t.status] || t.status}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
