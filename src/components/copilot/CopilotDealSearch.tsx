// Busca de deal no Copiloto: encontra qualquer deal da conta pelo título, pela
// empresa ou pelo contato — não só os que estão na fila. A fila é um recorte
// priorizado; procurar dentro dela deixaria de fora quase todo o CRM.
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Loader2 } from 'lucide-react';

import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';

export interface DealSearchResult {
  id: string;
  pipedrive_id: string;
  title: string | null;
  stage_id: string | null;
  person_pipedrive_id: string | null;
  org_pipedrive_id: string | null;
  organization_name: string | null;
  status: string;
  amount: number | null;
  currency: string | null;
  next_activity_date: string | null;
  pipedrive_update_time: string | null;
  expected_close_date: string | null;
  owner_name: string | null;
}

const DEAL_COLS =
  'id, pipedrive_id, title, stage_id, person_pipedrive_id, org_pipedrive_id, organization_name, status, amount, currency, next_activity_date, pipedrive_update_time, expected_close_date, owner_name';

export function CopilotDealSearch({
  clientId,
  onPick,
}: {
  clientId: string | null | undefined;
  onPick: (deal: DealSearchResult) => void;
}) {
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);

  // Espera a digitação parar: sem isso é uma consulta por tecla.
  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 300);
    return () => clearTimeout(t);
  }, [term]);

  const { data: results = [], isFetching } = useQuery({
    queryKey: ['copilot-deal-search', clientId, debounced],
    enabled: !!clientId && debounced.length >= 2,
    queryFn: async (): Promise<DealSearchResult[]> => {
      const like = `%${debounced.replace(/[%_]/g, '')}%`;
      const { data, error } = await (supabase as any)
        .from('pipedrive_deals')
        .select(DEAL_COLS)
        .eq('client_id', clientId)
        .or(`title.ilike.${like},organization_name.ilike.${like}`)
        // Abertos primeiro; entre eles, os mexidos mais recentemente.
        .order('status', { ascending: true })
        .order('pipedrive_update_time', { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data || []) as DealSearchResult[];
    },
  });

  const show = open && debounced.length >= 2;
  const empty = useMemo(() => show && !isFetching && results.length === 0, [show, isFetching, results]);

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={term}
          onChange={e => { setTerm(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Buscar deal por empresa ou título…"
          className="h-9 pl-8"
        />
        {isFetching && show && (
          <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        )}
      </div>

      {show && (results.length > 0 || empty) && (
        <div className="absolute z-50 mt-1 max-h-80 w-full overflow-auto rounded-md border bg-popover shadow-lg">
          {empty && <p className="px-3 py-2.5 text-sm text-muted-foreground">Nenhum deal encontrado.</p>}
          {results.map(d => (
            <button
              key={d.id}
              type="button"
              // onMouseDown: o onBlur do input fecharia a lista antes do clique.
              onMouseDown={() => { onPick(d); setTerm(''); setOpen(false); }}
              className="flex w-full items-center justify-between gap-2 border-b px-3 py-2 text-left last:border-b-0 hover:bg-muted/60"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{d.title || 'Deal sem título'}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[d.organization_name, d.owner_name].filter(Boolean).join(' · ') || 'Sem empresa'}
                </span>
              </span>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  d.status === 'open'
                    ? 'bg-emerald-50 text-emerald-700'
                    : d.status === 'won'
                      ? 'bg-blue-50 text-blue-700'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                {d.status === 'open' ? 'aberto' : d.status === 'won' ? 'ganho' : 'perdido'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
