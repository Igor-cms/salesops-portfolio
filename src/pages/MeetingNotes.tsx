import { useMemo, useState } from 'react';
import { Sparkles, Loader2, RefreshCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { ALL_CLIENTS_ID, useClient } from '@/contexts/ClientContext';
import { useMeetingNotes } from '@/hooks/useMeetingNotes';
import NewNoteForm from '@/components/meeting-notes/NewNoteForm';
import NoteCard from '@/components/meeting-notes/NoteCard';

export default function MeetingNotes() {
  const { clients: contextClients, selectedClient } = useClient();

  // Lista de clientes reais (exclui o pseudo-cliente "Todos")
  const clients = useMemo(
    () => (contextClients || []).filter((c) => c.id && c.name && c.id !== ALL_CLIENTS_ID),
    [contextClients],
  );
  const clientsMap = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients]);

  const defaultClientId = selectedClient && selectedClient.id !== ALL_CLIENTS_ID ? selectedClient.id : '';
  const [filter, setFilter] = useState<string>('all');

  const { notes, isLoading, isProcessing, fetchNotes, createAndSummarize, approveActionItem, rejectActionItem, deleteNote } =
    useMeetingNotes(filter);

  const [isSyncing, setIsSyncing] = useState(false);
  const handleDriveSync = async () => {
    setIsSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke<{
        results?: {
          ingested?: number | null;
          error?: string | null;
          client?: string | null;
        }[] | null;
      }>('drive-meeting-sync', {
        body: filter !== 'all' ? { clientId: filter } : {},
      });
      if (error) throw error;
      const results = data?.results ?? [];
      const ingested = results.reduce((acc, result) => acc + (result.ingested ?? 0), 0);
      const reconnect = results.filter((result) => result.error?.includes('Reconectar'));
      if (reconnect.length > 0) {
        toast.warning('Alguns clientes precisam reconectar o Google (escopo Drive).', {
          description: reconnect.map((result) => result.client).join(', '),
        });
      } else {
        toast.success(`Drive sincronizado: ${ingested} reunião(ões) nova(s).`);
      }
      await fetchNotes();
    } catch (error: unknown) {
      toast.error('Falha ao sincronizar Drive', {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles-for-meeting-notes'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('is_active', 'true')
        .order('full_name');
      if (error) throw error;
      return data || [];
    },
  });

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Sparkles className="h-6 w-6 text-primary" />
              Resumos de Reunião
            </h1>
            <p className="text-muted-foreground">
              Cole uma conversa, gere o resumo e transforme o que ficou pendente em tarefas.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="gap-2" onClick={handleDriveSync} disabled={isSyncing}>
              {isSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Sincronizar Drive
            </Button>
            <Select value={filter} onValueChange={setFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filtrar por cliente" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os clientes</SelectItem>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <NewNoteForm
          clients={clients}
          defaultClientId={defaultClientId}
          isProcessing={isProcessing}
          onSubmit={createAndSummarize}
        />

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : notes.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-12 text-center text-muted-foreground">
            Nenhuma reunião ainda. Cole a primeira conversa acima para começar.
          </div>
        ) : (
          <div className="space-y-4">
            {notes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                profiles={profiles}
                clientName={clientsMap.get(note.client_id)}
                onApprove={approveActionItem}
                onReject={rejectActionItem}
                onDelete={deleteNote}
              />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
