// Célula de vínculo reunião↔deal no drill-down: mostra o selo de CERTEZA da
// informação (confirmado direto, confirmado via atividade, inferido por e-mail,
// sem vínculo) e permite confirmar/alterar/remover o vínculo na hora, gravando
// em meetings.pipedrive_deal_id. Após salvar, invalida a query de métricas para
// recalcular funil/etapa com o vínculo oficial.
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

export type LinkSource = 'direto' | 'atividade' | 'email' | null;

const BADGE: Record<string, { label: string; cls: string; title: string }> = {
  direto: { label: '✓ Confirmado', cls: 'bg-emerald-500/15 text-emerald-600', title: 'Vínculo oficial salvo na reunião (meetings.pipedrive_deal_id).' },
  atividade: { label: '✓ Via atividade', cls: 'bg-emerald-500/15 text-emerald-600', title: 'Confirmado pelo Pipedrive: a reunião é a atividade "meeting" anexada a este deal. Clique em Confirmar para fixar como vínculo oficial.' },
  email: { label: '? Por e-mail', cls: 'bg-amber-500/20 text-amber-700', title: 'INFERIDO (não confirmado): o e-mail do convidado bate com o person_email do deal. Pode estar errado — confirme ou altere.' },
  none: { label: 'Sem vínculo', cls: 'bg-muted text-muted-foreground', title: 'Nenhum deal vinculado — sem funil/etapa.' },
};

export function MeetingLinkEditor({
  meetingId,
  clientId,
  dealId,
  linkSource,
}: {
  meetingId: string;
  clientId: string;
  dealId: string | null;
  linkSource: LinkSource;
}) {
  const { isManager } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const badge = BADGE[linkSource ?? 'none'];

  const save = useMutation({
    mutationFn: async (newDealId: string | null) => {
      const { error } = await supabase.from('meetings').update({ pipedrive_deal_id: newDealId }).eq('id', meetingId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meeting-metrics-by-account'] });
      toast.success('Vínculo atualizado');
    },
    onError: () => toast.error('Erro ao atualizar o vínculo'),
  });

  const { data: deals = [], isLoading } = useQuery({
    queryKey: ['meeting-link-deals', clientId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pipedrive_deals')
        .select('pipedrive_id, title, organization_name, stage, status')
        .eq('client_id', clientId)
        .order('pipedrive_update_time', { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data || []) as { pipedrive_id: string; title: string | null; organization_name: string | null; stage: string | null; status: string | null }[];
    },
  });

  return (
    <div className="flex items-center justify-end gap-1.5">
      <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`} title={badge.title}>
        {badge.label}
      </span>
      {isManager && (
        <>
          {linkSource !== 'direto' && dealId && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-1.5 text-[11px]"
              disabled={save.isPending}
              onClick={() => save.mutate(dealId)}
              title="Fixar este deal como vínculo oficial da reunião"
            >
              <Check className="mr-0.5 h-3 w-3" /> Confirmar
            </Button>
          )}
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" title="Vincular a outro deal ou remover o vínculo">
                <Pencil className="mr-0.5 h-3 w-3" /> Alterar
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-96 p-0" align="end">
              <Command>
                <CommandInput placeholder="Buscar deal por título, empresa ou #id…" />
                <CommandList>
                  <CommandEmpty>{isLoading ? 'Carregando deals…' : 'Nenhum deal encontrado.'}</CommandEmpty>
                  <CommandGroup heading="Deals do cliente">
                    {deals.map((d) => (
                      <CommandItem
                        key={d.pipedrive_id}
                        value={`${d.title ?? ''} ${d.organization_name ?? ''} ${d.pipedrive_id}`}
                        onSelect={() => { save.mutate(d.pipedrive_id); setOpen(false); }}
                      >
                        <div className="flex flex-col">
                          <span className="text-sm text-foreground">{d.title || 'Sem título'}</span>
                          <span className="text-xs text-muted-foreground">
                            {[d.organization_name, d.stage, `#${d.pipedrive_id}`].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                  {dealId && (
                    <CommandGroup>
                      <CommandItem value="__remover-vinculo__" className="text-destructive" onSelect={() => { save.mutate(null); setOpen(false); }}>
                        Remover vínculo
                      </CommandItem>
                    </CommandGroup>
                  )}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </>
      )}
    </div>
  );
}
