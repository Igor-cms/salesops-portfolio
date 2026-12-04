import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { FunnelStageDef } from '@/components/meetings/PipedriveFunnel';
import { PORTAL_KPIS, PORTAL_KPI_BY_KEY, type PortalKpiDef } from '@/lib/accountPortalKpis';
import { PORTAL_SECTIONS, type PortalSectionDef } from '@/lib/accountPortalSections';

const PROSPECT_PIPELINE_NAME = 'New clients';
const EXCLUDED_STAGE = 'base';
const EXCLUDED_LABEL = 'reactivation';

// Limites de data locais (sem deslocar p/ UTC), comparados contra a timestamp do banco.
function pad(n: number) {
  return String(n).padStart(2, '0');
}
function isoStart(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T00:00:00`;
}
function isoEnd(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59:59`;
}

/**
 * Busca paginada. O PostgREST corta a resposta no `db-max-rows` do projeto
 * (1000) INDEPENDENTE do .limit() pedido — contas grandes perdiam linhas em
 * silêncio (o gráfico semanal do Summit chegou a somar ~1000 de 1369 deals).
 * Sempre pagine consultas de deals que possam passar de mil linhas.
 */
export async function fetchAllRows<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const PAGE = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
  }
  return all;
}

function periodRanges() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const threeMonthStart = new Date(now);
  threeMonthStart.setMonth(threeMonthStart.getMonth() - 3);
  return {
    monthStart: isoStart(monthStart),
    now: isoEnd(now),
    threeMonthStart: isoStart(threeMonthStart),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStrategyMetrics(value: unknown): StrategyFocusMetric[] {
  let parsed = value;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((metric: unknown) => (
    isRecord(metric)
    && typeof metric.label === 'string'
    && typeof metric.expected === 'string'
    && typeof metric.actual === 'string'
      ? [{ label: metric.label, expected: metric.expected, actual: metric.actual }]
      : []
  ));
}

interface DealRow {
  amount: number | null;
  organization_name: string | null;
  pipedrive_add_time: string | null;
  pipeline_id: string | null;
  stage: string | null;
  label: string | null;
  status: string | null;
  won_date: string | null;
  won_time: string | null;
  lost_time: string | null;
}

const isBase = (d: DealRow) => (d.stage ?? '').trim().toLowerCase() === EXCLUDED_STAGE;
const isReactivation = (d: DealRow) => (d.label ?? '').toLowerCase().includes(EXCLUDED_LABEL);

/**
 * Resolve o funil "New clients" do cliente e suas etapas (ordenadas, sem "Base").
 * Usado pelo Bloco D (funil) e pela conversão do Bloco B.
 */
export function usePortalPipeline(clientId: string | null | undefined) {
  return useQuery({
    queryKey: ['portal-pipeline', clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const { data: pipelines, error: pErr } = await supabase
        .from('pipedrive_pipelines')
        .select('name, pipedrive_id, active_flag')
        .eq('client_id', clientId as string);
      if (pErr) throw pErr;

      const newClients = (pipelines || []).find(
        (p) => (p.name ?? '').trim().toLowerCase() === PROSPECT_PIPELINE_NAME.toLowerCase(),
      );
      const pipelineId: string | null = newClients?.pipedrive_id ?? null;
      if (!pipelineId) return { pipelineId: null, stages: [] as FunnelStageDef[] };

      const { data: stages, error: sErr } = await supabase
        .from('pipedrive_stages')
        .select('name, pipedrive_id, pipeline_id, stage_order, active_flag')
        .eq('client_id', clientId as string)
        .eq('pipeline_id', pipelineId);
      if (sErr) throw sErr;

      const ordered: FunnelStageDef[] = (stages || [])
        .filter((s) => (s.name ?? '').trim().toLowerCase() !== EXCLUDED_STAGE)
        .sort((a, b) => (a.stage_order ?? 0) - (b.stage_order ?? 0))
        .map((s) => ({ id: s.pipedrive_id, name: s.name, leadTime: null }));

      return { pipelineId, stages: ordered };
    },
  });
}

export type PortalMetricValues = Record<string, number | null>;

/**
 * KPIs curados do Bloco B — computados direto do Supabase espelhando as regras
 * do MeetingMetrics (exclui "Base"/"Reactivation"; conversão por won/lost_time).
 * Período "no período" = mês corrente até hoje; janelas de 3m para conversão,
 * ciclo e recompra.
 */
export function useAccountPortalMetrics(
  clientId: string | null | undefined,
  pipelineId: string | null | undefined,
) {
  return useQuery({
    queryKey: ['portal-metrics', clientId, pipelineId],
    enabled: !!clientId,
    queryFn: async (): Promise<PortalMetricValues> => {
      const { monthStart, now, threeMonthStart } = periodRanges();
      const cid = clientId as string;

      // Reuniões: período (mês) e janela 3m.
      const [meetingsMonth, meetings3m] = await Promise.all([
        supabase
          .from('meetings')
          .select('guest_company, status, resulted_in_sale, created_at')
          .eq('client_id', cid)
          .gte('created_at', monthStart)
          .lte('created_at', now),
        supabase
          .from('meetings')
          .select('status, resulted_in_sale, created_at')
          .eq('client_id', cid)
          .gte('created_at', threeMonthStart)
          .lte('created_at', now),
      ]);

      const mMonth = meetingsMonth.data || [];
      const m3m = meetings3m.data || [];
      const meetings_completed = mMonth.filter((m) => m.status === 'completed').length;
      const unique_companies = new Set(
        mMonth.map((m) => (m.guest_company ?? '').trim()).filter((c) => c.length > 0),
      ).size;
      const completed3m = m3m.filter((m) => m.status === 'completed').length;
      const saleMeetings3m = m3m.filter((m) => m.resulted_in_sale === true).length;
      const meeting_to_sale = completed3m > 0 ? saleMeetings3m / completed3m : null;

      const dealSelect =
        'amount, organization_name, pipedrive_add_time, pipeline_id, stage, label, status, won_date, won_time, lost_time';

      // Deals do funil New clients: criados no mês (prospecção), ganhos no mês,
      // e ganhos/perdidos em 3m (conversão, ciclo, recompra). Paginado: o
      // PostgREST corta em 1000 linhas mesmo com .limit() maior, e um mês de
      // conta grande já passa disso (Summit fez ~790 em julho).
      const buildDealQuery = () => supabase
        .from('pipedrive_deals')
        .select(dealSelect)
        .eq('client_id', cid)
        .eq('pipeline_id', pipelineId ?? '');
      const dealsPage = (
        apply: (q: ReturnType<typeof buildDealQuery>) => ReturnType<typeof buildDealQuery>,
      ): Promise<DealRow[]> =>
        pipelineId
          ? fetchAllRows<DealRow>((from, to) =>
              apply(buildDealQuery()).range(from, to),
            )
          : Promise.resolve([]);

      const [addsMonth, wonMonth, won3m, lost3m] = await Promise.all([
        dealsPage((q) => q.gte('pipedrive_add_time', monthStart).lte('pipedrive_add_time', now)),
        dealsPage((q) => q.eq('status', 'won').gte('won_time', monthStart).lte('won_time', now)),
        dealsPage((q) => q.eq('status', 'won').gte('won_time', threeMonthStart).lte('won_time', now)),
        dealsPage((q) => q.eq('status', 'lost').gte('lost_time', threeMonthStart).lte('lost_time', now)),
      ]);

      const adds = addsMonth.filter((d) => !isBase(d) && !isReactivation(d));
      const wonM = wonMonth.filter((d) => !isBase(d));
      const won = won3m.filter((d) => !isBase(d));
      const lost = lost3m.filter((d) => !isBase(d));

      const prospectados = adds.length;
      const sales_count = wonM.length;
      const revenue_actual = wonM.reduce((s, d) => s + (Number(d.amount) || 0), 0);

      const denom = won.length + lost.length;
      const funnel_conversion = denom > 0 ? won.length / denom : null;

      // Ciclo médio entrada→ganho (dias) sobre ganhos 3m com ambas datas.
      const cycles = won
        .map((d) => {
          if (!d.pipedrive_add_time || !d.won_time) return null;
          const ms = new Date(d.won_time).getTime() - new Date(d.pipedrive_add_time).getTime();
          return ms > 0 ? ms / 86_400_000 : null;
        })
        .filter((n): n is number => n != null);
      const lead_time = cycles.length ? cycles.reduce((a, b) => a + b, 0) / cycles.length : null;

      // Recompra: empresas com 2+ ganhos ÷ empresas que compraram (3m).
      const byCompany = new Map<string, number>();
      for (const d of won) {
        const key = (d.organization_name ?? '').trim();
        if (!key) continue;
        byCompany.set(key, (byCompany.get(key) ?? 0) + 1);
      }
      const buyers = byCompany.size;
      const reorders = Array.from(byCompany.values()).filter((n) => n >= 2).length;
      const repurchase_rate = buyers > 0 ? reorders / buyers : null;

      return {
        meetings_completed,
        unique_companies,
        prospectados,
        funnel_conversion,
        meeting_to_sale,
        sales_count,
        lead_time,
        repurchase_rate,
        revenue_actual,
        // Ainda não computados (off por padrão) — exibem "—".
        offers_made: null,
        on_time_deliverables: null,
      };
    },
  });
}

export interface PortalKpiResolved extends PortalKpiDef {
  visible: boolean;
  order: number;
}

/**
 * Config de visibilidade/ordem dos KPIs (client_portal_kpis) mesclada com o
 * registry. Sem linha cadastrada → usa defaults. Inclui mutation (managers).
 */
export function useClientPortalKpis(clientId: string | null | undefined) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['client-portal-kpis', clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('client_portal_kpis')
        .select('kpi_key, visible, sort_order')
        .eq('client_id', clientId as string);
      if (error) throw error;
      const overrides = new Map<string, { visible: boolean; sort_order: number }>(
        (data || []).map((r) => [r.kpi_key, { visible: r.visible, sort_order: r.sort_order }]),
      );
      const resolved: PortalKpiResolved[] = PORTAL_KPIS.map((def) => {
        const o = overrides.get(def.key);
        return {
          ...def,
          visible: o ? o.visible : def.defaultVisible,
          order: o ? o.sort_order : def.defaultOrder,
        };
      }).sort((a, b) => a.order - b.order);
      return resolved;
    },
  });

  const toggle = useMutation({
    mutationFn: async ({ key, visible }: { key: string; visible: boolean }) => {
      const def = PORTAL_KPI_BY_KEY[key];
      const { error } = await supabase
        .from('client_portal_kpis')
        .upsert(
          {
            client_id: clientId,
            kpi_key: key,
            visible,
            sort_order: def?.defaultOrder ?? 0,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'client_id,kpi_key' },
        );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['client-portal-kpis', clientId] }),
  });

  return { kpis: query.data ?? [], isLoading: query.isLoading, toggle };
}

