import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useClient } from '@/contexts/ClientContext';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { Plus, Building2, Globe, Coins, Loader2, Settings, RefreshCw, CheckCircle2, Calendar, Unlink, AlertTriangle, Eye, EyeOff, HelpCircle, LayoutDashboard } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { COUNTRIES, CURRENCIES } from '@/lib/countries';
import ClientPortalAccessTab from '@/components/clients/ClientPortalAccessTab';

interface ClientWithPipedrive {
  id: string;
  name: string;
  country: string | null;
  currency: string | null;
  logo_url: string | null;
  is_active: boolean | null;
  pipedrive_api_key: string | null;
  pipedrive_pipeline_id: string | null;
  pipedrive_won_stage_ids: string[] | null;
  google_calendar_email: string | null;
  google_calendar_access_token: string | null;
  excluded_owner_emails: string[] | null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    typeof error === 'object'
    && error !== null
    && 'message' in error
    && typeof error.message === 'string'
    && error.message
  ) {
    return error.message;
  }
  return fallback;
}

export default function Clients() {
  const { isManager } = useAuth();
  const { clients, refreshClients, setSelectedClient } = useClient();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isConnectingCalendar, setIsConnectingCalendar] = useState(false);
  const [selectedClientForSettings, setSelectedClientForSettings] = useState<ClientWithPipedrive | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [allClients, setAllClients] = useState<ClientWithPipedrive[]>([]);

  // Form state for new client
  const [name, setName] = useState('');
  const [country, setCountry] = useState('Brazil');
  const [currency, setCurrency] = useState('BRL');
  const [newClientApiKey, setNewClientApiKey] = useState('');

  // General settings
  const [isActive, setIsActive] = useState(true);
  const [generalCountry, setGeneralCountry] = useState<string>('');
  const [generalCurrency, setGeneralCurrency] = useState<string>('BRL');

  // Pipedrive settings
  const [pipedriveApiKey, setPipedriveApiKey] = useState('');
  const [pipedrivePipelineId, setPipedrivePipelineId] = useState('');
  const [excludedOwnerEmails, setExcludedOwnerEmails] = useState('');
  const [pipedriveWonStageIds, setPipedriveWonStageIds] = useState('');

  // Handle URL params for calendar OAuth callback
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('success') === 'client_calendar_connected') {
      toast({
        title: 'Calendar Connected',
        description: 'Google Calendar has been connected successfully.',
      });
      // Clean URL
      window.history.replaceState({}, '', window.location.pathname);
      refreshClients();
    } else if (params.get('error')) {
      toast({
        title: 'Connection Failed',
        description: 'Failed to connect Google Calendar. Please try again.',
        variant: 'destructive',
      });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Fetch all clients (including inactive) when toggle is on
  useEffect(() => {
    if (showInactive && isManager) {
      supabase
        .from('clients')
        .select('*')
        .order('name')
        .then(({ data }) => setAllClients((data as ClientWithPipedrive[]) || []));
    }
  }, [showInactive, isManager]);

  if (!isManager) {
    navigate('/');
    return null;
  }

  const displayedClients = showInactive ? allClients : clients;

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast({
        title: 'Validation Error',
        description: 'Client name is required',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const { data, error } = await supabase
        .from('clients')
        .insert({
          name: name.trim(),
          country,
          currency,
          pipedrive_api_key: newClientApiKey.trim() || null,
        })
        .select()
        .single();

      if (error) throw error;

      toast({
        title: 'Client Created',
        description: `${name} has been added successfully.`,
      });

      setName('');
      setCountry('Brazil');
      setCurrency('BRL');
      setNewClientApiKey('');
      setIsDialogOpen(false);

      await refreshClients();
      if (data) {
        setSelectedClient(data);
      }
    } catch (error: unknown) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to create client'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openSettings = async (client: Pick<ClientWithPipedrive, 'id'>) => {
    // Fetch full client data including Pipedrive settings
    const { data } = await supabase
      .from('clients')
      .select('*')
      .eq('id', client.id)
      .single();

    if (data) {
      setSelectedClientForSettings(data);
      setIsActive(data.is_active ?? true);
      setGeneralCountry(data.country || '');
      setGeneralCurrency(data.currency || 'BRL');
      setPipedriveApiKey(data.pipedrive_api_key || '');
      setPipedrivePipelineId(data.pipedrive_pipeline_id || '');
      setPipedriveWonStageIds(data.pipedrive_won_stage_ids?.join(', ') || '');
      setExcludedOwnerEmails(data.excluded_owner_emails?.join(', ') || '');
      setIsSettingsOpen(true);
    }
  };

  const handleSaveGeneralSettings = async () => {
    if (!selectedClientForSettings) return;

    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('clients')
        .update({
          is_active: isActive,
          country: generalCountry || null,
          currency: generalCurrency || null,
        })
        .eq('id', selectedClientForSettings.id);

      if (error) throw error;

      toast({
        title: 'Configurações salvas',
        description: isActive 
          ? 'Cliente está ativo.' 
          : 'Cliente foi desativado e ficará oculto.',
      });

      setIsSettingsOpen(false);
      await refreshClients();
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Não foi possível salvar as configurações.'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSavePipedriveSettings = async () => {
    if (!selectedClientForSettings) return;

    setIsSubmitting(true);
    try {
      const wonStageIds = pipedriveWonStageIds
        .split(',')
        .map(s => s.trim())
        .filter(s => s);

      const excludedEmails = excludedOwnerEmails
        .split(',')
        .map(s => s.trim().toLowerCase())
        .filter(s => s);

      const { error } = await supabase
        .from('clients')
        .update({
          pipedrive_api_key: pipedriveApiKey || null,
          pipedrive_pipeline_id: pipedrivePipelineId || null,
          pipedrive_won_stage_ids: wonStageIds.length > 0 ? wonStageIds : null,
          excluded_owner_emails: excludedEmails.length > 0 ? excludedEmails : null,
        })
        .eq('id', selectedClientForSettings.id);

      if (error) throw error;

      toast({
        title: 'Settings Saved',
        description: 'Pipedrive settings have been updated.',
      });

      setIsSettingsOpen(false);
      refreshClients();
    } catch (error: unknown) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to save settings'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSyncPipedrive = async (clientId?: string) => {
    setIsSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke<{
        success: boolean;
        error?: string;
        results?: { deals?: number; activities?: number }[];
      }>('pipedrive-sync', {
        body: clientId ? { client_id: clientId } : {},
      });

      if (error) throw error;

      if (data?.success) {
        const results = data.results || [];
        const totalDeals = results.reduce((sum, result) => sum + (result.deals || 0), 0);
        const totalActivities = results.reduce((sum, result) => sum + (result.activities || 0), 0);

        toast({
          title: 'Sync Complete',
          description: `Synced ${totalDeals} deals and ${totalActivities} activities.`,
        });
      } else {
        throw new Error(data?.error || 'Sync failed');
      }
    } catch (error: unknown) {
      toast({
        title: 'Sync Failed',
        description: getErrorMessage(error, 'Failed to sync with Pipedrive'),
        variant: 'destructive',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConnectCalendar = async () => {
    if (!selectedClientForSettings) return;
    
    setIsConnectingCalendar(true);
    try {
      const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: {
          action: 'initiate_client_auth',
          client_id: selectedClientForSettings.id,
          redirect_url: window.location.href.split('?')[0],
        },
      });

      if (error) throw error;
      if (data?.auth_url) {
        window.location.href = data.auth_url;
      }
    } catch (error: unknown) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to initiate calendar connection'),
        variant: 'destructive',
      });
      setIsConnectingCalendar(false);
    }
  };

  const handleDisconnectCalendar = async () => {
    if (!selectedClientForSettings) return;

    setIsConnectingCalendar(true);
    try {
      const { error } = await supabase
        .from('clients')
        .update({
          google_calendar_access_token: null,
          google_calendar_refresh_token: null,
          google_calendar_expires_at: null,
          google_calendar_email: null,
        })
        .eq('id', selectedClientForSettings.id);

      if (error) throw error;

      setSelectedClientForSettings({
        ...selectedClientForSettings,
        google_calendar_email: null,
        google_calendar_access_token: null,
      });

      toast({
        title: 'Calendar Disconnected',
        description: 'Google Calendar has been disconnected.',
      });
      refreshClients();
    } catch (error: unknown) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to disconnect calendar'),
        variant: 'destructive',
      });
    } finally {
      setIsConnectingCalendar(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-8 animate-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Clients</h1>
            <p className="text-muted-foreground mt-1">
              Manage your client accounts and their configurations
            </p>
            <div className="flex items-center gap-2 mt-3">
              <Switch
                id="show-inactive"
                checked={showInactive}
                onCheckedChange={setShowInactive}
              />
              <Label htmlFor="show-inactive" className="text-sm text-muted-foreground flex items-center gap-1.5 cursor-pointer">
                {showInactive ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                Mostrar clientes inativos
              </Label>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button variant="outline" onClick={() => handleSyncPipedrive()} disabled={isSyncing}>
              {isSyncing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Syncing...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Sync All Pipedrive
                </>
              )}
            </Button>

            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Client
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create New Client</DialogTitle>
                  <DialogDescription>
                    Add a new client account to manage their sales
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreateClient} className="space-y-4 mt-4">
                  <div className="space-y-2">
                    <Label htmlFor="name">Client Name</Label>
                    <Input
                      id="name"
                      placeholder="e.g., Coffee Roasters Co."
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="country">Country</Label>
                    <Select value={country} onValueChange={setCountry}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {COUNTRIES.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="currency">Currency</Label>
                    <Select value={currency} onValueChange={setCurrency}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c.code} value={c.code}>{c.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="pipedrive-api-key">Pipedrive API Key</Label>
                      <span className="text-xs text-muted-foreground">(optional)</span>
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            className="text-muted-foreground hover:text-foreground transition-colors"
                            aria-label="How to find your Pipedrive API key"
                          >
                            <HelpCircle className="h-4 w-4" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="w-80 text-sm" align="start">
                          <p className="font-medium mb-2">How to find your Pipedrive API key</p>
                          <ol className="list-decimal pl-4 space-y-1 text-muted-foreground">
                            <li>In Pipedrive, click your account name (top right).</li>
                            <li>Go to <span className="font-medium text-foreground">Personal preferences</span>.</li>
                            <li>Open the <span className="font-medium text-foreground">API</span> tab.</li>
                            <li>Copy your personal API token and paste it here.</li>
                          </ol>
                          <a
                            href="https://pipedrive.readme.io/docs/how-to-find-the-api-token"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 inline-block text-primary hover:underline"
                          >
                            Learn more
                          </a>
                        </PopoverContent>
                      </Popover>
                    </div>
                    <Input
                      id="pipedrive-api-key"
                      type="password"
                      placeholder="Enter your Pipedrive API key"
                      value={newClientApiKey}
                      onChange={(e) => setNewClientApiKey(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      You can also add or change this later in the client settings.
                    </p>
                  </div>

                  <Button type="submit" className="w-full" disabled={isSubmitting}>
                    {isSubmitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Creating...
                      </>
                    ) : (
                      'Create Client'
                    )}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Clients Grid */}
        {displayedClients.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12">
              <Building2 className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                {showInactive ? 'Nenhum cliente encontrado' : 'No clients yet'}
              </h3>
              <p className="text-muted-foreground text-center mb-4">
                {showInactive 
                  ? 'Não há clientes ativos ou inativos no sistema'
                  : 'Get started by adding your first client account'
                }
              </p>
              {!showInactive && (
                <Button onClick={() => setIsDialogOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Your First Client
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedClients.map((client) => (
              <Card 
                key={client.id} 
                className={`card-hover ${!client.is_active ? 'opacity-60 border-dashed' : ''}`}
              >
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div 
                      className={`w-12 h-12 rounded-xl flex items-center justify-center cursor-pointer ${
                        client.is_active ? 'bg-primary/10' : 'bg-muted'
                      }`}
                      onClick={() => {
                        if (client.is_active) {
                          setSelectedClient(client);
                          navigate('/');
                        }
                      }}
                    >
                      <Building2 className={`h-6 w-6 ${client.is_active ? 'text-primary' : 'text-muted-foreground'}`} />
                    </div>
                    <div className="flex items-center gap-2">
                      {!client.is_active && (
                        <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
                          Inativo
                        </span>
                      )}
                      {/* Abre o Painel da Conta já nesta conta — de lá dá para
                          editar o layout e ver como o cliente vê. */}
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Ver painel do cliente"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedClient(client);
                          navigate('/painel');
                        }}
                      >
                        <LayoutDashboard className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Configurações"
                        onClick={(e) => {
                          e.stopPropagation();
                          openSettings(client);
                        }}
                      >
                        <Settings className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <CardTitle 
                    className={`mt-4 ${client.is_active ? 'cursor-pointer' : 'text-muted-foreground'}`}
                    onClick={() => {
                      if (client.is_active) {
                        setSelectedClient(client);
                        navigate('/');
                      }
                    }}
                  >
                    {client.name}
                  </CardTitle>
                  <CardDescription>
                    {client.is_active ? 'Click to view dashboard' : 'Cliente desativado'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <div className="flex items-center gap-1">
                      <Globe className="h-4 w-4" />
                      <span>{client.country || 'Not set'}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Coins className="h-4 w-4" />
                      <span>{client.currency || 'BRL'}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Settings Dialog */}
        <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Client Settings</DialogTitle>
              <DialogDescription>
                {selectedClientForSettings?.name} - Configure integrations
              </DialogDescription>
            </DialogHeader>

            <Tabs defaultValue="general" className="mt-4">
              <TabsList className="w-full">
                <TabsTrigger value="general" className="flex-1">Geral</TabsTrigger>
                <TabsTrigger value="pipedrive" className="flex-1">Pipedrive</TabsTrigger>
                <TabsTrigger value="calendar" className="flex-1">Calendar</TabsTrigger>
                <TabsTrigger value="access" className="flex-1">Acesso</TabsTrigger>
              </TabsList>

              <TabsContent value="general" className="space-y-4 mt-4">
                <div className="flex items-center justify-between p-4 rounded-lg border">
                  <div className="space-y-1">
                    <p className="font-medium">Status do Cliente</p>
                    <p className="text-sm text-muted-foreground">
                      Clientes inativos ficam ocultos em todas as telas do sistema
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-sm ${isActive ? 'text-primary' : 'text-muted-foreground'}`}>
                      {isActive ? 'Ativo' : 'Inativo'}
                    </span>
                    <Switch
                      checked={isActive}
                      onCheckedChange={setIsActive}
                    />
                  </div>
                </div>

                {!isActive && (
                  <div className="flex items-start gap-3 p-4 rounded-lg bg-destructive/10 border border-destructive/20">
                    <AlertTriangle className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-destructive">
                        Atenção: Cliente será ocultado
                      </p>
                      <p className="text-sm text-destructive/80">
                        Ao desativar este cliente, todas as informações relacionadas 
                        (deals, atividades, metas, documentos, etc.) serão ocultadas do sistema. 
                        Os dados não serão excluídos e poderão ser restaurados reativando o cliente.
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <Label>País</Label>
                  <Select value={generalCountry} onValueChange={setGeneralCountry}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o país" />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {COUNTRIES.map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Moeda</Label>
                  <Select value={generalCurrency} onValueChange={setGeneralCurrency}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a moeda" />
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>{c.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Button 
                  onClick={handleSaveGeneralSettings} 
                  disabled={isSubmitting}
                  className="w-full"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                      Salvar Configurações
                    </>
                  )}
                </Button>
              </TabsContent>

              <TabsContent value="pipedrive" className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label>Pipedrive API Key</Label>
                  <Input
                    type="password"
                    placeholder="Enter your Pipedrive API key"
                    value={pipedriveApiKey}
                    onChange={(e) => setPipedriveApiKey(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Found in Pipedrive → Settings → Personal preferences → API
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Pipeline ID (optional)</Label>
                  <Input
                    placeholder="e.g., 1"
                    value={pipedrivePipelineId}
                    onChange={(e) => setPipedrivePipelineId(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Filter deals by specific pipeline
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Won Stage IDs</Label>
                  <Input
                    placeholder="e.g., 5, 6, 7"
                    value={pipedriveWonStageIds}
                    onChange={(e) => setPipedriveWonStageIds(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Comma-separated stage IDs that indicate won deals
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Excluded Owner Emails</Label>
                  <Input
                    placeholder="e.g., user@example.com, admin@company.com"
                    value={excludedOwnerEmails}
                    onChange={(e) => setExcludedOwnerEmails(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Comma-separated emails of deal owners to exclude from pipeline view
                  </p>
                </div>

                <div className="flex gap-3 pt-4">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => handleSyncPipedrive(selectedClientForSettings?.id)}
                    disabled={isSyncing || !pipedriveApiKey}
                  >
                    {isSyncing ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Syncing...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Test Sync
                      </>
                    )}
                  </Button>
                  <Button
                    className="flex-1"
                    onClick={handleSavePipedriveSettings}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="mr-2 h-4 w-4" />
                        Save Settings
                      </>
                    )}
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="calendar" className="space-y-4 mt-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                        selectedClientForSettings?.google_calendar_email 
                          ? 'bg-green-500/10 text-green-500' 
                          : 'bg-muted text-muted-foreground'
                      }`}>
                        <Calendar className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="font-medium">Google Calendar</p>
                        {selectedClientForSettings?.google_calendar_email ? (
                          <p className="text-sm text-muted-foreground">
                            {selectedClientForSettings.google_calendar_email}
                          </p>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            Not connected
                          </p>
                        )}
                      </div>
                    </div>

                    {selectedClientForSettings?.google_calendar_email ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleDisconnectCalendar}
                        disabled={isConnectingCalendar}
                      >
                        {isConnectingCalendar ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <Unlink className="mr-2 h-4 w-4" />
                            Disconnect
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button
                        variant="default"
                        size="sm"
                        onClick={handleConnectCalendar}
                        disabled={isConnectingCalendar}
                      >
                        {isConnectingCalendar ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          'Connect'
                        )}
                      </Button>
                    )}
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Connect the client's Google Calendar to send meeting invites on their behalf and import historical meetings.
                  </p>
                </div>
              </TabsContent>

              <TabsContent value="access" className="space-y-4 mt-4">
                {selectedClientForSettings && (
                  <ClientPortalAccessTab
                    clientId={selectedClientForSettings.id}
                    clientName={selectedClientForSettings.name}
                  />
                )}
              </TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}