import { ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useClient, ALL_CLIENTS_ID, ALL_CLIENTS } from '@/contexts/ClientContext';
import { useViewAs } from '@/contexts/ViewAsContext';
import { ViewAsBanner } from './ViewAsBanner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectGroup,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  LayoutDashboard,
  Calendar,
  ListTodo,
  Users,
  Settings,
  MessageSquare,
  LogOut,
  ChevronDown,
  Menu,
  Building2,
  DollarSign,
  TrendingUp,
  Plus,
  Hexagon,
  Target,
  ClipboardCheck,
  Layers,
  Compass,
  FolderOpen,
  FileText,
  Presentation,
  PanelLeftClose,
  PanelLeftOpen,
  BarChart3,
  Timer,
  CalendarCheck,
  Flag,
  Sparkles,
  LifeBuoy,
  Zap,
  FolderKanban,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { SuggestionButton } from '@/components/suggestions/SuggestionButton';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { UnifiedCheckinManager } from '@/components/checkin/UnifiedCheckinManager';
import { SuggestionAlertPopup } from '@/components/suggestions/SuggestionAlertPopup';
import { CheckinEditedAlert } from '@/components/checkin/CheckinEditedAlert';
import { BirthdayAlert } from '@/components/layout/BirthdayAlert';
import { DevRoleSwitcher } from '@/components/layout/DevRoleSwitcher';
import { projetosVisitadoKey } from '@/hooks/useProjectsHub';
import { SuggestionsList } from '@/components/suggestions/SuggestionsList';
import { GlobalSearchCommand } from '@/components/layout/GlobalSearchCommand';
import { CheckinMeetingButton } from '@/components/layout/CheckinMeetingButton';
import { PipedriveButton } from '@/components/layout/PipedriveButton';
import { MyCheckinButton } from '@/components/layout/MyCheckinButton';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface AppLayoutProps {
  children: ReactNode;
}

