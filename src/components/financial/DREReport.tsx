import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { FinancialData, MonthlyTrendData } from './ReportsTab';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, ResponsiveContainer, BarChart, Bar, Legend, ComposedChart, Line } from 'recharts';

interface DREReportProps {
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

const CATEGORY_LABELS: Record<string, string> = {
  service: 'Serviços',
  commission: 'Comissões',
  subscription: 'Assinaturas',
  salary: 'Salários',
  equipment: 'Equipamentos',
  rent: 'Aluguel',
  utilities: 'Utilidades',
  marketing: 'Marketing',
  travel: 'Viagens',
  taxes: 'Impostos',
  other: 'Outros',
};

const chartConfig = {
  revenue: {
    label: 'Receita',
    color: 'hsl(var(--primary))',
  },
  expenses: {
    label: 'Despesas',
    color: 'hsl(var(--destructive))',
  },
  profit: {
    label: 'Lucro',
    color: 'hsl(var(--chart-3))',
  },
};

export function DREReport({ data, month, year, trendData }: DREReportProps) {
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

  // Calculate totals
  const totalPersonnelCosts = 
    data.personnelCosts.salaries + 
    data.personnelCosts.benefits + 
    data.personnelCosts.otherFixed + 
    data.personnelCosts.commissions;

  const totalOperatingExpenses = totalPersonnelCosts + data.taxes + data.otherExpenses;
  const operatingProfit = data.totalRevenue - totalOperatingExpenses;
  const profitMargin = data.totalRevenue > 0 ? (operatingProfit / data.totalRevenue) * 100 : 0;

  const ReportLine = ({ 
    label, 
    value, 
    isHeader = false, 
    isTotal = false,
    isPositive = false,
    isNegative = false,
    indent = 0,
  }: { 
    label: string; 
    value: number; 
    isHeader?: boolean;
    isTotal?: boolean;
    isPositive?: boolean;
    isNegative?: boolean;
    indent?: number;
  }) => (
    <div 
      className={`flex justify-between items-center py-2 ${isHeader ? 'font-semibold' : ''} ${isTotal ? 'font-bold border-t border-border pt-3' : ''}`}
      style={{ paddingLeft: indent * 16 }}
    >
      <span className={isHeader ? 'text-foreground' : 'text-muted-foreground'}>
        {label}
      </span>
      <span className={`font-mono ${isPositive ? 'text-primary' : ''} ${isNegative ? 'text-destructive' : ''}`}>
        {isNegative && value > 0 ? `(${formatCurrency(value)})` : formatCurrency(value)}
      </span>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <h2 className="text-xl font-bold">Demonstração do Resultado do Exercício</h2>
        <p className="text-muted-foreground">
          {MONTH_NAMES[month]} de {year}
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Receita Total</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{formatCurrency(data.totalRevenue)}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Despesas Totais</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{formatCurrency(totalOperatingExpenses)}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Resultado</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${operatingProfit >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {formatCurrency(operatingProfit)}
            </div>
            <div className="flex items-center gap-1 mt-1">
              {operatingProfit > 0 ? (
                <TrendingUp className="h-4 w-4 text-primary" />
              ) : operatingProfit < 0 ? (
                <TrendingDown className="h-4 w-4 text-destructive" />
              ) : (
                <Minus className="h-4 w-4 text-muted-foreground" />
              )}
              <span className={`text-sm ${operatingProfit >= 0 ? 'text-primary' : 'text-destructive'}`}>
                {profitMargin.toFixed(1)}% margem
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Evolution Chart */}
      {trendData.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Evolução Mensal - Últimos 6 Meses</CardTitle>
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
                  dataKey="revenue" 
                  fill="hsl(var(--primary))" 
                  radius={[4, 4, 0, 0]}
                  name="Receita"
                />
                <Bar 
                  dataKey="expenses" 
                  fill="hsl(var(--destructive))" 
                  radius={[4, 4, 0, 0]}
                  name="Despesas"
                />
                <Line 
                  type="monotone" 
                  dataKey="profit" 
                  stroke="hsl(var(--chart-3))" 
                  strokeWidth={2}
                  dot={{ fill: 'hsl(var(--chart-3))', strokeWidth: 2 }}
                  name="Lucro"
                />
              </ComposedChart>
            </ChartContainer>
            <div className="flex justify-center gap-6 mt-4 text-sm">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded bg-primary" />
                <span className="text-muted-foreground">Receita</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded bg-destructive" />
                <span className="text-muted-foreground">Despesas</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded" style={{ backgroundColor: 'hsl(var(--chart-3))' }} />
                <span className="text-muted-foreground">Lucro</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* DRE Report */}
      <Card>
        <CardContent className="pt-6">
          {/* Revenue Section */}
          <div className="space-y-1">
            <ReportLine label="RECEITA OPERACIONAL BRUTA" value={data.totalRevenue} isHeader isPositive />
            {Object.entries(data.revenueByCategory).map(([category, value]) => (
              <ReportLine 
                key={category} 
                label={CATEGORY_LABELS[category] || category} 
                value={value} 
                indent={1} 
              />
            ))}
            {Object.keys(data.revenueByCategory).length === 0 && (
              <ReportLine label="Sem receitas registradas" value={0} indent={1} />
            )}
          </div>

          <Separator className="my-4" />

          {/* Personnel Costs Section */}
          <div className="space-y-1">
            <ReportLine label="CUSTOS DE PESSOAL" value={totalPersonnelCosts} isHeader isNegative />
            <ReportLine label="Salários Fixos" value={data.personnelCosts.salaries} indent={1} />
            <ReportLine label="Benefícios" value={data.personnelCosts.benefits} indent={1} />
            <ReportLine label="Outros Custos Fixos" value={data.personnelCosts.otherFixed} indent={1} />
            <ReportLine label="Comissões" value={data.personnelCosts.commissions} indent={1} />
          </div>

          <Separator className="my-4" />

          {/* Taxes Section */}
          <div className="space-y-1">
            <ReportLine label="IMPOSTOS E CONTRIBUIÇÕES" value={data.taxes} isHeader isNegative />
          </div>

          <Separator className="my-4" />

          {/* Other Expenses Section */}
          <div className="space-y-1">
            <ReportLine label="OUTRAS DESPESAS OPERACIONAIS" value={data.otherExpenses} isHeader isNegative />
            {Object.entries(data.expensesByCategory).map(([category, value]) => (
              <ReportLine 
                key={category} 
                label={CATEGORY_LABELS[category] || category} 
                value={value} 
                indent={1} 
              />
            ))}
            {Object.keys(data.expensesByCategory).length === 0 && (
              <ReportLine label="Sem despesas registradas" value={0} indent={1} />
            )}
          </div>

          <Separator className="my-4" />

          {/* Operating Profit */}
          <div className="space-y-1">
            <ReportLine 
              label="RESULTADO OPERACIONAL" 
              value={operatingProfit} 
              isTotal 
              isPositive={operatingProfit >= 0}
              isNegative={operatingProfit < 0}
            />
          </div>

          {/* Profit Indicator */}
          <div className="mt-6 flex justify-center">
            <Badge 
              variant={operatingProfit >= 0 ? 'outline' : 'destructive'} 
              className={`text-sm px-4 py-2 ${operatingProfit >= 0 ? 'border-primary text-primary' : ''}`}
            >
              {operatingProfit >= 0 ? (
                <>
                  <TrendingUp className="h-4 w-4 mr-2" />
                  Lucro de {formatCurrency(operatingProfit)}
                </>
              ) : (
                <>
                  <TrendingDown className="h-4 w-4 mr-2" />
                  Prejuízo de {formatCurrency(Math.abs(operatingProfit))}
                </>
              )}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
