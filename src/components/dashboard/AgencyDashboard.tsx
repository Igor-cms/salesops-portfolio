import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import StatsCard from '@/components/dashboard/StatsCard';
import { useExchangeRates } from '@/hooks/useExchangeRates';
import { ClientDashboardData, TodaySale } from '@/hooks/useDashboardData';
import { INTERNAL_ACCOUNT_CLIENT_ID } from '@/contexts/ClientContext';
import {
  getBusinessDaysInRange,
} from '@/hooks/useBusinessDays';
import {
  DollarSign,
  TrendingUp,
  ShoppingCart,
  Building2,
  Percent,
  Target,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Calendar,
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, subMonths, parseISO, addMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

const DEMO_COMMISSION_RATE = 0.05;

// Réplica completa: o espelho local tem TODOS os pipelines da conta.
// Restringe os deals ao pipeline configurado de cada cliente (quando houver).
async function filterDealsToClientPipelines<T extends { client_id: string; pipeline_id: string | null }>(
  deals: T[],
  clientIds: string[],
): Promise<T[]> {
  if (clientIds.length === 0) return [];

  const { data } = await supabase
    .from('clients')
    .select('id, pipedrive_pipeline_id')
    .in('id', clientIds);
  const pipelineByClient = new Map((data || []).map(c => [c.id, c.pipedrive_pipeline_id]));
  return deals.filter(d => {
    const pid = pipelineByClient.get(d.client_id);
    return !pid || d.pipeline_id === pid;
  });
}

interface AgencyDashboardProps {
  clientsData: ClientDashboardData[];
}

interface ClientCommissionData {
  clientId: string;
  clientName: string;
  currency: string;
  salesOriginal: number;
  salesBRL: number;
  ordersCount: number;
  commissionRate: number;
  commissionBRL: number;
  todaySales: TodaySale[];
}

// Generate month options for selector
function generateMonthOptions() {
  const options = [];
  const now = new Date();
  
  for (let i = 0; i < 12; i++) {
    const date = subMonths(now, i);
    options.push({
      value: format(date, 'yyyy-MM'),
      label: format(date, "MMMM 'de' yyyy", { locale: ptBR }),
    });
  }
  
  return options;
}

export default function AgencyDashboard({ clientsData }: AgencyDashboardProps) {
  const { convertToBRL, formatBRL, rates, isLoading: ratesLoading } = useExchangeRates();
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  
  const monthOptions = useMemo(() => generateMonthOptions(), []);
  const managedClients = useMemo(
    () => clientsData.filter(cd => cd.client.id !== INTERNAL_ACCOUNT_CLIENT_ID && cd.data),
    [clientsData],
  );
  const managedClientIds = useMemo(
    () => managedClients.map(cd => cd.client.id),
    [managedClients],
  );
  
  // Parse selected month
  const { monthStart, monthEnd, isCurrentMonth } = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month - 1, 1);
    return {
      monthStart: startOfMonth(date),
      monthEnd: endOfMonth(date),
      isCurrentMonth: format(new Date(), 'yyyy-MM') === selectedMonth,
    };
  }, [selectedMonth]);

  // Fetch historical data for selected month
  const { data: historicalDeals, isLoading: dealsLoading } = useQuery({
    queryKey: ['agency-deals', selectedMonth, ...managedClientIds],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pipedrive_deals')
        .select('id, title, amount, organization_name, person_name, won_date, client_id, pipeline_id')
        .in('client_id', managedClientIds)
        .eq('status', 'won')
        .gte('won_date', format(monthStart, 'yyyy-MM-dd'))
        .lte('won_date', format(monthEnd, 'yyyy-MM-dd'))
        .order('won_date', { ascending: false });

      if (error) throw error;
      return filterDealsToClientPipelines(data || [], managedClientIds);
    },
    enabled: !isCurrentMonth && managedClientIds.length > 0,
  });

  // Fetch all deals from last 6 months for the evolution chart
  const { data: chartHistoricalDeals } = useQuery({
    queryKey: ['agency-chart-deals', ...managedClientIds],
    queryFn: async () => {
      const sixMonthsAgo = subMonths(startOfMonth(new Date()), 5);
      
      const { data, error } = await supabase
        .from('pipedrive_deals')
        .select('amount, won_date, client_id, pipeline_id')
        .in('client_id', managedClientIds)
        .eq('status', 'won')
        .gte('won_date', format(sixMonthsAgo, 'yyyy-MM-dd'))
        .order('won_date', { ascending: false });

      if (error) throw error;
      return filterDealsToClientPipelines(data || [], managedClientIds);
    },
    enabled: managedClientIds.length > 0,
  });

  // Get client info map
  const clientInfoMap = useMemo(() => {
    const map: Record<string, { name: string; currency: string }> = {};
    clientsData.forEach(cd => {
      map[cd.client.id] = {
        name: cd.client.name,
        currency: cd.client.currency || 'BRL',
      };
    });
    return map;
  }, [clientsData]);

  // Calculate commission data per client
  const clientCommissions = useMemo((): ClientCommissionData[] => {
    // Use current data for current month, historical for past months
    if (isCurrentMonth) {
      return managedClients.map(cd => {
        const { client, data, todaySales } = cd;
        const currency = client.currency || 'BRL';
        const salesOriginal = data?.revenueActual || 0;
        const salesBRL = convertToBRL(salesOriginal, currency);
        const ordersCount = data?.ordersActual || 0;
        const commissionRate = DEMO_COMMISSION_RATE;
        const commissionBRL = salesBRL * commissionRate;

        return {
          clientId: client.id,
          clientName: client.name,
          currency,
          salesOriginal,
          salesBRL,
          ordersCount,
          commissionRate,
          commissionBRL,
          todaySales,
        };
      });
    }

    // Historical data
    const clientData: Record<string, ClientCommissionData> = {};
    
    // Initialize with zero values
    managedClientIds.forEach(clientId => {
      const info = clientInfoMap[clientId];
      if (info) {
        clientData[clientId] = {
          clientId,
          clientName: info.name,
          currency: info.currency,
          salesOriginal: 0,
          salesBRL: 0,
          ordersCount: 0,
          commissionRate: DEMO_COMMISSION_RATE,
          commissionBRL: 0,
          todaySales: [],
        };
      }
    });

    // Aggregate historical deals
    historicalDeals?.forEach(deal => {
      const clientId = deal.client_id;
      if (clientData[clientId]) {
        const amount = Number(deal.amount) || 0;
        clientData[clientId].salesOriginal += amount;
        clientData[clientId].ordersCount += 1;
        
        // Also store as todaySales for the table
        clientData[clientId].todaySales.push({
          id: deal.id,
          title: deal.title,
          amount,
          organization_name: deal.organization_name,
          person_name: deal.person_name,
          won_date: deal.won_date,
          client_id: deal.client_id,
          assigned_sales_rep_id: null,
          owner_email: null,
          pipeline_id: deal.pipeline_id,
          commission_amount: null,
          client_name: clientData[clientId].clientName,
          pipeline_name: null,
        });
      }
    });

    // Calculate BRL values
    Object.values(clientData).forEach(cd => {
      cd.salesBRL = convertToBRL(cd.salesOriginal, cd.currency);
      cd.commissionBRL = cd.salesBRL * cd.commissionRate;
    });

    return Object.values(clientData);
  }, [isCurrentMonth, managedClients, managedClientIds, convertToBRL, historicalDeals, clientInfoMap]);

  // Aggregate totals
  const totals = useMemo(() => {
    const totalCommission = clientCommissions.reduce((sum, c) => sum + c.commissionBRL, 0);
    const totalRevenue = clientCommissions.reduce((sum, c) => sum + c.salesBRL, 0);
    const totalOrders = clientCommissions.reduce((sum, c) => sum + c.ordersCount, 0);
    const avgTicket = totalOrders > 0 ? totalRevenue / totalOrders : 0;

    return { totalCommission, totalRevenue, totalOrders, avgTicket };
  }, [clientCommissions]);

  // Calculate projected commission based on business days
  const projection = useMemo(() => {
    const now = new Date();
    const monthStart = startOfMonth(now);
    const monthEnd = endOfMonth(now);
    const businessDaysPassed = getBusinessDaysInRange(monthStart, now);
    const businessDaysTotal = getBusinessDaysInRange(monthStart, monthEnd);

    if (businessDaysPassed === 0) return totals.totalCommission;
    
    return (totals.totalCommission / businessDaysPassed) * businessDaysTotal;
  }, [totals.totalCommission]);

  // All recent sales from managed clients
  const allRecentSales = useMemo(() => {
    const sales: Array<TodaySale & { commissionBRL: number }> = [];
    
    clientCommissions.forEach(cc => {
      cc.todaySales.forEach(sale => {
        const currency = cc.currency;
        const amountBRL = convertToBRL(sale.amount, currency);
        const commissionBRL = amountBRL * cc.commissionRate;
        
        sales.push({
          ...sale,
          commissionBRL,
        });
      });
    });

    return sales.sort((a, b) => 
      new Date(b.won_date).getTime() - new Date(a.won_date).getTime()
    ).slice(0, 10);
  }, [clientCommissions, convertToBRL]);

  // Format currency with symbol
  const formatCurrencyOriginal = (value: number, currency: string) => {
    const symbols: Record<string, string> = { 'BRL': 'R$', 'USD': '$', 'EUR': '€' };
    const formatted = new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
    return `${symbols[currency] || currency} ${formatted}`;
  };

  // Ranking by commission
  const rankedClients = useMemo(() => 
    [...clientCommissions].sort((a, b) => b.commissionBRL - a.commissionBRL),
    [clientCommissions]
  );

  // Calculate historical data for evolution chart from real deals
  const monthlyEvolutionData = useMemo(() => {
    const now = new Date();
    const months = [];
    
    for (let i = 5; i >= 0; i--) {
      const monthDate = subMonths(now, i);
      const monthName = format(monthDate, 'MMM', { locale: ptBR });
      const chartMonthStart = startOfMonth(monthDate);
      const chartMonthEnd = endOfMonth(monthDate);
      
      const entry: Record<string, string | number> = { month: monthName };
      
      // For each managed client, calculate commission for this month
      managedClientIds.forEach(clientId => {
        const clientInfo = clientInfoMap[clientId];
        if (!clientInfo) return;
        
        // Filter deals for this month and client
        const clientDeals = (chartHistoricalDeals || []).filter(deal => {
          if (!deal.won_date) return false;
          const wonDate = parseISO(deal.won_date);
          return deal.client_id === clientId &&
                 wonDate >= chartMonthStart &&
                 wonDate <= chartMonthEnd;
        });
        
        // Sum amounts and convert to BRL
        const totalOriginal = clientDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
        const totalBRL = convertToBRL(totalOriginal, clientInfo.currency);
        const commissionRate = DEMO_COMMISSION_RATE;
        const commission = totalBRL * commissionRate;
        
        entry[clientInfo.name] = commission;
      });
      
      months.push(entry);
    }
    
    return months;
  }, [chartHistoricalDeals, clientInfoMap, convertToBRL, managedClientIds]);

  // Distinct colors for client series.
  const chartColors = ['hsl(var(--primary))', 'hsl(173 58% 45%)', 'hsl(270 60% 55%)'];

  // Navigation handlers
  const goToPreviousMonth = () => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const newDate = subMonths(new Date(year, month - 1, 1), 1);
    setSelectedMonth(format(newDate, 'yyyy-MM'));
  };

  const goToNextMonth = () => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const currentDate = new Date(year, month - 1, 1);
    const nextDate = addMonths(currentDate, 1);
    
    // Don't allow going past current month
    if (nextDate <= new Date()) {
      setSelectedMonth(format(nextDate, 'yyyy-MM'));
    }
  };

  const canGoNext = !isCurrentMonth;

  const isLoading = dealsLoading || ratesLoading;

  return (
    <div className="space-y-6">
      {/* Month Selector */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold flex items-center gap-2 text-foreground">
          <Building2 className="h-5 w-5 text-primary" />
          Dashboard da Agência
        </h3>
        
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={goToPreviousMonth}
            className="h-9 w-9"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="w-[200px]">
              <Calendar className="h-4 w-4 mr-2 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map(option => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          <Button
            variant="outline"
            size="icon"
            onClick={goToNextMonth}
            disabled={!canGoNext}
            className="h-9 w-9"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div>
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
          <DollarSign className="h-5 w-5 text-primary" />
          Resumo de Comissões
          {!isCurrentMonth && (
            <Badge variant="secondary" className="ml-2">
              {format(monthStart, "MMMM 'de' yyyy", { locale: ptBR })}
            </Badge>
          )}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatsCard
            title="Comissão Total do Mês"
            value={isLoading ? '...' : formatBRL(totals.totalCommission)}
            subtitle={isCurrentMonth ? `Projeção: ${formatBRL(projection)}` : 'Mês fechado'}
            subtitleTooltip={isCurrentMonth ? 'Projeção calculada com base nos dias úteis: (Comissão atual ÷ Dias úteis passados) × Total de dias úteis no mês' : undefined}
            icon={<DollarSign className="h-5 w-5 text-primary" />}
            variant="primary"
          />
          <StatsCard
            title="Receita dos Clientes"
            value={isLoading ? '...' : formatBRL(totals.totalRevenue)}
            subtitle="Convertido para BRL"
            icon={<TrendingUp className="h-5 w-5 text-success" />}
            variant="success"
          />
          <StatsCard
            title="Total de Vendas"
            value={isLoading ? '...' : totals.totalOrders}
            subtitle="Pedidos no mês"
            icon={<ShoppingCart className="h-5 w-5 text-accent" />}
            variant="accent"
          />
          <StatsCard
            title="Ticket Médio"
            value={isLoading ? '...' : formatBRL(totals.avgTicket)}
            subtitle="Valor médio por pedido"
            icon={<Target className="h-5 w-5 text-warning" />}
            variant="default"
          />
        </div>
      </div>

      {/* Per Client Cards */}
      <div>
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2 text-foreground">
          <Percent className="h-5 w-5 text-accent" />
          Comissão por Cliente
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {rankedClients.map((cc, index) => (
            <Card key={cc.clientId} className="relative">
              {index === 0 && (
                <Badge className="absolute -top-2 -right-2 bg-amber-500 text-amber-950">
                  🏆 Top
                </Badge>
              )}
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    {cc.clientName}
                  </span>
                  <Badge variant="outline">{(cc.commissionRate * 100).toFixed(0)}%</Badge>
                </CardTitle>
                <CardDescription>
                  Moeda: {cc.currency}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Vendas ({cc.currency})</span>
                  <span className="font-medium">{formatCurrencyOriginal(cc.salesOriginal, cc.currency)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Vendas (BRL)</span>
                  <span className="font-medium text-muted-foreground">{formatBRL(cc.salesBRL)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Pedidos</span>
                  <span className="font-medium">{cc.ordersCount}</span>
                </div>
                <div className="border-t pt-3 flex justify-between">
                  <span className="text-foreground font-medium">Comissão</span>
                  <span className="font-bold text-primary">{formatBRL(cc.commissionBRL)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Recent Sales Table */}
      {allRecentSales.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-primary" />
              {isCurrentMonth ? 'Vendas de Hoje' : 'Vendas do Mês'}
            </CardTitle>
            <CardDescription>
              {isCurrentMonth 
                ? 'Vendas dos clientes gerenciados e comissão calculada'
                : `Vendas de ${format(monthStart, "MMMM 'de' yyyy", { locale: ptBR })}`
              }
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="text-right">Comissão</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {allRecentSales.map((sale) => (
                  <TableRow key={sale.id}>
                    <TableCell className="text-foreground">
                      {format(parseISO(sale.won_date), 'dd/MM')}
                    </TableCell>
                    <TableCell className="text-foreground font-medium">
                      {sale.client_name}
                    </TableCell>
                    <TableCell className="text-foreground">
                      {sale.organization_name || sale.person_name || '-'}
                    </TableCell>
                    <TableCell className="text-right text-foreground">
                      {formatBRL(convertToBRL(sale.amount, 
                        clientCommissions.find(c => c.clientId === sale.client_id)?.currency || 'BRL'
                      ))}
                    </TableCell>
                    <TableCell className="text-right font-medium text-primary">
                      {formatBRL(sale.commissionBRL)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Monthly Evolution Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            Evolução Mensal de Comissões
          </CardTitle>
          <CardDescription>
            Comissões por cliente nos últimos 6 meses
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyEvolutionData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis 
                  dataKey="month" 
                  className="text-muted-foreground"
                  tick={{ fill: 'hsl(var(--muted-foreground))' }}
                />
                <YAxis 
                  className="text-muted-foreground"
                  tick={{ fill: 'hsl(var(--muted-foreground))' }}
                  tickFormatter={(value) => `R$ ${(value / 1000).toFixed(0)}k`}
                />
                <Tooltip 
                  formatter={(value: number) => formatBRL(value)}
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '8px',
                  }}
                  labelStyle={{ color: 'hsl(var(--foreground))' }}
                />
                <Legend />
                {rankedClients.map((cc, index) => (
                  <Bar 
                    key={cc.clientId}
                    dataKey={cc.clientName}
                    stackId="a"
                    fill={chartColors[index % chartColors.length]}
                    radius={index === rankedClients.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-muted-foreground mt-2 text-center">
            * Dados históricos serão exibidos conforme vendas são registradas
          </p>
        </CardContent>
      </Card>

      {/* Commission Rate Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Percent className="h-5 w-5 text-primary" />
            Taxas de Comissão
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
            <span className="font-medium text-foreground">Taxa demonstrativa</span>
            <Badge variant="secondary" className="text-lg">
              {(DEMO_COMMISSION_RATE * 100).toFixed(0)}%
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
