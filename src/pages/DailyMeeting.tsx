// Reunião diária do time comercial (check-in/check-out).
//
// Uma tela por pessoa, compartilhada na chamada, com os números reais e o
// roteiro de no máximo 90 segundos. Fila global (SDRs e AEs juntos, todas as
// contas), ordenada por status: vermelhos primeiro. Visão-resumo para abrir
// e encerrar a reunião em 30 segundos.
//
// Regras do rito implementadas aqui:
//  - dados pré-carregados; ninguém digita número na chamada;
//  - impedimento se registra (com dono), não se discute;
//  - amarelo tem botão "Marcar conversa 1:1"; vermelho registra sozinho.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, LayoutGrid, MessagesSquare, RefreshCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import AppLayout from '@/components/layout/AppLayout';
import { WeeklyAccountView } from '@/components/weekly-review/WeeklyAccountView';
import { MonthlyReviewView } from '@/components/weekly-review/MonthlyReviewView';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  useDailyMeeting,
  type MeetingMode,
  type PersonEntry,
} from '@/hooks/useDailyMeeting';
import { toISODate } from '@/lib/businessDays';
import { PersonHeader } from '@/components/daily-meeting/PersonHeader';
import { SdrCard } from '@/components/daily-meeting/SdrCard';
import { AeCard } from '@/components/daily-meeting/AeCard';
import { DeveloperCard } from '@/components/daily-meeting/DeveloperCard';
import { PRESENTATION_ZOOM } from '@/components/daily-meeting/PresentationZoom';
import { ImpedimentsBar } from '@/components/daily-meeting/ImpedimentsBar';
import { TeamSummaryView, type QueueSortMode } from '@/components/daily-meeting/TeamSummaryView';

const ORDER_KEY = 'daily_meeting_order';

// Ritual (docs/simplificacao-navegacao.md): a aba "Semanal" (toda sexta) é a
// Reunião Semanal por conta (WeeklyAccountView); na última sexta do mês a view
// "Mensal" também entra. Sexta abre em Semanal por padrão.
type Ritual = 'diaria' | 'semanal' | 'mensal';

function isLastFridayOfMonth(d: Date): boolean {
  return d.getDay() === 5 && new Date(d.getTime() + 7 * 86400000).getMonth() !== d.getMonth();
}

