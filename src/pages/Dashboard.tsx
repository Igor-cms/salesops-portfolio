import { useState, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useClient } from '@/contexts/ClientContext';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/layout/AppLayout';
import StatsCard from '@/components/dashboard/StatsCard';
import ProgressBar from '@/components/dashboard/ProgressBar';
import ManagerExpectationsCard from '@/components/dashboard/ManagerExpectationsCard';
import TodaySalesCard from '@/components/dashboard/TodaySalesCard';
import TodayMeetingsTableCard from '@/components/dashboard/TodayMeetingsTableCard';
import AgencyDashboard from '@/components/dashboard/AgencyDashboard';
import MonthlyAccountTargets from '@/components/dashboard/MonthlyAccountTargets';
import RevenueBreakdownTable from '@/components/dashboard/RevenueBreakdownTable';
import YearlyProgressSection from '@/components/dashboard/YearlyProgressSection';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DollarSign,
  ShoppingCart,
  TrendingUp,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Clock,
  User,
  RefreshCw,
  Building2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { useDashboardData, useInvalidateDashboard, ClientDashboardData, TodaySale, TodayMeetingRow, getTodayInTimezone, getBrtDayBoundsAsUtc } from '@/hooks/useDashboardData';
import { INTERNAL_ACCOUNT_CLIENT_ID } from '@/contexts/ClientContext';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

type CardDialogConfig =
  | { kind: 'deals'; period: 'daily' | 'weekly' | 'monthly'; clientIds: string[]; currency: string; title: string }
  | { kind: 'meetings'; period: 'daily'; clientIds: string[]; title: string };

const MEETING_STATUS_MAP: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  completed: { label: 'Realizada', variant: 'default' },
  scheduled: { label: 'Pendente', variant: 'outline' },
  pending: { label: 'Pendente', variant: 'outline' },
  no_show: { label: 'No Show', variant: 'destructive' },
  sales_rep_missed: { label: 'Vendedor faltou', variant: 'destructive' },
  rescheduled: { label: 'Remarcada', variant: 'secondary' },
};

