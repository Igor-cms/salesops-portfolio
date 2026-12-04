// Registry of the Account Portal KPIs (Block B).
// The team toggles which ones the client sees (table client_portal_kpis); with
// no row, `defaultVisible` applies. Values are computed by useAccountPortalMetrics,
// mirroring the MeetingMetrics rules (excludes the "Base" stage / "Reactivation"
// label; conversion by won_time/lost_time). `howCalculated` is shown when the
// client clicks a card.

export type KpiFormat = 'integer' | 'percent' | 'money' | 'days';

export interface PortalKpiDef {
  key: string;
  label: string;
  description: string;
  howCalculated: string;
  defaultVisible: boolean;
  format: KpiFormat;
  defaultOrder: number;
}

// Order = importance. defaultVisible per the agreement:
// on by default: meetings, companies, prospects, funnel conversion,
//   meeting→sale conversion, deals won, cycle time, repurchase.
// off by default: offers, on-time deliverables, revenue.
export const PORTAL_KPIS: PortalKpiDef[] = [
  {
    key: 'meetings_completed',
    label: 'Meetings held',
    description: 'Meetings marked as held this month.',
    howCalculated:
      'Count of meetings whose status is "completed", anchored on the date the meeting was created (not the scheduled date), within the current month.',
    defaultVisible: true,
    format: 'integer',
    defaultOrder: 10,
  },
  {
    key: 'unique_companies',
    label: 'Companies engaged',
    description: 'Distinct companies met this month.',
    howCalculated:
      'Number of distinct companies that had at least one meeting this month. Each company is counted once, regardless of how many meetings it had.',
    defaultVisible: true,
    format: 'integer',
    defaultOrder: 20,
  },
  {
    key: 'prospectados',
    label: 'New prospects',
    description: 'New deals created this month.',
    howCalculated:
      'Deals created this month (by creation date) in the "New Clients" pipeline. Excludes the "Base" stage — a lead repository, not a real funnel step — and deals labeled "Reactivation". This counts every new opportunity created, whether or not it has moved between stages yet.',
    defaultVisible: true,
    format: 'integer',
    defaultOrder: 30,
  },
  {
    key: 'funnel_conversion',
    label: 'Funnel conversion (3m)',
    description: 'Won vs. won + lost, last 3 months.',
    howCalculated:
      'Won ÷ (Won + Lost) over the last 3 months in the "New Clients" pipeline, using each deal\'s won/lost date. Open deals are not counted, and the "Base" stage is excluded.',
    defaultVisible: true,
    format: 'percent',
    defaultOrder: 40,
  },
  {
    key: 'meeting_to_sale',
    label: 'Meeting → sale (3m)',
    description: 'Meetings that turned into a sale.',
    howCalculated:
      'Meetings that resulted in a sale ÷ meetings held, over a rolling 3-month window. Measures how often a held meeting converts into a closed deal.',
    defaultVisible: true,
    format: 'percent',
    defaultOrder: 50,
  },
  {
    key: 'sales_count',
    label: 'Deals won',
    description: 'Deals won this month.',
    howCalculated:
      'Deals won this month (by won date) in the "New Clients" pipeline, excluding the "Base" stage.',
    defaultVisible: true,
    format: 'integer',
    defaultOrder: 60,
  },
  {
    key: 'lead_time',
    label: 'Avg. cycle (created → won)',
    description: 'Average days from creation to win.',
    howCalculated:
      'Average number of days between a deal\'s creation date and its won date, across deals won in the last 3 months.',
    defaultVisible: true,
    format: 'days',
    defaultOrder: 70,
  },
  {
    key: 'repurchase_rate',
    label: 'Repurchase rate (3m)',
    description: 'Companies that ordered 2+ times.',
    howCalculated:
      'Share of buying companies that placed 2 or more orders in the last 3 months: companies with 2+ won deals ÷ companies with at least one won deal.',
    defaultVisible: true,
    format: 'percent',
    defaultOrder: 80,
  },
  {
    key: 'offers_made',
    label: 'Offers made',
    description: 'Deals that reached the proposal stage.',
    howCalculated:
      'Deals that went through the proposal stage during the period. (Not yet wired up — shown as "—" for now.)',
    defaultVisible: false,
    format: 'integer',
    defaultOrder: 90,
  },
  {
    key: 'on_time_deliverables',
    label: 'On-time deliverables',
    description: 'Tasks delivered on time.',
    howCalculated:
      'Tasks delivered within their due date during the period. (Not yet wired up — shown as "—" for now.)',
    defaultVisible: false,
    format: 'percent',
    defaultOrder: 100,
  },
  {
    key: 'revenue_actual',
    label: 'Revenue (won)',
    description: 'Value of deals won this month.',
    howCalculated:
      'Sum of the value of deals won this month in the "New Clients" pipeline.',
    defaultVisible: false,
    format: 'money',
    defaultOrder: 110,
  },
];

export const PORTAL_KPI_BY_KEY: Record<string, PortalKpiDef> = Object.fromEntries(
  PORTAL_KPIS.map((k) => [k.key, k]),
);

export function formatKpiValue(
  value: number | null | undefined,
  format: KpiFormat,
  currency = 'USD',
): string {
  if (value == null || !isFinite(value)) return '—';
  switch (format) {
    case 'percent':
      return `${Math.round(value * 100)}%`;
    case 'money':
      return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
    case 'days':
      return `${Math.round(value)}d`;
    case 'integer':
    default:
      return new Intl.NumberFormat('en-US').format(Math.round(value));
  }
}
