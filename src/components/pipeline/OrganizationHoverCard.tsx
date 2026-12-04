import { ReactNode, useState, useEffect } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useClient } from '@/contexts/ClientContext';
import { scopeDealsToPipeline } from '@/lib/pipedriveScope';
import {
  Building2,
  MapPin,
  Mail,
  Copy,
  Users,
  Target,
  Trophy,
  XCircle,
  Activity,
  Calendar,
  CalendarClock,
  CalendarPlus,
  RefreshCw,
  Hash,
  DollarSign,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { Organization } from '@/types/pipeline';

interface OrganizationDrawerProps {
  organization: Organization;
  children: ReactNode;
  clientId?: string;
}

interface OrgDeal {
  id: string;
  title: string | null;
  amount: number | null;
  status: string | null;
  expected_close_date: string | null;
  currency: string | null;
  stage_id: string | null;
}

interface OrgActivity {
  id: string;
  type: string | null;
  subject: string | null;
  due_date: string | null;
  done: boolean;
}

export function OrganizationHoverCard({ organization, children, clientId }: OrganizationDrawerProps) {
  const { selectedClient } = useClient();
  const pipelineId = selectedClient?.pipedrive_pipeline_id;
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('resumo');
  const [deals, setDeals] = useState<OrgDeal[]>([]);
  const [activities, setActivities] = useState<OrgActivity[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(false);
  const [loadingActivities, setLoadingActivities] = useState(false);

  const handleCopyEmail = () => {
    if (organization.cc_email) {
      navigator.clipboard.writeText(organization.cc_email);
      toast.success('Email copiado!');
    }
  };

  const formatFullAddress = () => {
    const lines: string[] = [];
    if (organization.address) lines.push(organization.address);
    const cityLine = [organization.address_locality, organization.address_postal_code].filter(Boolean).join(' ');
    if (cityLine) lines.push(cityLine);
    if (organization.address_country) lines.push(organization.address_country);
    return lines;
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return null;
    try {
      return format(new Date(dateStr), 'dd/MM/yy', { locale: ptBR });
    } catch {
      return null;
    }
  };

  // Fetch deals when Deals tab is opened
  useEffect(() => {
    if (activeTab === 'deals' && open && clientId && organization.pipedrive_id) {
      fetchDeals();
    }
  }, [activeTab, open, clientId, organization.pipedrive_id]);

  // Fetch activities when Activities tab is opened
  useEffect(() => {
    if (activeTab === 'atividades' && open && clientId && deals.length === 0 && !loadingDeals) {
      // Need deals first to get activity links
      fetchDeals().then(() => fetchActivities());
    } else if (activeTab === 'atividades' && open && clientId) {
      fetchActivities();
    }
  }, [activeTab, open, clientId]);

  const fetchDeals = async () => {
    if (!clientId) return;
    setLoadingDeals(true);
    try {
      const { data } = await scopeDealsToPipeline(supabase
        .from('pipedrive_deals')
        .select('id, title, amount, status, expected_close_date, currency, stage_id, pipedrive_id')
        .eq('client_id', clientId)
        .eq('org_pipedrive_id', organization.pipedrive_id), pipelineId)
        .order('expected_close_date', { ascending: false });
      setDeals(data || []);
      return data;
    } catch (err) {
      console.error('Error fetching org deals:', err);
    } finally {
      setLoadingDeals(false);
    }
  };

  const fetchActivities = async () => {
    if (!clientId) return;
    setLoadingActivities(true);
    try {
      // Get deal pipedrive_ids for this org
      const { data: orgDeals } = await scopeDealsToPipeline(supabase
        .from('pipedrive_deals')
        .select('pipedrive_id')
        .eq('client_id', clientId)
        .eq('org_pipedrive_id', organization.pipedrive_id), pipelineId);

      if (!orgDeals || orgDeals.length === 0) {
        setActivities([]);
        return;
      }

      const dealPipedriveIds = orgDeals.map(d => d.pipedrive_id);

      const { data } = await supabase
        .from('pipedrive_activities')
        .select('id, type, subject, due_date, done')
        .eq('client_id', clientId)
        .in('deal_pipedrive_id', dealPipedriveIds)
        .order('due_date', { ascending: false })
        .limit(100);

      setActivities(data || []);
    } catch (err) {
      console.error('Error fetching org activities:', err);
    } finally {
      setLoadingActivities(false);
    }
  };

  const addressLines = formatFullAddress();
  const hasAddress = addressLines.length > 0;

  const getStatusBadge = (status: string | null) => {
    switch (status) {
      case 'won':
        return <Badge className="bg-green-500/15 text-green-700 border-green-500/30 text-xs">Ganho</Badge>;
      case 'lost':
        return <Badge variant="destructive" className="text-xs">Perdido</Badge>;
      case 'open':
        return <Badge variant="secondary" className="text-xs">Aberto</Badge>;
      default:
        return <Badge variant="outline" className="text-xs">{status || '—'}</Badge>;
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {children}
      </SheetTrigger>
      <SheetContent side="right" className="w-[500px] sm:w-[550px] overflow-y-auto p-0">
        <SheetHeader className="p-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center">
              <Building2 className="h-6 w-6 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <SheetTitle className="text-lg truncate">{organization.name}</SheetTitle>
              {organization.owner_email && (
                <p className="text-sm text-muted-foreground truncate">
                  Owner: {organization.owner_email}
                </p>
              )}
              <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                <Hash className="h-3 w-3" />
                <span>{organization.pipedrive_id}</span>
              </div>
            </div>
          </div>
        </SheetHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="px-6 pb-6">
          <TabsList className="w-full">
            <TabsTrigger value="resumo" className="flex-1">Resumo</TabsTrigger>
            <TabsTrigger value="deals" className="flex-1">Deals</TabsTrigger>
            <TabsTrigger value="atividades" className="flex-1">Atividades</TabsTrigger>
          </TabsList>

          {/* Resumo Tab */}
          <TabsContent value="resumo" className="space-y-6 mt-4">
            {/* Endereço */}
            <div className="space-y-3">
              <h4 className="text-sm font-medium text-muted-foreground">Endereço</h4>
              {hasAddress ? (
                <div className="flex gap-3 text-sm">
                  <MapPin className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" />
                  <div className="space-y-0.5">
                    {addressLines.map((line, index) => (
                      <p key={index}>{line}</p>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground italic">Nenhum endereço cadastrado</p>
              )}
            </div>

            <Separator />

            {/* Contato */}
            <div className="space-y-3">
              <h4 className="text-sm font-medium text-muted-foreground">Contato</h4>
              {organization.cc_email ? (
                <div className="flex items-center gap-3 text-sm">
                  <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate">{organization.cc_email}</span>
                  <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={handleCopyEmail}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground italic">Nenhum email de contato</p>
              )}
            </div>

            <Separator />

            {/* Métricas */}
            <div className="space-y-3">
              <h4 className="text-sm font-medium text-muted-foreground">Métricas</h4>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                  <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center">
                    <Users className="h-5 w-5 text-muted-foreground" />
                  </div>
                  <div>
                    <span className="text-lg font-semibold">{organization.people_count || 0}</span>
                    <p className="text-xs text-muted-foreground">Pessoas</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-lg bg-primary/5">
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <Target className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <span className="text-lg font-semibold">{organization.open_deals_count || 0}</span>
                    <p className="text-xs text-muted-foreground">Deals Abertos</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-lg bg-green-500/5">
                  <div className="h-10 w-10 rounded-full bg-green-500/10 flex items-center justify-center">
                    <Trophy className="h-5 w-5 text-green-600" />
                  </div>
                  <div>
                    <span className="text-lg font-semibold">{organization.won_deals_count || 0}</span>
                    <p className="text-xs text-muted-foreground">Deals Ganhos</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-lg bg-accent/50">
                  <div className="h-10 w-10 rounded-full bg-accent flex items-center justify-center">
                    <Activity className="h-5 w-5 text-accent-foreground" />
                  </div>
                  <div>
                    <span className="text-lg font-semibold">{organization.activities_count || 0}</span>
                    <p className="text-xs text-muted-foreground">Atividades</p>
                  </div>
                </div>
              </div>

              {(organization.lost_deals_count ?? 0) > 0 && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive">
                  <XCircle className="h-5 w-5" />
                  <span className="text-sm font-medium">{organization.lost_deals_count} deal(s) perdido(s)</span>
                </div>
              )}
            </div>

            {/* Activity Dates */}
            {(organization.last_activity_date || organization.next_activity_date) && (
              <>
                <Separator />
                <div className="space-y-3">
                  <h4 className="text-sm font-medium text-muted-foreground">Atividades</h4>
                  <div className="space-y-2">
                    {organization.last_activity_date && (
                      <div className="flex items-center gap-3 text-sm">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">Última:</span>
                        <Badge variant="secondary">{formatDate(organization.last_activity_date)}</Badge>
                      </div>
                    )}
                    {organization.next_activity_date && (
                      <div className="flex items-center gap-3 text-sm">
                        <CalendarClock className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">Próxima:</span>
                        <Badge variant="outline">{formatDate(organization.next_activity_date)}</Badge>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* Histórico */}
            {(organization.add_time || organization.update_time) && (
              <>
                <Separator />
                <div className="space-y-3">
                  <h4 className="text-sm font-medium text-muted-foreground">Histórico</h4>
                  <div className="space-y-2">
                    {organization.add_time && (
                      <div className="flex items-center gap-3 text-sm">
                        <CalendarPlus className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">Criado em:</span>
                        <Badge variant="secondary">{formatDate(organization.add_time)}</Badge>
                      </div>
                    )}
                    {organization.update_time && (
                      <div className="flex items-center gap-3 text-sm">
                        <RefreshCw className="h-4 w-4 text-muted-foreground" />
                        <span className="text-muted-foreground">Atualizado:</span>
                        <Badge variant="outline">{formatDate(organization.update_time)}</Badge>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </TabsContent>

          {/* Deals Tab */}
          <TabsContent value="deals" className="mt-4">
            {!clientId ? (
              <p className="text-sm text-muted-foreground italic text-center py-8">Contexto de cliente não disponível.</p>
            ) : loadingDeals ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
              </div>
            ) : deals.length === 0 ? (
              <p className="text-sm text-muted-foreground italic text-center py-8">Nenhum deal encontrado para esta organização.</p>
            ) : (
              <div className="space-y-2">
                {deals.map(deal => (
                  <div key={deal.id} className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{deal.title || 'Sem título'}</p>
                      <div className="flex items-center gap-2 mt-1">
                        {getStatusBadge(deal.status)}
                        {deal.expected_close_date && (
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDate(deal.expected_close_date)}
                          </span>
                        )}
                      </div>
                    </div>
                    {deal.amount != null && (
                      <span className="text-sm font-bold text-primary whitespace-nowrap ml-3 flex items-center gap-1">
                        <DollarSign className="h-3 w-3" />
                        {new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0 }).format(deal.amount)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Atividades Tab */}
          <TabsContent value="atividades" className="mt-4">
            {!clientId ? (
              <p className="text-sm text-muted-foreground italic text-center py-8">Contexto de cliente não disponível.</p>
            ) : loadingActivities ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : activities.length === 0 ? (
              <p className="text-sm text-muted-foreground italic text-center py-8">Nenhuma atividade encontrada.</p>
            ) : (
              <div className="space-y-2">
                {activities.map(act => (
                  <div key={act.id} className="flex items-center gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors">
                    <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${act.done ? 'bg-green-500/10' : 'bg-muted'}`}>
                      {act.done ? (
                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                      ) : (
                        <Clock className="h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{act.subject || 'Sem assunto'}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        {act.type && <Badge variant="outline" className="text-xs">{act.type}</Badge>}
                        {act.due_date && (
                          <span className="text-xs text-muted-foreground">{formatDate(act.due_date)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
