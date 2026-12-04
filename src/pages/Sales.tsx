// @ts-nocheck
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { DateRange } from 'react-day-picker';
import { TrendingUp } from 'lucide-react';
import { toast } from 'sonner';

import AppLayout from '@/components/layout/AppLayout';
import SalesStats from '@/components/sales/SalesStats';
import SalesFilters, { PeriodFilter } from '@/components/sales/SalesFilters';
import SalesTable, { SaleRow } from '@/components/sales/SalesTable';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { computeDealCommissionOriginal } from '@/lib/dealCommission';
import { useExchangeRates } from '@/hooks/useExchangeRates';

export default function Sales() {
  const { user, isManager } = useAuth();
  const queryClient = useQueryClient();
  const { convertToBRL } = useExchangeRates();

  // Filter states
  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [userId, setUserId] = useState('mine');
  const [clientId, setClientId] = useState('all');
  const [pipelineId, setPipelineId] = useState('all');
  const [search, setSearch] = useState('');

  // Pagination states
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Calculate date range based on period
  const calculatedDateRange = useMemo(() => {
    const now = new Date();
    switch (period) {
      case 'today':
        return { from: startOfDay(now), to: endOfDay(now) };
      case 'week':
        return { from: startOfWeek(now, { weekStartsOn: 1 }), to: endOfWeek(now, { weekStartsOn: 1 }) };
      case 'month':
        return { from: startOfMonth(now), to: endOfMonth(now) };
      case 'custom':
        return dateRange?.from && dateRange?.to
          ? { from: startOfDay(dateRange.from), to: endOfDay(dateRange.to) }
          : null;
      case 'all':
      default:
        return null;
    }
  }, [period, dateRange]);

  // Fetch profiles for user filter
  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles-for-filter'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('is_approved', true as any)
        .order('full_name');
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch clients for filter
  const { data: clients = [] } = useQuery({
    queryKey: ['clients-for-filter'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clients')
        .select('id, name, currency')
        .eq('is_active', true as any)
        .order('name');
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch pipelines for filter
  const { data: pipelines = [] } = useQuery({
    queryKey: ['pipelines-for-filter'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pipedrive_pipelines')
        .select('id, name, pipedrive_id')
        .eq('active_flag', true)
        .order('name');
      if (error) throw error;
      return data || [];
    },
  });

  // Force 'mine' for non-managers to ensure security
  const effectiveUserId = isManager ? userId : 'mine';

  // Get user email for filtering
  const userEmail = useMemo(() => {
    if (!user?.id || !profiles.length) return null;
    const profile = profiles.find(p => p.id === user.id);
    return profile?.email || null;
  }, [user?.id, profiles]);

  // Fetch stats - separate query for accurate counts
  const { data: statsData } = useQuery({
    queryKey: ['sales-stats', calculatedDateRange, effectiveUserId, clientId, pipelineId, user?.id, userEmail],
    queryFn: async () => {
      let query = supabase
        .from('pipedrive_deals')
        .select('id, amount, currency, assigned_sales_rep_id')
        .eq('status', 'won');

      if (calculatedDateRange) {
        query = query
          .gte('won_date', calculatedDateRange.from.toISOString().split('T')[0])
          .lte('won_date', calculatedDateRange.to.toISOString().split('T')[0]);
      }

      if (effectiveUserId === 'mine' && user?.id) {
        if (userEmail) {
          query = query.or(`assigned_sales_rep_id.eq.${user.id},owner_email.eq.${userEmail}`);
        } else {
          query = query.eq('assigned_sales_rep_id', user.id);
        }
      } else if (effectiveUserId !== 'all' && effectiveUserId !== 'mine') {
        const selectedProfile = profiles.find(p => p.id === effectiveUserId);
        if (selectedProfile?.email) {
          query = query.or(`assigned_sales_rep_id.eq.${effectiveUserId},owner_email.eq.${selectedProfile.email}`);
        } else {
          query = query.eq('assigned_sales_rep_id', effectiveUserId);
        }
      }

      if (clientId !== 'all') {
        query = query.eq('client_id', clientId);
      }

      if (pipelineId !== 'all') {
        query = query.eq('pipeline_id', pipelineId);
      }

      const { data, error } = await query;
      if (error) throw error;

      return { deals: data || [] };
    },
    enabled: !!user?.id && profiles.length > 0,
  });

  // Fetch sales with filters
  const { data: salesData, isLoading } = useQuery({
    queryKey: ['sales', calculatedDateRange, effectiveUserId, clientId, pipelineId, search, page, pageSize, user?.id, userEmail],
    queryFn: async () => {
      let query = supabase
        .from('pipedrive_deals')
        .select('*', { count: 'exact' })
        .eq('status', 'won');

      // Date filter
      if (calculatedDateRange) {
        query = query
          .gte('won_date', calculatedDateRange.from.toISOString().split('T')[0])
          .lte('won_date', calculatedDateRange.to.toISOString().split('T')[0]);
      }

      // User filter
      if (effectiveUserId === 'mine' && user?.id) {
        if (userEmail) {
          query = query.or(`assigned_sales_rep_id.eq.${user.id},owner_email.eq.${userEmail}`);
        } else {
          query = query.eq('assigned_sales_rep_id', user.id);
        }
      } else if (effectiveUserId !== 'all' && effectiveUserId !== 'mine') {
        const selectedProfile = profiles.find(p => p.id === effectiveUserId);
        if (selectedProfile?.email) {
          query = query.or(`assigned_sales_rep_id.eq.${effectiveUserId},owner_email.eq.${selectedProfile.email}`);
        } else {
          query = query.eq('assigned_sales_rep_id', effectiveUserId);
        }
      }

      // Client filter
      if (clientId !== 'all') {
        query = query.eq('client_id', clientId);
      }

      // Pipeline filter
      if (pipelineId !== 'all') {
        query = query.eq('pipeline_id', pipelineId);
      }

      // Search filter
      if (search.trim()) {
        query = query.or(`organization_name.ilike.%${search}%,title.ilike.%${search}%`);
      }

      // Pagination
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      query = query
        .order('won_date', { ascending: false })
        .range(from, to);

      const { data, error, count } = await query;
      if (error) throw error;

      // Resolve names
      const profilesMap = new Map(profiles.map((p) => [p.id, p.full_name || p.email]));
      const clientsMap = new Map(clients.map((c) => [c.id, { name: c.name, currency: c.currency }]));
      const pipelinesMap = new Map(pipelines.map((p) => [p.pipedrive_id, p.name]));

      const enrichedSales: SaleRow[] = (data || []).map((sale) => {
        const clientData = sale.client_id ? clientsMap.get(sale.client_id) : null;
        return {
          ...sale,
          client_name: clientData?.name,
          client_currency: clientData?.currency || 'BRL',
          pipeline_name: sale.pipeline_id ? pipelinesMap.get(sale.pipeline_id) : undefined,
          assigned_sales_rep_name: sale.assigned_sales_rep_id ? profilesMap.get(sale.assigned_sales_rep_id) : undefined,
        };
      });

      return { sales: enrichedSales, totalCount: count || 0 };
    },
    enabled: !!user?.id && profiles.length > 0 && clients.length > 0,
  });

  // Aggregate stats. When the client filter is "all", revenue can mix currencies,
  // so we convert each deal to BRL before summing. With a single client selected,
  // every deal shares one currency and we sum the raw amount.
  const stats = useMemo(() => {
    const deals = statsData?.deals ?? [];
    const total = deals.length;
    const withRep = deals.filter((d: any) => d.assigned_sales_rep_id).length;

    const totalRevenue = clientId === 'all'
      ? deals.reduce(
          (sum: number, d: any) => sum + convertToBRL(d.amount || 0, d.currency || 'BRL'),
          0
        )
      : deals.reduce((sum: number, d: any) => sum + (d.amount || 0), 0);

    const averageTicket = total > 0 ? totalRevenue / total : 0;
    return { total, totalRevenue, averageTicket, withRep };
  }, [statsData, clientId, convertToBRL]);

  // Currency formatter for the stats cards. With a single client selected we use
  // its own currency; with "all clients" the totals are aggregated in BRL.
  const formatCurrency = useCallback((value: number) => {
    const selectedClientData = clientId !== 'all' ? clients.find(c => c.id === clientId) : null;
    const currency = selectedClientData?.currency || 'BRL';

    const locale = currency === 'BRL' ? 'pt-BR' : 'en-US';
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    }).format(value);
  }, [clientId, clients]);

  // Update assigned sales rep mutation
  const assignRepMutation = useMutation({
    mutationFn: async ({ saleId, repId }: { saleId: string; repId: string | null }) => {
      const { error } = await supabase
        .from('pipedrive_deals')
        .update({
          assigned_sales_rep_id: repId,
          sale_assigned_at: repId ? new Date().toISOString() : null,
          sale_assigned_by: repId ? user?.id : null,
        })
        .eq('id', saleId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['sales-stats'] });
      toast.success('Vendedor atribuído com sucesso');
    },
    onError: () => {
      toast.error('Erro ao atribuir vendedor');
    },
  });

  // Update commission mutation
  const updateCommissionMutation = useMutation({
    mutationFn: async ({ saleId, commission }: { saleId: string; commission: number | null }) => {
      const { error } = await supabase
        .from('pipedrive_deals')
        .update({ commission_amount: commission })
        .eq('id', saleId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      toast.success('Comissão atualizada com sucesso');
    },
    onError: () => {
      toast.error('Erro ao atualizar comissão');
    },
  });

  const handleAssignRep = useCallback(
    (saleId: string, repId: string | null) => {
      assignRepMutation.mutate({ saleId, repId });
    },
    [assignRepMutation]
  );

  const handleUpdateCommission = useCallback(
    (saleId: string, commission: number | null) => {
      updateCommissionMutation.mutate({ saleId, commission });
    },
    [updateCommissionMutation]
  );

  // Export to CSV
  const handleExport = useCallback(() => {
    if (!salesData?.sales.length) {
      toast.error('Nenhuma venda para exportar');
      return;
    }

    const headers = ['Empresa', 'Título', 'Funil', 'Data', 'Valor', 'Cliente', 'Vendedor', 'Comissão', 'Owner'];
    const rows = salesData.sales.map((s) => [
      s.organization_name || '',
      s.title || '',
      s.pipeline_name || '',
      s.won_date ? new Date(s.won_date + 'T12:00:00').toLocaleDateString('pt-BR') : '',
      s.amount?.toString() || '',
      s.client_name || '',
      s.assigned_sales_rep_name || '',
      computeDealCommissionOriginal(s.commission_amount, s.amount).toString(),
      s.owner_email || '',
    ]);

    const csvContent = [headers, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `vendas_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    toast.success('CSV exportado com sucesso');
  }, [salesData]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [period, dateRange, userId, clientId, pipelineId, search]);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-primary" />
            Vendas
          </h1>
          <p className="text-muted-foreground">
            Visualize e gerencie todas as vendas da equipe
          </p>
        </div>

        {/* Stats */}
        <SalesStats
          total={stats.total}
          totalRevenue={stats.totalRevenue}
          averageTicket={stats.averageTicket}
          withRep={stats.withRep}
          formatCurrency={formatCurrency}
        />

        {/* Filters */}
        <SalesFilters
          period={period}
          onPeriodChange={setPeriod}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          userId={userId}
          onUserChange={setUserId}
          clientId={clientId}
          onClientChange={setClientId}
          pipelineId={pipelineId}
          onPipelineChange={setPipelineId}
          search={search}
          onSearchChange={setSearch}
          onExport={handleExport}
          profiles={profiles}
          clients={clients}
          pipelines={pipelines}
          currentUserId={user?.id || ''}
          isManager={isManager}
        />

        {/* Table */}
        <SalesTable
          sales={salesData?.sales || []}
          loading={isLoading}
          page={page}
          pageSize={pageSize}
          totalCount={salesData?.totalCount || 0}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          onAssignRep={handleAssignRep}
          onUpdateCommission={handleUpdateCommission}
          canEdit={isManager}
          profiles={profiles}
        />
      </div>
    </AppLayout>
  );
}
