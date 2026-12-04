import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useClient, ALL_CLIENTS_ID, type Client } from '@/contexts/ClientContext';
import { supabase } from '@/integrations/supabase/client';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  LayoutDashboard,
  Calendar,
  ListTodo,
  Users,
  Settings,
  MessageSquare,
  Building2,
  DollarSign,
  TrendingUp,
  Target,
  ClipboardCheck,
  Layers,
  Compass,
  FolderOpen,
  FileText,
  Presentation,
  Search,
  Handshake,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface SearchDestination {
  href: string;
  label: string;
  keywords: string[];
  icon: React.ComponentType<{ className?: string }>;
  group: 'space' | 'management' | 'client';
  requiresManager?: boolean;
}

interface DealSearchResult {
  id: string;
  title: string;
  organization_name: string | null;
  amount: number | null;
  status: string | null;
  client_id: string;
}

const globalDestinations: SearchDestination[] = [
  // Meu Espaço
  { href: '/', label: 'Dashboard', keywords: ['dashboard', 'inicio', 'home', 'painel'], icon: LayoutDashboard, group: 'space' },
  { href: '/goals', label: 'Goals', keywords: ['goals', 'metas', 'objetivos'], icon: Compass, group: 'space' },
  { href: '/checkin-logs', label: 'Check-ins', keywords: ['checkin', 'check-in', 'check in', 'checkins', 'diario'], icon: ClipboardCheck, group: 'space' },
  { href: '/calendar', label: 'Schedule', keywords: ['schedule', 'calendario', 'agenda', 'calendar', 'semana'], icon: Calendar, group: 'space' },
  { href: '/meetings', label: 'Reuniões', keywords: ['reunioes', 'reunião', 'meetings', 'meeting'], icon: Users, group: 'space' },
  { href: '/sales', label: 'Vendas', keywords: ['vendas', 'sales', 'venda'], icon: TrendingUp, group: 'space' },
  { href: '/tasks', label: 'Tasks', keywords: ['tasks', 'tarefas', 'tarefa', 'todo'], icon: ListTodo, group: 'space' },
  { href: '/commissions', label: 'Commissions', keywords: ['commissions', 'comissoes', 'comissão'], icon: DollarSign, group: 'space' },
  { href: '/pdi', label: 'Área Pessoal', keywords: ['pdi', 'desenvolvimento', 'plano de desenvolvimento', 'documentos', 'nota fiscal', 'nf', 'contrato', 'comprovante'], icon: FolderOpen, group: 'space' },
  { href: '/sales-presentation', label: 'Sales Presentation', keywords: ['presentation', 'apresentacao', 'sales presentation'], icon: Presentation, group: 'space' },
  { href: '/chat', label: 'AI Chat', keywords: ['chat', 'ai', 'inteligencia artificial', 'assistente'], icon: MessageSquare, group: 'space' },
  { href: '/settings', label: 'Settings', keywords: ['settings', 'configuracoes', 'ajustes', 'perfil'], icon: Settings, group: 'space' },

  // Gestão (manager only)
  { href: '/team', label: 'Team', keywords: ['team', 'equipe', 'time', 'membros'], icon: Users, group: 'management', requiresManager: true },
  { href: '/clients', label: 'Clients', keywords: ['clients', 'clientes', 'cliente'], icon: Building2, group: 'management', requiresManager: true },
  { href: '/financial', label: 'Financeiro', keywords: ['financeiro', 'financial', 'financas', 'dre', 'dfc'], icon: DollarSign, group: 'management', requiresManager: true },
];

// Templates for client-specific pages
const clientPageTemplates = [
  { href: '/copiloto', label: 'Copiloto', keywords: ['copiloto', 'copilot', 'proxima atividade', 'fila'], icon: Zap },
  { href: '/pipeline', label: 'Pipeline', keywords: ['pipeline', 'funil', 'deals', 'negocios'], icon: TrendingUp },
  { href: '/sales-canvas', label: 'Sales Canvas', keywords: ['sales canvas', 'canvas', 'modelo de vendas', 'cadencia'], icon: Layers },
  { href: '/documents', label: 'Documentos', keywords: ['documentos', 'documents', 'arquivos', 'files'], icon: FileText },
];

const groupLabels: Record<string, string> = {
  space: 'Meu Espaço',
  management: 'Gestão',
  client: 'Por Cliente',
  deals: 'Deals',
};

