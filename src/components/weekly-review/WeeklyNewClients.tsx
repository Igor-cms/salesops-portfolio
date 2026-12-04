// Bloco New Clients da Reunião Semanal por conta:
//  - meta × entregue × projeção de reuniões MARCADAS no mês;
//  - leads adicionados ao funil New Clients (meta/realizado/projetado) com
//    gráfico de linha acumulado do mês vs. pace da meta;
//  - reuniões realizadas e no-show/reagendadas no mês.
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
// Calendar (sem check) = marcada; CalendarCheck (com check) = realizada.
import { Calendar, CalendarCheck, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import StatsCard from '@/components/dashboard/StatsCard';
import { formatPct } from '@/lib/dailyMeetingStatus';
import type { CountCardVM, NewClientsBlockVM } from '@/hooks/useWeeklyAccount';

// Subtítulo padrão dos cards de contagem: meta, projeção e % — mesmo formato
// dos indicadores de receita.
// Quando a meta não veio do planejamento, dizemos de onde veio: o número muda
// conforme a fonte e, sem o rótulo, vira dúvida no meio da reunião.
const sourceSuffix = (vm: CountCardVM) =>
  vm.targetSource === 'checkin' ? ' (metas dos check-ins)' : '';

// Semáforo do % da meta: verde a partir de 100%, laranja de 75% a 99%,
// vermelho abaixo de 75%.
function pctTone(pct: number): string {
  if (pct >= 100) return 'text-success';
  if (pct >= 75) return 'text-warning';
  return 'text-destructive';
}

function PctBadge({ pct }: { pct: number }) {
  return <span className={`font-semibold ${pctTone(pct)}`}>{pct}%</span>;
}

// Sem meta o subtítulo fica vazio — anunciar "sem meta" não acrescenta nada
// ao que a ausência do número já diz.
function countSubtitle(vm: CountCardVM): ReactNode {
  if (vm.target == null || vm.target <= 0) return undefined;
  const pct = Math.round((vm.realized / vm.target) * 100);
  return (
    <>
      Meta: {vm.target}
      {sourceSuffix(vm)} · <PctBadge pct={pct} /> da meta · Projeção:{' '}
      {Math.round(vm.projection.projection)} ({formatPct(vm.projection.projectionPct)})
    </>
  );
}

// Na Mensal o mês já fechou (ou está fechando): o que importa é quanto da meta
// foi atingido, não a projeção. Mostra alcançado/meta e o % atingido.
function monthlyCountSubtitle(vm: CountCardVM): ReactNode {
  if (vm.target == null || vm.target <= 0) return undefined;
  const pct = Math.round((vm.realized / vm.target) * 100);
  return (
    <>
      {vm.realized} de {vm.target} · <PctBadge pct={pct} /> da meta{sourceSuffix(vm)}
    </>
  );
}

function countVariant(vm: CountCardVM): 'success' | 'warning' | 'primary' {
  if (vm.color === 'green') return 'success';
  if (vm.color === 'yellow' || vm.color === 'red') return 'warning';
  return 'primary';
}

// Limite de no-show aceitável: até 15% (inclusive) é verde; acima, vermelho.
const NO_SHOW_LIMIT_PCT = 15;

export function WeeklyNewClients({
  block,
  scope = 'weekly',
}: {
  block: NewClientsBlockVM;
  scope?: 'weekly' | 'monthly';
}) {
  const isMonthly = scope === 'monthly';
  const subtitleOf = isMonthly ? monthlyCountSubtitle : countSubtitle;
  // % de no-show sobre TODAS as reuniões do período — mesma base do card
  // No Show da aba Reuniões.
  const noShowPct =
    block.totalMeetings > 0 ? Math.round((block.noShow / block.totalMeetings) * 100) : null;
  const noShowOk = noShowPct != null && noShowPct <= NO_SHOW_LIMIT_PCT;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <StatsCard
          title="Reuniões marcadas · New Clients"
          value={block.booked.realized}
          subtitle={subtitleOf(block.booked)}
          subtitleTooltip="Reuniões criadas no mês (created_at), contra a meta de reuniões do planejamento mensal. Projeção = realizado + ritmo recente × dias úteis restantes."
          icon={<Calendar className="h-5 w-5" />}
          variant={countVariant(block.booked)}
        />
        <StatsCard
          title="Leads adicionados · New Clients"
          value={block.leads.realized}
          subtitle={
            block.hasPipeline
              ? subtitleOf(block.leads)
              : 'Funil "New Clients" não encontrado nesta conta'
          }
          subtitleTooltip='Deals criados no funil New Clients no mês, excluindo o stage "Base" e a label "Reactivation" — mesma definição do card "Clientes prospectados".'
          icon={<UserPlus className="h-5 w-5" />}
          variant={countVariant(block.leads)}
        />
        <StatsCard
          title="Reuniões realizadas · mês"
          value={block.held}
          subtitle={
            // Sem meta por decisão de produto: o card mostra o realizado e a
            // qualidade da agenda (no-show/reagendadas), sem régua de meta.
            isMonthly
              ? `No-show: ${block.noShow} · Reagendadas: ${block.rescheduled}`
              : `No-show: ${block.noShow} · Reagendadas: ${block.rescheduled} · ${block.weekBooked} marcadas na semana`
          }
          subtitleTooltip="Reuniões com status Realizada no mês; no-show e reagendadas ao lado para a conversa de qualidade da agenda."
          icon={<CalendarCheck className="h-5 w-5" />}
          variant="primary"
          footer={
            noShowPct != null ? (
              <p className="text-xs text-muted-foreground">
                No-show:{' '}
                <span className={`font-semibold ${noShowOk ? 'text-success' : 'text-destructive'}`}>
                  {noShowPct}%
                </span>{' '}
                de {block.totalMeetings} reuniões · meta ≤ {NO_SHOW_LIMIT_PCT}%
              </p>
            ) : undefined
          }
        />
      </div>

      {block.hasPipeline && block.leadsChart.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Leads adicionados no mês · {isMonthly ? 'por semana' : 'por dia'}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Funil New Clients, sem Base/Reactivation, até a semana fechada.
              {isMonthly && ' A meta de cada ponto acompanha os dias úteis reais da semana.'}
            </p>
          </CardHeader>
          <CardContent>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={block.leadsChart} margin={{ top: 12, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'hsl(var(--popover))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="added"
                    name={isMonthly ? 'Adicionados na semana' : 'Adicionados no dia'}
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    dot={{ r: 2 }}
                    activeDot={{ r: 5 }}
                  />
                  {block.leads.target != null && block.leads.target > 0 && (
                    <Line
                      type="monotone"
                      dataKey="expectedPerDay"
                      name={isMonthly ? 'Meta da semana' : 'Meta por dia'}
                      stroke="hsl(var(--muted-foreground))"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                      dot={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
