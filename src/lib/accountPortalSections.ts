// Registry das SEÇÕES do Account Portal (os blocos da página, não os KPIs).
// A equipe escolhe quais o cliente vê e em que ordem (tabela
// client_portal_sections); sem linha cadastrada valem `defaultVisible` e
// `defaultOrder`. Espelha src/lib/accountPortalKpis.ts, que faz o mesmo para os
// cards de métrica dentro do bloco de métricas.

export interface PortalSectionDef {
  key: string;
  label: string; // nome do bloco no editor de layout (PT — quem edita é a equipe)
  description: string; // o que o cliente vê nesse bloco
  defaultVisible: boolean;
  defaultOrder: number;
  /** Cabeçalho da conta: sempre visível, não entra no toggle nem no drag. */
  locked?: boolean;
}

export const PORTAL_SECTIONS: PortalSectionDef[] = [
  {
    key: 'account_header',
    label: 'Cabeçalho da conta',
    description: 'Logo, nome da conta, país e moeda.',
    defaultVisible: true,
    defaultOrder: 10,
    locked: true,
  },
  {
    key: 'strategy_focus',
    label: 'Foco / gargalo da conta',
    description: 'Gargalo identificado, esperado x realizado e as opções em discussão.',
    defaultVisible: true,
    defaultOrder: 15,
  },
  {
    key: 'revenue_target',
    label: 'Receita x meta do mês',
    description: 'Receita fechada no mês contra a meta, com o gap e quantos pedidos faltam.',
    defaultVisible: false,
    defaultOrder: 16,
  },
  {
    key: 'wins_gaps',
    label: 'O que funcionou / o que não funcionou',
    description: 'Duas colunas de leitura do período.',
    defaultVisible: false,
    defaultOrder: 17,
  },
  {
    key: 'orders_list',
    label: 'Pedidos do mês (um a um)',
    description: 'Cada pedido fechado no mês, com o ticket médio necessário para bater a meta.',
    defaultVisible: false,
    defaultOrder: 18,
  },
  {
    key: 'plan_next',
    label: 'Plano do próximo mês',
    description: 'Cartões de ação com o que cada um resolve e o efeito esperado.',
    defaultVisible: false,
    defaultOrder: 19,
  },
  {
    key: 'metrics',
    label: 'Métricas de reunião',
    description: 'Os cards de KPI (quais aparecem se escolhe dentro do próprio bloco).',
    defaultVisible: true,
    defaultOrder: 20,
  },
  {
    key: 'weekly_leads',
    label: 'Gráfico: novos leads por semana',
    description: 'Leads novos contatados por semana, últimas 12 semanas.',
    defaultVisible: true,
    defaultOrder: 30,
  },
  {
    key: 'meetings_chart',
    label: 'Gráfico: reuniões feitas x a fazer',
    description: 'Atividades de reunião concluídas e pendentes.',
    defaultVisible: true,
    defaultOrder: 40,
  },
  {
    key: 'funnel',
    label: 'Funil (novo cliente → ganho)',
    description: 'Etapas do funil New Clients com valores.',
    defaultVisible: true,
    defaultOrder: 50,
  },
  {
    key: 'last_meeting',
    label: 'Última reunião',
    description: 'Resumo curado da reunião mais recente publicada.',
    defaultVisible: true,
    defaultOrder: 60,
  },
  {
    key: 'meeting_history',
    label: 'Histórico de reuniões',
    description: 'Lista das reuniões publicadas para o cliente.',
    defaultVisible: true,
    defaultOrder: 70,
  },
  {
    key: 'agreements',
    label: 'Plano & acordos',
    description: 'Acordos de melhoria combinados com a conta.',
    defaultVisible: true,
    defaultOrder: 80,
  },
  {
    key: 'commercial',
    label: 'Termos comerciais',
    description: 'Frete grátis, MOQ e catálogo.',
    defaultVisible: true,
    defaultOrder: 90,
  },
  {
    key: 'offers',
    label: 'Ofertas',
    description: 'Ofertas que podemos fazer para a conta.',
    defaultVisible: true,
    defaultOrder: 100,
  },
  {
    key: 'support',
    label: 'Suporte',
    description: 'Chamados de suporte da conta (leitura para o cliente).',
    defaultVisible: true,
    defaultOrder: 110,
  },
];

export const PORTAL_SECTION_BY_KEY: Record<string, PortalSectionDef> = Object.fromEntries(
  PORTAL_SECTIONS.map((s) => [s.key, s]),
);