export interface StrategyFocusMetric {
  label: string;
  expected: string;
  actual: string;
}

export interface StrategyFocus {
  headline: string | null;
  summary: string | null;
  metrics: StrategyFocusMetric[];
  body: string | null;
  // Blocos da revisão mensal (ver src/lib/portalNarrative.ts para os formatos).
  revenueTarget: number | null;
  targetAov: number | null;
  periodLabel: string | null;
  wins: string | null;
  gaps: string | null;
  plan: string | null;
}

export interface PortalOrder {
  id: string;
  company: string;
  amount: number;
  date: string | null; // yyyy-MM-dd
}

/**
 * Pedidos fechados no mês corrente (todos os funis — é a receita que a conta
 * enxerga, não só o New Clients). Paginado: ver fetchAllRows.
 */
export function usePortalMonthOrders(clientId: string | null | undefined) {
  return useQuery({
    queryKey: ['portal-month-orders', clientId],
    enabled: !!clientId,
    queryFn: async (): Promise<PortalOrder[]> => {
      const { monthStart, now } = periodRanges();
      const rows = await fetchAllRows<{
        id: string;
        organization_name: string | null;
        title: string | null;
        amount: number | null;
        won_date: string | null;
        won_time: string | null;
      }>((from, to) =>
        supabase
          .from('pipedrive_deals')
          .select('id, organization_name, title, amount, won_date, won_time')
          .eq('client_id', clientId as string)
          .eq('status', 'won')
          .gte('won_time', monthStart)
          .lte('won_time', now)
          .range(from, to),
      );
      return rows
        .map((r) => ({
          id: r.id,
          company: r.organization_name?.trim() || r.title?.trim() || 'Account',
          amount: Number(r.amount) || 0,
          date: r.won_date ?? (r.won_time ? r.won_time.slice(0, 10) : null),
        }))
        .sort((a, b) => b.amount - a.amount);
    },
  });
}