export default function DailyMeeting() {
  const { user } = useAuth();
  const today = toISODate(new Date());
  const [searchParams] = useSearchParams();
  const lastFriday = isLastFridayOfMonth(new Date());
  const [ritual, setRitual] = useState<Ritual>(() => {
    const fromUrl = searchParams.get('ritual');
    if (fromUrl === 'semanal' || fromUrl === 'mensal' || fromUrl === 'diaria') return fromUrl;
    return new Date().getDay() === 5 ? 'semanal' : 'diaria';
  });
  // manhã = check-in; tarde = check-out (com toggle manual)
  const [mode, setMode] = useState<MeetingMode>(() =>
    new Date().getHours() < 12 ? 'checkin' : 'checkout',
  );
  const [view, setView] = useState<number | 'summary'>('summary');
  const [sortMode, setSortMode] = useState<QueueSortMode>('status');

  // Navegação de período por tipo de visão (semana e mês).
  const [weekOffset, setWeekOffset] = useState(0);
  const [monthOffset, setMonthOffset] = useState(0);

  const weekReference = useMemo(() => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + weekOffset * 7);
    return toISODate(d);
  }, [weekOffset]);

  const monthAnchor = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + monthOffset, 1, 12);
  }, [monthOffset]);

  const weekLabel = useMemo(() => {
    const d = new Date(`${weekReference}T12:00:00`);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const end = new Date(d.getTime() + 4 * 86400000);
    const fmt = (x: Date) =>
      `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}`;
    return `${fmt(d)}–${fmt(end)}`;
  }, [weekReference]);

  // A reunião era fixa em hoje, então não havia como revisitar um dia fechado.
  // Navegação só para trás: dia futuro não tem check-in para mostrar.
  const [date, setDate] = useState<string>(today);
  const shiftDay = (days: number) => {
    const d = new Date(`${date}T12:00:00`);
    d.setDate(d.getDate() + days);
    const next = toISODate(d);
    setDate(next > today ? today : next);
    setView('summary');
  };

  const { data, isLoading, isFetching, refetch } = useDailyMeeting(date, mode);
  const statusEntries = useMemo(() => data?.entries ?? [], [data]);

  // Ordem personalizada salva (app_settings.daily_meeting_order) — lista de keys.
  const { data: savedOrder, refetch: refetchOrder } = useQuery({
    queryKey: ['daily-meeting-order'],
    queryFn: async (): Promise<string[]> => {
      const { data: row } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', ORDER_KEY)
        .maybeSingle();
      return Array.isArray(row?.value) ? (row!.value as string[]) : [];
    },
    staleTime: 60_000,
  });

  // Se existe ordem salva, abre já em "Personalizada" (uma vez).
  const seededMode = useRef(false);
  useEffect(() => {
    if (!seededMode.current && savedOrder && savedOrder.length > 0) {
      seededMode.current = true;
      setSortMode('custom');
    }
  }, [savedOrder]);

  // Aplica a ordem escolhida. Em "custom", segue a ordem salva; quem não está
  // na lista (entrou depois) vai pro fim mantendo a ordem por status.
  const entries = useMemo(() => {
    if (sortMode !== 'custom' || !savedOrder || savedOrder.length === 0) return statusEntries;
    const rank = new Map(savedOrder.map((k, i) => [k, i]));
    return [...statusEntries].sort((a, b) => {
      const ra = rank.has(a.key) ? rank.get(a.key)! : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.key) ? rank.get(b.key)! : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [statusEntries, sortMode, savedOrder]);

  const dateLabel = new Date(`${date}T12:00:00`)
    .toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })
    .replace('.', '');

  const current: PersonEntry | null =
    typeof view === 'number' && entries[view] ? entries[view] : null;

  // Persiste a ordem personalizada (gestor define para o time).
  const saveOrder = useCallback(
    async (orderedKeys: string[]) => {
      const { error } = await supabase
        .from('app_settings')
        .upsert(
          { key: ORDER_KEY, value: orderedKeys, updated_at: new Date().toISOString() },
          { onConflict: 'key' },
        );
      if (error) {
        toast.error(`Erro ao salvar ordem: ${error.message}`);
        return;
      }
      refetchOrder();
    },
    [refetchOrder],
  );

  // Ao entrar em "Personalizada" sem ordem salva, semeia com a ordem atual.
  const changeSortMode = useCallback(
    (m: QueueSortMode) => {
      setSortMode(m);
      if (m === 'custom' && (!savedOrder || savedOrder.length === 0)) {
        saveOrder(statusEntries.map((e) => e.key));
      }
    },
    [savedOrder, statusEntries, saveOrder],
  );

  // --- Conversa 1:1 ---------------------------------------------------------
  const registerOneOnOne = useCallback(
    async (entry: PersonEntry, auto: boolean) => {
      const { error } = await supabase.from('one_on_one_requests').upsert(
        {
          client_id: entry.clientId,
          user_id: entry.userId,
          request_date: today,
          reason: entry.status.reason,
          status_color: entry.status.color === 'red' ? 'red' : 'yellow',
          auto_created: auto,
          created_by: auto ? null : (user?.id ?? null),
        },
        { onConflict: 'client_id,user_id,request_date', ignoreDuplicates: true },
      );
      if (error) {
        if (!auto) toast.error(`Erro ao marcar 1:1: ${error.message}`);
        return;
      }
      if (!auto) toast.success(`Conversa 1:1 registrada para ${entry.name}`);
      // Registro automático (ao abrir pessoa em vermelho) não recarrega o dia
      // inteiro — o refetch em segundo plano da navegação já cobre. Só o clique
      // manual atualiza na hora.
      if (!auto) refetch();
    },
    [today, user?.id, refetch],
  );

  // Vermelho registra a conversa automaticamente ao abrir a tela da pessoa.
  useEffect(() => {
    if (current && current.status.color === 'red' && !current.oneOnOneToday) {
      registerOneOnOne(current, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.key, current?.status.color]);

  // --- Impedimentos ---------------------------------------------------------
  const addImpediment = useCallback(
    async (
      description: string,
      ownerName: string,
      ownerUserId: string | null,
      dueDate: string | null,
    ) => {
      if (!current) return;
      const { data: inserted, error } = await supabase
        .from('impediments')
        .insert({
          client_id: current.clientId,
          user_id: current.userId,
          description,
          owner_name: ownerName,
          owner_user_id: ownerUserId,
          due_date: dueDate,
          created_by: user?.id ?? null,
        })
        .select('id')
        .single();
      if (error) {
        toast.error(`Erro ao registrar impedimento: ${error.message}`);
        return;
      }
      // Avisa o responsável (quando é um usuário do app e não é quem registrou).
      if (ownerUserId && ownerUserId !== user?.id) {
        await supabase.from('notifications').insert({
          user_id: ownerUserId,
          type: 'impediment_assigned',
          title: 'Você é responsável por um impedimento',
          message: `${current.name}: ${description}`,
          reference_id: inserted?.id ?? null,
          reference_type: 'impediment',
        } as never);
      }
      toast.success('Impedimento registrado');
      refetch();
    },
    [current, user?.id, refetch],
  );

  // Resolver impedimento inline (sem sair da reunião), no check-in ou check-out.
  const resolveImpediment = useCallback(
    async (id: string, note: string | null) => {
      const { data: updated, error } = await supabase
        .from('impediments')
        .update({ resolved_at: new Date().toISOString(), resolved_by: user?.id ?? null, resolution_note: note })
        .eq('id', id)
        .select('id');
      if (error) {
        toast.error(`Erro ao resolver: ${error.message}`);
        return;
      }
      if (!updated || updated.length === 0) {
        toast.error('Sem permissão para resolver este impedimento');
        return;
      }
      toast.success('Impedimento resolvido');
      refetch();
    },
    [user?.id, refetch],
  );

  // --- Navegação na fila ------------------------------------------------------
  // Avança IMEDIATAMENTE e recarrega em segundo plano: check-outs feitos durante
  // a fila aparecem assim que chegam, sem travar a transição na espera das ~30
  // queries do dia (era `await refetch()` antes de trocar de pessoa).
  const goToNext = useCallback(() => {
    if (typeof view !== 'number') return;
    setView((v) => (typeof v === 'number' && v + 1 < entries.length ? v + 1 : 'summary'));
    refetch();
  }, [view, entries.length, refetch]);

  // --- Navegação por teclado --------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (typeof view !== 'number') return;
      if (e.key === 'ArrowRight') setView(Math.min(view + 1, entries.length - 1));
      if (e.key === 'ArrowLeft') setView(Math.max(view - 1, 0));
      if (e.key === 'Escape') setView('summary');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, entries.length]);

  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-4rem)] flex-col gap-4 p-5">
        {/* Ritual: Diária | Semanal (toda sexta) | Mensal (última sexta) */}
        <div className="flex items-center justify-between gap-3">
          <Tabs value={ritual} onValueChange={(v) => setRitual(v as Ritual)}>
            <TabsList>
              <TabsTrigger value="diaria">Diária</TabsTrigger>
              <TabsTrigger value="semanal">Semanal</TabsTrigger>
              <TabsTrigger value="mensal" className="gap-1.5">
                Mensal
                {lastFriday && (
                  <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">
                    hoje
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Navegação de período (semanal/mensal). A diária tem a sua própria
              barra de dia logo abaixo. */}
          {ritual === 'semanal' && (
            <div className="flex items-center gap-0.5 rounded-md border px-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setWeekOffset((o) => o - 1)} title="Semana anterior">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[6.5rem] text-center text-xs tabular-nums text-muted-foreground">
                {weekOffset === 0 ? 'semana atual' : weekLabel}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setWeekOffset((o) => Math.min(0, o + 1))}
                disabled={weekOffset >= 0}
                title="Próxima semana"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              {weekOffset !== 0 && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setWeekOffset(0)}>
                  Atual
                </Button>
              )}
            </div>
          )}

          {ritual === 'mensal' && (
            <div className="flex items-center gap-0.5 rounded-md border px-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setMonthOffset((o) => o - 1)} title="Mês anterior">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[7.5rem] text-center text-xs capitalize text-muted-foreground">
                {monthAnchor.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setMonthOffset((o) => o + 1)}
                title="Próximo mês"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              {monthOffset !== 0 && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setMonthOffset(0)}>
                  Atual
                </Button>
              )}
            </div>
          )}
        </div>

        {ritual === 'semanal' && <WeeklyAccountView referenceDate={weekReference} />}
        {ritual === 'mensal' && <MonthlyReviewView monthDate={monthAnchor} />}

        {ritual === 'diaria' && (
          <>
        {/* Barra superior: modo + voltar ao resumo */}
        <div className="flex items-center justify-between">
          <Tabs value={mode} onValueChange={(v) => setMode(v as MeetingMode)}>
            <TabsList>
              <TabsTrigger value="checkin">Check-in</TabsTrigger>
              <TabsTrigger value="checkout">Check-out</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex items-center gap-2">
            {/* Navegação de dia: revisitar uma reunião fechada sem sair da tela. */}
            <div className="flex items-center gap-0.5 rounded-md border px-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => shiftDay(-1)} title="Dia anterior">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[5.5rem] text-center text-xs capitalize text-muted-foreground">
                {date === today ? 'hoje' : dateLabel}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => shiftDay(1)}
                disabled={date >= today}
                title="Próximo dia"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              {date !== today && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => { setDate(today); setView('summary'); }}>
                  Hoje
                </Button>
              )}
            </div>
            {typeof view === 'number' && (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => refetch()}
                  disabled={isFetching}
                  title="Atualizar dados (mostra check-outs feitos durante a fila)"
                >
                  <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setView('summary')}>
                  <LayoutGrid className="mr-2 h-4 w-4" /> Visão do time
                </Button>
              </>
            )}
          </div>
        </div>

        {isLoading && (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            Carregando números do time…
          </div>
        )}

        {!isLoading && view === 'summary' && (
          <TeamSummaryView
            entries={entries}
            mode={mode}
            dateLabel={dateLabel}
            sortMode={sortMode}
            onChangeSortMode={changeSortMode}
            onReorder={saveOrder}
            onStart={() => entries.length > 0 && setView(0)}
            onOpenPerson={(i) => setView(i)}
          />
        )}

        {!isLoading && current && typeof view === 'number' && (
          <div className="flex flex-1 flex-col gap-5 min-h-0">
            <PersonHeader
              entry={current}
              index={view}
              total={entries.length}
              mode={mode}
              dateLabel={dateLabel}
            />

            {/* O zoom cobre SÓ o conteúdo do developer — as tarefas, subtarefas
                e métricas, que é o que fica ilegível na transmissão. Cabeçalho
                (nome, selos) e rodapé ficam no tamanho das outras telas, senão a
                pessoa apareceria em escala diferente do resto da reunião. */}
            {current.role === 'developer' ? (
              <div
                className="flex min-h-0 flex-1 flex-col"
                style={{ zoom: PRESENTATION_ZOOM } as React.CSSProperties}
              >
                <DeveloperCard entry={current} mode={mode} />
              </div>
            ) : current.role === 'sdr' ? (
              <SdrCard entry={current} mode={mode} />
            ) : (
              <AeCard entry={current} mode={mode} />
            )}

            {/* Rodapé: impedimentos + ações */}
            <div className="flex items-center gap-4 border-t pt-4">
              <ImpedimentsBar impediments={current.impediments} tickets={current.tickets} onAdd={addImpediment} onResolve={resolveImpediment} />

              {current.status.color !== 'green' && !current.oneOnOneToday && (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => registerOneOnOne(current, false)}
                >
                  <MessagesSquare className="mr-2 h-4 w-4" /> Marcar conversa 1:1
                </Button>
              )}
              {current.oneOnOneToday && (
                <span className="text-sm text-muted-foreground">1:1 marcada para hoje</span>
              )}

              <Button
                variant="outline"
                size="lg"
                disabled={view === 0}
                onClick={() => setView(view - 1)}
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <Button
                size="lg"
                onClick={goToNext}
                disabled={isFetching}
              >
                {view + 1 < entries.length ? (
                  <>
                    Próximo
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                ) : (
                  'Encerrar fila'
                )}
              </Button>
            </div>
          </div>
        )}

        {!isLoading && typeof view === 'number' && !current && (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            Fila vazia.
          </div>
        )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