export function GlobalSearchCommand() {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [dealResults, setDealResults] = useState<DealSearchResult[]>([]);
  const [isSearchingDeals, setIsSearchingDeals] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();
  const { effectiveIsManager } = useAuth();
  const { clients, setSelectedClient } = useClient();

  // Filter global destinations by role
  const filteredGlobal = globalDestinations.filter(d => {
    if (d.requiresManager && !effectiveIsManager) return false;
    return true;
  });

  // Build client-specific destinations dynamically
  const clientDestinations = useMemo(() => {
    const realClients = clients.filter(c => c.id !== ALL_CLIENTS_ID);
    return realClients.flatMap(client =>
      clientPageTemplates.map(tpl => ({
        href: tpl.href,
        label: `${tpl.label} (${client.name})`,
        keywords: [...tpl.keywords, client.name.toLowerCase()],
        icon: tpl.icon,
        group: 'client' as const,
        clientId: client.id,
        clientObj: client,
      }))
    );
  }, [clients]);

  // Debounced deal search
  useEffect(() => {
    if (!open) {
      setDealResults([]);
      setSearchValue('');
      return;
    }
  }, [open]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const trimmed = searchValue.trim();
    if (trimmed.length < 2) {
      setDealResults([]);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      setIsSearchingDeals(true);
      try {
        const { data, error } = await supabase
          .from('pipedrive_deals')
          .select('id, title, organization_name, amount, status, client_id')
          .or(`title.ilike.%${trimmed}%,organization_name.ilike.%${trimmed}%`)
          .limit(8);

        if (!error && data) {
          setDealResults(data as DealSearchResult[]);
        }
      } catch {
        // silent
      } finally {
        setIsSearchingDeals(false);
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchValue]);

  // Keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSelectGlobal = useCallback((href: string) => {
    setOpen(false);
    navigate(href);
  }, [navigate]);

  const handleSelectClient = useCallback((href: string, clientObj: Client) => {
    setOpen(false);
    setSelectedClient(clientObj);
    navigate(href);
  }, [navigate, setSelectedClient]);

  const handleSelectDeal = useCallback((deal: DealSearchResult) => {
    setOpen(false);
    const clientObj = clients.find(c => c.id === deal.client_id);
    if (clientObj) {
      setSelectedClient(clientObj);
    }
    // Navigate to pipeline with deal id as search param so the page can auto-open it
    navigate(`/pipeline?deal=${deal.id}`);
  }, [navigate, clients, setSelectedClient]);

  const getClientNameForDeal = (clientId: string) => {
    const client = clients.find(c => c.id === clientId);
    return client?.name || '';
  };

  const groups = ['space', 'management'] as const;

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-9 gap-2 text-muted-foreground px-3 w-full max-w-[280px] justify-start"
      >
        <Search className="h-4 w-4" />
        <span className="text-sm hidden sm:inline">Buscar...</span>
        <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 py-0 h-5 hidden sm:flex">
          ⌘K
        </Badge>
      </Button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput
          placeholder="Buscar página, deal ou funcionalidade..."
          value={searchValue}
          onValueChange={setSearchValue}
        />
        <CommandList>
          <CommandEmpty>
            {isSearchingDeals ? 'Buscando deals...' : 'Nenhum resultado encontrado.'}
          </CommandEmpty>

          {/* Deal results */}
          {dealResults.length > 0 && (
            <CommandGroup heading={groupLabels.deals}>
              {dealResults.map(deal => (
                <CommandItem
                  key={`deal-${deal.id}`}
                  value={`deal ${deal.title} ${deal.organization_name || ''} ${getClientNameForDeal(deal.client_id)}`}
                  onSelect={() => handleSelectDeal(deal)}
                  className="cursor-pointer"
                >
                  <Handshake className="mr-2 h-4 w-4 shrink-0" />
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{deal.title || 'Sem título'}</span>
                    <span className="text-xs text-muted-foreground truncate">
                      {[deal.organization_name, getClientNameForDeal(deal.client_id)].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  {deal.status && (
                    <Badge
                      variant={deal.status === 'won' ? 'default' : deal.status === 'lost' ? 'destructive' : 'secondary'}
                      className="ml-auto shrink-0 text-[10px]"
                    >
                      {deal.status === 'won' ? 'Ganho' : deal.status === 'lost' ? 'Perdido' : 'Aberto'}
                    </Badge>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          )}

          {groups.map(group => {
            const items = filteredGlobal.filter(d => d.group === group);
            if (items.length === 0) return null;
            return (
              <CommandGroup key={group} heading={groupLabels[group]}>
                {items.map(item => (
                  <CommandItem
                    key={item.href}
                    value={`${item.label} ${item.keywords.join(' ')}`}
                    onSelect={() => handleSelectGlobal(item.href)}
                    className="cursor-pointer"
                  >
                    <item.icon className="mr-2 h-4 w-4" />
                    <span>{item.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
          {clientDestinations.length > 0 && (
            <CommandGroup heading={groupLabels.client}>
              {clientDestinations.map(item => (
                <CommandItem
                  key={`${item.href}-${item.clientId}`}
                  value={`${item.label} ${item.keywords.join(' ')}`}
                  onSelect={() => handleSelectClient(item.href, item.clientObj)}
                  className="cursor-pointer"
                >
                  <item.icon className="mr-2 h-4 w-4" />
                  <span>{item.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </CommandDialog>
    </>
  );
}
