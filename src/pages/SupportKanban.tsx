import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2, Plus, LifeBuoy } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useClient } from '@/contexts/ClientContext';
import { useSupportTickets, SupportStatus, SupportTicket } from '@/hooks/useSupportTickets';
import SupportBoard from '@/components/support/SupportBoard';
import SupportTicketDialog from '@/components/support/SupportTicketDialog';
import SupportTicketSheet from '@/components/support/SupportTicketSheet';

const ALL = '__all__';

export default function SupportKanban() {
  const { clients } = useClient();
  const [clientFilter, setClientFilter] = useState<string>(ALL);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const scopedClientId = clientFilter === ALL ? undefined : clientFilter;
  const { tickets, isLoading, updateTicket } = useSupportTickets(scopedClientId);

  const clientNames = useMemo(() => {
    const m = new Map<string, string>();
    clients.forEach((c) => m.set(c.id, c.name));
    return m;
  }, [clients]);

  // Títulos dos deals vinculados, para mostrar no card sem N requisições.
  const dealIds = useMemo(
    () => Array.from(new Set(tickets.map((t) => t.deal_pipedrive_id).filter(Boolean))) as string[],
    [tickets],
  );
  const { data: dealTitles } = useQuery({
    queryKey: ['support-deal-titles', dealIds.sort().join(',')],
    enabled: dealIds.length > 0,
    queryFn: async () => {
      // pipedrive_id repete entre clientes (cada Pipedrive numera do 1) — o
      // mapa precisa ser por (cliente, deal), senão o título de um deal de
      // OUTRO cliente com o mesmo número sobrescreve o certo.
      const { data, error } = await (supabase as any)
        .from('pipedrive_deals')
        .select('client_id, pipedrive_id, title, organization_name')
        .in('pipedrive_id', dealIds);
      if (error) throw error;
      const m = new Map<string, string>();
      (data || []).forEach((d: any) => m.set(`${d.client_id}:${d.pipedrive_id}`, d.title || d.organization_name || `Deal #${d.pipedrive_id}`));
      return m;
    },
  });

  const openTicket = (t: SupportTicket) => { setSelected(t); setSheetOpen(true); };

  const handleMove = async (ticketId: string, status: SupportStatus) => {
    await updateTicket.mutateAsync({ id: ticketId, patch: { status } });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <LifeBuoy className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-2xl font-bold">Suporte</h1>
              <p className="text-sm text-muted-foreground">Cards de suporte ligados aos deals do Pipedrive.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Select value={clientFilter} onValueChange={setClientFilter}>
              <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Todos os clientes</SelectItem>
                {clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Novo card
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : (
          <SupportBoard
            tickets={tickets}
            clientNames={clientNames}
            dealTitles={dealTitles}
            onTicketClick={openTicket}
            onMove={handleMove}
          />
        )}
      </div>

      <SupportTicketDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultClientId={scopedClientId}
      />
      <SupportTicketSheet
        ticket={selected}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        clientName={selected ? clientNames.get(selected.client_id) : undefined}
      />
    </AppLayout>
  );
}
