import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { ArrowUpCircle, ArrowDownCircle, Wallet, TrendingUp, TrendingDown } from 'lucide-react';
import { FinancialData, MonthlyTrendData } from './ReportsTab';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, ComposedChart, Bar, Line } from 'recharts';

interface DFCReportProps {
  data: FinancialData;
  month: string;
  year: string;
  trendData: MonthlyTrendData[];
}

const MONTH_NAMES: Record<string, string> = {
  '01': 'Janeiro',
  '02': 'Fevereiro',
  '03': 'Março',
  '04': 'Abril',
  '05': 'Maio',
  '06': 'Junho',
  '07': 'Julho',
  '08': 'Agosto',
  '09': 'Setembro',
  '10': 'Outubro',
  '11': 'Novembro',
  '12': 'Dezembro',
};

const chartConfig = {
  cashInflow: {
    label: 'Entradas',
    color: 'hsl(var(--primary))',
  },
  cashOutflow: {
    label: 'Saídas',
    color: 'hsl(var(--destructive))',
  },
  netCashFlow: {
    label: 'Fluxo Líquido',
    color: 'hsl(var(--chart-3))',
  },
};

export function DFCReport({ data, month, year, trendData }: DFCReportProps) {
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  const formatCompactCurrency = (value: number) => {
    if (value >= 1000000) {
      return `R$ ${(value / 1000000).toFixed(1)}M`;
    }
    if (value >= 1000) {
      return `R$ ${(value / 1000).toFixed(0)}K`;
    }
    return `R$ ${value.toFixed(0)}`;
  };

  // Calculate cash flow
  const totalPersonnelCosts = 
    data.personnelCosts.salaries + 
    data.personnelCosts.benefits + 
    data.personnelCosts.otherFixed + 
    data.personnelCosts.commissions;

  const totalInflows = data.receivedIncome;
  const totalOutflows = data.paidExpenses + data.paidTaxes + totalPersonnelCosts;
  const netCashFlow = totalInflows - totalOutflows;

  // Pending items
  const totalPendingInflows = data.pendingIncome;
  const totalPendingOutflows = data.pendingExpenses;

  // Progress calculations
  const incomeProgress = data.totalRevenue > 0 
    ? (data.receivedIncome / data.totalRevenue) * 100 
    : 0;
  
  const expenseProgress = (data.otherExpenses + data.taxes) > 0 
    ? ((data.paidExpenses + data.paidTaxes) / (data.otherExpenses + data.taxes)) * 100 
    : 0;

  // Calculate cumulative cash flow for area chart
  const cumulativeData = trendData.reduce((acc: (MonthlyTrendData & { cumulative: number })[], item, index) => {
    const prev = index > 0 ? acc[index - 1].cumulative : 0;
    acc.push({ ...item, cumulative: prev + item.netCashFlow });
    return acc;
  }, []);

  const FlowLine = ({ 
    label, 
    value, 
    isHeader = false, 
    isTotal = false,
    isInflow = false,
    isOutflow = false,
    indent = 0,
  }: { 
    label: string; 
    value: number; 
    isHeader?: boolean;
    isTotal?: boolean;
    isInflow?: boolean;
    isOutflow?: boolean;
    indent?: number;
  }) => (
    <div 
      className={`flex justify-between items-center py-2 ${isHeader ? 'font-semibold' : ''} ${isTotal ? 'font-bold border-t border-border pt-3' : ''}`}
      style={{ paddingLeft: indent * 16 }}
    >
      <div className="flex items-center gap-2">
        {isInflow && !isHeader && <ArrowUpCircle className="h-4 w-4 text-primary" />}
        {isOutflow && !isHeader && <ArrowDownCircle className="h-4 w-4 text-destructive" />}
        <span className={isHeader ? 'text-foreground' : 'text-muted-foreground'}>
          {label}
        </span>
      </div>
      <span className={`font-mono ${isInflow ? 'text-primary' : ''} ${isOutflow ? 'text-destructive' : ''}`}>
        {isOutflow && value > 0 ? `(${formatCurrency(value)})` : formatCurrency(value)}
      </span>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <h2 className="text-xl font-bold">Demonstração do Fluxo de Caixa</h2>
        <p className="text-muted-foreground">
          {MONTH_NAMES[month]} de {year}
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <ArrowUpCircle className="h-4 w-4 text-primary" />
              Entradas Realizadas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{formatCurrency(totalInflows)}</div>
            <Progress value={incomeProgress} className="mt-2 h-2" />
            <p className="text-xs text-muted-foreground mt-1">
              {incomeProgress.toFixed(0)}% do previsto
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <ArrowDownCircle className="h-4 w-4 text-destructive" />
              Saídas Realizadas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{formatCurrency(totalOutflows)}</div>
            <Progress value={expenseProgress} className="mt-2 h-2" />
            <p className="text-xs text-muted-foreground mt-1">
              {expenseProgress.toFixed(0)}% do previsto
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <Wallet className="h-4 w-4" />
              Fluxo Líquido
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${netCashFlow >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {formatCurrency(netCashFlow)}
            </div>
            <div className="flex items-center gap-1 mt-1">
              {netCashFlow >= 0 ? (
                <TrendingUp className="h-4 w-4 text-primary" />
              ) : (
                <TrendingDown className="h-4 w-4 text-destructive" />
              )}
              <span className="text-xs text-muted-foreground">
                {netCashFlow >= 0 ? 'Positivo' : 'Negativo'}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Pendências</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">A receber:</span>
                <span className="text-primary font-medium">{formatCurrency(totalPendingInflows)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">A pagar:</span>
                <span className="text-destructive font-medium">{formatCurrency(totalPendingOutflows)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Evolution Chart */}
      {trendData.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fluxo de Caixa - Últimos 6 Meses</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="h-[300px] w-full">
              <ComposedChart data={trendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis 
                  dataKey="monthLabel" 
                  tick={{ fontSize: 12 }} 
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis 
                  tickFormatter={formatCompactCurrency} 
                  tick={{ fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  width={70}
                />
                <ChartTooltip 
                  content={
                    <ChartTooltipContent 
                      formatter={(value, name) => (
                        <span className="font-mono">
                          {formatCurrency(Number(value))}
                        </span>
                      )}
                    />
                  } 
                />
                <Bar 
                  dataKey="cashInflow" 
                  fill="hsl(var(--primary))" 
                  radius={[4, 4, 0, 0]}
                  name="Entradas"
                />
                <Bar 
                  dataKey="cashOutflow" 
                  fill="hsl(var(--destructive))" 
                  radius={[4, 4, 0, 0]}
                  name="Saídas"
                />
                <Line 
                  type="monotone" 
                  dataKey="netCashFlow" 
                  stroke="hsl(var(--chart-3))" 
                  strokeWidth={2}
                  dot={{ fill: 'hsl(var(--chart-3))', strokeWidth: 2 }}
                  name="Fluxo Líquido"
                />
              </ComposedChart>
            </ChartContainer>
            <div className="flex justify-center gap-6 mt-4 text-sm">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded bg-primary" />
                <span className="text-muted-foreground">Entradas</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded bg-destructive" />
                <span className="text-muted-foreground">Saídas</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: 'hsl(var(--chart-3))' }} />
                <span className="text-muted-foreground">Fluxo Líquido</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Cumulative Chart */}
      {cumulativeData.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Saldo Acumulado - Últimos 6 Meses</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="h-[200px] w-full">
              <AreaChart data={cumulativeData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis 
                  dataKey="monthLabel" 
                  tick={{ fontSize: 12 }} 
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis 
                  tickFormatter={formatCompactCurrency} 
                  tick={{ fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  width={70}
                />
                <ChartTooltip 
                  content={
                    <ChartTooltipContent 
                      formatter={(value, name) => (
                        <span className="font-mono">
                          {formatCurrency(Number(value))}
                        </span>
                      )}
                    />
                  } 
                />
                <Area 
                  type="monotone" 
                  dataKey="cumulative" 
                  stroke="hsl(var(--chart-3))" 
                  fill="hsl(var(--chart-3) / 0.2)"
                  strokeWidth={2}
                  name="Saldo Acumulado"
                />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}

      {/* DFC Report */}
      <Card>
        <CardContent className="pt-6">
          {/* Cash Inflows Section */}
          <div className="space-y-1">
            <FlowLine label="ENTRADAS DE CAIXA" value={totalInflows} isHeader isInflow />
            <FlowLine label="Recebimentos de Clientes" value={data.receivedIncome} indent={1} isInflow />
          </div>

          <Separator className="my-4" />

          {/* Cash Outflows Section */}
          <div className="space-y-1">
            <FlowLine label="SAÍDAS DE CAIXA" value={totalOutflows} isHeader isOutflow />
            <FlowLine label="Folha de Pagamento" value={data.personnelCosts.salaries + data.personnelCosts.benefits} indent={1} isOutflow />
            <FlowLine label="Comissões Pagas" value={data.personnelCosts.commissions} indent={1} isOutflow />
            <FlowLine label="Outros Custos Fixos" value={data.personnelCosts.otherFixed} indent={1} isOutflow />
            <FlowLine label="Impostos Pagos" value={data.paidTaxes} indent={1} isOutflow />
            <FlowLine label="Outras Despesas" value={data.paidExpenses} indent={1} isOutflow />
          </div>

          <Separator className="my-4" />

          {/* Net Cash Flow */}
          <div className="space-y-1">
            <FlowLine 
              label="FLUXO DE CAIXA LÍQUIDO" 
              value={netCashFlow} 
              isTotal 
              isInflow={netCashFlow >= 0}
              isOutflow={netCashFlow < 0}
            />
          </div>

          <Separator className="my-4" />

          {/* Pending Section */}
          <div className="space-y-1">
            <div className="font-semibold py-2 text-foreground">PENDÊNCIAS</div>
            <FlowLine label="Valores a Receber" value={totalPendingInflows} indent={1} isInflow />
            <FlowLine label="Valores a Pagar" value={totalPendingOutflows} indent={1} isOutflow />
            <FlowLine 
              label="Saldo Projetado (com pendências)" 
              value={netCashFlow + totalPendingInflows - totalPendingOutflows} 
              isTotal 
              isInflow={(netCashFlow + totalPendingInflows - totalPendingOutflows) >= 0}
              isOutflow={(netCashFlow + totalPendingInflows - totalPendingOutflows) < 0}
            />
          </div>

          {/* Cash Flow Indicator */}
          <div className="mt-6 flex justify-center">
            <Badge 
              variant={netCashFlow >= 0 ? 'outline' : 'destructive'} 
              className={`text-sm px-4 py-2 ${netCashFlow >= 0 ? 'border-primary text-primary' : ''}`}
            >
              {netCashFlow >= 0 ? (
                <>
                  <TrendingUp className="h-4 w-4 mr-2" />
                  Fluxo Positivo de {formatCurrency(netCashFlow)}
                </>
              ) : (
                <>
                  <TrendingDown className="h-4 w-4 mr-2" />
                  Fluxo Negativo de {formatCurrency(Math.abs(netCashFlow))}
                </>
              )}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Analysis Notes */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Observações</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>• As entradas representam valores efetivamente recebidos no período.</p>
          <p>• As saídas incluem todos os pagamentos realizados, incluindo folha de pagamento.</p>
          <p>• O saldo projetado considera os valores pendentes de recebimento e pagamento.</p>
          <p>• Custos de pessoal são considerados como pagos integralmente no mês de referência.</p>
        </CardContent>
      </Card>
    </div>
  );
}
