// Histórico da copy escrita para o deal: uma linha por mensagem, com data,
// desfecho e a primeira linha do texto. Clica e abre o resto. A ideia é dar o
// essencial para aprovar a próxima mensagem sem reler tudo — e sem esconder o
// que já foi dito ao contato.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, History, Loader2 } from 'lucide-react';

import { supabase } from '@/integrations/supabase/client';

interface CopyHistoryRow {
  id: string;
  created_at: string;
  resolved_at: string | null;
  status: string;
  situation_summary: string | null;
  suggested_message: string | null;
  final_message: string | null;
  next_activity: unknown;
}

// Desfecho da sugestão em uma palavra — é o que interessa de relance.
const STATUS_META: Record<string, { label: string; cls: string }> = {
  accepted: { label: 'enviada', cls: 'bg-emerald-50 text-emerald-700' },
  edited_accepted: { label: 'editada e enviada', cls: 'bg-amber-50 text-amber-800' },
  dismissed: { label: 'descartada', cls: 'bg-muted text-muted-foreground' },
  pending: { label: 'não enviada', cls: 'bg-muted text-muted-foreground' },
};

function firstLine(text: string): string {
  const line = text.split('\n').map(l => l.trim()).find(Boolean) ?? '';
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function CopilotCopyHistory({
  clientId,
  dealPipedriveId,
}: {
  clientId: string;
  dealPipedriveId: string | null | undefined;
}) {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setOpenIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['copilot-copy-history', clientId, dealPipedriveId],
    enabled: !!clientId && !!dealPipedriveId,
    queryFn: async (): Promise<CopyHistoryRow[]> => {
      const { data, error } = await (supabase as any)
        .from('copilot_suggestions')
        .select('id, created_at, resolved_at, status, situation_summary, suggested_message, final_message, next_activity')
        .eq('client_id', clientId)
        .eq('deal_pipedrive_id', dealPipedriveId)
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data || []) as CopyHistoryRow[];
    },
  });

  if (!dealPipedriveId) return null;

  if (isLoading) {
    return (
      <p className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando histórico…
      </p>
    );
  }

  if (rows.length === 0) {
    return (
      <p className="py-2 text-xs text-muted-foreground">
        <History className="mr-1 inline h-3.5 w-3.5" />
        Nenhuma copy escrita para este deal ainda.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <History className="h-3.5 w-3.5" />
        Copy já escrita ({rows.length})
      </p>
      <div className="divide-y rounded-md border">
        {rows.map(row => {
          const isOpen = openIds.has(row.id);
          // O que foi de fato enviado manda sobre o que a IA sugeriu.
          const sent = row.final_message?.trim() || row.suggested_message?.trim() || '';
          const meta = STATUS_META[row.status] ?? STATUS_META.pending;
          return (
            <div key={row.id}>
              <button
                type="button"
                onClick={() => toggle(row.id)}
                className="flex w-full items-center gap-2 px-2.5 py-2 text-left hover:bg-muted/50"
              >
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {fmtDate(row.resolved_at || row.created_at)}
                </span>
                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${meta.cls}`}>
                  {meta.label}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {sent ? firstLine(sent) : 'Sem mensagem registrada'}
                </span>
              </button>

              {isOpen && (
                <div className="space-y-2 bg-muted/20 px-3 py-2.5">
                  {row.situation_summary && (
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">Situação na época: </span>
                      {row.situation_summary}
                    </p>
                  )}
                  {sent ? (
                    <p className="whitespace-pre-wrap rounded border bg-card p-2.5 text-xs">{sent}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Mensagem não registrada.</p>
                  )}
                  {/* Só mostra a versão da IA quando o vendedor mexeu no texto. */}
                  {row.final_message?.trim() &&
                    row.suggested_message?.trim() &&
                    row.final_message.trim() !== row.suggested_message.trim() && (
                      <details className="text-xs">
                        <summary className="cursor-pointer text-muted-foreground">
                          Ver o que a IA tinha sugerido
                        </summary>
                        <p className="mt-1.5 whitespace-pre-wrap rounded border bg-card p-2.5 text-muted-foreground">
                          {row.suggested_message}
                        </p>
                      </details>
                    )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
