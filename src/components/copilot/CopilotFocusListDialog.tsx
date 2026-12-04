// Lista de prioridades do dia, aberta pelo botão da faixa de foco.
//
// A faixa diz QUAL é o foco; isto mostra QUAIS contas estão nele, com o estado
// de cada uma: se já tem copy pronta, se tem atividade vencida, há quanto
// tempo está parada. É a leitura que o gestor pede na daily e que o SDR usa
// para saber por onde começar.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, FileText, Loader2, ListChecks } from 'lucide-react';

import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import type { CopilotQueueItem } from '@/hooks/useCopilotQueue';

interface Props {
  clientId: string;
  itens: CopilotQueueItem[];
  titulo: string;
  onAbrirItem: (key: string) => void;
  /** Controlado de fora: o gatilho é o botão "Working list" abaixo dos filtros. */
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
}

function diasParados(iso?: string | null): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export function CopilotFocusListDialog({
  clientId, itens, titulo, onAbrirItem, open, onOpenChange,
}: Props) {
  // Clicar numa conta fecha a lista e abre o card. Sem isso o diálogo
  // continuava por cima e parecia que o clique não tinha feito nada.
  const [abertoLocal, setAbertoLocal] = useState(false);
  const controlado = open !== undefined;
  const aberto = controlado ? open : abertoLocal;
  const setAberto = (v: boolean) => (controlado ? onOpenChange?.(v) : setAbertoLocal(v));
  const dealIds = useMemo(
    () => itens.map(i => i.deal?.pipedrive_id).filter(Boolean) as string[],
    [itens],
  );

  // Quais já têm copy pronta: evita o vendedor reabrir uma a uma para descobrir.
  const { data: comCopy = new Set<string>(), isLoading } = useQuery({
    queryKey: ['focus-list-copies', clientId, dealIds.join(',')],
    enabled: dealIds.length > 0,
    queryFn: async () => {
      const achados = new Set<string>();
      for (let i = 0; i < dealIds.length; i += 100) {
        const { data } = await (supabase as any)
          .from('copilot_suggestions')
          .select('deal_pipedrive_id')
          .eq('client_id', clientId)
          .in('deal_pipedrive_id', dealIds.slice(i, i + 100))
          // Mesma regra do card: descartada não conta como copy pronta, senão
          // o selo prometeria uma copy que o card (com razão) não mostra.
          .neq('status', 'dismissed')
          .not('suggested_message', 'is', null);
        for (const r of data || []) achados.add(String(r.deal_pipedrive_id));
      }
      return achados;
    },
  });

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      {!controlado && (
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs">
            <ListChecks className="h-3.5 w-3.5" />
            Ver lista ({itens.length})
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Prioridades de hoje — {titulo}</DialogTitle>
          <DialogDescription>
            {itens.length} conta{itens.length !== 1 ? 's' : ''} no foco. Clique para abrir a conta no
            Copiloto.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-1 overflow-y-auto">
          {isLoading && (
            <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Verificando quais já têm copy…
            </p>
          )}
          {itens.length === 0 && (
            <p className="py-3 text-sm text-muted-foreground">
              Nenhuma conta bate com o foco de hoje. Vale revisar o recorte.
            </p>
          )}
          {itens.map(item => {
            const dealId = item.deal?.pipedrive_id;
            const pronto = dealId ? comCopy.has(dealId) : false;
            const parada = diasParados(item.deal?.pipedrive_update_time);
            const vencida = item.bucket === 'overdue';
            return (
              <button
                key={item.key}
                onClick={() => { onAbrirItem(item.key); setAberto(false); }}
                className="flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left hover:bg-muted/60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {item.orgName || item.deal?.title || 'Conta sem nome'}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[item.stageName, item.activity?.subject].filter(Boolean).join(' · ') || 'Sem atividade agendada'}
                  </span>
                </span>
                {vencida && (
                  <span className="flex shrink-0 items-center gap-1 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                    <Clock className="h-3 w-3" /> vencida
                  </span>
                )}
                {parada != null && parada > 30 && !vencida && (
                  <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                    {parada}d parada
                  </span>
                )}
                <span
                  className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    pronto ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {pronto ? <CheckCircle2 className="h-3 w-3" /> : <FileText className="h-3 w-3" />}
                  {pronto ? 'copy pronta' : 'sem copy'}
                </span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