// Global pages
const globalNavItems = [
  { href: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/goals', icon: Compass, label: 'Goals' },
  { href: '/checkin-logs', icon: ClipboardCheck, label: 'Check-ins' },
  { href: '/daily-meeting', icon: Timer, label: 'Reunião Diária' },
  { href: '/my-impediments', icon: Flag, label: 'Meus Impedimentos' },
  { href: '/meetings', icon: Users, label: 'Reuniões' },
  { href: '/meeting-metrics', icon: BarChart3, label: 'Métricas Reuniões' },
  { href: '/meeting-notes', icon: Sparkles, label: 'Resumos Reuniões' },
  { href: '/sales', icon: TrendingUp, label: 'Vendas' },
  { href: '/tasks', icon: ListTodo, label: 'Tasks' },
  { href: '/suporte', icon: LifeBuoy, label: 'Suporte' },
  { href: '/commissions', icon: DollarSign, label: 'Commissions' },
  { href: '/pdi', icon: FolderOpen, label: 'Área Pessoal' },
  { href: '/sales-presentation', icon: Presentation, label: 'Sales Presentation' },
  { href: '/chat', icon: MessageSquare, label: 'AI Chat' },
];

const managerGlobalNavItems = [
  { href: '/team', icon: Users, label: 'Team' },
  { href: '/clients', icon: Building2, label: 'Clients' },
  { href: '/financial', icon: DollarSign, label: 'Financeiro' },
];

const clientSpecificNavItems = [
  { href: '/copiloto', icon: Zap, label: 'Copiloto' },
  { href: '/pipeline', icon: TrendingUp, label: 'Pipeline' },
  { href: '/sales-planning', icon: Target, label: 'Planejamento' },
  { href: '/sales-canvas', icon: Layers, label: 'Sales Canvas' },
  { href: '/documents', icon: FileText, label: 'Documentos' },
];

const clientSpecificPaths = ['/copiloto', '/pipeline', '/sales-planning', '/sales-canvas', '/documents', '/chat'];

export default function AppLayout({ children }: AppLayoutProps) {
  const { user, profile, signOut, isManager, effectiveIsManager, effectiveIsOwner, roles, effectiveRoles } = useAuth();
  // "Commissions" aparece para manager, sales_rep, owner e developer.
  // (Owner/Developer herdam acessos de manager em todo o app.)
  const canSeeCommissions =
    effectiveRoles.includes('manager') ||
    effectiveRoles.includes('sales_rep') ||
    effectiveRoles.includes('owner') ||
    effectiveRoles.includes('developer');
  const visibleGlobalNavItems = canSeeCommissions
    ? globalNavItems
    : globalNavItems.filter((item) => item.href !== '/commissions');
  // Financeiro é exclusivo do owner (custos, folha, DRE por cliente).
  const ownerFiltered = effectiveIsOwner
    ? managerGlobalNavItems
    : managerGlobalNavItems.filter((item) => item.href !== '/financial');
  // Projetos: radar de iniciativas internas, por ora só do time de developer
  // (que estreia e calibra o fluxo). Entra depois do Projeto Atlas. O selo
  // "new" some após a primeira visita — a própria página grava a chave.
  const visibleManagerNavItems = effectiveRoles.includes('developer')
    ? [
        ...ownerFiltered,
        {
          href: '/projetos',
          icon: FolderKanban,
          label: 'Projetos',
          isNew: !(user?.id && localStorage.getItem(projetosVisitadoKey(user.id))),
        },
      ]
    : ownerFiltered;
  const { clients, selectedClient, setSelectedClient } = useClient();
  const { isViewingAs, isSimulatingRole } = useViewAs();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Cada página monta seu próprio AppLayout, então derivamos o estado inicial
  // da rota: ao entrar na Reunião Diária a sidebar já começa reduzida (mais
  // espaço para o fluxo ao vivo); nas demais páginas começa expandida. O
  // usuário ainda pode alternar manualmente pelo botão de colapso.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => location.pathname === '/daily-meeting',
  );
  const [suggestionsListOpen, setSuggestionsListOpen] = useState(false);

  const isClientSpecificPage = clientSpecificPaths.some(path => location.pathname === path);

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  const NavItem = ({ item, collapsed }: { item: typeof globalNavItems[0]; collapsed: boolean }) => {
    const isActive = location.pathname === item.href;
    if (collapsed) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to={item.href}
              onClick={() => setSidebarOpen(false)}
              className={cn(
                'flex items-center justify-center p-2.5 rounded-lg transition-colors',
                isActive
                  ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                  : 'text-sidebar-foreground hover:bg-sidebar-accent'
              )}
            >
              <item.icon className="h-4 w-4" />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right">{item.label}</TooltipContent>
        </Tooltip>
      );
    }
    return (
      <Link
        to={item.href}
        onClick={() => setSidebarOpen(false)}
        className={cn(
          'flex items-center gap-3 px-4 py-2.5 rounded-lg transition-colors',
          isActive
            ? 'bg-sidebar-primary text-sidebar-primary-foreground'
            : 'text-sidebar-foreground hover:bg-sidebar-accent'
        )}
      >
        <item.icon className="h-4 w-4" />
        <span className="font-medium text-sm">{item.label}</span>
        {'isNew' in item && item.isNew && (
          <span className="ml-auto rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none text-primary-foreground">
            new
          </span>
        )}
      </Link>
    );
  };

  return (
    <TooltipProvider delayDuration={0}>
      <div className={`min-h-screen w-full overflow-x-hidden bg-background flex dark ${isViewingAs || isSimulatingRole ? 'pt-10' : ''}`}>
        <ViewAsBanner />

        {/* Sidebar */}
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 bg-sidebar transform transition-all duration-300 ease-in-out lg:translate-x-0 lg:static',
            sidebarCollapsed ? 'w-16' : 'w-64',
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          )}
        >
          <div className="flex flex-col h-full">
            {/* Logo + collapse toggle */}
            <div className={cn("px-4 h-[57px] border-b border-sidebar-border flex items-center", sidebarCollapsed ? "justify-center" : "justify-between")}>
              {!sidebarCollapsed && (
                <Link to="/" className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
                    <span className="text-sm font-bold text-primary-foreground">Tr</span>
                  </div>
                  <span className="font-bold text-lg text-sidebar-foreground">SalesOps</span>
                </Link>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-sidebar-foreground hover:bg-sidebar-accent hidden lg:flex"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              >
                {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </Button>
            </div>

            {/* Client Selector - only when expanded and on client-specific pages */}
            {isClientSpecificPage && !sidebarCollapsed && (
              <div className="p-4 border-b border-sidebar-border">
                <Select
                  value={selectedClient?.id || ''}
                  onValueChange={(value) => {
                    if (value === 'new-client') { navigate('/clients'); setSidebarOpen(false); return; }
                    if (value === ALL_CLIENTS_ID) { setSelectedClient(ALL_CLIENTS); return; }
                    const client = clients.find((c) => c.id === value);
                    setSelectedClient(client || null);
                  }}
                >
                  <SelectTrigger className="w-full bg-sidebar-accent border-sidebar-border text-sidebar-foreground">
                    <SelectValue placeholder="Select client">
                      {selectedClient?.id === ALL_CLIENTS_ID ? (
                        <span className="flex items-center gap-2">
                          <Hexagon className="h-4 w-4 text-primary" />
                          SalesOps - All Clients
                        </span>
                      ) : selectedClient?.name || 'Select client'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {clients.length > 0 && (
                      <SelectGroup>
                        <SelectLabel className="text-xs text-muted-foreground">Client Accounts</SelectLabel>
                        {clients.map((client) => (
                          <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                    <SelectSeparator />
                    {isManager && (
                      <SelectItem value="new-client" className="text-primary">
                        <span className="flex items-center gap-2"><Plus className="h-4 w-4" />Add New Client</span>
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Navigation */}
            <nav className={cn("flex-1 p-2 pb-16 space-y-1 overflow-y-auto", !sidebarCollapsed && "p-4")}>
              <div className="mb-4">
                {!sidebarCollapsed && (
                  <p className="px-4 text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-wider mb-2">Meu Espaço</p>
                )}
                {visibleGlobalNavItems.map((item) => (
                  <NavItem key={item.href} item={item} collapsed={sidebarCollapsed} />
                ))}
              </div>

              {effectiveIsManager && (
                <div className="mb-4">
                  {!sidebarCollapsed && (
                    <p className="px-4 text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-wider mb-2">Gestão</p>
                  )}
                  {visibleManagerNavItems.map((item) => (
                    <NavItem key={item.href} item={item} collapsed={sidebarCollapsed} />
                  ))}
                </div>
              )}

              <div className="mb-4">
                {!sidebarCollapsed && (
                  <p className="px-4 text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-wider mb-2">Por Cliente</p>
                )}
                {clientSpecificNavItems.map((item) => (
                  <NavItem key={item.href} item={item} collapsed={sidebarCollapsed} />
                ))}
              </div>

              {!sidebarCollapsed && (
                <div className="sticky bottom-0 z-10 mt-4 pt-4 border-t border-sidebar-border bg-sidebar">
                  <div className="flex items-center gap-1">
                    <div className="flex-1">
                      <SuggestionButton />
                    </div>
                    <NotificationBell />
                  </div>
                </div>
              )}
            </nav>

            {/* Dev Role Switcher */}
            {!sidebarCollapsed && (
              <div className="px-4 py-2 border-t border-sidebar-border">
                <DevRoleSwitcher />
              </div>
            )}

            {/* User Menu */}
            <div className="p-2 border-t border-sidebar-border">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className={cn(
                      "w-full text-sidebar-foreground hover:bg-sidebar-accent",
                      sidebarCollapsed ? "justify-center p-2" : "justify-start gap-3"
                    )}
                  >
                    <div className="w-8 h-8 rounded-full bg-sidebar-accent flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-medium">
                        {profile?.full_name?.charAt(0) || profile?.email?.charAt(0) || '?'}
                      </span>
                    </div>
                    {!sidebarCollapsed && (
                      <>
                        <div className="flex-1 text-left">
                          <p className="text-sm font-medium truncate">{profile?.full_name || profile?.email}</p>
                          <p className="text-xs text-sidebar-foreground/60 capitalize">{roles.join(', ').replace('_', ' ')}</p>
                        </div>
                        <ChevronDown className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>My Account</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate('/settings')}>
                    <Settings className="mr-2 h-4 w-4" />Settings
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
                    <LogOut className="mr-2 h-4 w-4" />Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </aside>

        {/* Mobile overlay */}
        {sidebarOpen && (
          <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        {/* Main content */}
        <div className="flex-1 flex flex-col min-h-screen min-w-0">
          {/* Top header bar */}
          <header className="flex items-center justify-between gap-2 px-4 h-[57px] border-b border-border bg-card">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(true)} className="lg:hidden">
                <Menu className="h-6 w-6" />
              </Button>
              <span className="font-bold lg:hidden">SalesOps</span>
              <GlobalSearchCommand />
            </div>

            {/* Client selector in top bar when sidebar collapsed */}
            {isClientSpecificPage && sidebarCollapsed && (
              <div className="hidden lg:block">
                <Select
                  value={selectedClient?.id || ''}
                  onValueChange={(value) => {
                    if (value === 'new-client') { navigate('/clients'); return; }
                    if (value === ALL_CLIENTS_ID) { setSelectedClient(ALL_CLIENTS); return; }
                    const client = clients.find((c) => c.id === value);
                    setSelectedClient(client || null);
                  }}
                >
                  <SelectTrigger className="w-[220px]">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <SelectValue placeholder="Selecionar cliente">
                        {selectedClient?.id === ALL_CLIENTS_ID ? 'SalesOps - All' : selectedClient?.name || 'Select client'}
                      </SelectValue>
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((client) => (
                      <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>
                    ))}
                    {isManager && (
                      <>
                        <SelectSeparator />
                        <SelectItem value="new-client" className="text-primary">
                          <span className="flex items-center gap-2"><Plus className="h-4 w-4" />Add New Client</span>
                        </SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <PipedriveButton />
              <MyCheckinButton />
              <CheckinMeetingButton />
              <div className="w-10 lg:hidden" />
            </div>
          </header>

          {/* Page content */}
          <main className="flex-1 p-6 lg:p-8 overflow-auto">
            {children}
          </main>
        </div>

        <UnifiedCheckinManager />
        <SuggestionAlertPopup onOpenSuggestions={() => setSuggestionsListOpen(true)} />
        <CheckinEditedAlert />
        <BirthdayAlert />
        <SuggestionsList
          open={suggestionsListOpen}
          onOpenChange={setSuggestionsListOpen}
        />
      </div>
    </TooltipProvider>
  );
}
