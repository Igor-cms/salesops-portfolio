import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useViewAs } from '@/contexts/ViewAsContext';
import { useClient, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useCopilotQueue, dismissCopilotItem, BUCKET_LABELS, CopilotBucket, CopilotQueueItem, CopilotDeal } from '@/hooks/useCopilotQueue';
import { CopilotIntent, CopilotSuggestion } from '@/hooks/useCopilotSuggest';
import { CopilotCapture } from '@/hooks/useCopilotCaptures';
import { CopilotCard } from '@/components/copilot/CopilotCard';
import { CopilotCapturePanel } from '@/components/copilot/CopilotCapturePanel';
import { CopilotDealSearch, type DealSearchResult } from '@/components/copilot/CopilotDealSearch';
import { useCopilotActivityTypes } from '@/hooks/useCopilotActivityTypes';
import { useCopilotExistingSuggestions } from '@/hooks/useCopilotExistingSuggestions';
import { CopilotStats } from '@/components/copilot/CopilotStats';
import { CopilotCoachPanel } from '@/components/copilot/CopilotCoachPanel';
import { CopilotSignatureDialog } from '@/components/copilot/CopilotSignatureDialog';
import { CopilotFocusBar } from '@/components/copilot/CopilotFocusBar';
import { CopilotFocusListDialog } from '@/components/copilot/CopilotFocusListDialog';
import { useCopilotFocus, type CopilotFocus } from '@/hooks/useCopilotFocus';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Link } from 'react-router-dom';
import { RefreshCw, Zap, PartyPopper, UserRound, X, ClipboardPaste, Filter, BarChart3, ArrowDownUp, Sparkles, Loader2, ListChecks } from 'lucide-react';
import { PIPEDRIVE_ACTIVITY_TYPES, activityTypeLabel } from '@/hooks/useActivitiesStatus';
import { MultiSelectFilter } from '@/components/copilot/MultiSelectFilter';
import { formatCopilotDate } from '@/lib/copilotDates';
import { useCopilotGenerations, GenStatus } from '@/hooks/useCopilotGenerations';

const STATUS_DOT: Record<GenStatus, { className: string; title: string }> = {
  generating: { className: 'bg-amber-400 animate-pulse', title: 'Gerando mensagem...' },
  ready: { className: 'bg-green-500', title: 'Mensagem pronta' },
  error: { className: 'bg-destructive', title: 'Erro ao gerar' },
};

type SortKey = 'priority' | 'oldest' | 'newest' | 'stalled' | 'value';
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'priority', label: 'Prioridade (padrão)' },
  { value: 'oldest', label: 'Mais antigas primeiro' },
  { value: 'newest', label: 'Mais recentes primeiro' },
  { value: 'stalled', label: 'Deals mais parados' },
  { value: 'value', label: 'Maior valor' },
];

const BUCKET_BADGE_VARIANT: Record<CopilotBucket, 'destructive' | 'default' | 'secondary' | 'outline'> = {
  overdue: 'destructive',
  today: 'default',
  no_activity: 'secondary',
  upcoming: 'outline',
};

function queueItemTitle(item: CopilotQueueItem) {
  if (item.activity) {
    return (
      item.activity.subject ||
      activityTypeLabel(item.activity.type) ||
      'Atividade'
    );
  }
  return item.deal?.title || 'Deal';
}

// Vendedores (usuários do Pipedrive) da conta — para o Owner/manager "operar como"
function usePipedriveUsers(clientId: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['pipedrive-users', clientId],
    enabled: !!clientId && enabled,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('pipedrive_users')
        .select('pipedrive_id, name, email')
        .eq('client_id', clientId)
        .eq('active_flag', true)
        .order('name');
      if (error) throw error;
      return (data || []) as { pipedrive_id: string; name: string | null; email: string | null }[];
    },
  });
}

// Foco vindo de uma captura pronta: o deal casado vira o cartão central,
// com a sugestão que o copilot-ingest já gerou (experiência de CRM guiada).
interface CaptureFocus {
  item: CopilotQueueItem;
  suggestion: CopilotSuggestion | null;
  captureTitle: string;
}

