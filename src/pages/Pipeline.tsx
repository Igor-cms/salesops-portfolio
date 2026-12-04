import { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useSearchParams } from 'react-router-dom';
import { useClient, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import { supabase } from '@/integrations/supabase/client';
import { scopeDealsToPipeline } from '@/lib/pipedriveScope';
import AppLayout from '@/components/layout/AppLayout';
import {
  Card,
  CardContent,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import ProgressBar from '@/components/dashboard/ProgressBar';
import { PipelineFilters, DealStatusFilter } from '@/components/pipeline/PipelineFilters';
import { PipelineList } from '@/components/pipeline/PipelineList';
import PipelineKanban from '@/components/pipeline/PipelineKanban';
import { DealDetailSheet } from '@/components/pipeline/DealDetailSheet';
import { useToast } from '@/hooks/use-toast';
import { Deal, Stage, Organization } from '@/types/pipeline';
import {
  TrendingUp,
  AlertCircle,
  Loader2,
  Zap,
  Search,
  X,
  Plus,
  RefreshCw,
  Download,
} from 'lucide-react';
import { CreateDealDialog } from '@/components/pipeline/CreateDealDialog';
import { exportDealsToExcel } from '@/lib/exportDealsToExcel';
import { useUrlTab } from '@/hooks/useUrlState';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';

interface PipedriveStage {
  id: string;
  pipedrive_id: string;
  name: string;
  stage_order: number;
  pipeline_id: string | null;
}


export default function Pipeline() {
  const { user } = useAuth();
  const { selectedClient } = useClient();
  const { toast } = useToast();
  const [deals, setDeals] = useState<Deal[]>([]);
  const [pipedriveStages, setPipedriveStages] = useState<PipedriveStage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pipelineTarget, setPipelineTarget] = useState(0);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Filters
  const [selectedPipeline, setSelectedPipeline] = useState('all');
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [overdueFilter, setOverdueFilter] = useState(false);
  const [statusFilter, setStatusFilter] = useState<DealStatusFilter>('open');
  const [sortBy, setSortBy] = useState<'amount' | 'date' | 'stage' | 'name' | 'activity'>('amount');
  const [activitiesByDeal, setActivitiesByDeal] = useState<Map<string, { date: string | null; type: string | null }>>(new Map());
  const [activityTypeFilter, setActivityTypeFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [pipelines, setPipelines] = useState<{ id: string; name: string }[]>([]);
  const [organizationsMap, setOrganizationsMap] = useState<Map<string, Organization>>(new Map());
  
  // Deal detail sheet
  const [selectedDeal, setSelectedDeal] = useState<Deal | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useUrlTab('pipeline');
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (selectedClient) {
      fetchPipelineData();
    } else {
      setIsLoading(false);
    }
  }, [selectedClient]);

  // Auto-open deal from global search (?deal=id)
  useEffect(() => {
    const dealId = searchParams.get('deal');
    if (dealId && deals.length > 0) {
      const deal = deals.find(d => d.id === dealId);
      if (deal) {
        setSelectedDeal(deal);
        setSheetOpen(true);
        setStatusFilter('all');
        // Clean the param so it doesn't re-trigger
        searchParams.delete('deal');
        setSearchParams(searchParams, { replace: true });
      }
    }
  }, [searchParams, deals]);

  // Helper function to fetch all deals with pagination (Supabase has 1000 row limit)
  const fetchAllDeals = async (clientId: string, excludedOwnerEmails: string[] = []): Promise<Deal[]> => {
    const allDeals: Deal[] = [];
    const pageSize = 1000;
    let page = 0;
    let hasMore = true;

    while (hasMore) {
      let query = scopeDealsToPipeline(supabase
        .from('pipedrive_deals')
        .select('*')
        .eq('client_id', clientId), selectedClient?.pipedrive_pipeline_id);

      // Exclude deals from specified owner emails
      for (const email of excludedOwnerEmails) {
        query = query.neq('owner_email', email);
      }

      const { data, error } = await query
        .order('amount', { ascending: false, nullsFirst: false })
        .order('id', { ascending: true })
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (error) throw error;

      if (data && data.length > 0) {
        allDeals.push(...(data as Deal[]));
        hasMore = data.length === pageSize;
        page++;
      } else {
        hasMore = false;
      }
    }

    // Deduplicate by id as safety measure
    const unique = [...new Map(allDeals.map(d => [d.id, d])).values()];
    return unique;
  };

  // Helper function to fetch all activities with pagination
  const fetchAllActivities = async (clientId: string) => {
    const allActivities: { deal_pipedrive_id: string | null; due_date: string | null; type: string | null }[] = [];
    const pageSize = 1000;
    let page = 0;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from('pipedrive_activities')
        .select('deal_pipedrive_id, due_date, type')
        .eq('client_id', clientId)
        .eq('done', false)
        .not('deal_pipedrive_id', 'is', null)
        .gte('due_date', new Date().toISOString().split('T')[0])
        .order('due_date', { ascending: true })
        .order('id', { ascending: true })
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (error) throw error;

      if (data && data.length > 0) {
        allActivities.push(...data);
        hasMore = data.length === pageSize;
        page++;
      } else {
        hasMore = false;
      }
    }

    return allActivities;
  };

  const fetchPipelineData = async () => {
    if (!selectedClient) return;

    setIsLoading(true);
    try {
      // Fetch pipelines
      const { data: pipelinesData } = await supabase
        .from('pipedrive_pipelines')
        .select('*')
        .eq('client_id', selectedClient.id)
        .eq('active_flag', true);

      setPipelines((pipelinesData || []).map(p => ({ id: p.pipedrive_id, name: p.name })));

      // Fetch stages
      const { data: stagesData } = await supabase
        .from('pipedrive_stages')
        .select('*')
        .eq('client_id', selectedClient.id)
        .order('stage_order', { ascending: true });

      setPipedriveStages(stagesData || []);

      // Fetch ALL open deals using pagination (excluding configured owners)
      const excludedOwners = selectedClient.excluded_owner_emails || [];
      const dealsData = await fetchAllDeals(selectedClient.id, excludedOwners);
      setDeals(dealsData);

      // Fetch organizations for the deals
      const orgPipedriveIds = [...new Set(
        dealsData
          .map((d: any) => d.org_pipedrive_id)
          .filter(Boolean)
      )] as string[];
      
      if (orgPipedriveIds.length > 0) {
        const { data: orgsData } = await supabase
          .from('pipedrive_organizations')
          .select('*')
          .eq('client_id', selectedClient.id)
          .in('pipedrive_id', orgPipedriveIds);
        
        const orgMap = new Map<string, Organization>();
        (orgsData || []).forEach((org: Organization) => {
          orgMap.set(org.pipedrive_id, org);
        });
        setOrganizationsMap(orgMap);
      } else {
        setOrganizationsMap(new Map());
      }

      // Fetch ALL upcoming activities using pagination
      const activitiesData = await fetchAllActivities(selectedClient.id);

      // Create map of deal_id -> next activity info (first upcoming)
      const activityMap = new Map<string, { date: string | null; type: string | null }>();
      for (const activity of activitiesData) {
        if (activity.deal_pipedrive_id && !activityMap.has(activity.deal_pipedrive_id)) {
          activityMap.set(activity.deal_pipedrive_id, {
            date: activity.due_date,
            type: activity.type
          });
        }
      }
      setActivitiesByDeal(activityMap);

      // Fetch planning for target
      const currentMonth = new Date().getMonth() + 1;
      const currentYear = new Date().getFullYear();

      const { data: planning } = await supabase
        .from('monthly_planning')
        .select('revenue_target, pipeline_coverage_target')
        .eq('client_id', selectedClient.id)
        .eq('year', currentYear)
        .eq('month', currentMonth)
        .maybeSingle();

      if (planning?.revenue_target && planning?.pipeline_coverage_target) {
        setPipelineTarget(planning.revenue_target * planning.pipeline_coverage_target);
      }
    } catch (error) {
      console.error('Error fetching pipeline:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSync = async () => {
    // "Sync Pipedrive" reconciles ALL accounts, not just the selected one. It calls
    // the function with no clientId, which dispatches a full sync per account on the
    // server; each runs in the background, so there is no combined-timeout risk.
    setIsSyncing(true);
    try {
      const response = await supabase.functions.invoke('pipedrive-sync');

      if (response.error) throw response.error;

      const dispatched = response.data?.dispatched ?? 0;
      const total = response.data?.total ?? dispatched;

      if (dispatched === 0) {
        toast({
          title: 'Nenhuma conta para sincronizar',
          description: 'Nenhuma conta ativa com chave do Pipedrive foi encontrada.',
        });
        return;
      }

      toast({
        title: 'Sincronização iniciada',
        description:
          `Sincronização completa disparada para ${dispatched}${total !== dispatched ? `/${total}` : ''} conta(s), ` +
          `rodando em segundo plano. Os dados serão atualizados em instantes.`,
      });

      setLastSyncTime(new Date());
      // Background workers finish asynchronously; refresh the selected client's view
      // shortly after so its newly reconciled data shows up without a manual reload.
      setTimeout(() => { fetchPipelineData(); }, 8000);
    } catch (error: any) {
      console.error('Sync error:', error);
      toast({
        title: 'Sync Failed',
        description: error.message || 'Failed to start Pipedrive sync',
        variant: 'destructive',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  // Map Pipedrive stages to Stage interface
  const stages = useMemo((): Stage[] => {
    if (pipedriveStages.length > 0) {
      return pipedriveStages.map(s => ({
        id: s.pipedrive_id,
        name: s.name,
        order: s.stage_order,
        pipelineId: s.pipeline_id,
      }));
    }
    
    // Fallback: create stages from unique stage_ids in deals
    const uniqueStageIds = [...new Set(deals.map(d => d.stage_id).filter(Boolean))];
    return uniqueStageIds.map((stageId, index) => ({
      id: stageId as string,
      name: `Stage ${stageId}`,
      order: index,
      pipelineId: null,
    }));
  }, [deals, pipedriveStages]);

  // Filter stages by selected pipeline
  const filteredStages = useMemo(() => {
    if (selectedPipeline === 'all') return stages;
    return stages.filter(s => s.pipelineId === selectedPipeline);
  }, [stages, selectedPipeline]);

  // Get stage name helper
  const getStageName = (stageId: string | null): string => {
    if (!stageId) return 'Desconhecida';
    const stage = pipedriveStages.find(s => s.pipedrive_id === stageId);
    return stage?.name || `Etapa ${stageId}`;
  };

  // Filter and sort deals
  const filteredDeals = useMemo(() => {
    let result = [...deals];
    
    // Status filter
    if (statusFilter !== 'all') {
      result = result.filter(d => d.status === statusFilter);
    }
    
    // Pipeline filter - filter by stages that belong to selected pipeline
    if (selectedPipeline !== 'all') {
      const pipelineStageIds = stages
        .filter(s => s.pipelineId === selectedPipeline)
        .map(s => s.id);
      result = result.filter(d => d.stage_id && pipelineStageIds.includes(d.stage_id));
    }
    
    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(d => 
        d.title?.toLowerCase().includes(query) ||
        d.organization_name?.toLowerCase().includes(query) ||
        d.owner_email?.toLowerCase().includes(query)
      );
    }
    
    // Stage filter (multi-select)
    if (selectedStages.length > 0) {
      result = result.filter(d => d.stage_id && selectedStages.includes(d.stage_id));
    }
    
    // Overdue filter
    if (overdueFilter) {
      result = result.filter(d => {
        if (!d.expected_close_date) return false;
        return new Date(d.expected_close_date) < new Date();
      });
    }
    
    // Activity type filter
    if (activityTypeFilter !== 'all') {
      result = result.filter(d => {
        const activity = activitiesByDeal.get(d.pipedrive_id);
        if (activityTypeFilter === 'no_activity') {
          return !activity;
        }
        return activity?.type === activityTypeFilter;
      });
    }
    
    // Sort
    result.sort((a, b) => {
      let comparison = 0;
      
      switch (sortBy) {
        case 'amount':
          comparison = (a.amount || 0) - (b.amount || 0);
          break;
        case 'date':
          const dateA = a.expected_close_date ? new Date(a.expected_close_date).getTime() : 0;
          const dateB = b.expected_close_date ? new Date(b.expected_close_date).getTime() : 0;
          comparison = dateA - dateB;
          break;
        case 'stage':
          const stageA = stages.find(s => s.id === a.stage_id)?.order || 0;
          const stageB = stages.find(s => s.id === b.stage_id)?.order || 0;
          comparison = stageA - stageB;
          break;
        case 'name':
          comparison = (a.title || '').localeCompare(b.title || '');
          break;
        case 'activity':
          const actA = activitiesByDeal.get(a.pipedrive_id);
          const actB = activitiesByDeal.get(b.pipedrive_id);
          const timeA = actA?.date ? new Date(actA.date).getTime() : Infinity;
          const timeB = actB?.date ? new Date(actB.date).getTime() : Infinity;
          comparison = timeA - timeB;
          break;
      }
      
      return sortOrder === 'asc' ? comparison : -comparison;
    });
    
    return result;
  }, [deals, searchQuery, selectedPipeline, selectedStages, overdueFilter, statusFilter, sortBy, sortOrder, stages, activitiesByDeal, activityTypeFilter]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedPipeline !== 'all') count++;
    if (selectedStages.length > 0) count += selectedStages.length;
    if (overdueFilter) count++;
    if (statusFilter !== 'open') count++;
    if (activityTypeFilter !== 'all') count++;
    return count;
  }, [selectedPipeline, selectedStages, overdueFilter, statusFilter, activityTypeFilter]);

  const clearFilters = () => {
    setSelectedPipeline('all');
    setSelectedStages([]);
    setOverdueFilter(false);
    setStatusFilter('open');
    setSearchQuery('');
    setActivityTypeFilter('all');
  };

  const handleExport = () => {
    if (filteredDeals.length === 0) {
      toast({
        title: 'Nenhum deal para exportar',
        description: 'Ajuste os filtros para incluir ao menos um deal.',
        variant: 'destructive',
      });
      return;
    }

    const pipelineName =
      selectedPipeline !== 'all'
        ? pipelines.find(p => p.id === selectedPipeline)?.name
        : undefined;
    const fileName = [selectedClient?.name, pipelineName || 'pipeline']
      .filter(Boolean)
      .join('_');

    exportDealsToExcel({
      deals: filteredDeals,
      stages,
      pipelines,
      fileName,
    });

    toast({
      title: 'Exportação concluída',
      description: `${filteredDeals.length} deal(s) exportado(s) para Excel.`,
    });
  };

  const handleDealClick = (deal: Deal) => {
    setSelectedDeal(deal);
    setSheetOpen(true);
  };

  const handleDealUpdated = (updatedDeal: Deal) => {
    setDeals(prev => prev.map(d => d.id === updatedDeal.id ? updatedDeal : d));
    setSelectedDeal(updatedDeal);
  };

  const handleDealCreated = (newDeal: Deal) => {
    setDeals(prev => [newDeal, ...prev]);
  };

  const handleDealMove = useCallback(async (dealId: string, newStageId: string) => {
    const deal = deals.find(d => d.id === dealId);
    if (!deal || !selectedClient?.pipedrive_api_key) return;

    await supabase
      .from('pipedrive_deals')
      .update({ stage_id: newStageId })
      .eq('id', dealId);

    setDeals(prev => prev.map(d => d.id === dealId ? { ...d, stage_id: newStageId } : d));
  }, [deals, selectedClient]);
  const totalPipelineValue = filteredDeals.reduce((sum, d) => sum + (d.amount || 0), 0);
  const avgDealSize = filteredDeals.length > 0 ? totalPipelineValue / filteredDeals.length : 0;
  const overdueCount = deals.filter(d => d.expected_close_date && new Date(d.expected_close_date) < new Date()).length;

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: selectedClient?.currency || 'BRL',
    }).format(value);
  };

  if (!selectedClient || selectedClient.id === ALL_CLIENTS_ID) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
          <h2 className="text-xl font-semibold mb-2">Selecione um Cliente</h2>
          <p className="text-muted-foreground">
            Selecione um cliente no menu lateral para ver o pipeline.
          </p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6 animate-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-4">
              <h1 className="text-3xl font-bold text-foreground">Pipeline</h1>
              <TabsList>
                <TabsTrigger value="pipeline">Pipeline</TabsTrigger>
                <TabsTrigger value="new">New</TabsTrigger>
              </TabsList>
            </div>
            <p className="text-muted-foreground text-sm mt-1">
              {selectedClient.name} • {filteredDeals.length} deals
              {lastSyncTime && (
                <span className="ml-2 text-xs">
                  • Última sync: {lastSyncTime.toLocaleTimeString()}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar deals..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 w-[200px] bg-card text-foreground"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Novo Deal Button */}
            {selectedClient.pipedrive_api_key && (
              <Button
                onClick={() => setCreateDialogOpen(true)}
                variant="outline"
                className="gap-2"
              >
                <Plus className="h-4 w-4" />
                Novo Deal
              </Button>
            )}

            {/* Export to Excel Button */}
            <Button
              onClick={handleExport}
              variant="outline"
              className="gap-2"
              title="Exportar deals filtrados para Excel"
            >
              <Download className="h-4 w-4" />
              Exportar Excel
            </Button>

            {/* Refresh Page Button */}
            <Button
              onClick={() => window.location.reload()}
              variant="outline"
              size="icon"
              title="Recarregar página"
              aria-label="Recarregar página"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>

            {/* Sync Button */}
            <Button
              onClick={handleSync}
              disabled={isSyncing}
              className="gap-2"
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              {isSyncing ? 'Sincronizando...' : 'Sync Pipedrive'}
            </Button>
          </div>
        </div>

        {/* Pipeline Summary */}
        {isLoading ? (
          <Skeleton className="h-32" />
        ) : (
          <Card>
            <CardContent className="pt-6">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Pipeline Total</p>
                  <p className="text-2xl font-bold text-primary">{formatCurrency(totalPipelineValue)}</p>
                  {pipelineTarget > 0 && (
                    <div className="space-y-1">
                      <ProgressBar
                        value={totalPipelineValue}
                        max={pipelineTarget}
                        size="sm"
                      />
                      <p className="text-xs text-muted-foreground">
                        {((totalPipelineValue / pipelineTarget) * 100).toFixed(0)}% da meta
                      </p>
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Total de Deals</p>
                  <p className="text-2xl font-bold">{filteredDeals.length}</p>
                  <p className="text-xs text-muted-foreground">
                    {statusFilter === 'open' ? 'Oportunidades abertas' : 
                     statusFilter === 'won' ? 'Oportunidades ganhas' :
                     statusFilter === 'lost' ? 'Oportunidades perdidas' : 
                     'Todas as oportunidades'}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Ticket Médio</p>
                  <p className="text-2xl font-bold">{formatCurrency(avgDealSize)}</p>
                  <p className="text-xs text-muted-foreground">Por deal</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Etapas</p>
                  <p className="text-2xl font-bold">{stages.length || 0}</p>
                  <p className="text-xs text-muted-foreground">No pipeline</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Atrasados</p>
                  <p className={`text-2xl font-bold ${overdueCount > 0 ? 'text-destructive' : ''}`}>
                    {overdueCount}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {deals.length > 0 ? `${((overdueCount / deals.length) * 100).toFixed(0)}% dos deals` : 'Nenhum deal'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tab: Pipeline (current list view) */}
        <TabsContent value="pipeline" className="space-y-6 mt-0">
          {/* Filters */}
          {!isLoading && deals.length > 0 && (
            <PipelineFilters
              stages={filteredStages}
              pipelines={pipelines}
              selectedPipeline={selectedPipeline}
              onPipelineChange={setSelectedPipeline}
              selectedStages={selectedStages}
              onStagesChange={setSelectedStages}
              overdueFilter={overdueFilter}
              onOverdueChange={setOverdueFilter}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              sortOrder={sortOrder}
              onSortOrderChange={setSortOrder}
              activeFiltersCount={activeFiltersCount}
              onClearFilters={clearFilters}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
              activityTypeFilter={activityTypeFilter}
              onActivityTypeChange={setActivityTypeFilter}
            />
          )}

          {/* Deal List */}
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4, 5].map(i => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          ) : deals.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-12">
                <TrendingUp className="h-12 w-12 text-muted-foreground mb-4" />
                <h3 className="text-lg font-semibold mb-2">Nenhum deal aberto</h3>
                <p className="text-muted-foreground text-center mb-4">
                  {selectedClient.pipedrive_api_key 
                    ? 'Clique em Sync para importar deals do Pipedrive'
                    : 'Configure sua API key do Pipedrive em Clientes primeiro'
                  }
                </p>
                <Button onClick={handleSync} disabled={isSyncing || !selectedClient.pipedrive_api_key}>
                  {isSyncing ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Zap className="h-4 w-4 mr-2" />
                  )}
                  Sincronizar Pipedrive
                </Button>
              </CardContent>
            </Card>
          ) : (
            <PipelineList
              deals={filteredDeals as any}
              stages={stages}
              currency={selectedClient.currency || 'BRL'}
              onDealClick={handleDealClick}
            />
          )}
        </TabsContent>

        {/* Tab: New (kanban view) */}
        <TabsContent value="new" className="mt-0">
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map(i => (
                <Skeleton key={i} className="h-40" />
              ))}
            </div>
          ) : (
            <PipelineKanban
              deals={filteredDeals as any}
              stages={filteredStages}
              currency={selectedClient.currency || 'BRL'}
              onDealMove={handleDealMove}
              organizationsMap={organizationsMap}
              onDealClick={handleDealClick}
            />
          )}
        </TabsContent>

        {/* Deal Detail Sheet */}
        <DealDetailSheet
          deal={selectedDeal as any}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          clientId={selectedClient.id}
          pipelineId={selectedDeal?.pipeline_id || null}
          currency={selectedClient.currency || 'BRL'}
          stageName={getStageName(selectedDeal?.stage_id || null)}
          onDealUpdated={handleDealUpdated}
          onDealDeleted={(dealId) => setDeals(prev => prev.filter(d => d.id !== dealId))}
        />

        {/* Create Deal Dialog */}
        <CreateDealDialog
          open={createDialogOpen}
          onOpenChange={setCreateDialogOpen}
          clientId={selectedClient.id}
          currency={selectedClient.currency || 'BRL'}
          pipelines={pipelines}
          stages={stages}
          onDealCreated={handleDealCreated}
        />
      </Tabs>
    </AppLayout>
  );
}