/** Bloco "Focus" da conta: gargalo, esperado x realizado e opções em discussão. */
export function useStrategyFocus(clientId: string | null | undefined) {
  const qc = useQueryClient();
  const queryKey = ['portal-strategy-focus', clientId];

  const query = useQuery({
    queryKey,
    enabled: !!clientId,
    queryFn: async (): Promise<StrategyFocus | null> => {
      const { data, error } = await supabase
        .from('client_strategy_focus')
        .select('headline, summary, metrics, body, revenue_target, target_aov, period_label, wins, gaps, plan')
        .eq('client_id', clientId as string)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const metrics = parseStrategyMetrics(data.metrics);
      const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
      return {
        headline: data.headline ?? null,
        summary: data.summary ?? null,
        metrics,
        body: data.body ?? null,
        revenueTarget: num(data.revenue_target),
        targetAov: num(data.target_aov),
        periodLabel: data.period_label ?? null,
        wins: data.wins ?? null,
        gaps: data.gaps ?? null,
        plan: data.plan ?? null,
      };
    },
  });

  // Merge: cada bloco salva só o campo que edita; o resto da linha fica intacto.
  const save = useMutation({
    mutationFn: async (patch: Partial<StrategyFocus>) => {
      const cur = query.data;
      const next = { ...(cur ?? {}), ...patch } as Partial<StrategyFocus>;
      const { error } = await supabase.from('client_strategy_focus').upsert(
        {
          client_id: clientId,
          headline: next.headline ?? null,
          summary: next.summary ?? null,
          metrics: next.metrics ?? [],
          body: next.body ?? null,
          revenue_target: next.revenueTarget ?? null,
          target_aov: next.targetAov ?? null,
          period_label: next.periodLabel ?? null,
          wins: next.wins ?? null,
          gaps: next.gaps ?? null,
          plan: next.plan ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'client_id' },
      );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey }),
  });

  return { focus: query.data ?? null, isLoading: query.isLoading, save };
}