export default function Copilot() {
  const { profile, effectiveUserId, effectiveIsManager } = useAuth();
  const { isViewingAs, viewingAsUser } = useViewAs();
  const { selectedClient } = useClient();

  const clientId = selectedClient?.id === ALL_CLIENTS_ID ? null : selectedClient?.id;
  const pipelineId = selectedClient?.id === ALL_CLIENTS_ID ? null : selectedClient?.pipedrive_pipeline_id;
  const userEmail = isViewingAs && viewingAsUser ? viewingAsUser.email : profile?.email;

  // Gerações assíncronas (estado por item de fila, roda em paralelo)
  const gen = useCopilotGenerations(clientId ?? null);

  // "Operando como" é lembrado por conta: quem usa o Copiloto trabalha sempre
  // pelo mesmo vendedor, e reescolher a cada visita era atrito puro.
  const operatingAsKey = clientId ? `copilot_operating_as:${clientId}` : null;
  const [operatingAs, setOperatingAs] = useState<string>('self');
  const ownerOverride = operatingAs === 'self' ? null : operatingAs;
  useEffect(() => {
    if (!operatingAsKey) return;
    setOperatingAs(localStorage.getItem(operatingAsKey) || 'self');
  }, [operatingAsKey]);
  const chooseOperatingAs = useCallback((value: string) => {
    setOperatingAs(value);
    if (operatingAsKey) localStorage.setItem(operatingAsKey, value);
  }, [operatingAsKey]);
  const { data: pipedriveUsers } = usePipedriveUsers(clientId, effectiveIsManager);

  // Filtros da fila (multi-seleção): funis, etapas e tipos de atividade.
  // Lista vazia = "todos". Funil/etapa vão para a QUERY (a fila é um recorte
  // dos deals abertos, e contas grandes têm milhares — filtrar só no array já
  // cortado devolvia vazio para qualquer etapa fora da fatia carregada).
  const [filterPipelines, setFilterPipelines] = useState<string[]>([]);
  const [filterStages, setFilterStages] = useState<string[]>([]);
  const [filterTypes, setFilterTypes] = useState<string[]>([]);

  // Foco do dia: aplica o recorte do gestor assim que a tela abre, uma vez.
  // Depois disso a pessoa filtra à vontade — inclusive saindo do foco.
  const { focus: focoDoDia } = useCopilotFocus(clientId, effectiveUserId);
  const [focoAplicado, setFocoAplicado] = useState(false);
  const [listaAberta, setListaAberta] = useState(false);
  const focoSemeado = useRef<string | null>(null);

  const aplicarFoco = useCallback((f: CopilotFocus) => {
    // Com lista de contas escolhidas, ela manda: nada de funil/etapa por cima.
    const temLista = (f.dealPipedriveIds ?? []).length > 0;
    setFocoDealIds(temLista ? f.dealPipedriveIds : []);
    setFilterPipelines(temLista ? [] : (f.pipelineId ? [f.pipelineId] : []));
    setFilterStages(temLista ? [] : (f.stageIds ?? []));
    setFilterTypes([]);
    setFocoAplicado(true);
    setSelectedKey(null);
  }, []);

  const limparFoco = useCallback(() => {
    setFocoDealIds([]);
    setFilterPipelines([]);
    setFilterStages([]);
    setFocoAplicado(false);
  }, []);

  useEffect(() => {
    // Semeia uma vez por foco (troca de conta ou de dia volta a semear).
    if (!focoDoDia || focoSemeado.current === focoDoDia.id) return;
    focoSemeado.current = focoDoDia.id;
    aplicarFoco(focoDoDia);
  }, [focoDoDia, aplicarFoco]);

  // A lista de deals do foco entra na consulta junto com funil/etapa.
  const [focoDealIds, setFocoDealIds] = useState<string[]>([]);
  const queueFilters = useMemo(
    () => ({ pipelines: filterPipelines, stages: filterStages, dealIds: focoDealIds }),
    [filterPipelines, filterStages, focoDealIds],
  );
  const { queue, pipelines, stages, isLoading, refetch } = useCopilotQueue(
    clientId, effectiveUserId, userEmail, pipelineId, ownerOverride, queueFilters,
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [captureFocus, setCaptureFocus] = useState<CaptureFocus | null>(null);
  // Ordenação: 'priority' = buckets (padrão); demais = lista plana ordenada.
  const [sortBy, setSortBy] = useState<SortKey>('priority');

  const { data: accountTypes = [] } = useCopilotActivityTypes(clientId);
  // O que a conta REALMENTE usa (inclui instagram e as automações de cada
  // Pipedrive); cai no catálogo fixo enquanto a consulta não volta.
  const activityTypeOptions = useMemo(
    () =>
      accountTypes.length > 0
        ? accountTypes.map(t => ({ value: t.value, label: t.label }))
        : PIPEDRIVE_ACTIVITY_TYPES.map(t => ({ value: t.value, label: t.label })),
    [accountTypes],
  );

  // Pré-gerar as copies da fila: o vendedor abre o Copiloto e o texto já está
  // pronto, em vez de esperar 20-40s por card. Roda em pequenos lotes para não
  // estourar rate limit da IA nem o teto mensal de uma vez só.
  const [preGerando, setPreGerando] = useState<{ feitos: number; total: number } | null>(null);

  const preGerarFila = useCallback(async (itens: CopilotQueueItem[]) => {
    const alvos = itens.filter(i => i.deal?.pipedrive_id && !gen.states[i.key]?.suggestion).slice(0, 25);
    if (alvos.length === 0) {
      toast.info('Todas as copies da fila já estão prontas');
      return;
    }
    setPreGerando({ feitos: 0, total: alvos.length });
    const LOTE = 3;
    for (let i = 0; i < alvos.length; i += LOTE) {
      await Promise.all(
        alvos.slice(i, i + LOTE).map(item =>
          gen.generate(item.key, item.deal!.pipedrive_id, item.activity?.pipedrive_id ?? null),
        ),
      );
      setPreGerando({ feitos: Math.min(i + LOTE, alvos.length), total: alvos.length });
    }
    setPreGerando(null);
    toast.success(`${alvos.length} copies prontas`);
  }, [gen]);

  // Copies já escritas: semeia no estado de geração para o card abrir com a
  // mensagem da IA, exatamente como depois de "Gerar mensagem com IA". Antes o
  // card mostrava só a cadência mesmo com a copy pronta no banco — o que
  // contradizia o selo "copy pronta" da lista de prioridades.
  const dealsDaFila = useMemo(
    () => [...new Set(queue.map(i => i.deal?.pipedrive_id).filter(Boolean) as string[])],
    [queue],
  );
  const { data: copiesExistentes } = useCopilotExistingSuggestions(clientId, dealsDaFila);
  useEffect(() => {
    if (!copiesExistentes || copiesExistentes.size === 0) return;
    for (const item of queue) {
      const dealId = item.deal?.pipedrive_id;
      if (!dealId) continue;
      const pronta = copiesExistentes.get(dealId);
      // seedReady não sobrescreve o que já está em memória: uma copy recém
      // gerada ou editada na sessão continua valendo.
      if (pronta) gen.seedReady(item.key, pronta);
    }
  }, [copiesExistentes, queue, gen]);

  // Abrir um deal vindo da busca: reaproveita o mesmo "foco" das capturas —
  // monta um item de fila avulso, sem depender de o deal estar na fila.
  const openSearchedDeal = useCallback((d: DealSearchResult) => {
    const stage = d.stage_id ? stages.find(s => s.id === d.stage_id) : null;
    setCaptureFocus({
      item: {
        key: `search-${d.pipedrive_id}`,
        bucket: 'no_activity',
        activity: null,
        deal: d as unknown as CopilotDeal,
        personName: null,
        orgName: d.organization_name ?? null,
        stageName: stage?.name ?? null,
        pipelineId: stage?.pipelineId ?? null,
        pipelineName: null,
      },
      suggestion: null,
      captureTitle: [d.title, d.organization_name].filter(Boolean).join(' — ') || 'Deal',
    });
    setSelectedKey(null);
  }, [stages]);

  const stageOptions = useMemo(
    () =>
      (filterPipelines.length === 0 ? stages : stages.filter(s => s.pipelineId && filterPipelines.includes(s.pipelineId)))
        .map(s => ({ value: s.id, label: s.name })),
    [stages, filterPipelines],
  );

  const filteredQueue = useMemo(
    () =>
      queue.filter(item => {
        if (filterPipelines.length && !(item.pipelineId && filterPipelines.includes(item.pipelineId))) return false;
        if (filterStages.length && !(item.deal?.stage_id && filterStages.includes(item.deal.stage_id))) return false;
        if (filterTypes.length) {
          const matchNoActivity = filterTypes.includes('no_activity') && !item.activity;
          const matchType = item.activity?.type ? filterTypes.includes(item.activity.type) : false;
          if (!matchNoActivity && !matchType) return false;
        }
        return true;
      }),
    [queue, filterPipelines, filterStages, filterTypes],
  );
  const hasActiveFilter = filterPipelines.length > 0 || filterStages.length > 0 || filterTypes.length > 0;

  // Ordena a fila filtrada quando o critério NÃO é a prioridade por bucket.
  const sortedQueue = useMemo(() => {
    if (sortBy === 'priority') return filteredQueue;
    const arr = [...filteredQueue];
    const dueOf = (i: CopilotQueueItem) => i.activity?.due_date || '';
    const cmp: Record<Exclude<SortKey, 'priority'>, (a: CopilotQueueItem, b: CopilotQueueItem) => number> = {
      oldest: (a, b) => (dueOf(a) || '9999').localeCompare(dueOf(b) || '9999'),
      newest: (a, b) => (dueOf(b) || '').localeCompare(dueOf(a) || ''),
      stalled: (a, b) => (a.deal?.pipedrive_update_time || '').localeCompare(b.deal?.pipedrive_update_time || ''),
      value: (a, b) => (Number(b.deal?.amount) || 0) - (Number(a.deal?.amount) || 0),
    };
    return arr.sort(cmp[sortBy]);
  }, [filteredQueue, sortBy]);

  const activeItem = useMemo(() => {
    if (sortedQueue.length === 0) return null;
    return sortedQueue.find(i => i.key === selectedKey) || sortedQueue[0];
  }, [sortedQueue, selectedKey]);

  // Com prioridade: agrupa por bucket. Com outra ordenação: um grupo só (plano).
  const grouped = useMemo(() => {
    if (sortBy !== 'priority') {
      return sortedQueue.length ? [{ bucket: null as CopilotBucket | null, items: sortedQueue }] : [];
    }
    const groups: { bucket: CopilotBucket | null; items: CopilotQueueItem[] }[] = [];
    for (const item of sortedQueue) {
      const last = groups[groups.length - 1];
      if (last && last.bucket === item.bucket) last.items.push(item);
      else groups.push({ bucket: item.bucket, items: [item] });
    }
    return groups;
  }, [sortedQueue, sortBy]);

  // Captura pronta clicada → carrega deal + sugestão e foca no centro
  const openCapture = async (capture: CopilotCapture) => {
    if (!clientId || !capture.matched_deal_pipedrive_id) return;
    try {
      const [dealRes, sugRes] = await Promise.all([
        (supabase as any)
          .from('pipedrive_deals')
          .select('id, pipedrive_id, title, stage_id, person_pipedrive_id, org_pipedrive_id, next_activity_date, pipedrive_update_time, amount, currency, expected_close_date, owner_name')
          .eq('client_id', clientId)
          .eq('pipedrive_id', capture.matched_deal_pipedrive_id)
          .maybeSingle(),
        (supabase as any)
          .from('copilot_suggestions')
          .select('id, situation_summary, suggested_message, next_activity, suggested_stage_id, intent, status')
          .eq('capture_id', capture.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const deal: CopilotDeal | null = dealRes.data;
      if (!deal) {
        toast.error('Deal da captura não encontrado');
        return;
      }
      const sug = sugRes.data;
      const capStage = deal.stage_id ? stages.find(s => s.id === deal.stage_id) : null;
      const capKey = `capture-${capture.id}`;
      const capSuggestion = sug
        ? {
            id: sug.id,
            situation_summary: sug.situation_summary || '',
            suggested_message: sug.suggested_message || '',
            message_channel: 'other' as const,
            next_activity: sug.next_activity,
            suggested_stage_id: sug.suggested_stage_id ?? null,
            // Objetivo com que a mensagem foi gerada, para o seletor do card
            // não mentir depois de um reload.
            intent: (sug.intent ?? null) as CopilotIntent | null,
          }
        : null;
      if (capSuggestion) gen.seedReady(capKey, capSuggestion);
      setCaptureFocus({
        item: {
          key: capKey,
          bucket: 'no_activity',
          activity: null,
          deal,
          personName: capture.extracted?.contact_name || null,
          orgName: capture.extracted?.company_name || null,
          stageName: capStage?.name ?? null,
          pipelineId: capStage?.pipelineId ?? null,
          pipelineName: null,
        },
        suggestion: capSuggestion,
        captureTitle: capture.extracted?.contact_name
          ? [capture.extracted.contact_name, capture.extracted.company_name].filter(Boolean).join(' — ')
          : deal.title || 'Captura',
      });
      setSelectedKey(null);
    } catch {
      toast.error('Erro ao abrir a captura');
    }
  };

  if (!clientId) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Selecione um cliente para usar o Copiloto</p>
        </div>
      </AppLayout>
    );
  }

  // genState + callbacks de geração p/ um item (mesma lógica p/ fila e captura)
  const cardGenProps = (item: CopilotQueueItem) => ({
    genState: gen.states[item.key],
    onGenerate: (opts?: { feedbackText?: string; previousMessage?: string; intent?: CopilotIntent }) =>
      item.deal && gen.generate(item.key, item.deal.pipedrive_id, item.activity?.pipedrive_id ?? null, opts),
    onMessageChange: (m: string) => gen.setMessage(item.key, m),
    onDismiss: async () => {
      if (!clientId || !effectiveUserId) return;
      const kind = item.activity ? 'activity' : 'deal';
      const pid = item.activity?.pipedrive_id ?? item.deal?.pipedrive_id;
      if (!pid) return;
      try {
        await dismissCopilotItem(clientId, effectiveUserId, kind, pid);
        gen.clear(item.key);
        setSelectedKey(null);        // volta pro próximo item do topo da fila
        setCaptureFocus(null);
        toast.success('Card descartado — segue na fila só se a atividade continuar aberta no próximo sync.');
        await refetch();
      } catch {
        toast.error('Não foi possível descartar o card.');
      }
    },
  });

  const centralCard = captureFocus ? (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-md border border-primary/40 bg-primary/5 px-3 py-2">
        <span className="text-sm flex items-center gap-2">
          <ClipboardPaste className="h-4 w-4" />
          Conversa capturada: <span className="font-medium">{captureFocus.captureTitle}</span>
        </span>
        <Button variant="ghost" size="sm" onClick={() => setCaptureFocus(null)}>
          <X className="h-4 w-4 mr-1" />
          Voltar à fila
        </Button>
      </div>
      <CopilotCard
        key={captureFocus.item.key}
        item={captureFocus.item}
        clientId={clientId}
        initialSuggestion={captureFocus.suggestion}
        {...cardGenProps(captureFocus.item)}
      />
    </div>
  ) : activeItem ? (
    <CopilotCard key={activeItem.key} item={activeItem} clientId={clientId} {...cardGenProps(activeItem)} />
  ) : (
    <Card>
      <CardContent className="py-16 text-center">
        <PartyPopper className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
        <h3 className="text-lg font-medium mb-2 text-foreground">Fila zerada!</h3>
        <p className="text-muted-foreground">
          Nenhuma atividade pendente e nenhum deal sem próxima ação
          {operatingAs !== 'self'
            ? ` para ${pipedriveUsers?.find(u => u.pipedrive_id === operatingAs)?.name || 'este vendedor'}`
            : ''}{' '}
          em {selectedClient?.name}.
        </p>
      </CardContent>
    </Card>
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
              <Zap className="h-7 w-7" />
              Copiloto
            </h1>
            <p className="text-muted-foreground mt-1">
              Sua próxima atividade, com contexto e copy prontos
              {isViewingAs && viewingAsUser ? ` — vendo como ${viewingAsUser.full_name || viewingAsUser.email}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <CopilotCoachPanel clientId={clientId} clientName={selectedClient?.name} />
            <CopilotSignatureDialog clientId={clientId} clientName={selectedClient?.name} />
            {/* Owner/manager: operar a fila de qualquer vendedor da conta */}
            {effectiveIsManager && (pipedriveUsers?.length ?? 0) > 0 && (
              <Select value={operatingAs} onValueChange={v => { chooseOperatingAs(v); setSelectedKey(null); setCaptureFocus(null); }}>
                <SelectTrigger className="w-[220px]">
                  <UserRound className="h-4 w-4 mr-2 shrink-0" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="self">Minha fila</SelectItem>
                  {pipedriveUsers!.map(u => (
                    <SelectItem key={u.pipedrive_id} value={u.pipedrive_id}>
                      {u.name || u.email || u.pipedrive_id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Atualizar fila
            </Button>
            {effectiveIsManager && (
              <Button variant="outline" size="sm" asChild>
                <Link to="/copiloto/qualidade">
                  <BarChart3 className="h-4 w-4 mr-2" />
                  Qualidade
                </Link>
              </Button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6">
            <Skeleton className="h-96 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
        ) : (
          <>
          {/* Foco do dia: primeira coisa da tela, e já aplicado na fila. */}
          {clientId && (
            <CopilotFocusBar
              clientId={clientId}
              userId={effectiveUserId}
              isManager={effectiveIsManager}
              pipelines={pipelines.map(p => ({ id: p.id, name: p.name }))}
              stages={stages}
              people={(pipedriveUsers ?? []).map((u: any) => ({ id: u.user_id ?? u.id, label: u.name }))}
              aplicado={focoAplicado}
              onAplicar={aplicarFoco}
              onLimpar={limparFoco}
              acoes={
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => preGerarFila(sortedQueue)}
                    disabled={!!preGerando}
                  >
                    {preGerando
                      ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> {preGerando.feitos}/{preGerando.total}</>
                      : <><Sparkles className="h-3.5 w-3.5" /> Preparar copies</>}
                  </Button>
                </>
              }
            />
          )}
          {clientId && (
            <CopilotFocusListDialog
              clientId={clientId}
              itens={sortedQueue}
              titulo={focoDoDia?.title ?? 'fila de hoje'}
              onAbrirItem={key => { setSelectedKey(key); setCaptureFocus(null); }}
              open={listaAberta}
              onOpenChange={setListaAberta}
            />
          )}
          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] xl:grid-cols-[300px_1fr_340px] gap-6 items-start">
            {/* Fila */}
            <Card className="lg:sticky lg:top-4">
              <CardContent className="p-2 max-h-[80vh] overflow-y-auto">
                {/* Filtros: funil, etapa, tipo de atividade */}
                <div className="space-y-1.5 px-1 pb-2 border-b border-border/50 mb-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                      <Filter className="h-3 w-3" />
                      Filtros
                    </span>
                    {(hasActiveFilter || sortBy !== 'priority') && (
                      <button
                        className="text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() => { setFilterPipelines([]); setFilterStages([]); setFilterTypes([]); setSortBy('priority'); }}
                      >
                        limpar
                      </button>
                    )}
                  </div>
                  <div className="mb-2">
                    <CopilotDealSearch clientId={clientId} onPick={openSearchedDeal} />
                  </div>
                  <MultiSelectFilter
                    allLabel="Todos os funis"
                    options={pipelines.map(p => ({ value: p.id, label: p.name }))}
                    selected={filterPipelines}
                    onChange={next => { setFilterPipelines(next); setFilterStages([]); }}
                  />
                  <MultiSelectFilter
                    allLabel="Todas as etapas"
                    options={stageOptions}
                    selected={filterStages}
                    onChange={setFilterStages}
                  />
                  <MultiSelectFilter
                    allLabel="Todos os tipos"
                    options={[{ value: 'no_activity', label: 'Sem atividade (agendar)' }, ...activityTypeOptions]}
                    selected={filterTypes}
                    onChange={setFilterTypes}
                  />
                  <Select value={sortBy} onValueChange={v => setSortBy(v as SortKey)}>
                    <SelectTrigger className="h-7 text-xs">
                      <ArrowDownUp className="h-3 w-3 mr-1.5 shrink-0 opacity-60" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SORT_OPTIONS.map(o => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {hasActiveFilter && (
                    <p className="text-[11px] text-muted-foreground">
                      {sortedQueue.length} de {queue.length} itens
                    </p>
                  )}

                  {/* Working list do dia: um clique traz as atividades e deals
                      que o gestor marcou para hoje. Fica aqui embaixo dos
                      filtros porque é o ponto de partida do dia, não um
                      detalhe do texto do foco. */}
                  {focoDoDia && (
                    <Button
                      variant={focoAplicado ? 'secondary' : 'default'}
                      size="sm"
                      className="mt-1 h-8 w-full justify-start gap-1.5 text-xs"
                      onClick={() => { aplicarFoco(focoDoDia); setListaAberta(true); }}
                    >
                      <ListChecks className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Working list de hoje{focoAplicado ? ` (${sortedQueue.length})` : ''}
                      </span>
                    </Button>
                  )}
                </div>

                {sortedQueue.length === 0 ? (
                  <p className="text-xs text-muted-foreground p-2">
                    {queue.length === 0 ? 'Fila vazia.' : 'Nada bate com os filtros.'}
                  </p>
                ) : (
                  grouped.map((group, gi) => (
                    <div key={group.bucket ?? `sorted-${gi}`} className="mb-2">
                      {group.bucket && (
                        <div className="flex items-center gap-2 px-2 py-1.5">
                          <Badge variant={BUCKET_BADGE_VARIANT[group.bucket]}>
                            {BUCKET_LABELS[group.bucket]}
                          </Badge>
                          <span className="text-xs text-muted-foreground">{group.items.length}</span>
                        </div>
                      )}
                      {group.items.map(item => (
                        <button
                          key={item.key}
                          onClick={() => { setSelectedKey(item.key); setCaptureFocus(null); }}
                          className={cn(
                            'w-full text-left rounded-md px-2 py-2 transition-colors',
                            !captureFocus && activeItem?.key === item.key
                              ? 'bg-accent text-accent-foreground'
                              : 'hover:bg-accent/50',
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-sm font-medium truncate flex-1">{queueItemTitle(item)}</p>
                            {gen.states[item.key] && (
                              <span
                                className={cn('h-2 w-2 rounded-full shrink-0', STATUS_DOT[gen.states[item.key].status].className)}
                                title={STATUS_DOT[gen.states[item.key].status].title}
                              />
                            )}
                          </div>
                          {(item.personName || item.orgName) && (
                            <p className="text-xs text-muted-foreground truncate">
                              {[item.personName, item.orgName].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <div className="flex items-center gap-1.5 mt-1 min-w-0">
                            {item.stageName && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 max-w-[140px] truncate shrink">
                                {item.stageName}
                              </Badge>
                            )}
                            {item.activity?.due_date && (
                              <span className="text-[11px] text-muted-foreground shrink-0">
                                {formatCopilotDate(item.activity.due_date)}
                              </span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Cartão ativo (fila ou captura em foco) */}
            <div>{centralCard}</div>

            {/* Capturas de conversa (assíncrono) */}
            <div className="xl:sticky xl:top-4 space-y-4">
              <CopilotCapturePanel clientId={clientId} onOpenReadyCapture={openCapture} />
              {effectiveIsManager && <CopilotStats clientId={clientId} />}
            </div>
          </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