export default function Dashboard() {
  const { user, effectiveProfile, isManager, isOwner, isDeveloper } = useAuth();
  const [selectedClientTab, setSelectedClientTab] = useState<string>('all');
  const [cardDialog, setCardDialog] = useState<CardDialogConfig | null>(null);

  // Generalized deals query for card dialogs
  const { data: dialogDeals, isLoading: dialogDealsLoading } = useQuery({
    queryKey: ['card-dialog-deals', cardDialog?.kind === 'deals' ? cardDialog : null],
    queryFn: async () => {
      if (!cardDialog || cardDialog.kind !== 'deals') return [];
      const { clientIds, period } = cardDialog;
      const now = new Date();

      // Réplica completa: o espelho local tem TODOS os pipelines da conta.
      // Restringe cada cliente ao seu pipeline configurado (quando houver).
      const { data: clientPipelines } = await supabase
        .from('clients')
        .select('id, pipedrive_pipeline_id')
        .in('id', clientIds);
      const pipelineByClient = new Map((clientPipelines || []).map(c => [c.id, c.pipedrive_pipeline_id]));
      const inScope = (d: { client_id: string; pipeline_id: string | null }) => {
        const pid = pipelineByClient.get(d.client_id);
        return !pid || d.pipeline_id === pid;
      };

      if (period === 'daily') {
        const today = getTodayInTimezone(now);
        const todayBounds = getBrtDayBoundsAsUtc(today);
        const { data, error } = await supabase
          .from('pipedrive_deals')
          .select('id, title, amount, organization_name, won_date, won_time, pipeline_id, client_id')
          .in('client_id', clientIds)
          .eq('status', 'won')
          .gte('won_time', todayBounds.startUtc)
          .lt('won_time', todayBounds.endUtc)
          .order('won_time', { ascending: false });
        if (error) throw error;
        return (data || []).filter(inScope);
      }

      let dateStart: string, dateEnd: string;
      if (period === 'weekly') {
        dateStart = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
        dateEnd = format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
      } else {
        dateStart = format(startOfMonth(now), 'yyyy-MM-dd');
        dateEnd = format(endOfMonth(now), 'yyyy-MM-dd');
      }

      const { data, error } = await supabase
        .from('pipedrive_deals')
        .select('id, title, amount, organization_name, won_date, won_time, pipeline_id, client_id')
        .in('client_id', clientIds)
        .eq('status', 'won')
        .gte('won_date', dateStart)
        .lte('won_date', dateEnd)
        .order('won_date', { ascending: false });
      if (error) throw error;
      return (data || []).filter(inScope);
    },
    enabled: !!cardDialog && cardDialog.kind === 'deals',
  });

  // Meetings query for card dialogs
  const { data: dialogMeetings, isLoading: dialogMeetingsLoading } = useQuery({
    queryKey: ['card-dialog-meetings', cardDialog?.kind === 'meetings' ? cardDialog : null],
    queryFn: async () => {
      if (!cardDialog || cardDialog.kind !== 'meetings') return [];
      const today = format(new Date(), 'yyyy-MM-dd');
      const { data, error } = await supabase
        .from('meetings')
        .select('id, guest_name, guest_company, guest_email, scheduled_at, status, client_id')
        .in('client_id', cardDialog.clientIds)
        .gte('scheduled_at', `${today}T00:00:00`)
        .lte('scheduled_at', `${today}T23:59:59`)
        .order('scheduled_at', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!cardDialog && cardDialog.kind === 'meetings',
  });
  
  // Check if user has checkin enabled for any client
  const { data: checkinEnabledData } = useQuery({
    queryKey: ['user-checkin-enabled', user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from('daily_checkin_settings')
        .select('id')
        .eq('user_id', user!.id)
        .eq('checkin_enabled', 'true')
        .limit(1);
      return (data && data.length > 0);
    },
    enabled: !!user?.id,
  });
  const hasCheckinEnabled = checkinEnabledData ?? false;

  // Use React Query hook with caching
  const { data, isLoading, isFetching, refetch } = useDashboardData(
    user?.id,
    isManager,
    isOwner
  );
  const invalidateDashboard = useInvalidateDashboard();
  const [isSyncing, setIsSyncing] = useState(false);
  const lastRefreshRef = useRef<string>(new Date().toISOString());
  const queryClient = useQueryClient();

  const clientsData = data?.clientsData || [];
  const salesReps = data?.salesReps || [];
  const canAssignSales = isManager || isOwner || isDeveloper;

  // Última atualização global: maior finished_at em pipedrive_sync_log com status=success.
  // Cobre tanto cliques manuais (qualquer usuário) quanto execuções do cron horário.
  const { data: lastUpdatedAt } = useQuery({
    queryKey: ['dashboard', 'lastSyncAt'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pipedrive_sync_log')
        .select('finished_at')
        .eq('function_name', 'pipedrive-deals-incremental')
        .eq('status', 'success')
        .not('finished_at', 'is', null)
        .order('finished_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) {
        console.warn('lastSyncAt query failed:', error);
        return null;
      }
      return data?.finished_at ? new Date(data.finished_at as string) : null;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const handleRefresh = useCallback(async () => {
    const clients = clientsData.map(cd => cd.client).filter(c => c?.id);
    if (clients.length === 0) {
      await refetch();
      return;
    }
    const clientIds = clients.map(c => c.id);
    const since = lastRefreshRef.current;
    setIsSyncing(true);
    try {
      // 1. Detectar mudanças em deals via sync incremental do Pipedrive.
      const results = await Promise.allSettled(
        clients.map(c =>
          supabase.functions.invoke('pipedrive-deals-incremental', {
            body: { clientId: c.id },
          })
        )
      );

      const failed = results.filter(r => r.status === 'rejected').length;
      if (failed === clients.length) {
        toast.error('Erro ao atualizar dashboard');
        return;
      }

      let dealsUpserted = 0;
      let dealsDeleted = 0;
      for (const r of results) {
        if (r.status === 'fulfilled') {
          const response = r.value;
          const payload = isRecord(response) && 'data' in response ? response.data : response;
          if (isRecord(payload)) {
            dealsUpserted += Number(payload.records_upserted ?? 0);
            dealsDeleted += Number(payload.records_deleted ?? 0);
          }
        }
      }
      const dealsChanged = dealsUpserted + dealsDeleted > 0;

      // 2. Detectar mudanças em meetings via updated_at desde o último refresh.
      const { count: meetingsCount, error: meetingsError } = await supabase
        .from('meetings')
        .select('id', { count: 'exact', head: true })
        .in('client_id', clientIds)
        .gt('updated_at', since);
      if (meetingsError) console.warn('meetings change check failed:', meetingsError);
      const meetingsChanged = (meetingsCount ?? 0) > 0;

      // 3. Refetch só se algo realmente mudou.
      if (dealsChanged || meetingsChanged) {
        await refetch();
        const parts: string[] = [];
        if (dealsUpserted > 0) parts.push(`${dealsUpserted} venda${dealsUpserted === 1 ? '' : 's'}`);
        if (dealsDeleted > 0) parts.push(`${dealsDeleted} removida${dealsDeleted === 1 ? '' : 's'}`);
        if (meetingsChanged) parts.push(`${meetingsCount} reuni${meetingsCount === 1 ? 'ão' : 'ões'}`);
        toast.success(parts.length ? `Dashboard atualizada (${parts.join(', ')})` : 'Dashboard atualizada');
      } else {
        toast.info('Dashboard já está atualizada');
      }

      if (failed > 0) {
        toast.warning(`${failed}/${clients.length} clientes falharam no sync`);
      }

      lastRefreshRef.current = new Date().toISOString();
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'lastSyncAt'] });
    } catch (e) {
      console.error('Dashboard refresh error:', e);
      toast.error('Erro ao atualizar dashboard');
    } finally {
      setIsSyncing(false);
    }
  }, [clientsData, refetch, queryClient]);

  const formatCurrency = useCallback((value: number, currency?: string | null) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency || 'BRL',
    }).format(value);
  }, []);

  // Aggregate data for "all clients" view
  const aggregatedData = clientsData.reduce(
    (acc, cd) => {
      if (!cd.data) return acc;
      return {
        dailyRevenueActual: acc.dailyRevenueActual + cd.data.dailyRevenueActual,
        dailyRevenueTarget: acc.dailyRevenueTarget + cd.data.dailyRevenueTarget,
        dailyOrdersActual: acc.dailyOrdersActual + cd.data.dailyOrdersActual,
        dailyMeetingsActual: acc.dailyMeetingsActual + cd.data.dailyMeetingsActual,
        dailyMeetingsTarget: acc.dailyMeetingsTarget + cd.data.dailyMeetingsTarget,
        weeklyRevenueActual: acc.weeklyRevenueActual + cd.data.weeklyRevenueActual,
        weeklyRevenueTarget: acc.weeklyRevenueTarget + cd.data.weeklyRevenueTarget,
        weeklyRevenueExpected: acc.weeklyRevenueExpected + cd.data.weeklyRevenueExpected,
        weeklyOrdersActual: acc.weeklyOrdersActual + cd.data.weeklyOrdersActual,
        revenueActual: acc.revenueActual + cd.data.revenueActual,
        revenueTarget: acc.revenueTarget + cd.data.revenueTarget,
        revenueExpected: acc.revenueExpected + cd.data.revenueExpected,
        ordersActual: acc.ordersActual + cd.data.ordersActual,
      };
    },
    {
      dailyRevenueActual: 0,
      dailyRevenueTarget: 0,
      dailyOrdersActual: 0,
      dailyMeetingsActual: 0,
      dailyMeetingsTarget: 0,
      weeklyRevenueActual: 0,
      weeklyRevenueTarget: 0,
      weeklyRevenueExpected: 0,
      weeklyOrdersActual: 0,
      revenueActual: 0,
      revenueTarget: 0,
      revenueExpected: 0,
      ordersActual: 0,
    }
  );

  const allPriorities = clientsData.flatMap(cd => 
    cd.priorities.map(p => ({ ...p, clientName: cd.client.name }))
  );

  const allTodaySales: TodaySale[] = clientsData.flatMap(cd => cd.todaySales);
  const allTodayMeetings: TodayMeetingRow[] = clientsData.flatMap(cd => cd.todayMeetings);

  // Handle assigning a sales rep to a deal
  const handleAssignSalesRep = async (saleId: string, salesRepId: string | null) => {
    if (!user?.id) return;

    const { error } = await supabase
      .from('pipedrive_deals')
      .update({
        assigned_sales_rep_id: salesRepId,
        sale_assigned_at: new Date().toISOString(),
        sale_assigned_by: user.id,
      })
      .eq('id', saleId);

    if (error) {
      console.error('Error assigning sales rep:', error);
      toast.error('Erro ao atribuir vendedor');
      return;
    }

    toast.success(salesRepId ? 'Vendedor atribuído com sucesso!' : 'Atribuição removida');
    invalidateDashboard();
  };

  // Handle updating commission amount for a deal
  const handleCommissionChange = async (saleId: string, amount: number | null) => {
    const { error } = await supabase
      .from('pipedrive_deals')
      .update({ commission_amount: amount })
      .eq('id', saleId);

    if (error) {
      console.error('Error updating commission:', error);
      toast.error('Erro ao salvar comissão');
      return;
    }

    toast.success('Comissão salva!');
    // Invalidate cache to refresh data
    invalidateDashboard();
  };

  // Handle updating meeting status (UI 'pending' → DB 'scheduled')
  const handleMeetingStatusChange = async (meetingId: string, newStatus: string) => {
    // Map UI status to DB status
    const dbStatus = newStatus === 'pending' ? 'scheduled' : newStatus;
    
    const { error } = await supabase
      .from('meetings')
      .update({ status: dbStatus })
      .eq('id', meetingId);

    if (error) {
      console.error('Error updating meeting status:', error);
      toast.error('Erro ao atualizar status');
      return;
    }

    toast.success('Status atualizado!');
    // Invalidate cache to refresh data
    invalidateDashboard();
  };

  const renderClientDashboard = (cd: ClientDashboardData) => {
    const { client, data, planning, priorities, todaySales, todayMeetings } = cd;

    if (!data) {
      return (
        <div className="text-center py-8">
          <AlertCircle className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
          <p className="text-muted-foreground">Não foi possível carregar dados para {client.name}</p>
        </div>
      );
    }

    const wrapClickable = (config: CardDialogConfig, node: React.ReactNode) => (
      <div className="cursor-pointer" onClick={() => setCardDialog(config)}>
        {node}
      </div>
    );

    const currency = client.currency || 'BRL';

    return (
      <div className="space-y-6">
        {/* Today's Sales */}
        <TodaySalesCard
          sales={todaySales}
          salesReps={salesReps}
          canAssignSales={canAssignSales}
          onAssignSalesRep={handleAssignSalesRep}
          onCommissionChange={handleCommissionChange}
          currency={currency}
        />

        {/* Today's Meetings Table */}
        <TodayMeetingsTableCard
          meetings={todayMeetings}
          onStatusChange={handleMeetingStatusChange}
        />
        {/* Daily Personal Goals */}
        <div>
          <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
            <User className="h-5 w-5 text-primary" />
            Metas do Dia
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {wrapClickable({ kind: 'deals', period: 'daily', clientIds: [client.id], currency, title: 'Deals de Hoje' },
              <StatsCard
                title="Receita Diária"
                value={formatCurrency(data.dailyRevenueActual, client.currency)}
                subtitle={`Meta: ${formatCurrency(data.dailyRevenueTarget, client.currency)}`}
                icon={<DollarSign className="h-5 w-5 text-primary" />}
                variant="primary"
                trendLabel="vs meta"
                trend={data.dailyRevenueTarget ? {
                  value: Math.round(((data.dailyRevenueActual / data.dailyRevenueTarget) - 1) * 100)
                } : undefined}
              />
            )}
            {wrapClickable({ kind: 'deals', period: 'daily', clientIds: [client.id], currency, title: 'Pedidos de Hoje' },
              <StatsCard
                title="Pedidos Diários"
                value={data.dailyOrdersActual}
                icon={<ShoppingCart className="h-5 w-5 text-accent" />}
                variant="accent"
              />
            )}
            {wrapClickable({ kind: 'meetings', period: 'daily', clientIds: [client.id], title: 'Reuniões de Hoje' },
              <StatsCard
                title="Reuniões de Hoje"
                value={data.dailyMeetingsActual}
                subtitle={`Meta: ${data.dailyMeetingsTarget}`}
                icon={<Calendar className="h-5 w-5 text-success" />}
                variant="success"
                trendLabel="vs meta"
                trend={data.dailyMeetingsTarget ? {
                  value: Math.round(((data.dailyMeetingsActual / data.dailyMeetingsTarget) - 1) * 100)
                } : undefined}
              />
            )}
          </div>
        </div>

        {/* Priorities */}
        {hasCheckinEnabled && priorities.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <CheckCircle2 className="h-5 w-5 text-primary" />
                Prioridades do Dia
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {priorities.map((priority, idx) => (
                  <li key={priority.id} className="flex items-start gap-3">
                    <Badge variant={priority.completed ? 'default' : 'outline'} className="mt-0.5 h-5 w-5 flex items-center justify-center p-0 text-xs">
                      {idx + 1}
                    </Badge>
                    <span className={priority.completed ? 'text-muted-foreground line-through' : 'text-foreground'}>
                      {priority.text}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {/* Weekly Goals */}
        <div>
          <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
            <Clock className="h-5 w-5 text-accent" />
            Esta Semana
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {wrapClickable({ kind: 'deals', period: 'weekly', clientIds: [client.id], currency, title: 'Deals da Semana' },
              <StatsCard
                title="Receita Semanal"
                value={formatCurrency(data.weeklyRevenueActual, client.currency)}
                subtitle={`Esperado: ${formatCurrency(data.weeklyRevenueExpected, client.currency)} • Meta: ${formatCurrency(data.weeklyRevenueTarget, client.currency)}`}
                icon={<DollarSign className="h-5 w-5 text-primary" />}
                variant="primary"
                trend={data.weeklyRevenueExpected ? {
                  value: Math.round(((data.weeklyRevenueActual / data.weeklyRevenueExpected) - 1) * 100)
                } : undefined}
              />
            )}
            {wrapClickable({ kind: 'deals', period: 'weekly', clientIds: [client.id], currency, title: 'Pedidos da Semana' },
              <StatsCard
                title="Pedidos Semanais"
                value={data.weeklyOrdersActual}
                icon={<ShoppingCart className="h-5 w-5 text-accent" />}
                variant="accent"
              />
            )}
          </div>
        </div>

        {/* Monthly Stats */}
        <div>
          <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
            <TrendingUp className="h-5 w-5 text-success" />
            Progresso Mensal
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {wrapClickable({ kind: 'deals', period: 'monthly', clientIds: [client.id], currency, title: 'Deals do Mês' },
              <StatsCard
                title="Receita"
                value={formatCurrency(data.revenueActual, client.currency)}
                subtitle={`Esperado: ${formatCurrency(data.revenueExpected, client.currency)} • Meta: ${formatCurrency(data.revenueTarget, client.currency)}`}
                icon={<DollarSign className="h-5 w-5 text-primary" />}
                variant="primary"
                trend={data.revenueExpected ? {
                  value: Math.round(((data.revenueActual / data.revenueExpected) - 1) * 100),
                } : undefined}
              />
            )}
            {wrapClickable({ kind: 'deals', period: 'monthly', clientIds: [client.id], currency, title: 'Pedidos do Mês' },
              <StatsCard
                title="Pedidos"
                value={data.ordersActual}
                icon={<ShoppingCart className="h-5 w-5 text-accent" />}
                variant="accent"
              />
            )}
            {wrapClickable({ kind: 'deals', period: 'monthly', clientIds: [client.id], currency, title: 'Deals do Mês (Ticket Médio)' },
              <StatsCard
                title="Ticket Médio"
                value={formatCurrency(data.aovActual, client.currency)}
                subtitle={`Meta: ${formatCurrency(data.aovTarget, client.currency)}`}
                icon={<TrendingUp className="h-5 w-5 text-success" />}
                variant="success"
                trendLabel="vs meta"
                trend={data.aovTarget ? {
                  value: Math.round(((data.aovActual / data.aovTarget) - 1) * 100),
                } : undefined}
              />
            )}
          </div>
        </div>

        {/* Yearly Progress */}
        <YearlyProgressSection clientIds={[client.id]} currency={currency} />

        {/* Progress Section */}
        <Card>
          <CardHeader>
            <CardTitle>Metas Mensais</CardTitle>
            <CardDescription>Acompanhe seu progresso em direção às metas mensais</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <ProgressBar
              label="Receita"
              value={data.revenueActual}
              max={data.revenueTarget || 1}
              size="lg"
            />
          </CardContent>
        </Card>

        {/* Executive Summary */}
        {planning?.executive_summary && (
          <Card>
            <CardHeader>
              <CardTitle>Resumo Executivo</CardTitle>
              <CardDescription>Visão geral da estratégia mensal</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-muted-foreground leading-relaxed whitespace-pre-wrap text-sm">
                {planning.executive_summary.split('\n').map((line: string, index: number) => {
                  // Handle bold text marked with **text**
                  const formattedLine = line.replace(/\*\*(.+?)\*\*/g, '<strong class="text-foreground font-semibold">$1</strong>');
                  
                  if (formattedLine !== line) {
                    return (
                      <span key={index} dangerouslySetInnerHTML={{ __html: formattedLine + '\n' }} />
                    );
                  }
                  return <span key={index}>{line + '\n'}</span>;
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Manager Expectations */}
        {!isManager && (
          <ManagerExpectationsCard clientId={client.id} />
        )}
      </div>
    );
  };

  if (clientsData.length === 0 && !isLoading) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
          <h2 className="text-xl font-semibold mb-2">Sem Clientes</h2>
          <p className="text-muted-foreground max-w-md">
            {isManager || isOwner
              ? 'Crie um cliente para começar a acompanhar o dashboard.'
              : 'Você ainda não está atribuído a nenhum cliente. Entre em contato com seu gestor.'}
          </p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-8 animate-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">
              {getGreeting()}, {effectiveProfile?.full_name?.split(' ')[0] || 'there'}!!
            </h1>
            <p className="text-muted-foreground mt-1">
              {format(new Date(), 'MMMM yyyy', { locale: ptBR })} • {clientsData.length} cliente{clientsData.length !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-lg border bg-card px-3 py-1.5">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4" />
              <span className="capitalize">{format(new Date(), "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })}</span>
            </div>
            <div className="h-5 w-px bg-border" />
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => window.location.reload()}
              title="Recarregar página"
              aria-label="Recarregar página"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-6">
            {/* Skeleton for Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <Card key={i}>
                  <CardContent className="p-6">
                    <Skeleton className="h-4 w-24 mb-2" />
                    <Skeleton className="h-8 w-32 mb-2" />
                    <Skeleton className="h-3 w-20" />
                  </CardContent>
                </Card>
              ))}
            </div>
            {/* Skeleton for Sales Card */}
            <Card>
              <CardHeader>
                <Skeleton className="h-6 w-40" />
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              </CardContent>
            </Card>
            {/* Skeleton for Meetings Card */}
            <Card>
              <CardHeader>
                <Skeleton className="h-6 w-48" />
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <Tabs value={selectedClientTab} onValueChange={setSelectedClientTab} className="space-y-6">
            <TabsList className="flex-wrap h-auto gap-1">
              <TabsTrigger value="all" className="gap-2">
                <Building2 className="h-4 w-4" />
                Visão Geral
              </TabsTrigger>
              {clientsData.map((cd) => (
                <TabsTrigger key={cd.client.id} value={cd.client.id}>
                  {cd.client.name}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="all" className="space-y-6">
              {/* Aggregated Daily Goals */}
              <div>
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
                  <User className="h-5 w-5 text-primary" />
                  Metas do Dia (Todos os Clientes)
                </h2>
                {(() => {
                  const allClientIds = clientsData.filter(cd => cd.client.id !== INTERNAL_ACCOUNT_CLIENT_ID).map(cd => cd.client.id);
                  const wrapAll = (config: CardDialogConfig, node: React.ReactNode) => (
                    <div className="cursor-pointer h-full" onClick={() => setCardDialog(config)}>
                      {node}
                    </div>
                  );
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {wrapAll({ kind: 'deals', period: 'daily', clientIds: allClientIds, currency: 'EUR', title: 'Deals de Hoje (Todos os Clientes)' },
                        <StatsCard
                          title="Receita Diária Total"
                          value={formatCurrency(aggregatedData.dailyRevenueActual, 'EUR')}
                          subtitle={`Meta: ${formatCurrency(aggregatedData.dailyRevenueTarget, 'EUR')}`}
                          icon={<DollarSign className="h-5 w-5 text-primary" />}
                          variant="primary"
                          trendLabel="vs meta"
                          trend={aggregatedData.dailyRevenueTarget ? {
                            value: Math.round(((aggregatedData.dailyRevenueActual / aggregatedData.dailyRevenueTarget) - 1) * 100)
                          } : undefined}
                        />
                      )}
                      {wrapAll({ kind: 'deals', period: 'daily', clientIds: allClientIds, currency: 'EUR', title: 'Pedidos de Hoje (Todos os Clientes)' },
                        <StatsCard
                          title="Pedidos Diários Total"
                          value={aggregatedData.dailyOrdersActual}
                          icon={<ShoppingCart className="h-5 w-5 text-accent" />}
                          variant="accent"
                        />
                      )}
                      {wrapAll({ kind: 'meetings', period: 'daily', clientIds: allClientIds, title: 'Reuniões de Hoje (Todos os Clientes)' },
                        <StatsCard
                          title="Reuniões de Hoje Total"
                          value={aggregatedData.dailyMeetingsActual}
                          subtitle={`Meta: ${aggregatedData.dailyMeetingsTarget}`}
                          icon={<Calendar className="h-5 w-5 text-success" />}
                          variant="success"
                          trendLabel="vs meta"
                          trend={aggregatedData.dailyMeetingsTarget ? {
                            value: Math.round(((aggregatedData.dailyMeetingsActual / aggregatedData.dailyMeetingsTarget) - 1) * 100)
                          } : undefined}
                        />
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Today's Sales - All Clients */}
              <TodaySalesCard 
                sales={allTodaySales} 
                salesReps={salesReps}
                showClientColumn
                canAssignSales={canAssignSales}
                onAssignSalesRep={handleAssignSalesRep}
                onCommissionChange={handleCommissionChange}
                currency="EUR"
              />

              {/* Today's Meetings - All Clients */}
              <TodayMeetingsTableCard 
                meetings={allTodayMeetings}
                showClientColumn
                onStatusChange={handleMeetingStatusChange}
              />

              {/* All Priorities */}
              {hasCheckinEnabled && allPriorities.length > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <CheckCircle2 className="h-5 w-5 text-primary" />
                      Prioridades do Dia
                    </CardTitle>
                    <CardDescription>Suas prioridades de todos os clientes</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2">
                      {allPriorities.map((priority, idx) => (
                        <li key={`${priority.id}-${idx}`} className="flex items-start gap-3">
                          <Badge variant={priority.completed ? 'default' : 'outline'} className="mt-0.5 h-5 w-5 flex items-center justify-center p-0 text-xs">
                            {idx + 1}
                          </Badge>
                          <div className="flex-1">
                            <span className={priority.completed ? 'text-muted-foreground line-through' : 'text-foreground'}>
                              {priority.text}
                            </span>
                            <span className="text-xs text-muted-foreground ml-2">({priority.clientName})</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {/* Weekly Summary */}
              <div>
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
                  <Clock className="h-5 w-5 text-accent" />
                  Esta Semana (Total)
                </h2>
                {(() => {
                  const allClientIds = clientsData.filter(cd => cd.client.id !== INTERNAL_ACCOUNT_CLIENT_ID).map(cd => cd.client.id);
                  const wrapAll = (config: CardDialogConfig, node: React.ReactNode) => (
                    <div className="cursor-pointer h-full" onClick={() => setCardDialog(config)}>
                      {node}
                    </div>
                  );
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {wrapAll({ kind: 'deals', period: 'weekly', clientIds: allClientIds, currency: 'EUR', title: 'Deals da Semana (Todos os Clientes)' },
                        <StatsCard
                          title="Receita Semanal"
                          value={formatCurrency(aggregatedData.weeklyRevenueActual, 'EUR')}
                          subtitle={`Esperado: ${formatCurrency(aggregatedData.weeklyRevenueExpected, 'EUR')} • Meta: ${formatCurrency(aggregatedData.weeklyRevenueTarget, 'EUR')}`}
                          icon={<DollarSign className="h-5 w-5 text-primary" />}
                          variant="primary"
                          trend={aggregatedData.weeklyRevenueExpected ? {
                            value: Math.round(((aggregatedData.weeklyRevenueActual / aggregatedData.weeklyRevenueExpected) - 1) * 100)
                          } : undefined}
                        />
                      )}
                      {wrapAll({ kind: 'deals', period: 'weekly', clientIds: allClientIds, currency: 'EUR', title: 'Pedidos da Semana (Todos os Clientes)' },
                        <StatsCard
                          title="Pedidos Semanais"
                          value={aggregatedData.weeklyOrdersActual}
                          icon={<ShoppingCart className="h-5 w-5 text-accent" />}
                          variant="accent"
                        />
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Monthly Summary */}
              <div>
                <h2 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
                  <TrendingUp className="h-5 w-5 text-success" />
                  Progresso Mensal (Total)
                </h2>
                {(() => {
                  const allClientIds = clientsData.filter(cd => cd.client.id !== INTERNAL_ACCOUNT_CLIENT_ID).map(cd => cd.client.id);
                  const wrapAll = (config: CardDialogConfig, node: React.ReactNode) => (
                    <div className="cursor-pointer h-full" onClick={() => setCardDialog(config)}>
                      {node}
                    </div>
                  );
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {wrapAll({ kind: 'deals', period: 'monthly', clientIds: allClientIds, currency: 'EUR', title: 'Deals do Mês (Todos os Clientes)' },
                        <StatsCard
                          title="Receita Total"
                          value={formatCurrency(aggregatedData.revenueActual, 'EUR')}
                          subtitle={`Esperado: ${formatCurrency(aggregatedData.revenueExpected, 'EUR')} • Meta: ${formatCurrency(aggregatedData.revenueTarget, 'EUR')}`}
                          icon={<DollarSign className="h-5 w-5 text-primary" />}
                          variant="primary"
                          trend={aggregatedData.revenueExpected ? {
                            value: Math.round(((aggregatedData.revenueActual / aggregatedData.revenueExpected) - 1) * 100),
                          } : undefined}
                        />
                      )}
                      {wrapAll({ kind: 'deals', period: 'monthly', clientIds: allClientIds, currency: 'EUR', title: 'Pedidos do Mês (Todos os Clientes)' },
                        <StatsCard
                          title="Pedidos Total"
                          value={aggregatedData.ordersActual}
                          icon={<ShoppingCart className="h-5 w-5 text-accent" />}
                          variant="accent"
                        />
                      )}
                    </div>
                  );
                })()}
                <div className="mt-4">
                  <MonthlyAccountTargets
                    clientsData={clientsData}
                    formatCurrency={formatCurrency}
                  />
                  <RevenueBreakdownTable />
                </div>
              </div>

              {/* Yearly Progress - All Clients */}
              {(() => {
                const allClientIds = clientsData
                  .filter((cd) => cd.client.id !== INTERNAL_ACCOUNT_CLIENT_ID)
                  .map((cd) => cd.client.id);
                return (
                  <YearlyProgressSection
                    clientIds={allClientIds}
                    currency="EUR"
                    title="Progresso Anual (Total)"
                  />
                );
              })()}

              {/* Per Client Summary Cards */}
              <div className="space-y-4">
                <h2 className="text-lg font-semibold flex items-center gap-2 text-foreground">
                  <Building2 className="h-5 w-5 text-primary" />
                  Por Cliente
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {clientsData.filter(cd => cd.client.id !== INTERNAL_ACCOUNT_CLIENT_ID).map((cd) => (
                    <Card key={cd.client.id} className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => setSelectedClientTab(cd.client.id)}>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-primary" />
                          {cd.client.name}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {cd.data ? (
                          <>
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Receita Mensal</span>
                              <span className="font-medium">{formatCurrency(cd.data.revenueActual, cd.client.currency)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Receita Semanal</span>
                              <span className="font-medium">{formatCurrency(cd.data.weeklyRevenueActual, cd.client.currency)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Pedidos</span>
                              <span className="font-medium">{cd.data.ordersActual}</span>
                            </div>
                             <div className="flex justify-between text-sm">
                               <span className="text-muted-foreground">Reuniões na Semana</span>
                               <span className="font-medium">{cd.data.weeklyMeetingsActual}</span>
                             </div>
                             <div className="flex justify-between text-sm">
                               <span className="text-muted-foreground">Reuniões no Mês</span>
                               <span className="font-medium">{cd.data.monthlyMeetingsActual}</span>
                             </div>
                          </>
                        ) : (
                          <p className="text-sm text-muted-foreground">Sem dados</p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </TabsContent>

            {clientsData.map((cd) => (
              <TabsContent key={cd.client.id} value={cd.client.id}>
                {cd.client.id === INTERNAL_ACCOUNT_CLIENT_ID ? (
                  <AgencyDashboard clientsData={clientsData} />
                ) : (
                  renderClientDashboard(cd)
                )}
              </TabsContent>
            ))}
          </Tabs>
        )}

      </div>

      {/* Card Detail Dialog */}
      <Dialog open={!!cardDialog} onOpenChange={(open) => { if (!open) setCardDialog(null); }}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {cardDialog?.kind === 'meetings'
                ? <Calendar className="h-5 w-5 text-success" />
                : <DollarSign className="h-5 w-5 text-primary" />
              }
              {cardDialog?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {/* Deals view */}
            {cardDialog?.kind === 'deals' && (() => {
              const multiClient = cardDialog.clientIds.length > 1;
              const clientNameMap = Object.fromEntries(clientsData.map(cd => [cd.client.id, cd.client.name]));
              return dialogDealsLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : dialogDeals && dialogDeals.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      {multiClient && <TableHead>Cliente</TableHead>}
                      <TableHead>Empresa</TableHead>
                      <TableHead>Título</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dialogDeals.map((deal) => (
                      <TableRow key={deal.id}>
                        {multiClient && <TableCell className="text-muted-foreground text-xs">{clientNameMap[deal.client_id] || '—'}</TableCell>}
                        <TableCell className="font-medium">{deal.organization_name || '—'}</TableCell>
                        <TableCell>{deal.title || '—'}</TableCell>
                        <TableCell>{deal.won_date ? format(new Date(deal.won_date + 'T12:00:00'), 'dd/MM', { locale: ptBR }) : '—'}</TableCell>
                        <TableCell className="text-right text-success font-medium">
                          {formatCurrency(deal.amount || 0, cardDialog.currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-center text-muted-foreground py-6">Nenhum deal encontrado neste período.</p>
              );
            })()}
            {/* Meetings view */}
            {cardDialog?.kind === 'meetings' && (() => {
              const multiClient = cardDialog.clientIds.length > 1;
              const clientNameMap = Object.fromEntries(clientsData.map(cd => [cd.client.id, cd.client.name]));
              return dialogMeetingsLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : dialogMeetings && dialogMeetings.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      {multiClient && <TableHead>Cliente</TableHead>}
                      <TableHead>Contato</TableHead>
                      <TableHead>Empresa</TableHead>
                      <TableHead>Horário</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dialogMeetings.map((meeting) => {
                      const statusInfo = MEETING_STATUS_MAP[meeting.status] || { label: meeting.status, variant: 'outline' as const };
                      return (
                        <TableRow key={meeting.id}>
                          {multiClient && <TableCell className="text-muted-foreground text-xs">{clientNameMap[meeting.client_id] || '—'}</TableCell>}
                          <TableCell className="font-medium">{meeting.guest_name || '—'}</TableCell>
                          <TableCell>{meeting.guest_company || '—'}</TableCell>
                          <TableCell>{meeting.scheduled_at ? format(new Date(meeting.scheduled_at), 'HH:mm', { locale: ptBR }) : '—'}</TableCell>
                          <TableCell>
                            <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-center text-muted-foreground py-6">Nenhuma reunião encontrada neste período.</p>
              );
            })()}
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}
