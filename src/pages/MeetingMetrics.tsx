import { Fragment, ReactNode, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  eachMonthOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isWeekend,
  max as maxDate,
  min as minDate,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  BarChart3,
  Calendar as CalendarIcon,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Percent,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';

import { toast } from 'sonner';

import AppLayout from '@/components/layout/AppLayout';
import { MetasPlanejamentoSection } from '@/components/meeting-metrics/MetasPlanejamentoSection';
import { resolveMonthlyRevenueTarget } from '@/lib/monthlyRevenueTarget';
import { classifyProspects } from '@/lib/prospectBreakdown';
import { FunnelActivities } from '@/components/meetings/FunnelActivities';
import { PipedriveFunnel, type FunnelStageDef } from '@/components/meetings/PipedriveFunnel';
import { WeekOverWeekRevenue } from '@/components/meetings/WeekOverWeekRevenue';
import { MeetingLinkEditor } from '@/components/meetings/MeetingLinkEditor';
import { getClientFiscalPeriod, hasAnyClientCycle } from '@/lib/clientCycle';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import StatsCard from '@/components/dashboard/StatsCard';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

type ClientSummary = {
  id: string;
  name: string;
  country: string | null;
  currency: string | null;
  logo_url: string | null;
  is_active: boolean;
};

type MeetingSummary = {
  id: string;
  client_id: string | null;
  guest_company: string | null;
  guest_name?: string | null;
  guest_email?: string | null;
  scheduled_at: string;
  created_at?: string | null;
  status: string;
  duration_minutes?: number | null;
  resulted_in_sale?: string | null;
  sale_recorded_at?: string | null;
  pipedrive_deal_id?: string | null;
  no_offer_reason?: string | null;
  funnel_tag?: string | null;
  pipedrive_activity_id?: string | null;
};

type DealSummary = {
  id: string;
  client_id: string;
  title: string | null;
  amount: number | null;
  organization_name: string | null;
  pipedrive_add_time: string | null;
  pipedrive_id: string;
  pipeline_id: string | null;
  stage_id: string | null;
  stage: string | null;
  label: string | null;
  status: string | null;
  won_date: string | null;
  won_time: string | null;
  person_email?: string | null;
  // Nativos do Pipedrive (réplica). Editar lost_reason dispara push via outbox.
  lost_reason?: string | null;
  lost_time?: string | null;
};

type PipelineSummary = {
  client_id: string;
  name: string;
  pipedrive_id: string;
  active_flag: boolean | null;
};

type StageSummary = {
  client_id: string;
  name: string;
  pipedrive_id: string;
  pipeline_id: string | null;
  stage_order: number | null;
  active_flag: boolean | null;
};

type StageHistorySummary = {
  client_id: string;
  deal_pipedrive_id: string;
  pipeline_id: string | null;
  to_stage_id: string | null;
  changed_at: string;
};

type MeetingActivitySummary = {
  client_id: string;
  pipedrive_id: string | null;
  type: string | null;
  done: boolean | null;
  deal_pipedrive_id: string | null;
  marked_as_done_time: string | null;
  due_date: string | null;
};

type TaskSummary = {
  id: string;
  client_id: string;
  title: string;
  due_date: string | null;
  completed_at: string | null;
  status: string | null;
};

type PlanningSummary = {
  id: string;
  client_id: string;
  year: number;
  month: number;
  revenue_target: number | null;
  aov_target: number | null;
  main_objective: string | null;
  executive_summary: string | null;
  business_days_in_month: number | null;
  what_worked: string | null;
  what_didnt_work: string | null;
  lessons_learned: string | null;
  playbook_changes: string | null;
  strategy_description: string | null;
  strategist_notes: string | null;
  expected_prospects: number | null;
  lag_time_days: number | null;
  churn_risk: string | null;
  competitive_signal: string | null;
  expansion_opportunity: string | null;
  customer_lifetime_months: number | null;
  no_offer_reason: string | null;
  offer_loss_reason: string | null;
  task_delay_reason: string | null;
  lag_leading_weeks: number | null;
  lag_focus_weeks: number | null;
  lag_revenue_weeks: number | null;
  prospects_diff_reason: string | null;
  meetings_diff_reason: string | null;
  five_whys: string | null;
  squad_attention: string | null;
  meetings_target: number | null;
  expected_prospects_new: number | null;
  expected_prospects_reprospect_cold: number | null;
  expected_prospects_reprospect_hot: number | null;
};

type MonthlyPlay = {
  id: string;
  planning_id: string;
  play: string | null;
  metric_moved: string | null;
  lag_weeks: number | null;
  sort_order: number;
};

type MonthlyDecision = {
  id: string;
  planning_id: string;
  decision: string | null;
  recommendation: string | null;
  implications: string | null;
  sort_order: number;
};

type PipelineMonthlyTarget = {
  id: string;
  client_id: string;
  pipeline_pipedrive_id: string | null;
  month: number;
  year: number;
  revenue_target: number | null;
  aov_target: number | null;
  corrective_action: string | null;
};

// Alvo efetivo de um funil no período: receita prorrateada por dias úteis;
// AOV ideal e ação corretiva vêm do mês de maior peso no range.
type EffectiveFunnelTarget = {
  revenue: number;
  aovTarget: number | null;
  correctiveAction: string | null;
};

type FunnelStageSummary = {
  id: string;
  planning_id: string;
  pipeline_id: string | null;
  stage_name: string | null;
  stage_order: number | null;
  target_conversion_rate: number | null;
  pipedrive_stage_id: string | null;
};

type GoalSummary = {
  id: string;
  client_id: string;
  user_id: string;
  year: number;
  month: number;
  monthly_meetings_target: number | null;
  weekly_meetings_target: number | null;
  daily_meetings_target: number | null;
};

type MetricsSource = {
  meetings: MeetingSummary[];
  meetings3m: MeetingSummary[];
  periodDeals: DealSummary[];
  wonDeals3m: DealSummary[];
  lostDeals3m: DealSummary[];
  deals3mAdds: DealSummary[];
  allDeals: DealSummary[];
  openDealsComplete: DealSummary[];
  meetingActivities: MeetingActivitySummary[];
  pipelines: PipelineSummary[];
  stages: StageSummary[];
  stageHistory: StageHistorySummary[];
  tasks: TaskSummary[];
  planning: PlanningSummary[];
  goals: GoalSummary[];
  unmappedMeetingsCountByCompany: Record<string, number>;
  periodStart: Date;
  periodEnd: Date;
  periodMode: 'month' | 'custom';
  // Janela das métricas "(3m)" — ver baselineWindow(). Sempre 3 meses INTEIROS.
  baselineStart: Date;
  baselineEnd: Date;
  pipelineMonthlyTargets: PipelineMonthlyTarget[];
  funnelStageTargets: FunnelStageSummary[];
  // Estruturas já prorrateadas para o período (idênticas ao mês quando mode='month').
  effectivePlanningByClient: Map<string, PlanningSummary | undefined>;
  effectiveMeetingsTargetByClient: Map<string, number>;
  effectiveFunnelTargetByClientPipeline: Map<string, EffectiveFunnelTarget>;
  monthlyPlays: MonthlyPlay[];
  monthlyDecisions: MonthlyDecision[];
};

type ClientMetric = ReturnType<typeof buildClientMetrics>;
type QueryResult<T> = { data: T[] | null; error: { message?: string } | null };

const monthOptions = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1),
  label: format(new Date(2026, index, 1), 'MMMM', { locale: ptBR }),
}));

// Formata moeda na moeda da conta (clients.currency); cai para BRL quando
// ausente ou inválida. Mantém o locale pt-BR (agrupamento/posição do símbolo) e
// cacheia um Intl.NumberFormat por código de moeda.
const currencyFormatterCache = new Map<string, Intl.NumberFormat>();
function formatCurrency(value: number, currency?: string | null) {
  const code = (currency || 'BRL').toUpperCase();
  let formatter = currencyFormatterCache.get(code);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: code, maximumFractionDigits: 0 });
    } catch {
      formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
    }
    currencyFormatterCache.set(code, formatter);
  }
  return formatter.format(value);
}

const percentFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

// Definição do card "Clientes prospectados": reproduz exatamente o filtro do
// Pipedrive — deals criados no período, dentro do pipeline "New clients",
// excluindo o stage "Base" e excluindo a label "Reactivation".
const PROSPECT_PIPELINE_NAME = 'New clients';
const PROSPECT_EXCLUDED_STAGE = 'Base';
const PROSPECT_EXCLUDED_LABEL = 'Reactivation';

// Ritmo vs. meta projetada: trend em % (seta) e cor (verde no pace, amarelo
// abaixo). Sem meta projetada → sem trend e cor neutra.
function paceTrend(actual: number, expected: number) {
  return expected > 0 ? { value: Math.round(((actual - expected) / expected) * 100) } : undefined;
}
function paceVariant(actual: number, expected: number): 'success' | 'warning' | 'primary' {
  return expected > 0 ? (actual >= expected ? 'success' : 'warning') : 'primary';
}

// Metas mensais de um cliente, indexadas por 'ano-mês', para derivar metas
// diárias/semanais (pro-rata por dias úteis do mês de cada dia da semana).
type MonthTargetInfo = {
  revenueTarget: number;
  prospectsTarget: number;
  meetingsMonthly: number;
  meetingsWeekly: number | null;
  businessDays: number;
  aovTarget: number | null;
};

type WeeklyKpiData = {
  meetings3m: MeetingSummary[];
  wonDeals3m: DealSummary[];
  prospectAdds3m: DealSummary[];
  monthInfo: Map<string, MonthTargetInfo>;
  minDate: Date;
};

// KPIs de uma semana arbitrária dentro da janela de 3 meses carregada:
// realizado (reuniões/vendas/receita/prospectados) e esperado (meta diária do
// mês de cada dia útil; "até hoje" para na data atual em semanas correntes).
function computeWeekKpis(data: WeeklyKpiData, weekStart: Date, weekEnd: Date) {
  const wonDeals = data.wonDeals3m.filter((deal) => isInRange(deal.won_time || deal.won_date, weekStart, weekEnd));
  const meetingsCreated = data.meetings3m.filter((meeting) => isInRange(meeting.created_at, weekStart, weekEnd));
  const completed = meetingsCreated.filter((meeting) => meeting.status === 'completed').length;
  const prospects = data.prospectAdds3m.filter((deal) => isInRange(deal.pipedrive_add_time, weekStart, weekEnd)).length;

  const today = endOfDay(new Date());
  let expRevenue = 0;
  let expSales = 0;
  let expMeetings = 0;
  let expProspects = 0;
  for (let d = startOfDay(weekStart); d <= weekEnd; d = addDays(d, 1)) {
    if (isWeekend(d) || d > today) continue;
    const info = data.monthInfo.get(`${d.getFullYear()}-${d.getMonth() + 1}`);
    if (!info) continue;
    const bd = info.businessDays || 22;
    const dayRevenue = info.revenueTarget / bd;
    expRevenue += dayRevenue;
    expSales += info.aovTarget ? dayRevenue / info.aovTarget : 0;
    expMeetings += info.meetingsWeekly != null ? info.meetingsWeekly / 5 : info.meetingsMonthly / bd;
    expProspects += info.prospectsTarget / bd;
  }

  return {
    salesCount: wonDeals.length,
    revenue: sumNumber(wonDeals, 'amount'),
    completed,
    marked: meetingsCreated.length,
    prospects,
    expRevenue,
    expSales,
    expMeetings,
    expProspects,
  };
}

type KpiKind = 'sales' | 'revenue' | 'meetings' | 'prospects';

// Card de KPI com granularidade própria: Mês (padrão, meta projetada até hoje)
// ou Semana (semana corrente, com ‹ › para semanas passadas dentro da janela
// de 3 meses carregada).
function KpiPeriodCard({
  kind,
  title,
  icon,
  row,
  isLoading,
  fmtMoney,
  monthSubtitleTooltip,
  onClick,
  clickHint,
}: {
  kind: KpiKind;
  title: string;
  icon: ReactNode;
  row: ClientMetric | null;
  isLoading: boolean;
  fmtMoney: (value: number) => string;
  monthSubtitleTooltip: string;
  onClick?: () => void;
  clickHint?: string;
}) {
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [offset, setOffset] = useState(0);

  // Semana ancorada em hoje, limitada ao fim do período selecionado (períodos
  // passados navegam a partir da última semana do período).
  const anchor = row ? minDate([new Date(), row.periodEnd]) : new Date();
  const weekStart = startOfWeek(addWeeks(anchor, offset), { weekStartsOn: 1 });
  const weekEnd = endOfWeek(addWeeks(anchor, offset), { weekStartsOn: 1 });
  const weekLabel = `${format(weekStart, 'dd/MM')} – ${format(weekEnd, 'dd/MM')}`;
  const prevDisabled = !row || addWeeks(weekStart, -1) < row.weeklyData.minDate;
  const isCurrentWeek = offset === 0 && new Date() <= weekEnd;

  let value: string | number = '...';
  let subtitle = '';
  let actual = 0;
  let expected = 0;
  if (!isLoading && row) {
    if (mode === 'month') {
      if (kind === 'sales') {
        actual = row.salesCount;
        expected = row.expectedSalesToDate;
        value = row.salesCount;
        subtitle = row.salesTarget
          ? `Meta p/ hoje: ${Math.round(row.expectedSalesToDate)} · mês ${Math.round(row.salesTarget)}`
          : 'Sem AOV ideal para projetar a meta';
      } else if (kind === 'revenue') {
        actual = row.revenueActual;
        expected = row.expectedRevenueToDate;
        value = fmtMoney(row.revenueActual);
        subtitle = row.revenueTarget
          ? `Meta p/ hoje: ${fmtMoney(row.expectedRevenueToDate)} · mês ${fmtMoney(row.revenueTarget)}`
          : 'Sem meta de receita no mês';
      } else if (kind === 'meetings') {
        actual = row.completed;
        expected = row.expectedMeetingsToDate;
        value = row.completed;
        subtitle = row.meetingsTarget
          ? `Meta p/ hoje: ${Math.round(row.expectedMeetingsToDate)} · ${row.uniqueCompanies} marcadas`
          : `${row.uniqueCompanies} marcadas · sem meta de reuniões`;
      } else {
        actual = row.prospectados;
        expected = row.expectedProspectsToDate;
        value = row.prospectados;
        subtitle = row.prospectsTarget
          ? `Meta p/ hoje: ${Math.round(row.expectedProspectsToDate)} · mês ${row.prospectsTarget}`
          : 'New clients, sem Base/Reactivation · sem meta';
      }
    } else {
      const kpis = computeWeekKpis(row.weeklyData, weekStart, weekEnd);
      const metaLabel = isCurrentWeek ? 'Meta p/ hoje' : 'Meta da semana';
      if (kind === 'sales') {
        actual = kpis.salesCount;
        expected = kpis.expSales;
        value = kpis.salesCount;
        subtitle = expected > 0 ? `${metaLabel}: ${Math.round(expected)}` : 'Sem meta derivável na semana';
      } else if (kind === 'revenue') {
        actual = kpis.revenue;
        expected = kpis.expRevenue;
        value = fmtMoney(kpis.revenue);
        subtitle = expected > 0 ? `${metaLabel}: ${fmtMoney(expected)}` : 'Sem meta de receita na semana';
      } else if (kind === 'meetings') {
        actual = kpis.completed;
        expected = kpis.expMeetings;
        value = kpis.completed;
        subtitle = expected > 0 ? `${metaLabel}: ${Math.round(expected)} · ${kpis.marked} marcadas` : `${kpis.marked} marcadas · sem meta`;
      } else {
        actual = kpis.prospects;
        expected = kpis.expProspects;
        value = kpis.prospects;
        subtitle = expected > 0 ? `${metaLabel}: ${Math.round(expected)}` : 'Sem meta de prospecção na semana';
      }
    }
  }

  const toggleClass = (active: boolean) =>
    `px-2 py-0.5 text-xs transition-colors ${active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`;

  return (
    <StatsCard
      title={title}
      value={value}
      subtitle={subtitle}
      subtitleTooltip={mode === 'month' ? monthSubtitleTooltip : 'Semana de segunda a domingo; meta derivada da meta mensal pro-rata por dias úteis (reuniões usam a meta semanal cadastrada quando existe).'}
      icon={icon}
      variant={row ? paceVariant(actual, expected) : 'primary'}
      trend={row ? paceTrend(actual, expected) : undefined}
      onClick={onClick}
      clickHint={clickHint}
      footer={
        <div className="flex min-h-6 items-center justify-between gap-2">
          <div className="flex overflow-hidden rounded-md border border-border">
            <button type="button" className={toggleClass(mode === 'month')} onClick={() => setMode('month')}>Mês</button>
            <button type="button" className={toggleClass(mode === 'week')} onClick={() => { setMode('week'); setOffset(0); }}>Semana</button>
          </div>
          {mode === 'week' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
                disabled={prevDisabled}
                onClick={() => setOffset((current) => current - 1)}
                aria-label="Semana anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="whitespace-nowrap text-xs text-muted-foreground">{weekLabel}</span>
              <button
                type="button"
                className="rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30"
                disabled={offset === 0}
                onClick={() => setOffset((current) => current + 1)}
                aria-label="Próxima semana"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      }
    />
  );
}

type AuditCardKey = 'prospect' | 'meetings' | 'goal' | 'conversion' | 'gaps' | 'frequency' | 'ltv' | 'repurchase';

// Descritor de período: ou um mês cheio (comportamento histórico), ou um range
// customizado [start, end] em 'yyyy-MM-dd'.
type PeriodInput =
  | { mode: 'month'; year: number; month: number }
  | { mode: 'custom'; start: string; end: string };

// Um mês que o range intersecta, com o peso = (dias úteis do mês dentro do range)
// / (dias úteis do mês cheio). Em modo "mês" o peso é sempre 1, preservando os
// números atuais exatamente.
type RangeMonth = { year: number; month: number; weight: number };

// Conta dias úteis (seg–sex) entre duas datas, inclusivo. Retorna 0 se b < a.
function businessDaysInclusive(a: Date, b: Date): number {
  if (b < a) return 0;
  let count = 0;
  for (let d = startOfDay(a); d <= b; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (!isWeekend(d)) count += 1;
  }
  return count;
}

// Decompõe [start, end] nos meses que ele toca, com o peso de dias úteis de cada um.
function monthsCoveringRange(start: Date, end: Date): RangeMonth[] {
  return eachMonthOfInterval({ start: startOfMonth(start), end: startOfMonth(end) }).map((monthDate) => {
    const monthStart = startOfMonth(monthDate);
    const monthEnd = endOfMonth(monthDate);
    const overlapStart = maxDate([monthStart, start]);
    const overlapEnd = minDate([monthEnd, end]);
    const fullBiz = businessDaysInclusive(monthStart, monthEnd);
    const overlapBiz = businessDaysInclusive(overlapStart, overlapEnd);
    const weight = fullBiz > 0 ? overlapBiz / fullBiz : 0;
    return { year: monthDate.getFullYear(), month: monthDate.getMonth() + 1, weight };
  });
}

const sumWeighted = <T extends { year: number; month: number }>(
  rows: T[],
  months: RangeMonth[],
  pick: (row: T) => number | null | undefined,
) =>
  rows.reduce((sum, row) => {
    const rm = months.find((m) => m.year === row.year && m.month === row.month);
    if (!rm) return sum;
    return sum + (Number(pick(row)) || 0) * rm.weight;
  }, 0);

// Como sumWeighted, mas devolve null quando NENHUM mês do range tem o campo
// preenchido — preserva a distinção "sem meta cadastrada" vs meta 0.
const sumWeightedOrNull = <T extends { year: number; month: number }>(
  rows: T[],
  months: RangeMonth[],
  pick: (row: T) => number | null | undefined,
): number | null => {
  const filled = rows.filter((row) => pick(row) != null
    && months.some((m) => m.year === row.year && m.month === row.month));
  if (filled.length === 0) return null;
  return Math.round(sumWeighted(filled, months, pick));
};

// Constrói um PlanningSummary "efetivo" para o range: campos somáveis são
// prorrateados por dias úteis; campos de taxa/descritivos vêm do mês com maior
// peso (mais representativo). Em modo "mês" reduz exatamente à linha do mês.
function buildEffectivePlanning(
  rows: PlanningSummary[],
  months: RangeMonth[],
): PlanningSummary | undefined {
  const inRange = rows.filter((r) => months.some((m) => m.year === r.year && m.month === r.month));
  if (inRange.length === 0) return undefined;
  const base = [...inRange].sort((a, b) => {
    const wa = months.find((m) => m.year === a.year && m.month === a.month)?.weight ?? 0;
    const wb = months.find((m) => m.year === b.year && m.month === b.month)?.weight ?? 0;
    return wb - wa;
  })[0];
  // Dias úteis efetivos = soma ponderada do valor armazenado de cada mês (com
  // fallback p/ dias úteis de calendário). Peso=1 no modo mês → valor idêntico.
  const businessDays = inRange.reduce((sum, r) => {
    const rm = months.find((m) => m.year === r.year && m.month === r.month);
    if (!rm) return sum;
    const monthStart = new Date(r.year, r.month - 1, 1);
    const full = Number(r.business_days_in_month) || businessDaysInclusive(monthStart, endOfMonth(monthStart));
    return sum + full * rm.weight;
  }, 0);
  return {
    ...base,
    revenue_target: sumWeighted(inRange, months, (r) => r.revenue_target),
    expected_prospects: sumWeightedOrNull(inRange, months, (r) => r.expected_prospects),
    meetings_target: sumWeightedOrNull(inRange, months, (r) => r.meetings_target),
    expected_prospects_new: sumWeightedOrNull(inRange, months, (r) => r.expected_prospects_new),
    expected_prospects_reprospect_cold: sumWeightedOrNull(inRange, months, (r) => r.expected_prospects_reprospect_cold),
    expected_prospects_reprospect_hot: sumWeightedOrNull(inRange, months, (r) => r.expected_prospects_reprospect_hot),
    business_days_in_month: Math.round(businessDays),
  };
}

function formatDateTime(value?: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return format(parsed, "dd/MM/yyyy HH:mm", { locale: ptBR });
}

function formatDateOnly(value?: string | null) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return format(parsed, 'dd/MM/yyyy', { locale: ptBR });
}

