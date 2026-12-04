import { useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Download,
  Filter,
  LayoutDashboard,
  LockKeyhole,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Target,
  Users,
} from "lucide-react";

type DemoSection = "overview" | "pipeline" | "clients" | "activities";

const navigation: { id: DemoSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Visão geral", icon: LayoutDashboard },
  { id: "pipeline", label: "Pipeline", icon: Activity },
  { id: "clients", label: "Contas", icon: BriefcaseBusiness },
  { id: "activities", label: "Atividades", icon: CalendarDays },
];

const clients = [
  { name: "Aurora Tecnologia", segment: "Tecnologia", owner: "Equipe Alfa", revenue: 84200, status: "Ativo" },
  { name: "Horizonte Logística", segment: "Logística", owner: "Equipe Beta", revenue: 61800, status: "Ativo" },
  { name: "Nexo Educação", segment: "Educação", owner: "Equipe Alfa", revenue: 47300, status: "Em negociação" },
  { name: "Verde Campo", segment: "Agronegócio", owner: "Equipe Gama", revenue: 39200, status: "Ativo" },
  { name: "Ponto Norte Saúde", segment: "Saúde", owner: "Equipe Beta", revenue: 32100, status: "Em negociação" },
];

const deals = [
  { name: "Expansão de licenças", client: "Aurora Tecnologia", stage: "Proposta", value: 48000, probability: 75 },
  { name: "Projeto de integração", client: "Horizonte Logística", stage: "Negociação", value: 36500, probability: 60 },
  { name: "Plano corporativo", client: "Nexo Educação", stage: "Qualificação", value: 28000, probability: 35 },
  { name: "Renovação anual", client: "Verde Campo", stage: "Fechamento", value: 22400, probability: 85 },
  { name: "Piloto regional", client: "Ponto Norte Saúde", stage: "Descoberta", value: 18900, probability: 20 },
];

const activities = [
  { title: "Revisão da proposta comercial", client: "Aurora Tecnologia", time: "Hoje, 14:30", kind: "Reunião" },
  { title: "Enviar estudo de caso", client: "Nexo Educação", time: "Hoje, 16:00", kind: "Tarefa" },
  { title: "Alinhamento de renovação", client: "Verde Campo", time: "Amanhã, 10:00", kind: "Reunião" },
  { title: "Retorno sobre integração", client: "Horizonte Logística", time: "Amanhã, 13:30", kind: "Follow-up" },
];

const weeklyRevenue = [
  { label: "Seg", value: 48 },
  { label: "Ter", value: 72 },
  { label: "Qua", value: 57 },
  { label: "Qui", value: 88 },
  { label: "Sex", value: 68 },
  { label: "Sáb", value: 36 },
  { label: "Dom", value: 46 },
];

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