export interface PortalSectionResolved extends PortalSectionDef {
  visible: boolean;
  order: number;
}

/**
 * Layout do portal por conta (client_portal_sections) mesclado com o registry:
 * quais seções o cliente vê e em que ordem. Sem linha cadastrada → defaults.
 * `setVisible` e `reorder` são mutations de manager (RLS garante).
 */
export function useClientPortalSections(clientId: string | null | undefined) {
  const qc = useQueryClient();
  const queryKey = ['client-portal-sections', clientId];

  const query = useQuery({
    queryKey,
    enabled: !!clientId,
    queryFn: async (): Promise<PortalSectionResolved[]> => {
      const { data, error } = await supabase
        .from('client_portal_sections')
        .select('section_key, visible, sort_order')
        .eq('client_id', clientId as string);
      if (error) throw error;
      const overrides = new Map<string, { visible: boolean; sort_order: number }>(
        (data || []).map((r) => [r.section_key, { visible: r.visible, sort_order: r.sort_order }]),
      );
      return PORTAL_SECTIONS.map((def) => {
        const o = overrides.get(def.key);
        return {
          ...def,
          // O cabeçalho é fixo: nunca fica invisível, mesmo com linha antiga no banco.
          visible: def.locked ? true : o ? o.visible : def.defaultVisible,
          order: o ? o.sort_order : def.defaultOrder,
        };
      }).sort((a, b) => a.order - b.order);
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey });

  const setVisible = useMutation({
    mutationFn: async ({ key, visible }: { key: string; visible: boolean }) => {
      const current = (query.data ?? []).find((s) => s.key === key);
      const { error } = await supabase.from('client_portal_sections').upsert(
        {
          client_id: clientId,
          section_key: key,
          visible,
          sort_order: current?.order ?? 0,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'client_id,section_key' },
      );
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  // Grava a ordem inteira de uma vez (a linha pode ainda não existir → upsert),
  // preservando a visibilidade atual de cada seção.
  const reorder = useMutation({
    mutationFn: async (ordered: PortalSectionResolved[]) => {
      const rows = ordered.map((s, i) => ({
        client_id: clientId,
        section_key: s.key,
        visible: s.visible,
        sort_order: (i + 1) * 10,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await supabase
        .from('client_portal_sections')
        .upsert(rows, { onConflict: 'client_id,section_key' });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  // Enquanto a config não chega (ou se a leitura falha), vale o registry — a
  // página nunca renderiza vazia esperando o layout.
  const fallback: PortalSectionResolved[] = PORTAL_SECTIONS.map((def) => ({
    ...def,
    visible: def.defaultVisible,
    order: def.defaultOrder,
  })).sort((a, b) => a.order - b.order);

  return {
    sections: query.data ?? fallback,
    isLoading: query.isLoading,
    setVisible,
    reorder,
  };
}

export interface LastMeetingNote {
  id: string;
  title: string | null;
  guest_company: string | null;
  occurred_at: string | null;
  created_at: string | null;
  summary: string | null;
  client_summary: string | null;
  client_visible: boolean;
}

/**
 * Última nota de reunião do cliente (por occurred_at). O RLS garante que o
 * cliente externo só recebe notas publicadas; a equipe recebe a mais recente
 * mesmo não publicada, para revisar/publicar.
 */
export function useLastMeetingNote(clientId: string | null | undefined) {
  return useQuery({
    queryKey: ['portal-last-meeting', clientId],
    enabled: !!clientId,
    queryFn: async (): Promise<LastMeetingNote | null> => {
      const { data, error } = await supabase
        .from('meeting_notes')
        .select('id, title, guest_company, occurred_at, created_at, summary, client_summary, client_visible')
        .eq('client_id', clientId as string)
        .order('occurred_at', { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as LastMeetingNote) ?? null;
    },
  });
}

/**
 * Histórico de notas de reunião do cliente (mais recente → antiga). O RLS já
 * entrega ao cliente externo apenas as publicadas (client_visible); a equipe
 * recebe todas. Use `publishedOnly` para, no preview "ver como cliente", filtrar
 * client-side e mostrar exatamente o que o cliente veria.
 */
export function useClientMeetingNotes(
  clientId: string | null | undefined,
  publishedOnly = false,
) {
  return useQuery({
    queryKey: ['portal-meeting-history', clientId],
    enabled: !!clientId,
    queryFn: async (): Promise<LastMeetingNote[]> => {
      const { data, error } = await supabase
        .from('meeting_notes')
        .select('id, title, guest_company, occurred_at, created_at, summary, client_summary, client_visible')
        .eq('client_id', clientId as string)
        .order('occurred_at', { ascending: false, nullsFirst: false })
        .limit(100);
      if (error) throw error;
      return (data as LastMeetingNote[]) ?? [];
    },
    select: (rows) => (publishedOnly ? rows.filter((n) => n.client_visible) : rows),
  });
}

/** Publica/edita o resumo curado de uma nota (apenas equipe). */
export function usePublishMeetingNote(clientId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: { id: string; client_visible?: boolean; client_summary?: string | null }) => {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (args.client_visible !== undefined) patch.client_visible = args.client_visible;
      if (args.client_summary !== undefined) patch.client_summary = args.client_summary;
      const { error } = await supabase.from('meeting_notes').update(patch).eq('id', args.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portal-last-meeting', clientId] });
      qc.invalidateQueries({ queryKey: ['portal-meeting-history', clientId] });
    },
  });
}
