import { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useClientDeals } from '@/hooks/sales-planning/useClientDeals';
import { useCalculatedRates } from '@/hooks/sales-planning/useCalculatedRates';
import { useStageHistory } from '@/hooks/sales-planning/useStageHistory';

interface Props {
  clientId: string;
  pipelineId: string;
}

function daysSince(iso?: string | null): number | null {
  if (!iso) return null;
  const ts = new Date(iso.replace(' ', 'T') + (iso.includes('Z') ? '' : 'Z')).getTime();
  if (Number.isNaN(ts)) return null;
  return Math.floor((Date.now() - ts) / 86400000);
}

export function AccountsTab({ clientId, pipelineId }: Props) {
  const { data: deals = [], isLoading } = useClientDeals(clientId, pipelineId);
  const { data: calc } = useCalculatedRates(clientId, pipelineId, '90d');
  const stages = calc?.stages ?? [];
  const stageNameById = new Map(stages.map((s) => [String(s.pipedrive_id), s.name]));

  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('open');
  const [selectedDeal, setSelectedDeal] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return deals
      .filter((d) => {
        if (statusFilter !== 'all' && d.status !== statusFilter) return false;
        if (stageFilter !== 'all' && String(d.stage_id) !== stageFilter) return false;
        if (search) {
          const q = search.toLowerCase();
          const blob = `${d.title ?? ''} ${d.organization_name ?? ''}`.toLowerCase();
          if (!blob.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = daysSince(a.pipedrive_stage_change_time) ?? 0;
        const db = daysSince(b.pipedrive_stage_change_time) ?? 0;
        return db - da;
      });
  }, [deals, search, stageFilter, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <Input
          placeholder="Buscar deal ou organização…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
        <Select value={stageFilter} onValueChange={setStageFilter}>
          <SelectTrigger className="w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os estágios</SelectItem>
            {stages.map((s) => (
              <SelectItem key={s.pipedrive_id} value={s.pipedrive_id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="open">Abertos</SelectItem>
            <SelectItem value="won">Ganhos</SelectItem>
            <SelectItem value="lost">Perdidos</SelectItem>
            <SelectItem value="all">Todos</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground ml-auto">{filtered.length} deals</span>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center h-32 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Carregando deals…
            </div>
          ) : (
            <div className="overflow-auto max-h-[70vh]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Deal</TableHead>
                    <TableHead>Estágio</TableHead>
                    <TableHead className="text-right">Dias parado</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.slice(0, 500).map((d) => {
                    const days = daysSince(d.pipedrive_stage_change_time);
                    return (
                      <TableRow
                        key={d.pipedrive_id}
                        className="cursor-pointer"
                        onClick={() => setSelectedDeal(String(d.pipedrive_id))}
                      >
                        <TableCell>
                          <div className="font-medium text-sm">{d.title ?? '(sem título)'}</div>
                          {d.organization_name && (
                            <div className="text-xs text-muted-foreground">{d.organization_name}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {d.stage_id ? stageNameById.get(String(d.stage_id)) ?? d.stage_id : '—'}
                        </TableCell>
                        <TableCell className={`text-right text-sm ${days != null && days > 14 ? 'text-destructive font-semibold' : ''}`}>
                          {days != null ? `${days}d` : '—'}
                        </TableCell>
                        <TableCell className="text-right text-sm">
                          {d.amount
                            ? Number(d.amount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
                            : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{d.owner_email ?? '—'}</TableCell>
                        <TableCell>
                          <a
                            href={`https://app.pipedrive.com/deal/${d.pipedrive_id}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground hover:text-primary" />
                          </a>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AccountHistoryDrawer
        clientId={clientId}
        dealId={selectedDeal}
        stageNameById={stageNameById}
        onClose={() => setSelectedDeal(null)}
      />
    </div>
  );
}

function AccountHistoryDrawer({
  clientId,
  dealId,
  stageNameById,
  onClose,
}: {
  clientId: string;
  dealId: string | null;
  stageNameById: Map<string, string>;
  onClose: () => void;
}) {
  const { data: history = [], isLoading } = useStageHistory(clientId, dealId);

  return (
    <Sheet open={!!dealId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Histórico do deal</SheetTitle>
        </SheetHeader>
        <div className="mt-6 space-y-3">
          {isLoading ? (
            <div className="flex items-center text-muted-foreground text-sm">
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              Carregando…
            </div>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum histórico encontrado. Sincronize na aba Safras para puxar transições.
            </p>
          ) : (
            history.map((ev) => (
              <div key={ev.id} className="border-l-2 border-muted pl-3 py-1">
                <div className="text-xs text-muted-foreground">
                  {new Date(ev.changed_at).toLocaleString('pt-BR')}
                </div>
                <div className="text-sm">
                  {ev.is_resolved_event ? (
                    <span className={ev.resolved_status === 'won' ? 'text-emerald-500' : 'text-destructive'}>
                      Status → <strong>{ev.resolved_status}</strong>
                    </span>
                  ) : (
                    <>
                      <span className="text-muted-foreground">
                        {ev.from_stage_id ? stageNameById.get(String(ev.from_stage_id)) ?? ev.from_stage_id : '(início)'}
                      </span>{' '}
                      →{' '}
                      <span className="font-medium">
                        {ev.to_stage_id ? stageNameById.get(String(ev.to_stage_id)) ?? ev.to_stage_id : '?'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
        <Button variant="ghost" onClick={onClose} className="mt-6 w-full">
          Fechar
        </Button>
      </SheetContent>
    </Sheet>
  );
}