function MetricCard({
  label,
  value,
  change,
  icon: Icon,
  positive = true,
}: {
  label: string;
  value: string;
  change: string;
  icon: typeof CircleDollarSign;
  positive?: boolean;
}) {
  return (
    <article className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
        </div>
        <span className="rounded-lg bg-primary/10 p-2.5 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
      <p className={`mt-4 flex items-center gap-1 text-xs ${positive ? "text-emerald-400" : "text-rose-400"}`}>
        {positive ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
        <span>{change}</span>
        <span className="text-muted-foreground">vs. mês anterior</span>
      </p>
    </article>
  );
}

function StatusBadge({ children }: { children: string }) {
  const style = children === "Ativo" || children === "Fechamento"
    ? "bg-emerald-500/10 text-emerald-300"
    : children === "Em negociação" || children === "Proposta" || children === "Negociação"
      ? "bg-amber-500/10 text-amber-300"
      : "bg-sky-500/10 text-sky-300";

  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${style}`}>{children}</span>;
}

function Overview() {
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Receita no mês" value="R$ 284.500" change="+12,8%" icon={CircleDollarSign} />
        <MetricCard label="Oportunidades abertas" value="48" change="+8,2%" icon={BriefcaseBusiness} />
        <MetricCard label="Contas ativas" value="32" change="+4,5%" icon={Users} />
        <MetricCard label="Atingimento da meta" value="78,4%" change="-2,1%" icon={Target} positive={false} />
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <article className="rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-foreground">Receita em andamento</h2>
              <p className="mt-1 text-sm text-muted-foreground">Resumo demonstrativo da semana</p>
            </div>
            <button type="button" disabled aria-label="Período fixo de demonstração" className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground opacity-70">
              Últimos 7 dias <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-7 flex h-48 items-end gap-3 sm:gap-5" aria-label="Gráfico ilustrativo de receita semanal">
            {weeklyRevenue.map((day) => (
              <div key={day.label} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-primary/50 to-primary transition-opacity hover:opacity-80"
                    style={{ height: `${day.value}%` }}
                    title={`${day.label}: índice ${day.value}`}
                  />
                </div>
                <span className="text-xs text-muted-foreground">{day.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-sm">
            <span className="text-muted-foreground">Total do período</span>
            <span className="font-semibold text-foreground">R$ 68.420</span>
          </div>
        </article>

        <article className="rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="font-semibold text-foreground">Pipeline por etapa</h2>
              <p className="mt-1 text-sm text-muted-foreground">Valor potencial ponderado</p>
            </div>
            <MoreHorizontal className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="mt-6 space-y-5">
            {[
              { label: "Descoberta", value: 72, amount: 94800, color: "bg-sky-400" },
              { label: "Qualificação", value: 58, amount: 76200, color: "bg-violet-400" },
              { label: "Proposta", value: 83, amount: 128500, color: "bg-primary" },
              { label: "Negociação", value: 44, amount: 61900, color: "bg-emerald-400" },
            ].map((stage) => (
              <div key={stage.label}>
                <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">{stage.label}</span>
                  <span className="font-medium text-foreground">{money.format(stage.amount)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full ${stage.color}`} style={{ width: `${stage.value}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
            <span className="text-sm text-muted-foreground">Pipeline total</span>
            <span className="font-semibold text-foreground">R$ 361.400</span>
          </div>
        </article>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <article className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border p-5">
            <div>
              <h2 className="font-semibold text-foreground">Oportunidades recentes</h2>
              <p className="mt-1 text-sm text-muted-foreground">Negócios em acompanhamento</p>
            </div>
            <BriefcaseBusiness className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="divide-y divide-border">
            {deals.slice(0, 3).map((deal) => (
              <div key={deal.name} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{deal.name}</p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{deal.client}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge>{deal.stage}</StatusBadge>
                  <span className="min-w-20 text-right text-sm font-medium text-foreground">{money.format(deal.value)}</span>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-foreground">Próximas atividades</h2>
              <p className="mt-1 text-sm text-muted-foreground">Agenda da equipe</p>
            </div>
            <Clock3 className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="mt-4 space-y-4">
            {activities.slice(0, 3).map((activity) => (
              <div key={activity.title} className="flex gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  {activity.kind === "Reunião" ? <CalendarDays className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{activity.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{activity.client} · {activity.time}</p>
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>
    </div>
  );
}

function TableView({ section }: { section: Exclude<DemoSection, "overview"> }) {
  const isPipeline = section === "pipeline";
  const isClients = section === "clients";
  const rows = isPipeline ? deals : isClients ? clients : activities;
  const title = isPipeline ? "Pipeline comercial" : isClients ? "Contas de demonstração" : "Agenda de atividades";
  const description = isPipeline
    ? "Oportunidades fictícias organizadas por etapa"
    : isClients
      ? "Carteira ilustrativa de clientes"
      : "Compromissos e tarefas de exemplo";

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-5">
        <div>
          <h2 className="font-semibold text-foreground">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled aria-label="Filtros indisponíveis na demonstração" className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground opacity-50">
            <Filter className="h-4 w-4" /> Filtros
          </button>
          <button type="button" aria-label="Exportar indisponível na demo" disabled className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground opacity-50">
            <Download className="h-4 w-4" /> Exportar
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          {isPipeline && (
            <>
              <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Oportunidade</th><th className="px-5 py-3 font-medium">Conta</th><th className="px-5 py-3 font-medium">Etapa</th><th className="px-5 py-3 font-medium">Probabilidade</th><th className="px-5 py-3 text-right font-medium">Valor</th></tr></thead>
              <tbody className="divide-y divide-border">{deals.map((deal) => <tr key={deal.name}><td className="px-5 py-4 font-medium text-foreground">{deal.name}</td><td className="px-5 py-4 text-muted-foreground">{deal.client}</td><td className="px-5 py-4"><StatusBadge>{deal.stage}</StatusBadge></td><td className="px-5 py-4 text-muted-foreground">{deal.probability}%</td><td className="px-5 py-4 text-right font-medium text-foreground">{money.format(deal.value)}</td></tr>)}</tbody>
            </>
          )}
          {isClients && (
            <>
              <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Conta</th><th className="px-5 py-3 font-medium">Segmento</th><th className="px-5 py-3 font-medium">Responsável</th><th className="px-5 py-3 font-medium">Status</th><th className="px-5 py-3 text-right font-medium">Receita</th></tr></thead>
              <tbody className="divide-y divide-border">{clients.map((client) => <tr key={client.name}><td className="px-5 py-4 font-medium text-foreground">{client.name}</td><td className="px-5 py-4 text-muted-foreground">{client.segment}</td><td className="px-5 py-4 text-muted-foreground">{client.owner}</td><td className="px-5 py-4"><StatusBadge>{client.status}</StatusBadge></td><td className="px-5 py-4 text-right font-medium text-foreground">{money.format(client.revenue)}</td></tr>)}</tbody>
            </>
          )}
          {!isPipeline && !isClients && (
            <>
              <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Atividade</th><th className="px-5 py-3 font-medium">Conta</th><th className="px-5 py-3 font-medium">Tipo</th><th className="px-5 py-3 font-medium">Quando</th></tr></thead>
              <tbody className="divide-y divide-border">{activities.map((activity) => <tr key={activity.title}><td className="px-5 py-4 font-medium text-foreground">{activity.title}</td><td className="px-5 py-4 text-muted-foreground">{activity.client}</td><td className="px-5 py-4"><StatusBadge>{activity.kind}</StatusBadge></td><td className="px-5 py-4 text-muted-foreground">{activity.time}</td></tr>)}</tbody>
            </>
          )}
        </table>
      </div>
    </section>
  );
}

export default function DemoApp() {
  const [section, setSection] = useState<DemoSection>("overview");
  const active = navigation.find((item) => item.id === section) ?? navigation[0];
  const ActiveIcon = active.icon;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card/60 p-5 md:flex">
          <a href="#overview" onClick={(event) => { event.preventDefault(); setSection("overview"); }} className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary font-bold text-primary-foreground">S</span>
            <span><span className="block font-semibold tracking-wide text-foreground">SalesOps</span><span className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Sales intelligence</span></span>
          </a>
          <p className="mb-3 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Workspace</p>
          <nav aria-label="Navegação da demonstração" className="space-y-1">
            {navigation.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-current={section === id ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${section === id ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" /> {label}
              </button>
            ))}
          </nav>
          <div className="mt-auto rounded-xl border border-border bg-background/70 p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground"><Sparkles className="h-4 w-4 text-primary" /> Demo de portfólio</div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Dados fictícios. Nenhuma alteração é salva.</p>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-7">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground md:hidden">S</span>
                <div><p className="text-xs text-muted-foreground">SalesOps / Portfólio</p><h1 className="text-lg font-semibold">{active.label}</h1></div>
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/5 px-3 py-1.5 text-xs text-emerald-300 sm:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Dados sintéticos</span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground"><LockKeyhole className="h-3.5 w-3.5" /> Somente leitura</span>
              </div>
            </div>
            <nav aria-label="Navegação móvel" className="flex gap-1 overflow-x-auto border-t border-border px-3 py-2 md:hidden">
              {navigation.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" onClick={() => setSection(id)} aria-current={section === id ? "page" : undefined} className={`inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs ${section === id ? "bg-primary/10 text-primary" : "text-muted-foreground"}`}>
                  <Icon className="h-3.5 w-3.5" /> {label}
                </button>
              ))}
            </nav>
          </header>

          <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-7">
            {section === "overview" ? (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><p className="text-sm text-muted-foreground">Sexta-feira, 4 de dezembro</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">Resumo comercial</h2></div>
                  <button type="button" disabled className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground opacity-50"><Plus className="h-4 w-4" /> Nova oportunidade</button>
                </div>
                <Overview />
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><p className="text-sm text-muted-foreground">Amostra de dados totalmente fictícios</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">{active.label}</h2></div>
                  <div className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground"><Search className="h-4 w-4" /> Visualização de exemplo</div>
                </div>
                <TableView section={section} />
              </>
            )}
            <footer className="border-t border-border pt-4 text-center text-xs text-muted-foreground">
              Demonstração de portfólio SalesOps · Dados sintéticos · Funcionalidades de escrita desativadas
            </footer>
          </div>
        </main>
      </div>
    </div>
  );
}