function meetingStatusLabel(status: string) {
  const map: Record<string, string> = {
    completed: 'Realizada',
    scheduled: 'Agendada',
    pending: 'Pendente',
    no_show: 'No-show',
    rescheduled: 'Remarcada',
    sales_rep_missed: 'Vendedor faltou',
    cancelled: 'Cancelada',
    canceled: 'Cancelada',
  };
  return map[status] || status || '—';
}

function saleLinkReason(meeting: MeetingSummary) {
  const reasons: string[] = [];
  if (meeting.pipedrive_deal_id) reasons.push(`Deal Pipedrive #${meeting.pipedrive_deal_id}`);
  if (meeting.sale_recorded_at) reasons.push(`Venda registrada em ${formatDateOnly(meeting.sale_recorded_at)}`);
  const raw = String(meeting.resulted_in_sale || '').toLowerCase();
  if (['true', 'yes', 'sim', 'won'].includes(raw)) reasons.push(`Campo "resultou em venda" = ${meeting.resulted_in_sale}`);
  return reasons.length ? reasons.join(' · ') : 'Vínculo de venda';
}

function daysBetween(a?: string | null, b?: string | null) {
  if (!a || !b) return null;
  return Math.max(0, differenceInCalendarDays(new Date(b), new Date(a)));
}

function getDealDate(deal: DealSummary) {
  return deal.won_time || deal.won_date || deal.pipedrive_add_time || '';
}

function isInRange(date: string | null | undefined, start: Date, end: Date) {
  if (!date) return false;
  const value = new Date(date);
  return value >= start && value <= end;
}

function pipelineName(pipeline?: PipelineSummary) {
  return pipeline?.name || 'Funil sem nome';
}

async function withTimeout<T>(promise: PromiseLike<T>, label: string, timeoutMs = 7000): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} timeout`)), timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve(promise), timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function safeQuery<T>(label: string, query: PromiseLike<QueryResult<T>>, timeoutMs = 7000) {
  try {
    const result = await withTimeout(query, label, timeoutMs);
    if (result.error) {
      console.warn(`Meeting metrics query failed: ${label}`, result.error);
      return [] as T[];
    }
    return (result.data || []) as T[];
  } catch (error) {
    console.warn(`Meeting metrics query skipped: ${label}`, error);
    return [] as T[];
  }
}

function getRate(numerator: number, denominator: number) {
  if (!denominator) return 0;
  return numerator / denominator;
}

function formatPercent(value: number) {
  return percentFormatter.format(Number.isFinite(value) ? value : 0);
}

function sumNumber<T>(rows: T[], key: keyof T) {
  return rows.reduce((sum, row) => sum + (Number(row?.[key]) || 0), 0);
}

function getStatusCount(meetings: MeetingSummary[], status: string | string[]) {
  const statuses = Array.isArray(status) ? status : [status];
  return meetings.filter((meeting) => statuses.includes(meeting.status)).length;
}

function resolveSaleMeetings(meetings: MeetingSummary[]) {
  return meetings.filter((meeting) => {
    const raw = String(meeting.resulted_in_sale || '').toLowerCase();
    return Boolean(meeting.pipedrive_deal_id || meeting.sale_recorded_at || ['true', 'yes', 'sim', 'won'].includes(raw));
  });
}

function buildClientMetrics(client: ClientSummary, source: MetricsSource) {
  const clientNameKey = client.name.toLowerCase();
  // Período fiscal do cliente: no modo mês, respeita o ciclo (ex.: Harbor 21→20).
  // Usado para filtrar datas e calcular pace. As METAS continuam ancoradas no mês
  // de calendário selecionado (currentMonth/currentYear abaixo usam source.periodStart).
  const { start: periodStart, end: periodEnd } = source.periodMode === 'month'
    ? getClientFiscalPeriod(client.id, source.periodStart)
    : { start: source.periodStart, end: source.periodEnd };
  // Reuniões do período: o fetch é estendido (p/ cobrir o ciclo fiscal do Harbor),
  // então refiltra por created_at dentro do período do cliente — senão marcadas/
  // realizadas contariam meses extras. "Marcadas" ancora na criação (created_at).
  const meetings = source.meetings.filter(
    (meeting) => meeting.client_id === client.id && isInRange(meeting.created_at ?? null, periodStart, periodEnd),
  );
  const periodDeals = source.periodDeals.filter((deal) =>
    deal.client_id === client.id || deal.client_id === clientNameKey || deal.client_id === client.name,
  );
  const wonDeals3m = source.wonDeals3m.filter((deal) =>
    deal.client_id === client.id || deal.client_id === clientNameKey || deal.client_id === client.name,
  );
  const lostDeals3m = source.lostDeals3m.filter((deal) =>
    deal.client_id === client.id || deal.client_id === clientNameKey || deal.client_id === client.name,
  );
  const allDeals = source.allDeals.filter((deal) =>
    deal.client_id === client.id || deal.client_id === clientNameKey || deal.client_id === client.name,
  );
  // Recorte "(3m)": 3 meses inteiros (sem o mês corrente). wonDeals3m/lostDeals3m
  // continuam cobrindo também o período selecionado — as métricas do período
  // saem deles, não daqui.
  const wonBaseline3m = wonDeals3m.filter((deal) =>
    isInRange(deal.won_time || deal.won_date, source.baselineStart, source.baselineEnd),
  );
  const wonDealsInWindow = periodDeals.filter((deal) => deal.status === 'won' && isInRange(deal.won_time || deal.won_date, periodStart, periodEnd));
  // Abertos completos (não a amostra capada). Base é excluído do funil em toda
  // parte (não é etapa real — é repositório de leads).
  const openDeals = source.openDealsComplete.filter((deal) =>
    (deal.client_id === client.id || deal.client_id === clientNameKey || deal.client_id === client.name)
    && (deal.stage ?? '').trim().toLowerCase() !== PROSPECT_EXCLUDED_STAGE.toLowerCase(),
  );
  const lostDeals = periodDeals.filter((deal) => deal.status === 'lost');
  const pipelines = source.pipelines.filter((pipeline) => pipeline.client_id === client.id && pipeline.active_flag !== false);
  const stages = source.stages.filter((stage) => stage.client_id === client.id && stage.active_flag !== false);
  const stageHistory = source.stageHistory.filter((entry) => entry.client_id === client.id);
  const tasks = source.tasks.filter((task) => task.client_id === client.id);
  const currentMonth = source.periodStart.getMonth() + 1;
  const currentYear = source.periodStart.getFullYear();
  const planning = source.effectivePlanningByClient.get(client.id);
  const goals = source.goals.filter((goal) => goal.client_id === client.id);
  const completed = getStatusCount(meetings, 'completed');
  const pending = getStatusCount(meetings, ['scheduled', 'pending']);
  const noShow = getStatusCount(meetings, 'no_show');
  const rescheduled = getStatusCount(meetings, 'rescheduled');
  const salesRepMissed = getStatusCount(meetings, 'sales_rep_missed');
  const saleMeetings = resolveSaleMeetings(meetings);
  const completedMeetings = meetings.filter((meeting) => meeting.status === 'completed');
  // Empresas únicas (case-insensitive pelo guest_company), agrupando as reuniões
  // de cada empresa para auditoria. Reuniões sem guest_company entram como grupo
  // separado "Sem empresa informada".
  const companyGroups = new Map<string, { label: string; meetings: MeetingSummary[] }>();
  for (const meeting of meetings) {
    const trimmed = meeting.guest_company?.trim();
    const key = trimmed ? trimmed.toLowerCase() : '__no_company__';
    const existing = companyGroups.get(key);
    if (existing) {
      existing.meetings.push(meeting);
    } else {
      companyGroups.set(key, { label: trimmed || 'Sem empresa informada', meetings: [meeting] });
    }
  }
  const uniqueCompaniesList = Array.from(companyGroups.values()).filter((group) => group.label !== 'Sem empresa informada');
  const uniqueCompanies = uniqueCompaniesList.length;
  const revenueActual = sumNumber(wonDealsInWindow, 'amount');
  // Meta de reuniões: o campo editável do planejamento (meetings_target)
  // sobrepõe a soma de user_goals quando preenchido.
  const meetingsTargetFromGoals = source.effectiveMeetingsTargetByClient.get(client.id) ?? 0;
  const meetingsTarget = planning?.meetings_target != null ? Number(planning.meetings_target) : meetingsTargetFromGoals;
  // Meta da conta: o campo único do planejamento é um override. Vazio, vale a
  // soma das metas por funil do mesmo período (ver lib/monthlyRevenueTarget).
  const revenueTarget = resolveMonthlyRevenueTarget(
    planning?.revenue_target,
    pipelines.map(
      (p) => source.effectiveFunnelTargetByClientPipeline.get(`${client.id}::${p.pipedrive_id}`)?.revenue,
    ),
  );
  // Clientes prospectados = deals criados na janela, dentro do pipeline
  // "New clients", excluindo o stage "Base" e excluindo a label "Reactivation".
  // Reproduz exatamente o filtro do Pipedrive (mesma lógica de período,
  // pipeline, stage e label). pipeline/stage/label vêm desnormalizados no deal;
  // o nome da etapa cai para o mapa de stages quando ausente.
  const newClientsPipeline = pipelines.find(
    (pipeline) => pipeline.name?.trim().toLowerCase() === PROSPECT_PIPELINE_NAME.toLowerCase(),
  );
  const newClientsPipelineId = newClientsPipeline?.pipedrive_id ?? null;
  const stageNameById = new Map(stages.map((stage) => [stage.pipedrive_id, stage.name]));
  const excludedStage = PROSPECT_EXCLUDED_STAGE.toLowerCase();
  const excludedLabel = PROSPECT_EXCLUDED_LABEL.toLowerCase();
  const prospectadosDeals = periodDeals.filter((deal) => {
    // criados na janela — ancora estritamente em pipedrive_add_time, sem
    // fallback para won_time/won_date.
    if (!deal.pipedrive_add_time) return false;
    if (!isInRange(deal.pipedrive_add_time, periodStart, periodEnd)) return false;
    // dentro do pipeline "New clients"
    if (!newClientsPipelineId || deal.pipeline_id !== newClientsPipelineId) return false;
    // exclui o stage "Base"
    const stageName = (deal.stage ?? (deal.stage_id ? stageNameById.get(deal.stage_id) : null) ?? '').trim().toLowerCase();
    if (stageName === excludedStage) return false;
    // exclui a label "Reactivation" (deal pode ter múltiplas labels separadas por vírgula)
    if ((deal.label ?? '').toLowerCase().includes(excludedLabel)) return false;
    return true;
  });
  const prospectados = prospectadosDeals.length;
  // Dados pros cards com granularidade semanal: realizados da janela de 3
  // meses + metas mensais indexadas por mês (pra derivar meta diária/semanal).
  const prospectAdds3m = source.deals3mAdds.filter((deal) => {
    if (deal.client_id !== client.id && deal.client_id !== clientNameKey && deal.client_id !== client.name) return false;
    if (!deal.pipedrive_add_time) return false;
    if (!newClientsPipelineId || deal.pipeline_id !== newClientsPipelineId) return false;
    const stageName = (deal.stage ?? (deal.stage_id ? stageNameById.get(deal.stage_id) : null) ?? '').trim().toLowerCase();
    if (stageName === excludedStage) return false;
    if ((deal.label ?? '').toLowerCase().includes(excludedLabel)) return false;
    return true;
  });
  const monthInfo = new Map<string, MonthTargetInfo>();
  for (const item of source.planning.filter((p) => p.client_id === client.id)) {
    const monthStart = new Date(item.year, item.month - 1, 1);
    monthInfo.set(`${item.year}-${item.month}`, {
      revenueTarget: Number(item.revenue_target) || 0,
      prospectsTarget: Number(item.expected_prospects) || 0,
      meetingsMonthly: 0,
      meetingsWeekly: null,
      businessDays: Number(item.business_days_in_month) || businessDaysInclusive(monthStart, endOfMonth(monthStart)),
      aovTarget: item.aov_target != null ? Number(item.aov_target) : null,
    });
  }
  for (const goal of goals) {
    const key = `${goal.year}-${goal.month}`;
    let info = monthInfo.get(key);
    if (!info) {
      const monthStart = new Date(goal.year, goal.month - 1, 1);
      info = { revenueTarget: 0, prospectsTarget: 0, meetingsMonthly: 0, meetingsWeekly: null, businessDays: businessDaysInclusive(monthStart, endOfMonth(monthStart)), aovTarget: null };
      monthInfo.set(key, info);
    }
    info.meetingsMonthly += Number(goal.monthly_meetings_target) || 0;
    if (goal.weekly_meetings_target != null) {
      info.meetingsWeekly = (info.meetingsWeekly ?? 0) + Number(goal.weekly_meetings_target);
    }
  }
  const weeklyData: WeeklyKpiData = {
    meetings3m: source.meetings3m.filter((meeting) => meeting.client_id === client.id),
    wonDeals3m,
    prospectAdds3m,
    monthInfo,
    minDate: startOfMonth(subMonths(source.periodStart, 2)),
  };
  const meetingsExpected = meetingsTarget;
  const revenueDelta = revenueActual - revenueTarget;
  const daysInPeriod = Math.max(1, differenceInCalendarDays(periodEnd, periodStart) + 1);
  const isCurrentPeriod = new Date() >= periodStart && new Date() <= periodEnd;
  const elapsedDays = isCurrentPeriod ? Math.max(1, differenceInCalendarDays(new Date(), periodStart) + 1) : daysInPeriod;
  const businessDaysInMonth = Number(planning?.business_days_in_month) || daysInPeriod;
  const elapsedBusinessDays = isCurrentPeriod
    ? Math.max(1, Math.round(businessDaysInMonth * (elapsedDays / daysInPeriod)))
    : businessDaysInMonth;
  const remainingBusinessDays = Math.max(0, businessDaysInMonth - elapsedBusinessDays);
  // Fração do período decorrida (dias úteis) — base do "projetado para hoje".
  const paceFraction = businessDaysInMonth > 0 ? Math.min(1, elapsedBusinessDays / businessDaysInMonth) : 0;
  // Quebra dos prospectados por origem (new / reprospect cold / reprospect hot),
  // derivada do histórico da organização no pipeline New clients.
  const prospectBreakdown = classifyProspects(
    prospectadosDeals,
    allDeals.filter((deal) => deal.pipeline_id === newClientsPipelineId),
    stages.filter((stage) => stage.pipeline_id === newClientsPipelineId),
  );
  const expectedRevenueToDate = revenueTarget ? (revenueTarget / businessDaysInMonth) * elapsedBusinessDays : 0;
  const requiredDailyRevenue = remainingBusinessDays > 0 ? Math.max(0, revenueTarget - revenueActual) / remainingBusinessDays : 0;
  // Nº de vendas = negócios ganhos na janela. Meta de vendas derivada da receita
  // ÷ AOV ideal da conta, prorrateada por dias úteis até hoje (mesmo pacing da
  // receita). Metas de reuniões e prospectados seguem o mesmo pacing linear.
  const salesCount = wonDealsInWindow.length;
  const accountAovTarget = Number(planning?.aov_target) || 0;
  const salesTarget = accountAovTarget > 0 ? revenueTarget / accountAovTarget : 0;
  const expectedSalesToDate = salesTarget ? (salesTarget / businessDaysInMonth) * elapsedBusinessDays : 0;
  const expectedMeetingsToDate = meetingsTarget ? (meetingsTarget / businessDaysInMonth) * elapsedBusinessDays : 0;
  const prospectsTarget = Number(planning?.expected_prospects) || 0;
  const expectedProspectsToDate = prospectsTarget ? (prospectsTarget / businessDaysInMonth) * elapsedBusinessDays : 0;
  // Conversão reunião → venda em janela móvel de 3 meses (independe do período
  // selecionado): reuniões realizadas vs. reuniões com venda vinculada nos
  // últimos 3 meses até o fim do período.
  const meetings3mForClient = source.meetings3m.filter((meeting) => meeting.client_id === client.id);
  const completed3m = meetings3mForClient.filter((meeting) => meeting.status === 'completed').length;
  const saleMeetings3mList = resolveSaleMeetings(meetings3mForClient);
  const saleMeetings3m = saleMeetings3mList.length;
  const saleConversionRate3m = getRate(saleMeetings3m, completed3m);
  const unmappedMeetings = source.unmappedMeetingsCountByCompany[client.name.toLowerCase()] || 0;
  const missingDealLinks = completed - saleMeetings.length;
  const proposalStages = stages.filter((stage) => /proposta|proposal|offer|quote/i.test(stage.name));
  const proposalStageIds = new Set(proposalStages.map((stage) => stage.pipedrive_id));
  const dealIdsThroughProposal = new Set(
    stageHistory
      .filter((entry) => entry.to_stage_id && proposalStageIds.has(entry.to_stage_id))
      .map((entry) => entry.deal_pipedrive_id),
  );
  const offersMadeDeals = periodDeals.filter((deal) => dealIdsThroughProposal.has(deal.pipedrive_id) || (deal.stage_id && proposalStageIds.has(deal.stage_id)));
  const offersAccepted = offersMadeDeals.filter((deal) => deal.status === 'won').length;
  const offersRejected = offersMadeDeals.filter((deal) => deal.status === 'lost');
  const meetingsWithoutOffer = meetings.filter((meeting) => meeting.status === 'completed' && !resolveSaleMeetings([meeting]).length);
  const promisedDeliverables = tasks.length;
  const onTimeDeliverables = tasks.filter((task) => task.completed_at && task.due_date && new Date(task.completed_at) <= new Date(task.due_date)).length;
  const delayedDeliverables = tasks.filter((task) => task.due_date && (!task.completed_at || new Date(task.completed_at) > new Date(task.due_date))).length;

  const nowIso = new Date().toISOString();
  const ordersByCompany = wonDeals3m.reduce((acc: Record<string, DealSummary[]>, deal) => {
    const company = deal.organization_name?.trim() || deal.title?.trim() || 'Sem empresa';
    acc[company] = [...(acc[company] || []), deal];
    return acc;
  }, {});
  const buyingCompanies = Object.values(ordersByCompany);
  const reorderCompanies = buyingCompanies.filter((orders) => orders.length >= 2);
  const intervals = buyingCompanies.flatMap((orders) => {
    const sorted = [...orders].sort((a, b) => getDealDate(a).localeCompare(getDealDate(b)));
    return sorted.slice(1).map((deal, index) => daysBetween(getDealDate(sorted[index]), getDealDate(deal))).filter((value): value is number => value !== null);
  });
  // Frequência e AOV entram no LTV com um ÷3 fixo, então precisam da baseline
  // de 3 meses inteiros — com o mês corrente dentro, o ÷3 mentia.
  const baselineCompanies = Object.values(
    wonBaseline3m.reduce((acc: Record<string, DealSummary[]>, deal) => {
      const company = deal.organization_name?.trim() || deal.title?.trim() || 'Sem empresa';
      acc[company] = [...(acc[company] || []), deal];
      return acc;
    }, {}),
  );
  const averageFrequencyOrders = baselineCompanies.length ? wonBaseline3m.length / baselineCompanies.length : 0;
  const averageDaysBetweenOrders = intervals.length ? intervals.reduce((sum, value) => sum + value, 0) / intervals.length : 0;

  // Período de compra por cliente: ciclo = média de dias entre os pedidos DELE
  // (fallback: ciclo médio da conta). "No período" = a ±10 dias do ciclo desde a
  // última compra; "atrasado" = >10 dias além do ciclo.
  const REPURCHASE_TOLERANCE = 10;
  const repurchaseInWindow: { name: string; daysSince: number; cycle: number }[] = [];
  const repurchaseLate: { name: string; daysSince: number; cycle: number }[] = [];
  for (const [name, orders] of Object.entries(ordersByCompany)) {
    if (name === 'Sem empresa') continue;
    const sorted = [...orders].sort((a, b) => getDealDate(a).localeCompare(getDealDate(b)));
    const last = getDealDate(sorted[sorted.length - 1]);
    if (!last) continue;
    const ownIntervals = sorted.slice(1).map((deal, index) => daysBetween(getDealDate(sorted[index]), getDealDate(deal))).filter((v): v is number => v !== null);
    const cycle = ownIntervals.length ? ownIntervals.reduce((s, v) => s + v, 0) / ownIntervals.length : averageDaysBetweenOrders;
    if (!cycle || cycle <= 0) continue;
    const daysSince = daysBetween(last, nowIso);
    if (daysSince == null || daysSince < 0) continue;
    if (daysSince >= cycle - REPURCHASE_TOLERANCE && daysSince <= cycle + REPURCHASE_TOLERANCE) {
      repurchaseInWindow.push({ name, daysSince, cycle });
    } else if (daysSince > cycle + REPURCHASE_TOLERANCE) {
      repurchaseLate.push({ name, daysSince, cycle });
    }
  }
  repurchaseInWindow.sort((a, b) => b.daysSince - a.daysSince);
  repurchaseLate.sort((a, b) => b.daysSince - a.daysSince);
  const aov3mGlobal = wonBaseline3m.length ? sumNumber(wonBaseline3m, 'amount') / wonBaseline3m.length : 0;
  const lifetimeMonths = Number(planning?.customer_lifetime_months) || null;
  const ltv = lifetimeMonths && aov3mGlobal > 0
    ? aov3mGlobal * (averageFrequencyOrders / 3) * lifetimeMonths
    : baselineCompanies.length ? sumNumber(wonBaseline3m, 'amount') / baselineCompanies.length : 0;

  // Entradas de etapa por deal (sp_stage_history): a primeira entrada na etapa
  // alimenta o tempo médio etapa→ganho; a última data a etapa atual dos deals
  // abertos. Janela do histórico é 3 meses — sem registro, cai pra criação.
  const firstStageEntry = new Map<string, string>();
  const lastStageEntry = new Map<string, string>();
  for (const entry of stageHistory) {
    if (!entry.to_stage_id || !entry.changed_at) continue;
    const key = `${entry.deal_pipedrive_id}::${entry.to_stage_id}`;
    const first = firstStageEntry.get(key);
    if (!first || entry.changed_at < first) firstStageEntry.set(key, entry.changed_at);
    const last = lastStageEntry.get(key);
    if (!last || entry.changed_at > last) lastStageEntry.set(key, entry.changed_at);
  }

  // Reuniões realizadas escopadas por funil (fonte Pipedrive): atividade
  // type=meeting done, com deal vinculado, no período. Mapeamos o deal → pipeline
  // e status p/ contar reuniões e reuniões→venda por funil.
  const dealByPid = new Map<string, DealSummary>();
  for (const deal of [...openDeals, ...wonDeals3m, ...lostDeals3m, ...allDeals, ...periodDeals]) {
    if (deal.pipedrive_id && !dealByPid.has(deal.pipedrive_id)) dealByPid.set(deal.pipedrive_id, deal);
  }
  // Lista de reuniões do período para drill-down (validação): data, status,
  // convidado, funil (tag manual) e — quando a reunião tem deal vinculado —
  // pipeline e etapa reais. Reuniões sem deal vinculado ficam marcadas.
  const pipelineNameById = new Map(pipelines.map((p) => [p.pipedrive_id, p.name]));
  const saleMeetingIds = new Set(resolveSaleMeetings(meetings).map((m) => m.id));
  // Vínculo reunião↔deal por atividade: a reunião pode ser a mesma atividade
  // "meeting" do Pipedrive, que carrega o deal. Resolve mais reuniões (vínculo
  // confirmado) além das que já têm pipedrive_deal_id direto.
  const dealByActivityId = new Map<string, string>();
  for (const a of source.meetingActivities) {
    if (a.pipedrive_id && a.deal_pipedrive_id) dealByActivityId.set(a.pipedrive_id, a.deal_pipedrive_id);
  }
  // Inferência por e-mail (palpite, não confirmado): mesmo e-mail do convidado =
  // person_email do deal. Empate: prefere pipeline New clients e o mais recente.
  const dealByPersonEmail = new Map<string, DealSummary>();
  const emailScore = (d: DealSummary) => (d.pipeline_id === newClientsPipelineId ? 1 : 0);
  for (const deal of dealByPid.values()) {
    const em = deal.person_email?.trim().toLowerCase();
    if (!em) continue;
    const existing = dealByPersonEmail.get(em);
    if (!existing
      || emailScore(deal) > emailScore(existing)
      || (emailScore(deal) === emailScore(existing) && (deal.pipedrive_add_time || '') > (existing.pipedrive_add_time || ''))) {
      dealByPersonEmail.set(em, deal);
    }
  }
  const meetingsAudit = meetings.map((m) => {
    let dealId = m.pipedrive_deal_id ?? null;
    let linkSource: 'direto' | 'atividade' | 'email' | null = dealId ? 'direto' : null;
    if (!dealId && m.pipedrive_activity_id) {
      const viaAct = dealByActivityId.get(m.pipedrive_activity_id);
      if (viaAct) { dealId = viaAct; linkSource = 'atividade'; }
    }
    if (!dealId && m.guest_email) {
      const viaEmail = dealByPersonEmail.get(m.guest_email.trim().toLowerCase());
      if (viaEmail) { dealId = viaEmail.pipedrive_id; linkSource = 'email'; }
    }
    const deal = dealId ? dealByPid.get(dealId) : undefined;
    return {
      id: m.id,
      scheduledAt: m.scheduled_at,
      createdAt: m.created_at ?? null,
      status: m.status,
      guest: m.guest_company || m.guest_name || null,
      funnelTag: m.funnel_tag ?? null,
      dealId,
      linkSource,
      pipelineName: deal?.pipeline_id ? (pipelineNameById.get(deal.pipeline_id) ?? null) : null,
      stageName: deal ? (deal.stage ?? (deal.stage_id ? (stageNameById.get(deal.stage_id) ?? null) : null)) : null,
      dealStatus: deal?.status ?? null,
      resultedInSale: saleMeetingIds.has(m.id),
    };
  });
  const clientMeetingActs = source.meetingActivities.filter((a) => {
    if (a.client_id !== client.id) return false;
    const when = a.marked_as_done_time || a.due_date;
    return when ? isInRange(when, periodStart, periodEnd) : false;
  });

  const funnelRows = pipelines.map((pipeline) => {
    // Conversão = ganhos / (ganhos + perdidos). Perdidos vêm de uma query
    // dedicada por lost_time (não da amostra capada por add_time, que perdia
    // praticamente todos os perdidos e inflava a conversão para ~100%).
    // Base é excluído do funil: perdas que morreram no "Base" (leads nunca
    // trabalhados, limpos do repositório) não contam como perda de conversão.
    const isBaseDeal = (deal: DealSummary) => (deal.stage ?? '').trim().toLowerCase() === excludedStage;
    const wonPipelineAll = wonDeals3m.filter((deal) => deal.pipeline_id === pipeline.pipedrive_id && !isBaseDeal(deal));
    const lostPipelineAll = lostDeals3m.filter((deal) => deal.pipeline_id === pipeline.pipedrive_id && !isBaseDeal(deal));
    // "(3m)" = os 3 meses inteiros da baseline.
    const won3m = wonPipelineAll.filter((deal) => isInRange(deal.won_time || deal.won_date, source.baselineStart, source.baselineEnd));
    const lost3m = lostPipelineAll.filter((deal) => isInRange(deal.lost_time, source.baselineStart, source.baselineEnd));
    const closed3m = [...won3m, ...lost3m];
    // 1 mês = a janela do período. Sai do conjunto COMPLETO, não da baseline —
    // o mês corrente não está nela, e derivar daqui zeraria o mês em andamento.
    const won1m = wonPipelineAll.filter((deal) => isInRange(deal.won_time || deal.won_date, periodStart, periodEnd));
    const lost1m = lostPipelineAll.filter((deal) => isInRange(deal.lost_time, periodStart, periodEnd));
    const closed1m = [...won1m, ...lost1m];
    const openPipelineDeals = openDeals.filter((deal) => deal.pipeline_id === pipeline.pipedrive_id);
    // Reuniões do funil = flag manual (meetings.funnel_tag == nome do funil) ∪
    // atividades Pipedrive (deal neste pipeline), deduplicando pelo
    // pipedrive_activity_id (a reunião marcada pode ser a mesma da atividade).
    const pipelineTag = (pipeline.name ?? '').trim().toLowerCase();
    const taggedMeetings = meetings.filter((m) => m.status === 'completed' && (m.funnel_tag ?? '').trim().toLowerCase() === pipelineTag);
    const taggedActIds = new Set(taggedMeetings.map((m) => m.pipedrive_activity_id).filter((v): v is string => !!v));
    const meetingActsForFunnel = clientMeetingActs.filter((a) =>
      a.deal_pipedrive_id
      && dealByPid.get(a.deal_pipedrive_id)?.pipeline_id === pipeline.pipedrive_id
      && !(a.pipedrive_id && taggedActIds.has(a.pipedrive_id)),
    );
    const funnelMeetingsDone = taggedMeetings.length + meetingActsForFunnel.length;
    const funnelMeetingsToSale = resolveSaleMeetings(taggedMeetings).length
      + meetingActsForFunnel.filter((a) => a.deal_pipedrive_id && dealByPid.get(a.deal_pipedrive_id)?.status === 'won').length;
    const funnelTarget = source.effectiveFunnelTargetByClientPipeline.get(
      `${client.id}::${pipeline.pipedrive_id}`,
    );
    const pipelineRevenueTarget = funnelTarget?.revenue ?? 0;
    // Etapas do funil, excluindo "Base" (repositório de leads, não etapa real).
    const pipelineStages = stages
      .filter((stage) => stage.pipeline_id === pipeline.pipedrive_id && (stage.name ?? '').trim().toLowerCase() !== excludedStage)
      .sort((a, b) => (a.stage_order || 0) - (b.stage_order || 0));
    const orderByStageId = new Map(pipelineStages.map((s) => [s.pipedrive_id, s.stage_order || 0]));
    // Alcançabilidade: um ganho passou por todas as etapas; um perdido alcançou
    // até a etapa onde morreu. Conversão da etapa S = ganhos / (ganhos + perdidos
    // que alcançaram S). Não depende de sp_stage_history.
    const reachedOrder = (deal: DealSummary) =>
      deal.status === 'won' ? Number.POSITIVE_INFINITY : (deal.stage_id ? (orderByStageId.get(deal.stage_id) ?? -1) : -1);
    const pipelineWonCount = won3m.length;
    const fullCycleDaysList = won3m
      .map((deal) => daysBetween(deal.pipedrive_add_time, deal.won_time || deal.won_date))
      .filter((value): value is number => value !== null);
    const fullCycleDays = fullCycleDaysList.length
      ? fullCycleDaysList.reduce((sum, value) => sum + value, 0) / fullCycleDaysList.length
      : null;
    const funnelAvgWonValue = sumNumber(won3m, 'amount') / Math.max(1, won3m.length);
    // Janelas para a receita esperada por etapa: fecha ~lead time da etapa a
    // partir de hoje → cai no mês atual ou no próximo.
    const projNowMs = new Date(nowIso).getTime();
    const thisMonthEndMs = periodEnd.getTime();
    const nextMonthEndMs = endOfMonth(addMonths(periodEnd, 1)).getTime();
    const stageRows = pipelineStages.map((stage) => {
      const order = stage.stage_order || 0;
      const currentDeals = openPipelineDeals.filter((deal) => deal.stage_id === stage.pipedrive_id);
      const lostReached = lost3m.filter((deal) => reachedOrder(deal) >= order).length;
      const reachedTotal = pipelineWonCount + lostReached;
      // null = ninguém resolvido alcançou esta etapa (mostra "Sem dados" em vez de 0%).
      const stageConversion = reachedTotal > 0 ? pipelineWonCount / reachedTotal : null;
      const leadTime = fullCycleDays ?? 0;
      // Entrada-na-etapa → ganho: tempo médio da primeira entrada nesta etapa
      // até o ganho, sobre os deals ganhos (usa sp_stage_history backfillado).
      const stageToWonDays = won3m
        .map((deal) => {
          const entry = firstStageEntry.get(`${deal.pipedrive_id}::${stage.pipedrive_id}`);
          return entry ? daysBetween(entry, deal.won_time || deal.won_date) : null;
        })
        .filter((value): value is number => value !== null && value >= 0);
      const stageLeadTime = stageToWonDays.length
        ? stageToWonDays.reduce((sum, value) => sum + value, 0) / stageToWonDays.length
        : null;
      const projectedRevenue = currentDeals.length * (stageConversion ?? 0) * funnelAvgWonValue;
      // Receita esperada desta etapa por mês: os deals abertos aqui devem fechar
      // ~lead time (entrada→ganho, ou ciclo cheio) à frente; bucketiza no mês
      // atual ou no próximo conforme a data estimada de fechamento.
      const projDays = stageLeadTime ?? fullCycleDays ?? 0;
      const stageCloseMs = projNowMs + projDays * 86400000;
      const expectedRevenueThisMonth = stageCloseMs <= thisMonthEndMs ? projectedRevenue : 0;
      const expectedRevenueNextMonth = stageCloseMs > thisMonthEndMs && stageCloseMs <= nextMonthEndMs ? projectedRevenue : 0;
      const stageTarget = source.funnelStageTargets.find((fs) => fs.pipedrive_stage_id === stage.pipedrive_id);
      // Tempo médio que os deals ABERTOS nesta etapa estão em aberto (idade desde
      // a criação, em dias).
      const openAges = currentDeals
        .map((deal) => (deal.pipedrive_add_time ? daysBetween(deal.pipedrive_add_time, nowIso) : null))
        .filter((value): value is number => value !== null && value >= 0);
      const avgOpenDays = openAges.length ? openAges.reduce((sum, value) => sum + value, 0) / openAges.length : null;
      // Receita média mensal da etapa: ganhos cujo estágio final é esta etapa,
      // nos últimos 3 meses, ÷ 3.
      const avgMonthlyRevenue = sumNumber(won3m.filter((d) => d.stage_id === stage.pipedrive_id), 'amount') / 3;
      return { stage, currentDeals: currentDeals.length, stageConversion, targetConversionRate: stageTarget?.target_conversion_rate ?? null, leadTime, stageLeadTime, projectedRevenue, expectedRevenueThisMonth, expectedRevenueNextMonth, avgOpenDays, avgMonthlyRevenue };
    });

    // Receita realizada do funil: usa a MESMA fonte do "Realizado" do topo
    // (wonDealsInWindow), por pipeline — inclui ganhos na etapa "Base" (dinheiro
    // é dinheiro; a exclusão de Base vale pro funil/conversão, não pra receita).
    // Assim a soma dos funis bate com o Realizado do mês. won1m (sem Base) segue
    // só para conversão/AOV.
    const funnelRevenueActual = sumNumber(
      wonDealsInWindow.filter((deal) => deal.pipeline_id === pipeline.pipedrive_id),
      'amount',
    );
    // Pacing por funil: mesma lógica da receita geral (linear por dias úteis).
    const funnelExpectedToDate = pipelineRevenueTarget
      ? (pipelineRevenueTarget / businessDaysInMonth) * elapsedBusinessDays
      : 0;
    const funnelRequiredDailyRevenue = remainingBusinessDays > 0
      ? Math.max(0, pipelineRevenueTarget - funnelRevenueActual) / remainingBusinessDays
      : 0;
    const funnelProjectedRevenue = stageRows.reduce((sum, row) => sum + row.projectedRevenue, 0);
    // Projeção deal a deal: valor esperado = (valor do deal ou AOV 3m do funil)
    // × conversão histórica da etapa atual. Fechamento estimado = entrada na
    // etapa atual + tempo médio etapa→ganho; sem histórico, cai para criação +
    // ciclo cheio. Datas no passado contam como "iminente".
    const funnelAov3m = sumNumber(won3m, 'amount') / Math.max(1, won3m.length);
    const stageInfoById = new Map(stageRows.map((row) => [row.stage.pipedrive_id, row]));
    const projectionDeals = openPipelineDeals.map((deal) => {
      const stageInfo = deal.stage_id ? stageInfoById.get(deal.stage_id) : undefined;
      const conversion = stageInfo?.stageConversion ?? 0;
      const grossValue = Number(deal.amount) > 0 ? Number(deal.amount) : funnelAov3m;
      const expectedValue = grossValue * conversion;
      const stageEntryRaw = deal.stage_id ? lastStageEntry.get(`${deal.pipedrive_id}::${deal.stage_id}`) : undefined;
      const useStageBasis = Boolean(stageEntryRaw && stageInfo?.stageLeadTime != null);
      const baseDate = useStageBasis
        ? parseISO(stageEntryRaw!)
        : deal.pipedrive_add_time ? parseISO(deal.pipedrive_add_time) : null;
      const closeDays = useStageBasis ? stageInfo!.stageLeadTime! : stageInfo?.leadTime || null;
      const expectedClose = baseDate && closeDays != null
        ? addDays(baseDate, Math.round(closeDays))
        : null;
      return {
        deal,
        stageName: stageInfo?.stage.name ?? deal.stage ?? 'Etapa desconhecida',
        stageOrder: stageInfo?.stage.stage_order ?? -1,
        conversion,
        grossValue,
        expectedValue,
        expectedClose,
        closeBasis: expectedClose ? (useStageBasis ? 'stage' as const : 'creation' as const) : null,
      };
    }).sort((a, b) => (a.expectedClose?.getTime() ?? Infinity) - (b.expectedClose?.getTime() ?? Infinity));
    const now = new Date();
    const nextMonthEnd = endOfMonth(addMonths(periodEnd, 1));
    const projection = {
      deals: projectionDeals,
      openCount: openPipelineDeals.length,
      openGrossValue: projectionDeals.reduce((sum, item) => sum + item.grossValue, 0),
      totalExpected: projectionDeals.reduce((sum, item) => sum + item.expectedValue, 0),
      // "Iminente" = fechamento estimado já passou ou cai até o fim do período.
      expectedByPeriodEnd: projectionDeals
        .filter((item) => item.expectedClose && (item.expectedClose <= periodEnd || item.expectedClose <= now))
        .reduce((sum, item) => sum + item.expectedValue, 0),
      expectedByNextMonthEnd: projectionDeals
        .filter((item) => item.expectedClose && item.expectedClose <= nextMonthEnd)
        .reduce((sum, item) => sum + item.expectedValue, 0),
    };
    return {
      pipeline,
      projection,
      conversion3m: getRate(won3m.length, closed3m.length),
      conversion1m: getRate(won1m.length, closed1m.length),
      aov3m: sumNumber(won3m, 'amount') / Math.max(1, won3m.length),
      aov1m: sumNumber(won1m, 'amount') / Math.max(1, won1m.length),
      // Ideal de AOV por funil (pipeline_monthly_targets); cai para o da conta.
      aovTarget: funnelTarget?.aovTarget ?? (Number(planning?.aov_target) || null),
      correctiveAction: funnelTarget?.correctiveAction ?? null,
      revenueActual: funnelRevenueActual,
      revenueTarget: pipelineRevenueTarget,
      revenueExpectedToDate: funnelExpectedToDate,
      requiredDailyRevenue: funnelRequiredDailyRevenue,
      // Off-track = atrás do pacing esperado para a data de hoje (tem target e
      // está abaixo do esperado-até-agora).
      isOffTrack: pipelineRevenueTarget > 0 && funnelRevenueActual < funnelExpectedToDate,
      openDeals: openPipelineDeals.length,
      stageRows,
      projectedRevenue: funnelProjectedRevenue,
      // Reuniões realizadas do funil (flag manual ∪ atividade Pipedrive, deduped).
      meetingsDone: funnelMeetingsDone,
      meetingsToSale: funnelMeetingsToSale,
    };
  });

  const gaps = [
    !planning && 'Planejamento mensal ausente',
    !newClientsPipelineId && `Pipeline "${PROSPECT_PIPELINE_NAME}" não encontrado — Clientes prospectados fica 0`,
    meetingsTarget === 0 && 'Meta mensal de reuniões ausente',
    completed > 0 && missingDealLinks > 0 && `${missingDealLinks} reunião(ões) realizada(s) sem venda/deal vinculado`,
    unmappedMeetings > 0 && `${unmappedMeetings} reunião(ões) parecem ser da conta, mas estão sem client_id`,
    meetings.some((meeting) => !meeting.duration_minutes) && 'Duração de reunião incompleta',
  ].filter((gap): gap is string => Boolean(gap));

  return {
    client,
    meetings,
    planning,
    goals,
    total: meetings.length,
    completed,
    pending,
    noShow,
    rescheduled,
    salesRepMissed,
    uniqueCompanies,
    uniqueCompaniesList,
    completedMeetings,
    meetingsAudit,
    saleMeetings: saleMeetings.length,
    saleMeetingsList: saleMeetings,
    prospectados,
    prospectadosDeals,
    prospectPipelineName: PROSPECT_PIPELINE_NAME,
    prospectPipelineFound: Boolean(newClientsPipelineId),
    periodStart,
    periodEnd,
    meetingsExpected,
    revenueActual,
    revenueTarget,
    revenueDelta,
    expectedRevenueToDate,
    requiredDailyRevenue,
    meetingsTarget,
    meetingsTargetFromGoals,
    paceFraction,
    prospectBreakdown,
    funnelRows,
    averageFrequencyOrders,
    averageDaysBetweenOrders,
    repurchaseInWindow,
    repurchaseLate,
    ltv,
    aov3mGlobal,
    lifetimeMonths,
    wonDeals3mTotal: wonDeals3m.length,
    repurchaseDenominator: buyingCompanies.length,
    repurchaseNumerator: reorderCompanies.length,
    repurchaseRate: getRate(reorderCompanies.length, buyingCompanies.length),
    offersMade: offersMadeDeals.length,
    offersAccepted,
    offersRejected,
    meetingsWithoutOffer,
    promisedDeliverables,
    onTimeDeliverables,
    delayedDeliverables,
    plays: source.monthlyPlays.filter((play) => play.planning_id === planning?.id),
    decisions: source.monthlyDecisions.filter((decision) => decision.planning_id === planning?.id),
    completionRate: getRate(completed, meetings.length),
    showRate: getRate(completed, completed + noShow + salesRepMissed),
    saleConversionRate: getRate(saleMeetings.length, completed),
    saleConversionRate3m,
    completed3m,
    saleMeetings3m,
    saleMeetings3mList,
    salesCount,
    salesTarget,
    weeklyData,
    expectedSalesToDate,
    expectedMeetingsToDate,
    prospectsTarget,
    expectedProspectsToDate,
    targetProgress: getRate(completed, meetingsTarget),
    revenueProgress: getRate(revenueActual, revenueTarget),
    gaps,
  };
}

async function fetchMeetingMetrics(period: PeriodInput, canSeeAllClients: boolean, userId: string) {
  const start = period.mode === 'custom'
    ? startOfDay(parseISO(period.start))
    : startOfMonth(new Date(period.year, period.month - 1, 1));
  const end = period.mode === 'custom'
    ? endOfDay(parseISO(period.end))
    : endOfMonth(start);
  // Meses que o range toca + peso de dias úteis de cada um (peso=1 no modo mês).
  const rangeMonths = monthsCoveringRange(start, end);
  const yearsToFetch = Array.from(new Set(rangeMonths.map((m) => m.year)));
  // Janela das métricas "(3m)": 3 meses INTEIROS, terminando no último mês
  // fechado. O mês corrente fica de fora — no dia 5 ele traria 5 dias de dados
  // com o mesmo peso de um mês cheio, e o código ainda divide por 3 em
  // avgMonthlyRevenue/LTV. Era essa mistura que fazia o AOV do funil divergir do
  // Pipedrive (New Clients da Northstar: 420 aqui contra 382 lá).
  const lastClosedMonthEnd = endOfMonth(subMonths(new Date(), 1));
  const baselineEnd = minDate([endOfMonth(end), lastClosedMonthEnd]);
  const baselineStart = startOfMonth(subMonths(baselineEnd, 2));
  // O fetch precisa cobrir a baseline E o período selecionado.
  const threeMonthStart = minDate([baselineStart, startOfMonth(start)]);
  const startDate = format(start, 'yyyy-MM-dd');
  const endDate = format(end, 'yyyy-MM-dd');
  const threeMonthStartDate = format(threeMonthStart, 'yyyy-MM-dd');
  const startDateTime = `${startDate}T00:00:00`;
  const endDateTime = `${endDate}T23:59:59`;
  const threeMonthStartDateTime = `${threeMonthStartDate}T00:00:00`;
  // Clientes com ciclo fiscal (ex.: Harbor 21→20) começam o "mês" antes do 1º do
  // calendário. Estende o limite inferior do fetch por período para cobrir a
  // janela deslocada; o filtro por período é refeito por cliente em buildClientMetrics.
  const periodFetchStart = (period.mode === 'month' && hasAnyClientCycle) ? startOfMonth(subMonths(start, 1)) : start;
  const periodFetchStartDate = format(periodFetchStart, 'yyyy-MM-dd');
  const periodFetchStartDateTime = `${periodFetchStartDate}T00:00:00`;
  // Janela larga p/ o histórico de etapas: um deal ganho recentemente pode ter
  // entrado nas etapas iniciais há vários meses; 3m perderia essas entradas.
  const stageHistoryStartDateTime = `${format(startOfMonth(subMonths(start, 11)), 'yyyy-MM-dd')}T00:00:00`;

  const clientsQuery = supabase
    .from('clients')
    .select('id, name, country, currency, logo_url, is_active')
    .eq('is_active', true)
    .order('name');

  const assignmentsQuery = canSeeAllClients
    ? Promise.resolve({ data: null, error: null })
    : supabase.from('client_user_assignments').select('client_id').eq('user_id', userId);

  const [clientsResult, assignmentsResult] = await Promise.all([
    withTimeout(clientsQuery, 'clients', 7000),
    withTimeout(assignmentsQuery, 'assignments', 7000),
  ]);
  if (clientsResult.error) throw clientsResult.error;
  if (assignmentsResult.error) throw assignmentsResult.error;

  const assignedIds = new Set((assignmentsResult.data || []).map((assignment) => assignment.client_id));
  const clients = ((clientsResult.data || []) as ClientSummary[]).filter((client) => canSeeAllClients || assignedIds.has(client.id));
  const clientIds = clients.map((client) => client.id);

  if (clientIds.length === 0) {
    return { clients: [], rows: [], unmappedMeetings: [], totals: null };
  }

  const [meetings, meetings3m, periodDeals, wonDeals3m, deals3mAdds, allDeals, pipelines, stages, tasks, planning, pipelineMonthlyTargets, goals, unmappedMeetings] = await Promise.all([
    // "Reuniões marcadas" mede produtividade de marcação: ancoramos o período na
    // data de criação (created_at / "Criada em" na aba Reuniões), não na data agendada.
    // Reunião criada dentro do período conta, independentemente de quando vai acontecer.
    safeQuery<MeetingSummary>('meetings', supabase
      .from('meetings')
      .select('id, client_id, guest_company, guest_name, guest_email, scheduled_at, created_at, status, duration_minutes, resulted_in_sale, sale_recorded_at, pipedrive_deal_id, no_offer_reason, funnel_tag, pipedrive_activity_id')
      .in('client_id', clientIds)
      .gte('created_at', periodFetchStartDateTime)
      .lte('created_at', endDateTime)),
    // Reuniões da janela móvel de 3 meses (até o fim do período) — base da
    // conversão reunião → venda, que independe do período selecionado.
    safeQuery<MeetingSummary>('meetings 3m', supabase
      .from('meetings')
      .select('id, client_id, guest_company, guest_name, guest_email, scheduled_at, created_at, status, duration_minutes, resulted_in_sale, sale_recorded_at, pipedrive_deal_id')
      .in('client_id', clientIds)
      .gte('created_at', threeMonthStartDateTime)
      .lte('created_at', endDateTime)),
    (async () => {
      const dealsSelect = 'id, client_id, title, amount, organization_name, pipedrive_add_time, pipedrive_id, pipeline_id, stage_id, stage, label, status, won_date, won_time, lost_reason, person_email';
      const PAGE = 1000;
      const fetchAll = async (label: string, build: (from: number, to: number) => any): Promise<DealSummary[]> => {
        const out: DealSummary[] = [];
        for (let page = 0; page < 50; page++) {
          const from = page * PAGE;
          const to = from + PAGE - 1;
          const rows = await safeQuery<DealSummary>(`${label} p${page}`, build(from, to), 20000);
          out.push(...rows);
          if (rows.length < PAGE) break;
        }
        return out;
      };
      // Uma busca só cobrindo as três janelas (add_time OU won_time OU won_date)
      // via .or() no servidor — antes eram 3 buscas paginadas do mesmo conjunto,
      // deduplicadas no navegador (3× o tráfego e a latência).
      const windowFilter = [
        `and(pipedrive_add_time.gte.${periodFetchStartDateTime},pipedrive_add_time.lte.${endDateTime})`,
        `and(won_time.gte.${periodFetchStartDateTime},won_time.lte.${endDateTime})`,
        `and(won_date.gte.${periodFetchStartDate},won_date.lte.${endDate})`,
      ].join(',');
      return fetchAll('period deals', (from, to) => supabase
        .from('pipedrive_deals')
        .select(dealsSelect)
        .in('client_id', clientIds)
        .or(windowFilter)
        .order('id', { ascending: true })
        .range(from, to));
    })(),
    safeQuery<DealSummary>('won deals 3m', supabase
      .from('pipedrive_deals')
      .select('id, client_id, title, amount, organization_name, pipedrive_add_time, pipedrive_id, pipeline_id, stage_id, stage, label, status, won_date, won_time, person_email')
      .in('client_id', clientIds)
      .eq('status', 'won')
      .gte('won_date', threeMonthStartDate)
      .lte('won_date', endDate)
      .limit(2000)),
    // Deals criados na janela de 3 meses — base dos "Clientes prospectados"
    // por semana nos cards com granularidade semanal.
    safeQuery<DealSummary>('deals 3m adds', supabase
      .from('pipedrive_deals')
      .select('id, client_id, title, amount, organization_name, pipedrive_add_time, pipedrive_id, pipeline_id, stage_id, stage, label, status, won_date, won_time, person_email')
      .in('client_id', clientIds)
      .gte('pipedrive_add_time', threeMonthStartDateTime)
      .lte('pipedrive_add_time', endDateTime)
      .limit(5000)),
    safeQuery<DealSummary>('all deals sample', supabase
      .from('pipedrive_deals')
      .select('id, client_id, title, amount, organization_name, pipedrive_add_time, pipedrive_id, pipeline_id, stage_id, stage, label, status, won_date, won_time, person_email')
      .in('client_id', clientIds)
      .order('pipedrive_add_time', { ascending: false })
      .limit(2000)),
    safeQuery<PipelineSummary>('pipelines', supabase
      .from('pipedrive_pipelines')
      .select('client_id, name, pipedrive_id, active_flag')
      .in('client_id', clientIds)),
    safeQuery<StageSummary>('stages', supabase
      .from('pipedrive_stages')
      .select('client_id, name, pipedrive_id, pipeline_id, stage_order, active_flag')
      .in('client_id', clientIds)),
    safeQuery<TaskSummary>('tasks', supabase
      .from('tasks')
      .select('id, client_id, title, due_date, completed_at, status')
      .in('client_id', clientIds)
      .gte('due_date', startDate)
      .lte('due_date', endDate)
      .limit(2000)),
    safeQuery<PlanningSummary>('monthly planning', (supabase as any)
      .from('monthly_planning')
      .select('id, client_id, year, month, revenue_target, aov_target, main_objective, executive_summary, business_days_in_month, what_worked, what_didnt_work, lessons_learned, playbook_changes, strategy_description, strategist_notes, expected_prospects, lag_time_days, churn_risk, competitive_signal, expansion_opportunity, customer_lifetime_months, no_offer_reason, offer_loss_reason, task_delay_reason, lag_leading_weeks, lag_focus_weeks, lag_revenue_weeks, prospects_diff_reason, meetings_diff_reason, five_whys, squad_attention, meetings_target, expected_prospects_new, expected_prospects_reprospect_cold, expected_prospects_reprospect_hot')
      .in('client_id', clientIds)
      .in('year', yearsToFetch)),
    safeQuery<PipelineMonthlyTarget>('pipeline monthly targets', supabase
      .from('pipeline_monthly_targets')
      .select('id, client_id, pipeline_pipedrive_id, month, year, revenue_target, aov_target, corrective_action')
      .in('client_id', clientIds)
      .in('year', yearsToFetch)),
    safeQuery<GoalSummary>('user goals', supabase
      .from('user_goals')
      .select('id, client_id, user_id, year, month, monthly_meetings_target, weekly_meetings_target, daily_meetings_target')
      .in('client_id', clientIds)
      .in('year', yearsToFetch)),
    safeQuery<MeetingSummary>('unmapped meetings', supabase
      .from('meetings')
      .select('id, client_id, guest_company, scheduled_at, created_at, status')
      .is('client_id', null)
      .gte('created_at', startDateTime)
      .lte('created_at', endDateTime), 4000),
  ]);

  // Paginado PARALELO: o servidor capa em 1000 linhas/request. Antes as páginas
  // eram buscadas em série (contas grandes têm 13k+ abertos → 14 idas seguidas
  // ao servidor). Agora a 1ª página já traz a CONTAGEM exata (mesmo request), e
  // as demais são disparadas em paralelo. `makeBase(withCount)` cria uma query
  // NOVA a cada chamada (sem range); o helper aplica order+range.
  const PAGE = 1000;
  const fetchPaged = async <T,>(label: string, makeBase: (withCount: boolean) => any): Promise<T[]> => {
    const { data, count, error } = await makeBase(true).order('id', { ascending: true }).range(0, PAGE - 1);
    if (error) { console.error(`[metrics] ${label} p0:`, error?.message || error); return []; }
    const first = (data || []) as T[];
    const total = count ?? first.length;
    if (total <= PAGE) return first;
    const pages = Math.ceil(total / PAGE);
    const rest = await Promise.all(
      Array.from({ length: pages - 1 }, (_, i) => {
        const from = (i + 1) * PAGE;
        return makeBase(false).order('id', { ascending: true }).range(from, from + PAGE - 1)
          .then((r: any) => (r.data || []) as T[])
          .catch(() => [] as T[]);
      }),
    );
    return [first, ...rest].flat();
  };

  // As quatro cargas abaixo são independentes — em paralelo (antes rodavam em
  // série, somando as latências de cada loop paginado).
  const [lostDeals3m, openDealsComplete, meetingActivities, stageHistory] = await Promise.all([
    // Perdidos dos últimos 3 meses por lost_time (paginado, pode passar de 2000):
    // base correta da conversão. Sem isto, a amostra capada perdia quase todos.
    fetchPaged<DealSummary>('lost deals 3m', (wc) => supabase
      .from('pipedrive_deals')
      .select('id, client_id, title, amount, organization_name, pipedrive_add_time, pipedrive_id, pipeline_id, stage_id, stage, label, status, won_date, won_time, lost_time, person_email', wc ? { count: 'exact' } : {})
      .in('client_id', clientIds)
      .eq('status', 'lost')
      .gte('lost_time', threeMonthStartDateTime)
      .lte('lost_time', endDateTime)),
    // Abertos COMPLETOS (paginado). A "all deals sample" capada em 2000 subcontava
    // os negócios em aberto por etapa (contas grandes têm milhares). Aqui pegamos
    // todos os abertos, que alimentam "Negócios hoje", contagem e projeção.
    fetchPaged<DealSummary>('open deals all', (wc) => supabase
      .from('pipedrive_deals')
      .select('id, client_id, title, amount, organization_name, pipedrive_add_time, pipedrive_id, pipeline_id, stage_id, stage, label, status, won_date, won_time, person_email', wc ? { count: 'exact' } : {})
      .in('client_id', clientIds)
      .eq('status', 'open')),
    // Atividades de REUNIÃO realizadas (type=meeting, done), com deal vinculado —
    // fonte para escopar "reuniões do CS/Reactivation" ao funil pelo pipeline do
    // deal. Reuniões sem deal não entram (não dá pra atribuir a funil).
    safeQuery<MeetingActivitySummary>('meeting activities', (supabase as any)
      .from('pipedrive_activities')
      .select('client_id, pipedrive_id, type, done, deal_pipedrive_id, marked_as_done_time, due_date')
      .in('client_id', clientIds)
      .eq('type', 'meeting')
      .eq('done', true)
      .not('deal_pipedrive_id', 'is', null)
      .limit(5000)),
    // Histórico de etapas.
    fetchPaged<StageHistorySummary>('stage history', (wc) => supabase
      .from('sp_stage_history')
      .select('client_id, deal_pipedrive_id, pipeline_id, to_stage_id, changed_at', wc ? { count: 'exact' } : {})
      .in('client_id', clientIds)
      .gte('changed_at', stageHistoryStartDateTime)
      .lte('changed_at', endDateTime)),
  ]);

  const rangePlanningIds = planning
    .filter((p) => rangeMonths.some((m) => m.year === p.year && m.month === p.month))
    .map((p) => p.id);
  const [funnelStageTargets, monthlyPlays, monthlyDecisions] = rangePlanningIds.length > 0
    ? await Promise.all([
        safeQuery<FunnelStageSummary>('funnel stages', supabase
          .from('funnel_stages')
          .select('id, planning_id, pipeline_id, stage_name, stage_order, target_conversion_rate, pipedrive_stage_id')
          .in('planning_id', rangePlanningIds)),
        safeQuery<MonthlyPlay>('monthly plays', supabase
          .from('monthly_plays')
          .select('id, planning_id, play, metric_moved, lag_weeks, sort_order')
          .in('planning_id', rangePlanningIds)
          .order('sort_order')),
        safeQuery<MonthlyDecision>('monthly decisions', supabase
          .from('monthly_decisions')
          .select('id, planning_id, decision, recommendation, implications, sort_order')
          .in('planning_id', rangePlanningIds)
          .order('sort_order')),
      ] as const)
    : [[] as FunnelStageSummary[], [] as MonthlyPlay[], [] as MonthlyDecision[]];

  const unmappedMeetingsCountByCompany = clients.reduce((acc: Record<string, number>, client) => {
    acc[client.name.toLowerCase()] = unmappedMeetings.filter((meeting) =>
      meeting.guest_company?.toLowerCase().includes(client.name.toLowerCase()),
    ).length;
    return acc;
  }, {});

  // Estruturas prorrateadas por período (peso=1 → idênticas ao mês no modo mês).
  const effectivePlanningByClient = new Map<string, PlanningSummary | undefined>();
  const effectiveMeetingsTargetByClient = new Map<string, number>();
  const effectiveFunnelTargetByClientPipeline = new Map<string, EffectiveFunnelTarget>();
  for (const client of clients) {
    effectivePlanningByClient.set(
      client.id,
      buildEffectivePlanning(planning.filter((p) => p.client_id === client.id), rangeMonths),
    );
    effectiveMeetingsTargetByClient.set(
      client.id,
      sumWeighted(goals.filter((g) => g.client_id === client.id), rangeMonths, (g) => g.monthly_meetings_target),
    );
  }
  const dominantWeightByKey = new Map<string, number>();
  for (const target of pipelineMonthlyTargets) {
    const rm = rangeMonths.find((m) => m.year === target.year && m.month === target.month);
    if (!rm || !target.pipeline_pipedrive_id) continue;
    const key = `${target.client_id}::${target.pipeline_pipedrive_id}`;
    const entry = effectiveFunnelTargetByClientPipeline.get(key) ?? { revenue: 0, aovTarget: null, correctiveAction: null };
    entry.revenue += (Number(target.revenue_target) || 0) * rm.weight;
    // AOV ideal e ação corretiva não se somam: vêm do mês de maior peso do range.
    if (rm.weight >= (dominantWeightByKey.get(key) ?? 0)) {
      dominantWeightByKey.set(key, rm.weight);
      entry.aovTarget = target.aov_target != null ? Number(target.aov_target) : entry.aovTarget;
      entry.correctiveAction = target.corrective_action ?? entry.correctiveAction;
    }
    effectiveFunnelTargetByClientPipeline.set(key, entry);
  }

  const source = {
    meetings,
    meetings3m,
    deals3mAdds,
    periodDeals: periodDeals.filter((deal) =>
      isInRange(deal.pipedrive_add_time || deal.won_time || deal.won_date, start, end)
      || isInRange(deal.won_time || deal.won_date, start, end),
    ),
    wonDeals3m,
    lostDeals3m,
    allDeals,
    openDealsComplete,
    meetingActivities,
    pipelines,
    stages,
    stageHistory,
    tasks,
    planning,
    goals,
    unmappedMeetingsCountByCompany,
    periodStart: start,
    periodEnd: end,
    periodMode: period.mode,
    baselineStart,
    baselineEnd,
    pipelineMonthlyTargets,
    funnelStageTargets,
    effectivePlanningByClient,
    effectiveMeetingsTargetByClient,
    effectiveFunnelTargetByClientPipeline,
    monthlyPlays,
    monthlyDecisions,
  };
  const rows = clients.map((client) => buildClientMetrics(client, source));

  return {
    clients,
    rows,
    unmappedMeetings,
    totals: {
      accounts: rows.length,
      meetings: sumNumber(rows, 'total'),
      completed: sumNumber(rows, 'completed'),
      pending: sumNumber(rows, 'pending'),
      noShow: sumNumber(rows, 'noShow'),
      saleMeetings: sumNumber(rows, 'saleMeetings'),
      prospectados: sumNumber(rows, 'prospectados'),
      offersMade: sumNumber(rows, 'offersMade'),
      offersAccepted: sumNumber(rows, 'offersAccepted'),
      revenueActual: sumNumber(rows, 'revenueActual'),
      revenueTarget: sumNumber(rows, 'revenueTarget'),
      meetingsTarget: sumNumber(rows, 'meetingsTarget'),
      gaps: rows.reduce((sum, row) => sum + row.gaps.length, 0),
    },
  };
}

function PeriodDateField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: Date | undefined;
  onChange: (date: Date | undefined) => void;
  disabled?: (date: Date) => boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn('w-[150px] justify-start gap-2 font-normal', !value && 'text-muted-foreground')}
        >
          <CalendarIcon className="h-4 w-4" />
          {value ? format(value, 'dd/MM/yyyy') : label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value}
          onSelect={onChange}
          disabled={disabled}
          initialFocus
          locale={ptBR}
        />
      </PopoverContent>
    </Popover>
  );
}

// Tabela "Por funil · mês": realizado/meta · esperado hoje · projeção (pace) ·
// atividades hoje. Cada linha expande as atividades (plano de ação) daquele funil.
function FunnelBreakdownTable({
  row,
  fmtMoney,
  year,
  month,
}: {
  row: ClientMetric;
  fmtMoney: (value: number) => string;
  year: string;
  month: string;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const { data: acts = [] } = useQuery({
    queryKey: ['funnel-activities-counts', row.client.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('funnel_activities')
        .select('pipeline_pipedrive_id, done')
        .eq('client_id', row.client.id);
      if (error) throw error;
      return (data || []) as { pipeline_pipedrive_id: string | null; done: boolean }[];
    },
  });
  const actByPipeline = new Map<string, { total: number; done: number }>();
  for (const a of acts) {
    const key = a.pipeline_pipedrive_id ?? '';
    const e = actByPipeline.get(key) ?? { total: 0, done: 0 };
    e.total += 1;
    if (a.done) e.done += 1;
    actByPipeline.set(key, e);
  }

  const funnels = row.funnelRows.filter((f) => f.revenueTarget > 0 || f.revenueActual > 0 || f.openDeals > 0);
  const ratioClass = (r: number) => (r >= 1 ? 'text-emerald-500' : r >= 0.85 ? 'text-amber-500' : 'text-red-500');
  const paceClass = (real: number, exp: number) => (real >= exp ? 'text-emerald-500' : real >= exp * 0.8 ? 'text-amber-500' : 'text-red-500');

  const renderRow = (f: ClientMetric['funnelRows'][number]) => {
    const projection = row.paceFraction > 0 ? f.revenueActual / row.paceFraction : f.revenueActual;
    const realRatio = f.revenueTarget > 0 ? f.revenueActual / f.revenueTarget : 0;
    const projRatio = f.revenueTarget > 0 ? projection / f.revenueTarget : 0;
    const a = actByPipeline.get(f.pipeline.pipedrive_id) ?? { total: 0, done: 0 };
    const todo = a.total - a.done;
    const isOpen = expanded === f.pipeline.pipedrive_id;
    return (
      <Fragment key={f.pipeline.pipedrive_id}>
        <TableRow className="cursor-pointer" onClick={() => setExpanded(isOpen ? null : f.pipeline.pipedrive_id)}>
          <TableCell className="font-medium text-foreground">
            <span className="flex items-center gap-1">
              {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              {pipelineName(f.pipeline)}
            </span>
          </TableCell>
          <TableCell className="text-right">
            {fmtMoney(f.revenueActual)} /{' '}
            <span onClick={(e) => e.stopPropagation()}>
              <MetaInlineEdit
                clientId={row.client.id}
                year={year}
                month={month}
                planningId={row.planning?.id}
                target={{ kind: 'funnel-revenue', pipelineId: f.pipeline.pipedrive_id }}
                value={f.revenueTarget}
                display={fmtMoney(f.revenueTarget)}
              />
            </span>{' '}
            <span className={paceClass(f.revenueActual, f.revenueExpectedToDate)}>{f.revenueTarget > 0 ? formatPercent(realRatio) : ''}</span>
          </TableCell>
          <TableCell className="text-right text-muted-foreground">{fmtMoney(f.revenueExpectedToDate)}</TableCell>
          <TableCell className={cn('text-right', ratioClass(projRatio))}>
            {fmtMoney(projection)} {f.revenueTarget > 0 ? `(${formatPercent(projRatio)})` : ''}
          </TableCell>
          <TableCell className="text-right">
            {a.total > 0
              ? <span className={todo > 0 ? 'text-amber-500' : 'text-emerald-500'}>{a.done}/{a.total} feitas{todo > 0 ? ` · ${todo} a fazer` : ''}</span>
              : <span className="text-muted-foreground">—</span>}
          </TableCell>
        </TableRow>
        {isOpen && (
          <TableRow>
            <TableCell colSpan={5} className="bg-muted/20">
              <FunnelActivities clientId={row.client.id} pipelineId={f.pipeline.pipedrive_id} />
            </TableCell>
          </TableRow>
        )}
      </Fragment>
    );
  };

  // Totais
  const tReal = funnels.reduce((s, f) => s + f.revenueActual, 0);
  const tTarget = funnels.reduce((s, f) => s + f.revenueTarget, 0);
  const tExp = funnels.reduce((s, f) => s + f.revenueExpectedToDate, 0);
  const tProj = row.paceFraction > 0 ? tReal / row.paceFraction : tReal;
  const tActs = acts.reduce((acc, a) => { acc.total += 1; if (a.done) acc.done += 1; return acc; }, { total: 0, done: 0 });
  const tTodo = tActs.total - tActs.done;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Por funil · mês</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Funil</TableHead>
              <TableHead className="text-right">Realizado / meta</TableHead>
              <TableHead className="text-right">Esperado hoje</TableHead>
              <TableHead className="text-right">Projeção</TableHead>
              <TableHead className="text-right">Atividades hoje</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {funnels.map((f) => renderRow(f))}
            <TableRow className="border-t-2 font-semibold">
              <TableCell>Total</TableCell>
              <TableCell className="text-right">{fmtMoney(tReal)} / {fmtMoney(tTarget)} <span className={paceClass(tReal, tExp)}>{tTarget > 0 ? formatPercent(tReal / tTarget) : ''}</span></TableCell>
              <TableCell className="text-right text-muted-foreground">{fmtMoney(tExp)}</TableCell>
              <TableCell className={cn('text-right', ratioClass(tTarget > 0 ? tProj / tTarget : 0))}>{fmtMoney(tProj)} {tTarget > 0 ? `(${formatPercent(tProj / tTarget)})` : ''}</TableCell>
              <TableCell className="text-right">{tActs.done}/{tActs.total} feitas{tTodo > 0 ? ` · ${tTodo} a fazer` : ''}</TableCell>
            </TableRow>
          </TableBody>
        </Table>

        <div className="mt-6 border-t border-border pt-5">
          <WeekOverWeekRevenue
            clientId={row.client.id}
            periodStart={row.periodStart}
            periodEnd={row.periodEnd}
            funnels={funnels.map((f) => ({ id: f.pipeline.pipedrive_id, name: pipelineName(f.pipeline) }))}
            fmtMoney={fmtMoney}
          />
        </div>
      </CardContent>
    </Card>
  );
}

// Seção 1 do redesenho: receita do mês (realizado · meta até hoje · meta do mês ·
// projeção mantendo o pace) + linha de indicadores. Projeção = mesma lógica do
// check-in (Reunião Diária): realizado ÷ dias úteis decorridos × dias úteis do mês
// = realizado ÷ paceFraction.
function RevenueSummarySection({
  row,
  fmtMoney,
  onAudit,
  year,
  month,
}: {
  row: ClientMetric;
  fmtMoney: (value: number) => string;
  onAudit: (key: AuditCardKey) => void;
  year: string;
  month: string;
}) {
  const projection = row.paceFraction > 0 ? row.revenueActual / row.paceFraction : row.revenueActual;
  const projRatio = row.revenueTarget > 0 ? projection / row.revenueTarget : 0;
  const realizedRatio = row.revenueTarget > 0 ? row.revenueActual / row.revenueTarget : 0;
  const ratioClass = (r: number) => (r >= 1 ? 'text-emerald-500' : r >= 0.8 ? 'text-amber-500' : 'text-red-500');
  // Cor da receita pelo RITMO (realizado vs esperado até hoje), não pelo bruto.
  const paceClass = row.revenueActual >= row.expectedRevenueToDate
    ? 'text-emerald-500'
    : row.revenueActual >= row.expectedRevenueToDate * 0.8 ? 'text-amber-500' : 'text-red-500';

  const Tile = ({ label, value, valueNode, hint, valueClass }: { label: string; value?: string; valueNode?: ReactNode; hint?: string; valueClass?: string }) => (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-2xl font-bold', valueClass ?? 'text-foreground')}>{valueNode ?? value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );

  const Indicator = ({ label, value, sub, icon: Icon, auditKey }: { label: string; value: string; sub: string; icon: LucideIcon; auditKey?: AuditCardKey }) => (
    <button
      type="button"
      onClick={auditKey ? () => onAudit(auditKey) : undefined}
      className={cn('rounded-lg border border-border bg-card p-4 text-left', auditKey && 'hover:bg-muted/40')}
    >
      <div className="flex items-center justify-between">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <p className="mt-1 text-xl font-bold text-foreground">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
    </button>
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Receita do mês — {row.client.name}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Realizado" value={fmtMoney(row.revenueActual)} hint={`${formatPercent(realizedRatio)} da meta`} valueClass={paceClass} />
          <Tile label="Meta até hoje" value={fmtMoney(row.expectedRevenueToDate)} hint="pacing por dias úteis" />
          <Tile
            label="Meta do mês"
            valueNode={
              <MetaInlineEdit
                clientId={row.client.id}
                year={year}
                month={month}
                planningId={row.planning?.id}
                target={{ kind: 'planning', field: 'revenue_target' }}
                value={row.revenueTarget || null}
                display={fmtMoney(row.revenueTarget)}
              />
            }
            hint="alvo total · clique p/ ajustar"
          />
          <Tile label="Projeção (mantendo o pace)" value={fmtMoney(projection)} hint={`${formatPercent(projRatio)} da meta`} valueClass={ratioClass(projRatio)} />
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Indicator label="Frequência de compra" value={row.averageFrequencyOrders.toFixed(1)} sub="pedidos/cliente em 90 dias" icon={CalendarClock} auditKey="frequency" />
        <Indicator label="LTV" value={fmtMoney(row.ltv)} sub={row.lifetimeMonths != null ? `vida média: ${row.lifetimeMonths} meses` : 'sem vida média — fallback'} icon={CircleDollarSign} auditKey="ltv" />
        <Indicator label="Taxa de recompra (3m)" value={formatPercent(row.repurchaseRate)} sub={`${row.repurchaseNumerator}/${row.repurchaseDenominator} com 2+ compras`} icon={Percent} auditKey="repurchase" />
        <Indicator label="AOV médio (3m)" value={fmtMoney(row.aov3mGlobal)} sub="ticket médio por negócio ganho · 3 meses fechados" icon={CircleDollarSign} auditKey="ltv" />
      </div>
    </div>
  );
}

// Bloco de receita reutilizável: sempre que mostramos receita, vem com esperado
// até hoje, meta do mês e projeção (pace = realizado ÷ paceFraction, mesma lógica
// do check-in).
function RevenueQuad({
  realized,
  expectedToDate,
  target,
  paceFraction,
  fmtMoney,
  metaEdit,
}: {
  realized: number;
  expectedToDate: number;
  target: number;
  paceFraction: number;
  fmtMoney: (value: number) => string;
  metaEdit?: ReactNode;
}) {
  const projection = paceFraction > 0 ? realized / paceFraction : realized;
  const projRatio = target > 0 ? projection / target : 0;
  const paceClass = realized >= expectedToDate ? 'text-emerald-500' : realized >= expectedToDate * 0.8 ? 'text-amber-500' : 'text-red-500';
  const projClass = projRatio >= 1 ? 'text-emerald-500' : projRatio >= 0.8 ? 'text-amber-500' : 'text-red-500';
  const tile = (label: string, value: string, valueClass: string, hint?: string) => (
    <div className="rounded-lg border border-border bg-muted/20 p-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-lg font-bold', valueClass)}>{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {tile('Realizado', fmtMoney(realized), paceClass, target > 0 ? `${formatPercent(realized / target)} da meta` : undefined)}
      {tile('Esperado até hoje', fmtMoney(expectedToDate), 'text-foreground', 'pacing por dias úteis')}
      {metaEdit ? (
        <div className="rounded-lg border border-border bg-muted/20 p-3">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Meta do mês</p>
          <p className="mt-1 text-lg font-bold text-foreground">{metaEdit}</p>
          <p className="text-[11px] text-muted-foreground">clique p/ ajustar</p>
        </div>
      ) : (
        tile('Meta do mês', fmtMoney(target), 'text-foreground', 'alvo total')
      )}
      {tile('Projeção (mantendo o pace)', fmtMoney(projection), projClass, target > 0 ? `${formatPercent(projRatio)} da meta` : undefined)}
    </div>
  );
}

// Tracker de contagem (reuniões, leads): realizado / esperado-hoje / meta /
// projeção pelo pace — mesma lógica do check-in diário dos SDRs, mas para
// números inteiros. target=0 ⇒ "sem meta" (mostra só realizado e projeção).
function CountTracker({
  label,
  realized,
  target,
  paceFraction,
  onClick,
  metaEdit,
}: {
  label: string;
  realized: number;
  target: number;
  paceFraction: number;
  onClick?: () => void;
  metaEdit?: ReactNode;
}) {
  const projection = paceFraction > 0 ? Math.round(realized / paceFraction) : realized;
  const expectedToDate = Math.round(target * paceFraction);
  const projRatio = target > 0 ? projection / target : 0;
  const paceClass = target <= 0 ? 'text-foreground' : realized >= expectedToDate ? 'text-emerald-500' : realized >= expectedToDate * 0.8 ? 'text-amber-500' : 'text-red-500';
  const projClass = target <= 0 ? 'text-foreground' : projRatio >= 1 ? 'text-emerald-500' : projRatio >= 0.8 ? 'text-amber-500' : 'text-red-500';
  const tile = (l: string, v: string, vc: string, hint?: string) => (
    <div className="rounded-lg border border-border bg-muted/20 p-2.5">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{l}</p>
      <p className={cn('mt-0.5 text-lg font-bold', vc)}>{v}</p>
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
  return (
    <div>
      {onClick ? (
        <button type="button" onClick={onClick} className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-primary hover:underline">
          {label} <ChevronRight className="h-3 w-3" /> ver lista
        </button>
      ) : (
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tile('Realizado', String(realized), paceClass, target > 0 ? `${formatPercent(getRate(realized, target))} da meta` : undefined)}
        {tile('Esperado hoje', target > 0 ? String(expectedToDate) : '—', 'text-foreground', target > 0 ? 'pace dias úteis' : 'sem meta')}
        {metaEdit ? (
          <div className="rounded-lg border border-border bg-muted/20 p-2.5">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Meta do mês</p>
            <p className="mt-0.5 text-lg font-bold text-foreground">{metaEdit}</p>
            <p className="text-[10px] text-muted-foreground">clique p/ ajustar</p>
          </div>
        ) : (
          tile('Meta do mês', target > 0 ? String(target) : '—', 'text-foreground', target > 0 ? 'alvo total' : undefined)
        )}
        {tile('Projeção', String(projection), projClass, target > 0 ? `${formatPercent(projRatio)} da meta` : 'mantendo o pace')}
      </div>
    </div>
  );
}

// Linha de stats padrão de qualquer funil: AOV (3m), conversão geral (3m) e lead
// time geral do funil (criação → ganho).
function FunnelStatsRow({
  funnel,
  fmtMoney,
}: {
  funnel: ClientMetric['funnelRows'][number];
  fmtMoney: (value: number) => string;
}) {
  const leadGeral = funnel.stageRows[0]?.leadTime ?? null;
  const tile = (label: string, value: string, sub?: string) => (
    <div className="rounded-lg border border-border bg-muted/20 p-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold text-foreground">{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {tile('AOV do funil (3m)', fmtMoney(funnel.aov3m), 'ticket médio dos ganhos · 3 meses fechados')}
      {tile('Conversão geral (3m)', formatPercent(funnel.conversion3m), 'de quem entrou e comprou')}
      {tile('Lead time geral', leadGeral != null ? `${Math.round(leadGeral)} dias` : 'sem dados', 'criação → ganho')}
    </div>
  );
}

// Seção colapsável do funil "New Client": leads (new/cold/hot), reuniões, receita
// (com projeção/meta/esperado) e o funil em barras.
function NewClientFunnelSection({
  row,
  fmtMoney,
  year,
  month,
}: {
  row: ClientMetric;
  fmtMoney: (value: number) => string;
  year: string;
  month: string;
}) {
  const [open, setOpen] = useState(true);
  const [meetingView, setMeetingView] = useState<'marcadas' | 'sale' | null>(null);
  const funnel = row.funnelRows.find((f) => (f.pipeline.name ?? '').trim().toLowerCase() === PROSPECT_PIPELINE_NAME.toLowerCase());
  if (!funnel) return null;

  const bd = row.prospectBreakdown;
  const noShowRate = getRate(row.noShow, row.completed + row.noShow + row.salesRepMissed);
  const stageDefs: FunnelStageDef[] = funnel.stageRows.map((s) => ({ id: s.stage.pipedrive_id, name: s.stage.name, leadTime: s.stageLeadTime, expectedThisMonth: s.expectedRevenueThisMonth, expectedNextMonth: s.expectedRevenueNextMonth }));

  const stat = (label: string, value: string, sub?: string, onClick?: () => void) => (
    <div
      className={cn('rounded-lg border border-border bg-card p-3', onClick && 'cursor-pointer transition hover:border-primary/60 hover:bg-muted/30')}
      onClick={onClick}
    >
      <p className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground">
        {label}{onClick && <ChevronRight className="h-3 w-3 text-primary" />}
      </p>
      <p className="mt-1 text-xl font-bold text-foreground">{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );

  return (
    <Card>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-muted/30"
      >
        <span className="flex items-center gap-2 text-base font-semibold text-foreground">
          {open ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
          New Client
        </span>
        <span className="text-sm text-muted-foreground">{fmtMoney(funnel.revenueActual)} no mês · {funnel.openDeals} deals abertos</span>
      </button>
      {open && (
        <CardContent className="space-y-5 border-t border-border pt-5">
          {/* Receita do funil — primeiro */}
          <div>
            <h4 className="mb-2 text-sm font-semibold text-foreground">Receita do funil no mês</h4>
            <RevenueQuad
              realized={funnel.revenueActual}
              expectedToDate={funnel.revenueExpectedToDate}
              target={funnel.revenueTarget}
              paceFraction={row.paceFraction}
              fmtMoney={fmtMoney}
              metaEdit={
                <MetaInlineEdit
                  clientId={row.client.id}
                  year={year}
                  month={month}
                  planningId={row.planning?.id}
                  target={{ kind: 'funnel-revenue', pipelineId: funnel.pipeline.pipedrive_id }}
                  value={funnel.revenueTarget || null}
                  display={fmtMoney(funnel.revenueTarget)}
                />
              }
            />
          </div>

          {/* Leads e Reuniões — dois cards lado a lado */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Leads adicionados no funil (sem Base)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <CountTracker
                  label="Total de leads (sem Base)"
                  realized={row.prospectados}
                  target={row.prospectsTarget}
                  paceFraction={row.paceFraction}
                  metaEdit={
                    <MetaInlineEdit clientId={row.client.id} year={year} month={month} planningId={row.planning?.id} target={{ kind: 'planning', field: 'expected_prospects' }} value={row.prospectsTarget || null} display={row.prospectsTarget > 0 ? String(row.prospectsTarget) : undefined} />
                  }
                />
                {bd.classifiable ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {stat('New client', String(bd.counts.new))}
                    {stat('Cold reactivation', String(bd.counts.reprospect_cold))}
                    {stat('Hot reactivation', String(bd.counts.reprospect_hot))}
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground">Quebra new/cold/hot indisponível p/ esta conta.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Reuniões</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <CountTracker
                  label="Reuniões marcadas"
                  realized={row.total}
                  target={row.meetingsExpected}
                  paceFraction={row.paceFraction}
                  onClick={() => setMeetingView('marcadas')}
                  metaEdit={
                    <MetaInlineEdit clientId={row.client.id} year={year} month={month} planningId={row.planning?.id} target={{ kind: 'planning', field: 'meetings_target' }} value={row.meetingsExpected || null} display={row.meetingsExpected > 0 ? String(row.meetingsExpected) : undefined} />
                  }
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  {stat('Realizadas', String(row.completed))}
                  {stat('Taxa de no-show', formatPercent(noShowRate), `${row.noShow} no período`)}
                  {stat('Reunião → receita', formatPercent(row.saleConversionRate), `${row.saleMeetings}/${row.completed} c/ venda`, () => setMeetingView('sale'))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Stats padrão do funil */}
          <FunnelStatsRow funnel={funnel} fmtMoney={fmtMoney} />

          {/* Funil em barras — modelo Pipedrive (janela + status + reached/won) */}
          <div>
            <h4 className="mb-2 text-sm font-semibold text-foreground">Funil — alcançaram a etapa, conversão e ganhos por período</h4>
            <PipedriveFunnel clientId={row.client.id} pipelineId={funnel.pipeline.pipedrive_id} stages={stageDefs} fmtMoney={fmtMoney} />
          </div>

          <FunnelActivities clientId={row.client.id} pipelineId={funnel.pipeline.pipedrive_id} />
        </CardContent>
      )}
      <MeetingListDialog
        open={meetingView === 'marcadas'}
        onClose={() => setMeetingView(null)}
        title="Reuniões marcadas — lista do período"
        subtitle={`${row.client.name} · marcadas (criadas no período)`}
        items={row.meetingsAudit}
        clientId={row.client.id}
      />
      <MeetingListDialog
        open={meetingView === 'sale'}
        onClose={() => setMeetingView(null)}
        title="Reunião → receita — reuniões que viraram venda"
        subtitle={`${row.client.name} · ${row.saleMeetings} de ${row.completed} realizadas`}
        items={row.meetingsAudit.filter((m) => m.resultedInSale)}
        clientId={row.client.id}
      />
    </Card>
  );
}

// Card clicável que expande a lista de clientes de um bucket de recompra
// (no período de compra / atrasados).
function RepurchaseBucket({
  title,
  hint,
  items,
}: {
  title: string;
  hint: string;
  items: { name: string; daysSince: number; cycle: number }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3">
      <button
        type="button"
        onClick={() => items.length > 0 && setOpen((v) => !v)}
        className={cn('flex w-full items-start justify-between gap-2 text-left', items.length > 0 && 'cursor-pointer')}
      >
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{title}</p>
          <p className="mt-1 text-lg font-bold text-foreground">{items.length}</p>
          <p className="text-[11px] text-muted-foreground">{hint}</p>
        </div>
        {items.length > 0 && (open ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />)}
      </button>
      {open && (
        <ul className="mt-2 space-y-1 border-t border-border pt-2 text-xs">
          {items.slice(0, 40).map((it) => (
            <li key={it.name} className="flex items-center justify-between gap-2">
              <span className="truncate text-foreground">{it.name}</span>
              <span className="shrink-0 text-muted-foreground">{Math.round(it.daysSince)}d desde a compra · ciclo {Math.round(it.cycle)}d</span>
            </li>
          ))}
          {items.length > 40 && <li className="text-muted-foreground">+{items.length - 40} cliente(s)…</li>}
        </ul>
      )}
    </div>
  );
}

// Seção colapsável genérica para qualquer funil (CS, Wallet, Samples, etc.):
// receita (com projeção/meta/esperado) + stats padrão + funil em barras. Para o
// CS, inclui os números de funil que o usuário pediu (AOV, conversão 3m, lead
// times). Reuniões por funil não são confiáveis (só ~18% das reuniões têm deal
// vinculado), então não escopamos reunião aqui — fica sinalizado.
function GenericFunnelSection({
  row,
  funnel,
  fmtMoney,
  year,
  month,
}: {
  row: ClientMetric;
  funnel: ClientMetric['funnelRows'][number];
  fmtMoney: (value: number) => string;
  year: string;
  month: string;
}) {
  const [open, setOpen] = useState(false);
  const stageDefs: FunnelStageDef[] = funnel.stageRows.map((s) => ({ id: s.stage.pipedrive_id, name: s.stage.name, leadTime: s.stageLeadTime, expectedThisMonth: s.expectedRevenueThisMonth, expectedNextMonth: s.expectedRevenueNextMonth }));
  // Wallet = funil de recompra: em vez do funil em barras, uma tabela por etapa
  // + métricas de recorrência (frequência, tempo de recompra, AOV).
  const isWallet = (funnel.pipeline.name ?? '').trim().toLowerCase() === 'wallet';
  return (
    <Card>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-muted/30"
      >
        <span className="flex items-center gap-2 text-base font-semibold text-foreground">
          {open ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
          {pipelineName(funnel.pipeline)}
        </span>
        <span className="text-sm text-muted-foreground">{fmtMoney(funnel.revenueActual)} no mês · {funnel.openDeals} deals abertos</span>
      </button>
      {open && (
        <CardContent className="space-y-5 border-t border-border pt-5">
          <div>
            <h4 className="mb-2 text-sm font-semibold text-foreground">Receita do funil no mês</h4>
            <RevenueQuad
              realized={funnel.revenueActual}
              expectedToDate={funnel.revenueExpectedToDate}
              target={funnel.revenueTarget}
              paceFraction={row.paceFraction}
              fmtMoney={fmtMoney}
              metaEdit={
                <MetaInlineEdit
                  clientId={row.client.id}
                  year={year}
                  month={month}
                  planningId={row.planning?.id}
                  target={{ kind: 'funnel-revenue', pipelineId: funnel.pipeline.pipedrive_id }}
                  value={funnel.revenueTarget || null}
                  display={fmtMoney(funnel.revenueTarget)}
                />
              }
            />
          </div>
          {isWallet ? (
            <>
              {/* Recorrência (Wallet) */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-muted/20 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Frequência de compra</p>
                  <p className="mt-1 text-lg font-bold text-foreground">{row.averageFrequencyOrders.toFixed(1)}</p>
                  <p className="text-[11px] text-muted-foreground">pedidos/cliente em 90 dias</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Tempo de recompra</p>
                  <p className="mt-1 text-lg font-bold text-foreground">{row.averageDaysBetweenOrders ? `${Math.round(row.averageDaysBetweenOrders)} dias` : 'sem dados'}</p>
                  <p className="text-[11px] text-muted-foreground">média entre pedidos</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/20 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">AOV (dinheiro por compra)</p>
                  <p className="mt-1 text-lg font-bold text-foreground">{fmtMoney(funnel.aov3m)}</p>
                  <p className="text-[11px] text-muted-foreground">ticket médio dos ganhos (3m)</p>
                </div>
              </div>

              {/* Tabela por etapa */}
              <div>
                <h4 className="mb-2 text-sm font-semibold text-foreground">Por etapa</h4>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Etapa</TableHead>
                      <TableHead className="text-right">Conversão</TableHead>
                      <TableHead className="text-right">Deals</TableHead>
                      <TableHead className="text-right">Dias p/ fechar</TableHead>
                      <TableHead className="text-right">Tempo médio aberto</TableHead>
                      <TableHead className="text-right">Receita média/mês</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {funnel.stageRows.map((s) => (
                      <TableRow key={s.stage.pipedrive_id}>
                        <TableCell>{s.stage.name}</TableCell>
                        <TableCell className="text-right">{s.stageConversion == null ? 'Sem dados' : formatPercent(s.stageConversion)}</TableCell>
                        <TableCell className="text-right">{s.currentDeals}</TableCell>
                        <TableCell className="text-right">{s.stageLeadTime != null ? `${Math.round(s.stageLeadTime)} dias` : 'Sem histórico'}</TableCell>
                        <TableCell className="text-right">{s.avgOpenDays != null ? `${Math.round(s.avgOpenDays)} dias` : '—'}</TableCell>
                        <TableCell className="text-right">{fmtMoney(s.avgMonthlyRevenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Período de compra dos clientes (clique pra expandir a lista) */}
              <div>
                <h4 className="mb-2 text-sm font-semibold text-foreground">Período de compra dos clientes</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <RepurchaseBucket
                    title="No período de compra"
                    hint="a ±10 dias do ciclo de compra deles"
                    items={row.repurchaseInWindow}
                  />
                  <RepurchaseBucket
                    title="Atrasados"
                    hint="mais de 10 dias além do ciclo"
                    items={row.repurchaseLate}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <FunnelStatsRow funnel={funnel} fmtMoney={fmtMoney} />

              {/* Reuniões do funil (fonte Pipedrive: atividades meeting c/ deal neste
                  pipeline). Aparece quando há reunião realizada vinculada. */}
              {funnel.meetingsDone > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border bg-muted/20 p-3">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Reuniões realizadas (funil)</p>
                    <p className="mt-1 text-lg font-bold text-foreground">{funnel.meetingsDone}</p>
                    <p className="text-[11px] text-muted-foreground">atividades de reunião com deal neste funil</p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/20 p-3">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Reunião → venda</p>
                    <p className="mt-1 text-lg font-bold text-foreground">{formatPercent(getRate(funnel.meetingsToSale, funnel.meetingsDone))}</p>
                    <p className="text-[11px] text-muted-foreground">{funnel.meetingsToSale}/{funnel.meetingsDone} com deal ganho</p>
                  </div>
                </div>
              )}

              <div>
                <h4 className="mb-2 text-sm font-semibold text-foreground">Funil — alcançaram a etapa, conversão e ganhos por período</h4>
                <PipedriveFunnel clientId={row.client.id} pipelineId={funnel.pipeline.pipedrive_id} stages={stageDefs} fmtMoney={fmtMoney} />
              </div>
            </>
          )}

          <FunnelActivities clientId={row.client.id} pipelineId={funnel.pipeline.pipedrive_id} />
        </CardContent>
      )}
    </Card>
  );
}

export default function MeetingMetrics() {
  const now = new Date();
  const { user, effectiveIsManager, effectiveIsOwner, effectiveIsDeveloper, isLoading: authLoading, roles, profile } = useAuth();
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [customStart, setCustomStart] = useState<Date | undefined>(startOfMonth(now));
  const [customEnd, setCustomEnd] = useState<Date | undefined>(now);
  const [selectedClientId, setSelectedClientId] = useState<string>('first');
  const [auditCard, setAuditCard] = useState<AuditCardKey | null>(null);
  const authReady = !authLoading && !!user;
  const canSeeAllClients = effectiveIsManager || effectiveIsOwner || effectiveIsDeveloper;

  const isCustom = month === 'custom';
  const customReady = isCustom && !!customStart && !!customEnd && customStart <= customEnd;
  const period: PeriodInput = customReady
    ? { mode: 'custom', start: format(customStart!, 'yyyy-MM-dd'), end: format(customEnd!, 'yyyy-MM-dd') }
    : { mode: 'month', year: Number(year), month: Number(month) };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [
      'meeting-metrics-by-account',
      period.mode,
      period.mode === 'custom' ? period.start : year,
      period.mode === 'custom' ? period.end : month,
      user?.id,
      canSeeAllClients,
    ],
    queryFn: () => fetchMeetingMetrics(period, canSeeAllClients, user!.id),
    enabled: authReady && (!isCustom || customReady),
    retry: false,
    // Réplica do Pipedrive atualiza de hora em hora — 5 min de cache é seguro e
    // faz a navegação de volta ser instantânea.
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    // Ao trocar mês/período, mantém os dados atuais na tela enquanto carrega.
    placeholderData: keepPreviousData,
  });

  const rows = useMemo<ClientMetric[]>(() => data?.rows || [], [data?.rows]);
  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => b.total - a.total || a.client.name.localeCompare(b.client.name)),
    [rows],
  );
  const selectedRow = sortedRows.find((row) => row.client.id === selectedClientId) || sortedRows[0] || null;
  const topMetrics = selectedRow;
  // Moeda da conta selecionada dirige toda formatação monetária da visão.
  const fmtMoney = (value: number) => formatCurrency(value, selectedRow?.client.currency);
  const hasNoDataAfterLoad = authReady && !isLoading && sortedRows.length === 0;

  const years = Array.from({ length: 4 }, (_, index) => String(now.getFullYear() - 2 + index));


  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <div className="border-b border-border bg-card">
          <div className="container mx-auto px-6 py-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-primary/10 p-2">
                    <BarChart3 className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-bold text-foreground">Métricas de Reunião</h1>
                    <p className="text-sm text-muted-foreground">Visão por conta para guiar as reuniões de performance.</p>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Select value={selectedRow?.client.id || 'first'} onValueChange={setSelectedClientId}>
                  <SelectTrigger className="w-[220px]">
                    <SelectValue placeholder="Cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {sortedRows.map((row) => (
                      <SelectItem key={row.client.id} value={row.client.id}>
                        {row.client.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger className="w-[160px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {monthOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value} className="capitalize">
                        {option.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="custom">Período personalizado</SelectItem>
                  </SelectContent>
                </Select>
                {isCustom ? (
                  <>
                    <PeriodDateField
                      label="Início"
                      value={customStart}
                      onChange={setCustomStart}
                      disabled={(date) => (customEnd ? date > customEnd : false)}
                    />
                    <PeriodDateField
                      label="Fim"
                      value={customEnd}
                      onChange={setCustomEnd}
                      disabled={(date) => (customStart ? date < customStart : false)}
                    />
                  </>
                ) : (
                  <Select value={year} onValueChange={setYear}>
                    <SelectTrigger className="w-[110px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {years.map((option) => (
                        <SelectItem key={option} value={option}>{option}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="container mx-auto space-y-6 px-6 py-6">
          {error && (
            <Card className="border-destructive/40">
              <CardContent className="flex items-center gap-3 p-4 text-sm text-destructive">
                <AlertTriangle className="h-4 w-4" />
                Não foi possível carregar as métricas.
              </CardContent>
            </Card>
          )}
          {!user && (
            <Card className="border-warning/40">
              <CardContent className="flex items-center gap-3 p-4 text-sm text-muted-foreground">
                <AlertTriangle className="h-4 w-4 text-warning" />
                {authLoading
                  ? 'Carregando autenticação. A página já montou; os dados entram quando o app terminar de identificar o usuário.'
                  : 'Sem usuário autenticado neste domínio local. Entre pelo app para carregar dados protegidos.'}
              </CardContent>
            </Card>
          )}
          {hasNoDataAfterLoad && (
            <Card className="border-warning/40">
              <CardHeader>
                <CardTitle className="text-base">Sem dados acessíveis para este usuário/origin</CardTitle>
                <CardDescription>
                  Usuário: {profile?.email || user?.email || 'desconhecido'} · Roles: {roles.length ? roles.join(', ') : 'nenhuma'} · Manager: {canSeeAllClients ? 'sim' : 'não'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>O Supabase respondeu, mas não retornou clientes ativos acessíveis. Isso normalmente é sessão sem role carregada, usuário sem assignment ou RLS bloqueando neste domínio local.</p>
                <p>Para validar dados reais agora, abra em um browser onde você esteja logado nesse mesmo endereço local, ou entre de novo pelo link de rede local.</p>
              </CardContent>
            </Card>
          )}

          {selectedRow && (
            <RevenueSummarySection row={selectedRow} fmtMoney={fmtMoney} onAudit={setAuditCard} year={year} month={month} />
          )}

          {/* Metas & Planejamento (Fase 2 da simplificação): objetivo do mês,
              retro e alocação por pessoa — o que restou da Execução Estratégica */}
          {selectedRow && !isCustom && (
            <MetasPlanejamentoSection
              clientId={selectedRow.client.id}
              clientName={selectedRow.client.name}
              currency={selectedRow.client.currency}
              year={year}
              month={month}
            />
          )}

          {selectedRow && (
            <FunnelBreakdownTable row={selectedRow} fmtMoney={fmtMoney} year={year} month={month} />
          )}

          {selectedRow && (
            <NewClientFunnelSection row={selectedRow} fmtMoney={fmtMoney} year={year} month={month} />
          )}

          {/* Uma seção por funil (CS, Wallet, Samples, Reactivation…), exceto New
              clients que tem a sua própria. Só funis com meta, receita ou deals. */}
          {selectedRow?.funnelRows
            .filter((f) => (f.pipeline.name ?? '').trim().toLowerCase() !== PROSPECT_PIPELINE_NAME.toLowerCase())
            .filter((f) => f.revenueTarget > 0 || f.revenueActual > 0 || f.openDeals > 0)
            .map((f) => (
              <GenericFunnelSection key={f.pipeline.pipedrive_id} row={selectedRow} funnel={f} fmtMoney={fmtMoney} year={year} month={month} />
            ))}


          {topMetrics && (
            <MetricAuditDialog
              card={auditCard}
              row={topMetrics}
              monthLabel={monthOptions.find((option) => option.value === month)?.label || month}
              year={year}
              onClose={() => setAuditCard(null)}
            />
          )}

          {selectedRow && (
            <Tabs defaultValue="analysis" className="space-y-6">
              <TabsList>
                <TabsTrigger value="analysis">Análise do período</TabsTrigger>
                <TabsTrigger value="projections">Projeções</TabsTrigger>
              </TabsList>

              <TabsContent value="analysis" className="space-y-6">
                <MonthlyOnePager
                  row={selectedRow}
                  monthLabel={monthOptions.find((option) => option.value === month)?.label || month}
                  year={year}
                  month={month}
                  onRefetch={refetch}
                />
              </TabsContent>

              <TabsContent value="projections" className="space-y-6">
                <ProjectionsView row={selectedRow} />
              </TabsContent>
            </Tabs>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Resumo por conta</CardTitle>
              <CardDescription>Dados puxados automaticamente de reuniões, metas, planejamento mensal e vendas ganhas.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Conta</TableHead>
                    <TableHead className="text-right">Reuniões</TableHead>
                    <TableHead className="text-right">Realizadas</TableHead>
                    <TableHead className="text-right">Meta</TableHead>
                    <TableHead className="text-right">Show rate</TableHead>
                    <TableHead className="text-right">Conv. venda (3m)</TableHead>
                    <TableHead className="text-right">Receita</TableHead>
                    <TableHead>Lacunas</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading && (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                        Carregando métricas...
                      </TableCell>
                    </TableRow>
                  )}
                  {!isLoading && sortedRows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                        Nenhuma conta encontrada para este período.
                      </TableCell>
                    </TableRow>
                  )}
                  {sortedRows.map((row) => (
                    <TableRow key={row.client.id}>
                      <TableCell>
                        <div className="font-medium text-foreground">{row.client.name}</div>
                        <div className="text-xs text-muted-foreground">{row.uniqueCompanies} empresas únicas</div>
                      </TableCell>
                      <TableCell className="text-right">{row.total}</TableCell>
                      <TableCell className="text-right">
                        <div>{row.completed}</div>
                        <Progress value={Math.min(row.targetProgress * 100, 100)} className="mt-2 h-2" />
                      </TableCell>
                      <TableCell className="text-right">{row.meetingsTarget || '-'}</TableCell>
                      <TableCell className="text-right">{formatPercent(row.showRate)}</TableCell>
                      <TableCell className="text-right">{formatPercent(row.saleConversionRate3m)}</TableCell>
                      <TableCell className="text-right">
                        <div>{formatCurrency(row.revenueActual, row.client.currency)}</div>
                        {row.revenueTarget > 0 && (
                          <div className="text-xs text-muted-foreground">{formatPercent(row.revenueProgress)} da meta</div>
                        )}
                      </TableCell>
                      <TableCell>
                        {row.gaps.length === 0 ? (
                          <Badge variant="outline" className="gap-1 text-success">
                            <CheckCircle2 className="h-3 w-3" />
                            OK
                          </Badge>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {row.gaps.slice(0, 2).map((gap) => (
                              <Badge key={gap} variant="secondary" className="max-w-[220px] truncate">
                                {gap}
                              </Badge>
                            ))}
                            {row.gaps.length > 2 && <Badge variant="outline">+{row.gaps.length - 2}</Badge>}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            {sortedRows.map((row) => (
              <Card key={row.client.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">{row.client.name}</CardTitle>
                      <CardDescription>{formatPercent(row.targetProgress)} da meta mensal de reuniões</CardDescription>
                    </div>
                    <Badge variant={row.gaps.length ? 'secondary' : 'outline'}>
                      {row.gaps.length ? `${row.gaps.length} lacuna(s)` : 'Completo'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <Metric icon={CalendarClock} label="Pendentes" value={row.pending} />
                    <Metric icon={XCircle} label="No-show" value={row.noShow + row.salesRepMissed} />
                    <Metric icon={Users} label="Empresas" value={row.uniqueCompanies} />
                    <Metric icon={CircleDollarSign} label="Vendas" value={row.salesCount} />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Progresso reuniões</span>
                      <span className="font-medium">{row.completed}/{row.meetingsTarget || 0}</span>
                    </div>
                    <Progress value={Math.min(row.targetProgress * 100, 100)} className="h-2" />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Receita mensal</span>
                      <span className="font-medium">{formatCurrency(row.revenueActual, row.client.currency)}</span>
                    </div>
                    <Progress value={Math.min(row.revenueProgress * 100, 100)} className="h-2" />
                  </div>
                  {row.gaps.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-3">
                        {row.gaps.map((gap) => (
                        <div key={gap} className="flex items-start gap-2 text-xs text-muted-foreground">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-warning" />
                          <span>{gap}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}

type AuditCardConfig = {
  title: string;
  description: string;
};

const AUDIT_CARD_CONFIG: Record<AuditCardKey, AuditCardConfig> = {
  prospect: {
    title: 'Clientes prospectados — auditoria do número',
    description: 'De onde vem o valor exibido neste card.',
  },
  meetings: {
    title: 'Reuniões marcadas — auditoria do número',
    description: 'De onde vem o valor exibido neste card.',
  },
  goal: {
    title: 'Atingimento da meta — auditoria do número',
    description: 'De onde vem o percentual exibido neste card.',
  },
  conversion: {
    title: 'Conversão para venda (3m) — auditoria do número',
    description: 'De onde vem o percentual — janela móvel de 3 meses.',
  },
  gaps: {
    title: 'Lacunas de dados — auditoria do número',
    description: 'Quais campos ou registros estão incompletos.',
  },
  frequency: {
    title: 'Frequência de compra — auditoria do número',
    description: 'Pedidos por cliente comprador em janela de 90 dias.',
  },
  ltv: {
    title: 'LTV — auditoria do número',
    description: 'Como o valor do tempo de vida do cliente é estimado.',
  },
  repurchase: {
    title: 'Taxa de recompra (3m) — auditoria do número',
    description: 'Clientes que compraram 2+ vezes na janela de 3 meses.',
  },
};

function AuditLogicBlock({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-4">
      <h3 className="mb-3 text-sm font-semibold text-foreground">Como o número é calculado</h3>
      <div className="space-y-2">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-start justify-between gap-4 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="max-w-[60%] text-right font-medium text-foreground">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function AuditEmpty({ message }: { message: string }) {
  return <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">{message}</p>;
}

function MetricAuditDialog({
  card,
  row,
  monthLabel,
  year,
  onClose,
}: {
  card: AuditCardKey | null;
  row: ClientMetric;
  monthLabel: string;
  year: string;
  onClose: () => void;
}) {
  if (!card) return null;
  const config = AUDIT_CARD_CONFIG[card];
  const periodText = `${monthLabel} de ${year} (${formatDateOnly(row.periodStart.toISOString())} a ${formatDateOnly(row.periodEnd.toISOString())})`;

  return (
    <Dialog open={!!card} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{config.title}</DialogTitle>
          <DialogDescription>
            {config.description} · Conta: <span className="font-medium">{row.client.name}</span> · Período: {periodText}
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[65vh] pr-4">
          <div className="space-y-4">
            {card === 'prospect' && <ProspectAudit row={row} />}
            {card === 'meetings' && <MeetingsAudit row={row} />}
            {card === 'goal' && <GoalAudit row={row} />}
            {card === 'conversion' && <ConversionAudit row={row} />}
            {card === 'gaps' && <GapsAudit row={row} />}
            {card === 'frequency' && <FrequencyAudit row={row} />}
            {card === 'ltv' && <LtvAudit row={row} />}
            {card === 'repurchase' && <RepurchaseAudit row={row} />}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

function ProspectAudit({ row }: { row: ClientMetric }) {
  const fmtMoney = (value: number) => formatCurrency(value, row.client.currency);
  const deals = row.prospectadosDeals;
  return (
    <>
      <AuditLogicBlock
        items={[
          ['Valor exibido', <span className="text-base font-bold">{row.prospectados}</span>],
          ['Fonte', 'Tabela pipedrive_deals (Pipedrive)'],
          ['Regra', `Deals criados no período, no pipeline "${row.prospectPipelineName}", excluindo o stage "Base" e a label "Reactivation".`],
          ['Âncora de período', 'Data de criação do deal (pipedrive_add_time)'],
          ['Pipeline encontrado?', row.prospectPipelineFound ? 'Sim' : `Não — pipeline "${row.prospectPipelineName}" não localizado, por isso o número fica 0`],
          ['Total considerado', `${deals.length} deal(s)`],
        ]}
      />
      {deals.length === 0 ? (
        <AuditEmpty message="Nenhum deal entrou no cálculo com os filtros aplicados neste período." />
      ) : (
        <div className="rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Deal / Organização</TableHead>
                <TableHead>Criado em</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deals.map((deal) => (
                <TableRow key={deal.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{deal.organization_name || deal.title || 'Sem nome'}</div>
                    <div className="text-xs text-muted-foreground">#{deal.pipedrive_id}{deal.label ? ` · label: ${deal.label}` : ''}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(deal.pipedrive_add_time)}</TableCell>
                  <TableCell>{deal.stage || '—'}</TableCell>
                  <TableCell>{deal.status || '—'}</TableCell>
                  <TableCell className="text-right">{deal.amount != null ? fmtMoney(Number(deal.amount)) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

// Drill-down de reuniões: lista os registros por trás de um número (marcadas,
// reunião→receita) para validação — data, status, convidado, funil e etapa
// (estas duas só existem quando a reunião tem deal vinculado no Pipedrive).
function funnelTagLabel(tag: string | null, pipelineName: string | null): string {
  const t = (tag ?? '').trim().toLowerCase();
  if (t === 'cs') return 'CS';
  if (t === 'reactivation') return 'Reactivation';
  if (t && t !== 'none') return tag as string;
  return pipelineName ?? 'New Client';
}

function MeetingListDialog({
  open,
  onClose,
  title,
  subtitle,
  items,
  clientId,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  items: ClientMetric['meetingsAudit'];
  clientId: string;
}) {
  const linked = items.filter((i) => i.dealId).length;
  const confirmed = items.filter((i) => i.linkSource === 'direto' || i.linkSource === 'atividade').length;
  const inferred = items.filter((i) => i.linkSource === 'email').length;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {subtitle} · {items.length} reuniões · {linked} com deal vinculado
          </DialogDescription>
        </DialogHeader>
        <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
          <span className="font-medium text-emerald-600">{confirmed} confirmadas</span> (vínculo direto ou via atividade do Pipedrive) ·{' '}
          <span className="font-medium text-amber-700">{inferred} inferidas por e-mail</span> (palpite — confira) ·{' '}
          {items.length - linked} sem vínculo. Use <span className="font-medium">Confirmar</span> para fixar um palpite ou <span className="font-medium">Alterar</span> para corrigir o deal.
        </p>
        <ScrollArea className="max-h-[60vh] pr-4">
          {items.length === 0 ? (
            <AuditEmpty message="Nenhuma reunião neste recorte." />
          ) : (
            <div className="rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Convidado</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Funil</TableHead>
                    <TableHead>Etapa</TableHead>
                    <TableHead className="text-center">Venda?</TableHead>
                    <TableHead className="text-right">Vínculo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap">{formatDateTime(m.scheduledAt)}</TableCell>
                      <TableCell className="font-medium text-foreground">{m.guest ?? 'Sem nome'}</TableCell>
                      <TableCell>{meetingStatusLabel(m.status)}</TableCell>
                      <TableCell>{funnelTagLabel(m.funnelTag, m.pipelineName)}</TableCell>
                      <TableCell className={m.stageName ? '' : 'text-muted-foreground'}>
                        {m.stageName ?? (m.dealId ? '—' : 'sem deal')}
                      </TableCell>
                      <TableCell className="text-center">
                        {m.resultedInSale ? <span className="text-emerald-500">✓</span> : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <MeetingLinkEditor meetingId={m.id} clientId={clientId} dealId={m.dealId} linkSource={m.linkSource} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

function MeetingsAudit({ row }: { row: ClientMetric }) {
  const groups = row.uniqueCompaniesList;
  return (
    <>
      <AuditLogicBlock
        items={[
          ['Valor exibido', <span className="text-base font-bold">{row.uniqueCompanies}</span>],
          ['Fonte', 'Tabela meetings'],
          ['Regra', 'Empresas únicas (guest_company) entre as reuniões criadas no período.'],
          ['Âncora de período', 'Data de criação da reunião (created_at)'],
          ['Reuniões no período', `${row.total}`],
          ['Reuniões realizadas', `${row.completed} (status "completed")`],
          ['Empresas únicas', `${row.uniqueCompanies}`],
        ]}
      />
      {groups.length === 0 ? (
        <AuditEmpty message="Nenhuma empresa com reunião marcada neste período." />
      ) : (
        <div className="rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead className="text-right">Reuniões</TableHead>
                <TableHead>Detalhe (data · status)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => (
                <TableRow key={group.label}>
                  <TableCell className="font-medium text-foreground">{group.label}</TableCell>
                  <TableCell className="text-right">{group.meetings.length}</TableCell>
                  <TableCell>
                    <div className="space-y-0.5 text-xs text-muted-foreground">
                      {group.meetings.map((meeting) => (
                        <div key={meeting.id}>
                          {formatDateTime(meeting.scheduled_at)} · {meetingStatusLabel(meeting.status)}
                          {meeting.guest_name ? ` · ${meeting.guest_name}` : ''}
                        </div>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

function GoalAudit({ row }: { row: ClientMetric }) {
  const pct = getRate(row.completed, row.meetingsTarget);
  return (
    <>
      <AuditLogicBlock
        items={[
          ['Valor exibido', <span className="text-base font-bold">{formatPercent(pct)}</span>],
          ['Fonte da meta', 'Tabela user_goals (monthly_meetings_target)'],
          ['Meta usada', row.meetingsTarget > 0 ? `${row.meetingsTarget} reuniões` : 'Sem meta cadastrada (0)'],
          ['Reuniões realizadas', `${row.completed} (reuniões com status "completed")`],
          ['Fórmula', `realizadas ÷ meta = ${row.completed} ÷ ${row.meetingsTarget || 0}`],
          ['Resultado', formatPercent(pct)],
        ]}
      />
      {row.meetingsTarget === 0 && (
        <AuditEmpty message='Meta mensal de reuniões ausente em user_goals — sem meta, o percentual fica 0%.' />
      )}
      {row.completedMeetings.length === 0 ? (
        <AuditEmpty message="Nenhuma reunião realizada (status completed) entrou no numerador neste período." />
      ) : (
        <div className="rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa / Convidado</TableHead>
                <TableHead>Agendada para</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {row.completedMeetings.map((meeting) => (
                <TableRow key={meeting.id}>
                  <TableCell>
                    <div className="font-medium text-foreground">{meeting.guest_company || meeting.guest_name || 'Sem nome'}</div>
                    {meeting.guest_company && meeting.guest_name && (
                      <div className="text-xs text-muted-foreground">{meeting.guest_name}</div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(meeting.scheduled_at)}</TableCell>
                  <TableCell>{meetingStatusLabel(meeting.status)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

function ConversionAudit({ row }: { row: ClientMetric }) {
  const pct = row.saleConversionRate3m;
  const sales = row.saleMeetings3mList;
  return (
    <>
      <AuditLogicBlock
        items={[
          ['Valor exibido', <span className="text-base font-bold">{formatPercent(pct)}</span>],
          ['Fonte', 'Tabela meetings'],
          ['Janela', 'Últimos 3 meses até o fim do período (independe do período selecionado).'],
          ['Regra de venda vinculada', 'Reunião com pipedrive_deal_id, ou sale_recorded_at, ou resulted_in_sale ∈ {true, yes, sim, won}.'],
          ['Reuniões com venda (numerador)', `${row.saleMeetings3m}`],
          ['Reuniões realizadas (denominador)', `${row.completed3m}`],
          ['Fórmula', `com venda ÷ realizadas = ${row.saleMeetings3m} ÷ ${row.completed3m || 0}`],
          ['Resultado', formatPercent(pct)],
        ]}
      />
      {sales.length === 0 ? (
        <AuditEmpty message="Nenhuma reunião com venda vinculada nos últimos 3 meses." />
      ) : (
        <div className="rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa / Convidado</TableHead>
                <TableHead>Agendada para</TableHead>
                <TableHead>Vínculo da venda</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sales.map((meeting) => (
                <TableRow key={meeting.id}>
                  <TableCell className="font-medium text-foreground">{meeting.guest_company || meeting.guest_name || 'Sem nome'}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(meeting.scheduled_at)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{saleLinkReason(meeting)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

function GapsAudit({ row }: { row: ClientMetric }) {
  return (
    <>
      <AuditLogicBlock
        items={[
          ['Valor exibido', <span className="text-base font-bold">{row.gaps.length}</span>],
          ['Regra', 'Cada lacuna é um campo ou registro incompleto que impede a automação completa das métricas.'],
          ['Total de lacunas', `${row.gaps.length}`],
        ]}
      />
      {row.gaps.length === 0 ? (
        <AuditEmpty message="Nenhuma lacuna de dados identificada para esta conta neste período." />
      ) : (
        <div className="rounded-lg border border-border bg-muted/20 p-4">
          <div className="space-y-2">
            {row.gaps.map((gap) => (
              <div key={gap} className="flex items-start gap-2 text-sm text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-warning" />
                <span>{gap}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function FrequencyAudit({ row }: { row: ClientMetric }) {
  return (
    <AuditLogicBlock
      items={[
        ['Valor exibido', <span className="text-base font-bold">{row.averageFrequencyOrders.toFixed(1)} pedidos/cliente</span>],
        ['Fonte', 'pipedrive_deals ganhos nos últimos 3 meses (janela de 90 dias).'],
        ['Negócios ganhos 3m (numerador)', `${row.wonDeals3mTotal}`],
        ['Empresas compradoras distintas (denominador)', `${row.repurchaseDenominator}`],
        ['Fórmula', `ganhos ÷ empresas = ${row.wonDeals3mTotal} ÷ ${row.repurchaseDenominator || 0}`],
        ['Resultado', `${row.averageFrequencyOrders.toFixed(1)} pedidos por cliente em 90 dias`],
        ['Intervalo médio entre pedidos', row.averageDaysBetweenOrders > 0 ? `${row.averageDaysBetweenOrders.toFixed(0)} dias` : 'Sem recompra na janela'],
      ]}
    />
  );
}

function LtvAudit({ row }: { row: ClientMetric }) {
  const fmtMoney = (value: number) => formatCurrency(value, row.client.currency);
  const usesLifetime = row.lifetimeMonths != null && row.aov3mGlobal > 0;
  return (
    <AuditLogicBlock
      items={[
        ['Valor exibido', <span className="text-base font-bold">{fmtMoney(row.ltv)}</span>],
        ['Método', usesLifetime
          ? 'AOV (3m) × (frequência ÷ 3) × vida média (meses).'
          : 'Sem vida média cadastrada → fallback: receita ganha 3m ÷ empresas compradoras (ticket médio por cliente).'],
        ['AOV 3m', fmtMoney(row.aov3mGlobal)],
        ['Frequência (pedidos/cliente em 90 dias)', row.averageFrequencyOrders.toFixed(1)],
        ['Vida média do cliente', row.lifetimeMonths != null ? `${row.lifetimeMonths} meses (campo customer_lifetime_months)` : 'Não cadastrada — usando fallback'],
        ['Fórmula', usesLifetime
          ? `${fmtMoney(row.aov3mGlobal)} × (${row.averageFrequencyOrders.toFixed(1)} ÷ 3) × ${row.lifetimeMonths} = ${fmtMoney(row.ltv)}`
          : `receita 3m ÷ ${row.repurchaseDenominator || 0} empresas = ${fmtMoney(row.ltv)}`],
      ]}
    />
  );
}

function RepurchaseAudit({ row }: { row: ClientMetric }) {
  return (
    <AuditLogicBlock
      items={[
        ['Valor exibido', <span className="text-base font-bold">{formatPercent(row.repurchaseRate)}</span>],
        ['Fonte', 'pipedrive_deals ganhos nos últimos 3 meses, agrupados por empresa.'],
        ['Regra de recompra', 'Empresa com 2 ou mais negócios ganhos na janela de 3 meses.'],
        ['Empresas com recompra (numerador)', `${row.repurchaseNumerator}`],
        ['Empresas compradoras (denominador)', `${row.repurchaseDenominator}`],
        ['Fórmula', `com recompra ÷ compradoras = ${row.repurchaseNumerator} ÷ ${row.repurchaseDenominator || 0}`],
        ['Resultado', formatPercent(row.repurchaseRate)],
      ]}
    />
  );
}

function Metric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <div className="mb-2 flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4" />
        <span className="text-xs">{label}</span>
      </div>
      <div className="text-lg font-semibold text-foreground">{value}</div>
    </div>
  );
}

function orBlocked(value: string | null | undefined, fallback = 'Sem campo') {
  return value?.trim() || fallback;
}

const NUMERIC_PLANNING_FIELDS = ['expected_prospects', 'aov_target', 'lag_time_days', 'customer_lifetime_months', 'lag_leading_weeks', 'lag_focus_weeks', 'lag_revenue_weeks', 'meetings_target', 'expected_prospects_new', 'expected_prospects_reprospect_cold', 'expected_prospects_reprospect_hot'];

function InlineEdit({
  value,
  field,
  onSave,
  type = 'text',
  placeholder = 'Clique para editar',
  display,
}: {
  value: string | number | null | undefined;
  field: string;
  onSave: (field: string, raw: string) => Promise<void>;
  type?: 'text' | 'number' | 'textarea';
  placeholder?: string;
  display?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  // Depois de salvar, o refetch da página leva vários segundos — sem isto, o
  // campo voltava a exibir o valor ANTIGO do cache até o refetch terminar,
  // parecendo que a edição não salvou. Mostra o valor recém-salvo na hora.
  const [savedDraft, setSavedDraft] = useState<string | null>(null);

  // Valor fresco do servidor chegou — volta a exibir a fonte da verdade.
  useEffect(() => { setSavedDraft(null); }, [value]);

  const startEdit = () => {
    setDraft(savedDraft ?? (value != null ? String(value) : ''));
    setEditing(true);
  };

  const commit = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(field, draft);
      setSavedDraft(draft);
    } finally {
      setSaving(false);
      setEditing(false);
    }
  };

  const inputCls = 'w-full rounded border border-primary bg-background px-1.5 py-1 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary';

  if (editing) {
    if (type === 'textarea') {
      return (
        <textarea
          autoFocus
          rows={3}
          className={inputCls}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          disabled={saving}
        />
      );
    }
    return (
      <input
        autoFocus
        type={type}
        className={inputCls}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
        disabled={saving}
      />
    );
  }

  const shown = savedDraft !== null
    ? (savedDraft.trim() ? savedDraft : null)
    : (display ?? (value != null ? String(value) : null));
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={startEdit}
      onKeyDown={(e) => e.key === 'Enter' && startEdit()}
      className="cursor-text rounded px-1 transition-colors hover:bg-primary/10"
      title="Clique para editar"
    >
      {shown ?? <span className="italic text-muted-foreground">{placeholder}</span>}
      {saving && <span className="ml-1 text-xs text-muted-foreground">…</span>}
    </span>
  );
}

// Editor de META autônomo para a tela principal: grava direto na tabela certa
// (monthly_planning ou pipeline_monthly_targets) e invalida as métricas. Só
// gestores editam; demais veem o valor. Permite ajustar as metas no mesmo lugar
// em que o time acompanha os números, garantindo registro correto.
function MetaInlineEdit({
  clientId,
  year,
  month,
  planningId,
  target,
  value,
  display,
}: {
  clientId: string;
  year: string;
  month: string;
  planningId?: string | null;
  target: { kind: 'planning'; field: string } | { kind: 'funnel-revenue'; pipelineId: string };
  value: number | null | undefined;
  display?: string;
}) {
  const { effectiveIsManager } = useAuth();
  const qc = useQueryClient();
  const save = async (_field: string, raw: string) => {
    const coerced = raw.trim() ? Number(raw) : null;
    let error: { message?: string } | null = null;
    if (target.kind === 'planning') {
      const patch = { [target.field]: coerced };
      ({ error } = planningId
        ? await (supabase as any).from('monthly_planning').update(patch).eq('id', planningId)
        : await (supabase as any).from('monthly_planning').upsert(
            { client_id: clientId, year: Number(year), month: Number(month), ...patch },
            { onConflict: 'client_id,year,month' },
          ));
    } else {
      ({ error } = await (supabase as any).from('pipeline_monthly_targets').upsert(
        { client_id: clientId, pipeline_pipedrive_id: target.pipelineId, year: Number(year), month: Number(month), revenue_target: coerced },
        { onConflict: 'client_id,pipeline_pipedrive_id,month,year' },
      ));
    }
    if (error) { toast.error('Erro ao salvar a meta'); throw error; }
    toast.success('Meta salva');
    qc.invalidateQueries({ queryKey: ['meeting-metrics-by-account'] });
  };
  if (!effectiveIsManager) {
    return <span>{display ?? (value != null ? String(value) : '—')}</span>;
  }
  return <InlineEdit value={value} field="meta" onSave={save} type="number" display={display} placeholder="def. meta" />;
}

// Projeções de receita do pipeline existente: para cada funil, usa a conversão
// histórica e o lead time médio de cada etapa para estimar quanto da receita
// aberta deve fechar e quando — insumo do planejamento do mês seguinte.
type FunnelProjectionDeal = ClientMetric['funnelRows'][number]['projection']['deals'][number];

// Negócios abertos agrupados por etapa. A última etapa do funil (mais avançada)
// vem primeiro e já expandida; as demais ficam recolhidas atrás de uma seta.
// Cada grupo mostra 5 negócios inicialmente, com "ver mais".
function ProjectionDealsByStage({
  deals,
  fmtMoney,
}: {
  deals: FunnelProjectionDeal[];
  fmtMoney: (value: number) => string;
}) {
  const INITIAL = 5;
  const groups = useMemo(() => {
    const map = new Map<string, { name: string; order: number; items: FunnelProjectionDeal[] }>();
    for (const item of deals) {
      const g = map.get(item.stageName) ?? { name: item.stageName, order: item.stageOrder, items: [] };
      g.items.push(item);
      map.set(item.stageName, g);
    }
    // Última etapa (maior stage_order) primeiro.
    return Array.from(map.values()).sort((a, b) => b.order - a.order);
  }, [deals]);

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(groups[0] ? [groups[0].name] : []));
  const [showAll, setShowAll] = useState<Set<string>>(new Set());
  const toggle = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  };

  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhum negócio aberto para projetar.</p>;
  }

  return (
    <div className="space-y-2">
      {groups.map((group) => {
        const isOpen = expanded.has(group.name);
        const seeAll = showAll.has(group.name);
        const visible = seeAll ? group.items : group.items.slice(0, INITIAL);
        const totalExpected = group.items.reduce((sum, i) => sum + i.expectedValue, 0);
        return (
          <div key={group.name} className="rounded-lg border border-border">
            <button
              type="button"
              onClick={() => setExpanded((s) => toggle(s, group.name))}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted/40"
            >
              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                {group.name}
                <Badge variant="outline">{group.items.length}</Badge>
              </span>
              <span className="text-xs text-muted-foreground">valor esperado {fmtMoney(totalExpected)}</span>
            </button>
            {isOpen && (
              <div className="border-t border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Negócio</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead className="text-right">Conversão da etapa</TableHead>
                      <TableHead className="text-right">Valor esperado</TableHead>
                      <TableHead className="text-right">Fechamento estimado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((item) => (
                      <TableRow key={item.deal.id}>
                        <TableCell className="max-w-[260px] truncate font-medium text-foreground">
                          {item.deal.title || item.deal.organization_name || 'Sem título'}
                        </TableCell>
                        <TableCell className="text-right">{fmtMoney(item.grossValue)}</TableCell>
                        <TableCell className="text-right">{formatPercent(item.conversion)}</TableCell>
                        <TableCell className="text-right">{fmtMoney(item.expectedValue)}</TableCell>
                        <TableCell className="text-right">
                          {item.expectedClose
                            ? item.expectedClose < new Date()
                              ? <Badge variant="secondary">iminente ({format(item.expectedClose, 'dd/MM')})</Badge>
                              : `${format(item.expectedClose, 'dd/MM/yyyy')}${item.closeBasis === 'creation' ? ' ≈' : ''}`
                            : 'Sem histórico p/ estimar'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {group.items.length > INITIAL && (
                  <button
                    type="button"
                    onClick={() => setShowAll((s) => toggle(s, group.name))}
                    className="w-full px-3 py-2 text-xs font-medium text-primary hover:bg-muted/40"
                  >
                    {seeAll ? 'Ver menos' : `Ver mais (+${group.items.length - INITIAL})`}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ProjectionsView({ row }: { row: ClientMetric }) {
  const fmtMoney = (value: number) => formatCurrency(value, row.client.currency);
  const funnels = row.funnelRows.filter((funnel) => funnel.projection.openCount > 0);
  const totals = row.funnelRows.reduce(
    (acc, funnel) => ({
      openCount: acc.openCount + funnel.projection.openCount,
      openGrossValue: acc.openGrossValue + funnel.projection.openGrossValue,
      totalExpected: acc.totalExpected + funnel.projection.totalExpected,
      expectedByPeriodEnd: acc.expectedByPeriodEnd + funnel.projection.expectedByPeriodEnd,
      expectedByNextMonthEnd: acc.expectedByNextMonthEnd + funnel.projection.expectedByNextMonthEnd,
    }),
    { openCount: 0, openGrossValue: 0, totalExpected: 0, expectedByPeriodEnd: 0, expectedByNextMonthEnd: 0 },
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Projeções do funil — {row.client.name}</CardTitle>
          <CardDescription>
            Receita provável do pipeline já existente: valor de cada negócio aberto × conversão histórica da etapa atual,
            com fechamento estimado pela entrada na etapa atual + tempo médio etapa→ganho (sem histórico de etapa, cai para criação + ciclo cheio).
            Use no fim do mês para saber com quanto já dá para contar no mês seguinte.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Metric icon={Users} label="Negócios abertos no funil" value={totals.openCount} />
            <Metric icon={CircleDollarSign} label="Valor bruto em aberto" value={fmtMoney(totals.openGrossValue)} />
            <Metric icon={TrendingUp} label="Receita provável (ponderada)" value={fmtMoney(totals.totalExpected)} />
            <Metric icon={CalendarCheck} label="Provável até fim do mês seguinte" value={fmtMoney(totals.expectedByNextMonthEnd)} />
          </div>
        </CardContent>
      </Card>

      {funnels.length === 0 && (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Nenhum negócio aberto nos funis desta conta — sem pipeline para projetar.
          </CardContent>
        </Card>
      )}

      {funnels.map((funnel) => (
        <TemplateSection
          key={funnel.pipeline.pipedrive_id}
          title={pipelineName(funnel.pipeline)}
          description={`${funnel.projection.openCount} negócio(s) aberto(s) · receita provável ${fmtMoney(funnel.projection.totalExpected)} · até o fim do período ${fmtMoney(funnel.projection.expectedByPeriodEnd)} · até o fim do mês seguinte ${fmtMoney(funnel.projection.expectedByNextMonthEnd)}`}
        >
          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-sm font-semibold text-foreground">Etapas (conversão e lead time históricos)</h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Etapa</TableHead>
                    <TableHead className="text-right">Negócios hoje</TableHead>
                    <TableHead className="text-right">Conversão p/ ganho</TableHead>
                    <TableHead className="text-right">Etapa → ganho</TableHead>
                    <TableHead className="text-right">Ciclo cheio</TableHead>
                    <TableHead className="text-right">Receita projetada</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {funnel.stageRows.map((stageRow) => (
                    <TableRow key={stageRow.stage.pipedrive_id}>
                      <TableCell>{stageRow.stage.name}</TableCell>
                      <TableCell className="text-right">{stageRow.currentDeals}</TableCell>
                      <TableCell className="text-right">{stageRow.stageConversion == null ? 'Sem dados' : formatPercent(stageRow.stageConversion)}</TableCell>
                      <TableCell className="text-right">{stageRow.stageLeadTime != null ? `${Math.round(stageRow.stageLeadTime)} dias` : 'Sem histórico'}</TableCell>
                      <TableCell className="text-right">{stageRow.leadTime ? `${Math.round(stageRow.leadTime)} dias` : '-'}</TableCell>
                      <TableCell className="text-right">{fmtMoney(stageRow.projectedRevenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold text-foreground">Negócios abertos por etapa</h3>
              <ProjectionDealsByStage deals={funnel.projection.deals} fmtMoney={fmtMoney} />
              <p className="mt-2 text-xs text-muted-foreground">
                Etapas ordenadas da mais avançada (já expandida) para a mais inicial. Datas com ≈ usam criação + ciclo cheio (sem histórico de entrada na etapa).
              </p>
            </div>
          </div>
        </TemplateSection>
      ))}
    </div>
  );
}

function MonthlyOnePager({
  row,
  monthLabel,
  year,
  month,
  onRefetch,
}: {
  row: ClientMetric;
  monthLabel: string;
  year: string;
  month: string;
  onRefetch: () => void;
}) {
  const fmtMoney = (value: number) => formatCurrency(value, row.client.currency);
  const savePlanningField = async (field: string, raw: string) => {
    const coerced = NUMERIC_PLANNING_FIELDS.includes(field)
      ? (raw.trim() ? Number(raw) : null)
      : (raw.trim() || null);
    const patch = { [field]: coerced };
    const { error } = row.planning?.id
      ? await (supabase as any).from('monthly_planning').update(patch).eq('id', row.planning.id)
      : await (supabase as any).from('monthly_planning').upsert(
          { client_id: row.client.id, year: Number(year), month: Number(month), ...patch },
          { onConflict: 'client_id,year,month' },
        );
    if (error) { toast.error('Erro ao salvar'); throw error; }
    toast.success('Salvo');
    onRefetch();
  };

  const saveFunnelTarget = async (pipelineId: string, field: 'aov_target' | 'corrective_action', raw: string) => {
    const coerced = field === 'aov_target' ? (raw.trim() ? Number(raw) : null) : (raw.trim() || null);
    const { error } = await (supabase as any).from('pipeline_monthly_targets').upsert(
      {
        client_id: row.client.id,
        pipeline_pipedrive_id: pipelineId,
        year: Number(year),
        month: Number(month),
        [field]: coerced,
      },
      { onConflict: 'client_id,pipeline_pipedrive_id,month,year' },
    );
    if (error) { toast.error('Erro ao salvar'); throw error; }
    toast.success('Salvo');
    onRefetch();
  };

  const funnelIe = (pipelineId: string, field: 'aov_target' | 'corrective_action', value: string | number | null, display?: string) => (
    <InlineEdit
      value={value}
      field={field}
      onSave={(_, raw) => saveFunnelTarget(pipelineId, field, raw)}
      type={field === 'aov_target' ? 'number' : 'text'}
      display={display}
    />
  );

  const ie = (field: string, type: 'text' | 'number' | 'textarea' = 'text', display?: string) => (
    <InlineEdit
      value={(row.planning as Record<string, unknown> | null)?.[field] as string | number | null}
      field={field}
      onSave={savePlanningField}
      type={type}
      display={display}
    />
  );

  const monthColor = row.revenueTarget === 0
    ? 'amarelo'
    : row.revenueActual >= row.revenueTarget
      ? 'verde'
      : row.revenueActual >= row.revenueTarget * 0.8
        ? 'amarelo'
        : 'vermelho';
  const monthJustification = row.revenueTarget === 0
    ? 'Meta de receita do mês não cadastrada.'
    : row.revenueActual >= row.revenueTarget
      ? 'Receita do mês fechado bateu ou superou a meta cadastrada.'
      : 'Receita do mês fechado ficou abaixo da meta cadastrada.';
  const monthRevenueDelta = row.revenueActual - row.revenueTarget;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <CardTitle>ONE-PAGER MENSAL — {row.client.name}</CardTitle>
              <CardDescription>
                AM: pendente · Mês fechado: <span className="capitalize">{monthLabel}</span> de {year} · <span className="italic text-xs">campos em itálico são editáveis — clique para editar</span>
              </CardDescription>
            </div>
            <Badge variant={monthColor === 'verde' ? 'outline' : 'secondary'}>Cor do mês: {monthColor}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Justificativa: {monthJustification}</p>
        </CardContent>
      </Card>

      <TemplateSection title="Métricas Base do Mês">
        <div className="space-y-6">
          <div>
            <MetricBlock
              title="Leads"
              rows={[
                ['Prospectados no mês', row.prospectados],
                ['Meta do mês', ie('expected_prospects', 'number')],
                ['Projetado p/ hoje', row.planning?.expected_prospects != null ? Math.round(row.planning.expected_prospects * row.paceFraction) : 'Sem meta'],
                ['Δ vs projetado', row.planning?.expected_prospects != null ? (() => { const proj = Math.round(row.planning!.expected_prospects! * row.paceFraction); const d = row.prospectados - proj; return `${d >= 0 ? '+' : ''}${d} (${formatPercent(getRate(d, proj))})`; })() : 'Bloqueado'],
                ['Motivo da diferença — prospectados', ie('prospects_diff_reason', 'textarea')],
                ['Reuniões marcadas no mês', row.total],
                ['Meta de reuniões', ie('meetings_target', 'number', row.planning?.meetings_target != null ? String(row.planning.meetings_target) : (row.meetingsTargetFromGoals ? `${row.meetingsTargetFromGoals} (soma de user_goals — clique p/ sobrepor)` : undefined))],
                ['Reuniões projetadas p/ hoje', row.meetingsTarget ? Math.round(row.meetingsTarget * row.paceFraction) : 'Sem meta'],
                ['Δ vs projetado — reuniões', row.meetingsTarget ? (() => { const proj = Math.round(row.meetingsTarget * row.paceFraction); const d = row.total - proj; return `${d >= 0 ? '+' : ''}${d} (${formatPercent(getRate(d, proj))})`; })() : 'Bloqueado'],
                ['Motivo da diferença — reuniões', ie('meetings_diff_reason', 'textarea')],
                ['Vida média do cliente (premissa do LTV)', <span>{ie('customer_lifetime_months', 'number')} meses — alimenta o LTV exibido no topo</span>],
              ]}
            />
            <ProspectBreakdownPanel
              breakdown={row.prospectBreakdown}
              planning={row.planning}
              paceFraction={row.paceFraction}
              targetEditor={(field) => ie(field, 'number')}
            />
          </div>

          <MetricBlock
            title="Base"
            rows={[
              ['Frequência atual', `${row.averageFrequencyOrders.toFixed(1)} pedidos por cliente em 90 dias`],
              ['LTV', <span>{fmtMoney(row.ltv)} (vida média: {ie('customer_lifetime_months', 'number')} meses)</span>],
              ['Taxa de recompra 3m', formatPercent(row.repurchaseRate)],
            ]}
          />

          <div>
            <h3 className="mb-3 text-sm font-semibold text-foreground">Conversão por funil</h3>
            <FunnelMetricTable
              rows={row.funnelRows}
              columns={[
                ['3 meses', (funnel) => formatPercent(funnel.conversion3m)],
                ['1 mês fechado', (funnel) => formatPercent(funnel.conversion1m)],
                ['Ideal', (funnel) => {
                  const rates = funnel.stageRows.map((s) => s.targetConversionRate).filter((r): r is number => r != null);
                  if (rates.length === 0) return 'Sem meta';
                  return formatPercent(rates.reduce((acc, r) => acc * r, 1));
                }],
                ['Ação corretiva', (funnel) => funnelIe(funnel.pipeline.pipedrive_id, 'corrective_action', funnel.correctiveAction)],
              ]}
            />
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold text-foreground">AOV por funil</h3>
            <FunnelMetricTable
              rows={row.funnelRows}
              columns={[
                ['3 meses', (funnel) => fmtMoney(funnel.aov3m)],
                ['1 mês fechado', (funnel) => fmtMoney(funnel.aov1m)],
                ['Ideal', (funnel) => funnelIe(funnel.pipeline.pipedrive_id, 'aov_target', funnel.aovTarget, funnel.aovTarget ? fmtMoney(funnel.aovTarget) : undefined)],
                ['Ação corretiva', (funnel) => funnelIe(funnel.pipeline.pipedrive_id, 'corrective_action', funnel.correctiveAction)],
              ]}
            />
          </div>
        </div>
      </TemplateSection>

      <TemplateSection title="Receita do Mês">
        <div className="grid gap-4">
          <MetricBlock
            title="Receita"
            rows={[
              ['Receita do mês fechado', fmtMoney(row.revenueActual)],
              ['Receita esperada do mês', `${row.revenueTarget ? fmtMoney(row.revenueTarget) : 'Sem target'} | Δ: ${row.revenueTarget ? fmtMoney(monthRevenueDelta) : 'bloqueado'}`],
              ['Receita esperada até hoje', row.revenueTarget ? `${fmtMoney(row.expectedRevenueToDate)} | Δ: ${fmtMoney(row.revenueActual - row.expectedRevenueToDate)}` : 'Sem target'],
              ['Receita/dia daqui em diante', row.revenueTarget ? fmtMoney(row.requiredDailyRevenue) : 'Sem target'],
            ]}
          />
        </div>
        <div className="mt-6">
          <h3 className="mb-3 text-sm font-semibold text-foreground">Por funil (mês fechado)</h3>
          <FunnelMetricTable
            rows={row.funnelRows}
            columns={[
              ['Receita', (funnel) => fmtMoney(funnel.revenueActual)],
              ['Esperado até hoje', (funnel) => funnel.revenueTarget ? fmtMoney(funnel.revenueExpectedToDate) : 'Sem target'],
              ['Esperado do mês', (funnel) => funnel.revenueTarget ? fmtMoney(funnel.revenueTarget) : 'Sem target'],
              ['Δ vs. hoje', (funnel) => funnel.revenueTarget ? fmtMoney(funnel.revenueActual - funnel.revenueExpectedToDate) : 'Sem target'],
              ['Receita/dia daqui', (funnel) => funnel.revenueTarget ? fmtMoney(funnel.requiredDailyRevenue) : 'Sem target'],
              ['Conversão acumulada', (funnel) => formatPercent(funnel.conversion3m)],
              ['Ação', (funnel) => funnelIe(funnel.pipeline.pipedrive_id, 'corrective_action', funnel.correctiveAction)],
            ]}
          />
        </div>
      </TemplateSection>

      <TemplateSection title="Métricas de Oferta do Mês">
        <div className="grid gap-4 lg:grid-cols-3">
          <MetricBlock
            title="Volumes"
            rows={[
              ['Reuniões feitas no mês', row.completed],
              ['Ofertas feitas', `${row.offersMade} (${formatPercent(getRate(row.offersMade, row.completed))} sobre reuniões)`],
              ['Ofertas aceitas', `${row.offersAccepted} (${formatPercent(getRate(row.offersAccepted, row.offersMade))} sobre ofertas)`],
            ]}
          />
          <MetricBlock
            title="Deliverables on-time"
            rows={[
              ['Prometidos', row.promisedDeliverables],
              ['Entregues no prazo', row.onTimeDeliverables],
              ['Atrasados', row.delayedDeliverables],
            ]}
          />
          <MetricBlock
            title="Padrões recorrentes"
            rows={[
              ['Reuniões sem oferta — padrão', ie('no_offer_reason', 'textarea')],
              ['Ofertas recusadas — padrão', ie('offer_loss_reason', 'textarea')],
              ['Atrasos de entregas — padrão', ie('task_delay_reason', 'textarea')],
            ]}
          />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <MeetingReasonList title="Reuniões que não viraram oferta" meetings={row.meetingsWithoutOffer} />
          <DealReasonList title="Ofertas recusadas" deals={row.offersRejected} />
        </div>
      </TemplateSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <TemplateSection title="Diagnóstico do Mês">
          <MetricBlock
            rows={[
              ['Bottleneck do mês', row.revenueActual < row.revenueTarget ? 'Receita abaixo da meta' : row.total < row.meetingsExpected ? 'Reuniões abaixo da meta' : 'Sem gargalo crítico automático'],
              ['Evidência observável', `${row.total} reuniões; ${fmtMoney(row.revenueActual)} em receita; ${row.gaps.length} lacuna(s)`],
              ['Causa raiz (hipótese específica)', ie('what_didnt_work', 'textarea')],
              ['5 Whys', ie('five_whys', 'textarea')],
              ['5 Whys aplicado', row.planning?.five_whys?.trim() ? 'sim' : 'não'],
              ['Mudanças de playbook em curso', ie('playbook_changes', 'textarea')],
              ['Lições aprendidas', ie('lessons_learned', 'textarea')],
            ]}
          />
        </TemplateSection>

        <TemplateSection title="Plano do Mês Seguinte">
          <MetricBlock
            rows={[
              ['Métrica em foco proposta', row.revenueActual < row.revenueTarget ? 'Receita' : 'Conversão reunião → oferta'],
              ['Meta de receita a comprometer', `${fmtMoney(row.revenueTarget)} (baseline: ${fmtMoney(row.revenueActual)} | target: ${fmtMoney(row.revenueTarget)})`],
              ['Lag p/ leading mexer', ie('lag_leading_weeks', 'number', row.planning?.lag_leading_weeks != null ? `${row.planning.lag_leading_weeks} semanas` : undefined)],
              ['Lag p/ métrica em foco', ie('lag_focus_weeks', 'number', row.planning?.lag_focus_weeks != null ? `${row.planning.lag_focus_weeks} semanas` : undefined)],
              ['Lag p/ virar receita reportada', ie('lag_revenue_weeks', 'number', row.planning?.lag_revenue_weeks != null ? `${row.planning.lag_revenue_weeks} semanas` : undefined)],
              ['Leading indicator semanal', 'Ofertas feitas / reuniões feitas'],
            ]}
          />
          <div className="mt-4">
            <StructuredListEditor
              title="Plays (2 a 4) — play | métrica que move | lag (semanas)"
              table="monthly_plays"
              planningId={row.planning?.id ?? null}
              rows={row.plays}
              fields={[
                { key: 'play', label: 'Play' },
                { key: 'metric_moved', label: 'Métrica que move' },
                { key: 'lag_weeks', label: 'Lag (semanas)', type: 'number' },
              ]}
              onRefetch={onRefetch}
            />
          </div>
        </TemplateSection>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <TemplateSection title="Riscos e Oportunidades">
          <MetricBlock
            rows={[
              ['Risco de churn', ie('churn_risk', 'textarea')],
              ['Sinal competitivo', ie('competitive_signal', 'textarea')],
              ['Oportunidade de expansão de escopo', ie('expansion_opportunity', 'textarea')],
            ]}
          />
        </TemplateSection>

        <TemplateSection title="Decisões para Demo Person e Squad">
          <StructuredListEditor
            title="Decisões — decisão | recomendação do AM | implicações A vs. B"
            table="monthly_decisions"
            planningId={row.planning?.id ?? null}
            rows={row.decisions}
            fields={[
              { key: 'decision', label: 'Decisão' },
              { key: 'recommendation', label: 'Recomendação do AM' },
              { key: 'implications', label: 'Implicações A vs. B' },
            ]}
            onRefetch={onRefetch}
          />
          <div className="mt-4">
            <MetricBlock
              rows={[
                ['Squad — alguém precisando da atenção do Demo Person? Por quê?', ie('squad_attention', 'textarea')],
                ['Notas do estrategista', ie('strategist_notes', 'textarea')],
              ]}
            />
          </div>
        </TemplateSection>
      </div>
    </div>
  );
}

// Dropdown com a quebra de prospects por origem. Cada linha mostra o atual, a
// meta (editável), o projetado para a data de hoje (meta × fração de dias úteis
// decorridos) e a variação frente ao projetado. Oculto quando a conta não tem
// dados suficientes para classificar (classifiable=false).
function ProspectBreakdownPanel({
  breakdown,
  planning,
  paceFraction,
  targetEditor,
}: {
  breakdown: ClientMetric['prospectBreakdown'];
  planning: PlanningSummary | null | undefined;
  paceFraction: number;
  targetEditor: (field: string) => ReactNode;
}) {
  if (!breakdown.classifiable) return null;
  const rows = [
    { label: 'New new', count: breakdown.counts.new, field: 'expected_prospects_new', target: planning?.expected_prospects_new },
    { label: 'Reprospect cold (no reply)', count: breakdown.counts.reprospect_cold, field: 'expected_prospects_reprospect_cold', target: planning?.expected_prospects_reprospect_cold },
    { label: 'Reprospect hot (after lead replied)', count: breakdown.counts.reprospect_hot, field: 'expected_prospects_reprospect_hot', target: planning?.expected_prospects_reprospect_hot },
  ];
  return (
    <details className="mt-3 rounded-lg border border-border bg-muted/10 p-3">
      <summary className="cursor-pointer text-sm font-medium text-foreground">
        Quebra de prospects — {breakdown.counts.new} new · {breakdown.counts.reprospect_cold} reprospect cold · {breakdown.counts.reprospect_hot} reprospect hot
      </summary>
      <Table className="mt-2">
        <TableHeader>
          <TableRow>
            <TableHead>Origem</TableHead>
            <TableHead className="text-right">Atual</TableHead>
            <TableHead className="text-right">Meta</TableHead>
            <TableHead className="text-right">Projetado p/ hoje</TableHead>
            <TableHead className="text-right">Δ vs projetado</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const projected = row.target != null ? Math.round(Number(row.target) * paceFraction) : null;
            const delta = projected != null ? row.count - projected : null;
            return (
              <TableRow key={row.field}>
                <TableCell>{row.label}</TableCell>
                <TableCell className="text-right">{row.count}</TableCell>
                <TableCell className="text-right">{targetEditor(row.field)}</TableCell>
                <TableCell className="text-right">{projected != null ? projected : 'Sem meta'}</TableCell>
                <TableCell className="text-right">{delta != null ? `${delta >= 0 ? '+' : ''}${delta}` : '—'}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </details>
  );
}

function TemplateSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function MetricBlock({ title, rows }: { title?: string; rows: Array<[string, ReactNode]> }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4">
      {title && <h3 className="mb-3 text-sm font-semibold text-foreground">{title}</h3>}
      <div className="space-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-start justify-between gap-4 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="max-w-[60%] text-right font-medium text-foreground">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

type FunnelRow = ClientMetric['funnelRows'][number];

function FunnelMetricTable({
  rows,
  columns,
}: {
  rows: FunnelRow[];
  columns: Array<[string, (row: FunnelRow) => ReactNode]>;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Funil</TableHead>
          {columns.map(([label]) => (
            <TableHead key={label} className="text-right">{label}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 && (
          <TableRow>
            <TableCell colSpan={columns.length + 1} className="py-6 text-center text-muted-foreground">
              Nenhum funil ativo encontrado.
            </TableCell>
          </TableRow>
        )}
        {rows.map((row) => (
          <TableRow key={row.pipeline.pipedrive_id}>
            <TableCell className="font-medium">{pipelineName(row.pipeline)}</TableCell>
            {columns.map(([label, render]) => (
              <TableCell key={label} className="text-right">{render(row)}</TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// Editor de listas estruturadas por planejamento mensal (plays / decisões).
// Cada linha tem campos editáveis inline e botão de remover; "Adicionar" cria
// uma linha vazia. Exige o planejamento do mês já cadastrado (planning_id).
function StructuredListEditor({
  title,
  table,
  planningId,
  rows,
  fields,
  onRefetch,
}: {
  title: string;
  table: 'monthly_plays' | 'monthly_decisions';
  planningId: string | null;
  rows: Array<Record<string, unknown> & { id: string }>;
  fields: Array<{ key: string; label: string; type?: 'text' | 'number' }>;
  onRefetch: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const addRow = async () => {
    if (!planningId) {
      toast.error('Cadastre o planejamento do mês primeiro (qualquer campo de análise).');
      return;
    }
    setBusy(true);
    const { error } = await supabase.from(table).insert({ planning_id: planningId, sort_order: rows.length });
    setBusy(false);
    if (error) { toast.error('Erro ao adicionar'); return; }
    onRefetch();
  };

  const saveField = async (id: string, key: string, raw: string, numeric: boolean) => {
    const coerced = numeric ? (raw.trim() ? Number(raw) : null) : (raw.trim() || null);
    const { error } = await (supabase as any).from(table).update({ [key]: coerced }).eq('id', id);
    if (error) { toast.error('Erro ao salvar'); throw error; }
    toast.success('Salvo');
    onRefetch();
  };

  const removeRow = async (id: string) => {
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) { toast.error('Erro ao remover'); return; }
    onRefetch();
  };

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <Button variant="outline" size="sm" onClick={addRow} disabled={busy}>Adicionar</Button>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum item cadastrado.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((row, index) => (
            <div key={row.id} className="rounded border border-border/60 p-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">{index + 1}.</span>
                <Button variant="ghost" size="sm" className="h-6 px-2 text-destructive" onClick={() => removeRow(row.id)}>
                  Remover
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {fields.map((field) => (
                  <div key={field.key} className="text-sm">
                    <span className="block text-xs text-muted-foreground">{field.label}</span>
                    <InlineEdit
                      value={row[field.key] as string | number | null}
                      field={field.key}
                      onSave={(_, raw) => saveField(row.id, field.key, raw, field.type === 'number')}
                      type={field.type ?? 'text'}
                      placeholder="clique para preencher"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DealReasonList({ title, deals }: { title: string; deals: DealSummary[] }) {
  const [localReasons, setLocalReasons] = useState<Record<string, string | null>>({});

  const saveDealReason = async (dealId: string, raw: string) => {
    const trimmed = raw.trim() || null;
    // lost_reason é coluna vigiada pelo trigger pipedrive_outbox_capture:
    // a edição é propagada de volta ao Pipedrive pelo push do outbox.
    const { error } = await supabase.from('pipedrive_deals').update({ lost_reason: trimmed }).eq('id', dealId);
    if (error) { toast.error('Erro ao salvar'); throw error; }
    setLocalReasons((prev) => ({ ...prev, [dealId]: trimmed }));
    toast.success('Salvo — será sincronizado com o Pipedrive');
  };

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4">
      <h3 className="mb-3 text-sm font-semibold text-foreground">{title}</h3>
      {deals.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum item identificado automaticamente.</p>
      ) : (
        <div className="space-y-3">
          {deals.slice(0, 8).map((deal, index) => {
            const reason = deal.id in localReasons ? localReasons[deal.id] : deal.lost_reason;
            return (
              <div key={deal.id} className="text-sm">
                <span className="font-medium text-foreground">
                  {index + 1}. {deal.organization_name || deal.title || 'Cliente sem nome'}
                </span>
                <div className="mt-0.5 flex items-start gap-1 text-muted-foreground">
                  <span className="shrink-0">Motivo:</span>
                  <InlineEdit
                    value={reason}
                    field="lost_reason"
                    onSave={async (_, raw) => saveDealReason(deal.id, raw)}
                    type="text"
                    placeholder="clique para adicionar"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MeetingReasonList({ title, meetings }: { title: string; meetings: MeetingSummary[] }) {
  const [localReasons, setLocalReasons] = useState<Record<string, string | null>>({});

  const saveMeetingReason = async (meetingId: string, raw: string) => {
    const trimmed = raw.trim() || null;
    const { error } = await supabase.from('meetings').update({ no_offer_reason: trimmed }).eq('id', meetingId);
    if (error) { toast.error('Erro ao salvar'); throw error; }
    setLocalReasons((prev) => ({ ...prev, [meetingId]: trimmed }));
    toast.success('Salvo');
  };

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4">
      <h3 className="mb-3 text-sm font-semibold text-foreground">{title}</h3>
      {meetings.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum item identificado automaticamente.</p>
      ) : (
        <div className="space-y-3">
          {meetings.slice(0, 8).map((meeting, index) => {
            const reason = meeting.id in localReasons ? localReasons[meeting.id] : meeting.no_offer_reason;
            return (
              <div key={meeting.id} className="text-sm">
                <span className="font-medium text-foreground">
                  {index + 1}. {meeting.guest_company || meeting.guest_name || 'Cliente sem nome'}
                </span>
                <div className="mt-0.5 flex items-start gap-1 text-muted-foreground">
                  <span className="shrink-0">Motivo:</span>
                  <InlineEdit
                    value={reason}
                    field="no_offer_reason"
                    onSave={async (_, raw) => saveMeetingReason(meeting.id, raw)}
                    type="text"
                    placeholder="clique para adicionar"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
