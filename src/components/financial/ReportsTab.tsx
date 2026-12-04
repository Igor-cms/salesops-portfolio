import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BarChart3, TrendingUp } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { DREReport } from './DREReport';
import { DFCReport } from './DFCReport';
import { format, startOfMonth, endOfMonth, parseISO, subMonths } from 'date-fns';
import { useCommissionTotal } from '@/hooks/useCommissionTotal';
import { useExchangeRates } from '@/hooks/useExchangeRates';
import { getErrorMessage } from './financialDatabase';

export interface FinancialData {
  // Income
  totalRevenue: number;
  revenueByCategory: Record<string, number>;
  
  // Expenses
  personnelCosts: {
    salaries: number;
    benefits: number;
    otherFixed: number;
    commissions: number;
  };
  taxes: number;
  paidTaxes: number;
  otherExpenses: number;
  expensesByCategory: Record<string, number>;
  
  // Transactions
  incomeTransactions: number;
  expenseTransactions: number;
  pendingIncome: number;
  pendingExpenses: number;
  receivedIncome: number;
  paidExpenses: number;
}

export interface MonthlyTrendData {
  month: string;
  monthLabel: string;
  revenue: number;
  expenses: number;
  profit: number;
  cashInflow: number;
  cashOutflow: number;
  netCashFlow: number;
}

export function ReportsTab() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<FinancialData | null>(null);
  const [trendData, setTrendData] = useState<MonthlyTrendData[]>([]);
  const [activeReport, setActiveReport] = useState('dre');
  const { calculateCommissionTotal } = useCommissionTotal();
  const { rates } = useExchangeRates();

  // Filters
  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear().toString());
  const [selectedMonth, setSelectedMonth] = useState((currentDate.getMonth() + 1).toString().padStart(2, '0'));

  const years = Array.from({ length: 5 }, (_, i) => (currentDate.getFullYear() - 2 + i).toString());
  const months = [
    { value: '01', label: 'Janeiro' },
    { value: '02', label: 'Fevereiro' },
    { value: '03', label: 'Março' },
    { value: '04', label: 'Abril' },
    { value: '05', label: 'Maio' },
    { value: '06', label: 'Junho' },
    { value: '07', label: 'Julho' },
    { value: '08', label: 'Agosto' },
    { value: '09', label: 'Setembro' },
    { value: '10', label: 'Outubro' },
    { value: '11', label: 'Novembro' },
    { value: '12', label: 'Dezembro' },
  ];

  const MONTH_SHORT_LABELS: Record<string, string> = {
    '01': 'Jan', '02': 'Fev', '03': 'Mar', '04': 'Abr',
    '05': 'Mai', '06': 'Jun', '07': 'Jul', '08': 'Ago',
    '09': 'Set', '10': 'Out', '11': 'Nov', '12': 'Dez',
  };

  useEffect(() => {
    fetchData();
  }, [selectedYear, selectedMonth]);

  const calculateMonthData = async (year: string, month: string): Promise<MonthlyTrendData | null> => {
    try {
      const startDate = `${year}-${month}-01`;
      const endDate = format(endOfMonth(parseISO(startDate)), 'yyyy-MM-dd');
      const monthStart = parseISO(startDate);
      const monthEnd = endOfMonth(monthStart);

      // Fetch transactions
      const { data: transactionsData } = await supabase
        .from('financial_transactions')
        .select('*')
        .gte('expected_date', startDate)
        .lte('expected_date', endDate);

      // Fetch personnel costs
      const { data: personnelData } = await supabase
        .from('personnel_costs')
        .select('*');

      // Fetch taxes
      const { data: taxesData } = await supabase
        .from('taxes')
        .select('*')
        .gte('reference_month', startDate)
        .lte('reference_month', endDate);

      // Fetch commissions from the centralized commission system
      const totalCommissions = await calculateCommissionTotal(month, year, { ...rates });

      const transactions = transactionsData || [];
      const personnel = personnelData || [];
      const taxes = taxesData || [];

      // Revenue
      const incomeTransactions = transactions.filter(t => t.type === 'income' && t.status !== 'cancelled');
      const totalRevenue = incomeTransactions.reduce((sum, t) => sum + Number(t.amount), 0);

      // Personnel costs
      const totalSalaries = personnel.reduce((sum, p) => sum + Number(p.fixed_salary), 0);
      const totalBenefits = personnel.reduce((sum, p) => sum + Number(p.benefits), 0);
      const totalOtherFixed = personnel.reduce((sum, p) => sum + Number(p.other_fixed_costs), 0);

      // Taxes
      const totalTaxes = taxes.filter(t => t.type === 'fixed').reduce((sum, t) => sum + Number(t.value), 0);
      const paidTaxes = taxes.filter(t => t.paid_at).reduce((sum, t) => sum + Number(t.payment_amount || t.value), 0);

      // Other expenses
      const expenseTransactions = transactions.filter(t => t.type === 'expense' && t.status !== 'cancelled');
      const otherExpenses = expenseTransactions.reduce((sum, t) => sum + Number(t.amount), 0);

      const totalPersonnelCosts = totalSalaries + totalBenefits + totalOtherFixed + totalCommissions;
      const totalExpenses = totalPersonnelCosts + totalTaxes + otherExpenses;
      const profit = totalRevenue - totalExpenses;

      // Cash flow
      const receivedIncome = transactions
        .filter(t => t.type === 'income' && t.status === 'received')
        .reduce((sum, t) => sum + Number(t.amount), 0);

      const paidExpenses = transactions
        .filter(t => t.type === 'expense' && t.status === 'paid')
        .reduce((sum, t) => sum + Number(t.amount), 0);

      const totalOutflows = paidExpenses + paidTaxes + totalPersonnelCosts;
      const netCashFlow = receivedIncome - totalOutflows;

      return {
        month: `${year}-${month}`,
        monthLabel: `${MONTH_SHORT_LABELS[month]}/${year.slice(2)}`,
        revenue: totalRevenue,
        expenses: totalExpenses,
        profit,
        cashInflow: receivedIncome,
        cashOutflow: totalOutflows,
        netCashFlow,
      };
    } catch {
      return null;
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const startDate = `${selectedYear}-${selectedMonth}-01`;
      const endDate = format(endOfMonth(parseISO(startDate)), 'yyyy-MM-dd');

      // Fetch transactions
      const { data: transactionsData, error: transactionsError } = await supabase
        .from('financial_transactions')
        .select('*')
        .gte('expected_date', startDate)
        .lte('expected_date', endDate);

      if (transactionsError) throw transactionsError;

      // Fetch personnel costs
      const { data: personnelData, error: personnelError } = await supabase
        .from('personnel_costs')
        .select('*');

      if (personnelError) throw personnelError;

      // Fetch taxes
      const { data: taxesData, error: taxesError } = await supabase
        .from('taxes')
        .select('*')
        .gte('reference_month', startDate)
        .lte('reference_month', endDate);

      if (taxesError) throw taxesError;

      // Fetch commissions from the centralized commission system
      const totalCommissions = await calculateCommissionTotal(selectedMonth, selectedYear, { ...rates });

      // Calculate data
      const transactions = transactionsData || [];
      const personnel = personnelData || [];
      const taxes = taxesData || [];

      // Revenue
      const incomeTransactions = transactions.filter(t => t.type === 'income' && t.status !== 'cancelled');
      const totalRevenue = incomeTransactions.reduce((sum, t) => sum + Number(t.amount), 0);
      
      const revenueByCategory: Record<string, number> = {};
      incomeTransactions.forEach(t => {
        revenueByCategory[t.category] = (revenueByCategory[t.category] || 0) + Number(t.amount);
      });

      // Personnel costs
      const totalSalaries = personnel.reduce((sum, p) => sum + Number(p.fixed_salary), 0);
      const totalBenefits = personnel.reduce((sum, p) => sum + Number(p.benefits), 0);
      const totalOtherFixed = personnel.reduce((sum, p) => sum + Number(p.other_fixed_costs), 0);

      // Taxes
      const totalTaxes = taxes.filter(t => t.type === 'fixed').reduce((sum, t) => sum + Number(t.value), 0);
      const paidTaxes = taxes.filter(t => t.paid_at).reduce((sum, t) => sum + Number(t.payment_amount || t.value), 0);

      // Other expenses
      const expenseTransactions = transactions.filter(t => t.type === 'expense' && t.status !== 'cancelled');
      const otherExpenses = expenseTransactions.reduce((sum, t) => sum + Number(t.amount), 0);

      const expensesByCategory: Record<string, number> = {};
      expenseTransactions.forEach(t => {
        expensesByCategory[t.category] = (expensesByCategory[t.category] || 0) + Number(t.amount);
      });

      // Transaction status
      const pendingIncome = transactions
        .filter(t => t.type === 'income' && t.status === 'pending')
        .reduce((sum, t) => sum + Number(t.amount), 0);
      
      const pendingExpenses = transactions
        .filter(t => t.type === 'expense' && t.status === 'pending')
        .reduce((sum, t) => sum + Number(t.amount), 0);

      const receivedIncome = transactions
        .filter(t => t.type === 'income' && t.status === 'received')
        .reduce((sum, t) => sum + Number(t.amount), 0);

      const paidExpenses = transactions
        .filter(t => t.type === 'expense' && t.status === 'paid')
        .reduce((sum, t) => sum + Number(t.amount), 0);

      setData({
        totalRevenue,
        revenueByCategory,
        personnelCosts: {
          salaries: totalSalaries,
          benefits: totalBenefits,
          otherFixed: totalOtherFixed,
          commissions: totalCommissions,
        },
        taxes: totalTaxes,
        paidTaxes,
        otherExpenses,
        expensesByCategory,
        incomeTransactions: incomeTransactions.length,
        expenseTransactions: expenseTransactions.length,
        pendingIncome,
        pendingExpenses,
        receivedIncome,
        paidExpenses,
      });

      // Fetch trend data for the last 6 months
      const selectedDate = parseISO(startDate);
      const trendPromises: Promise<MonthlyTrendData | null>[] = [];
      
      for (let i = 5; i >= 0; i--) {
        const trendDate = subMonths(selectedDate, i);
        const trendYear = trendDate.getFullYear().toString();
        const trendMonth = (trendDate.getMonth() + 1).toString().padStart(2, '0');
        trendPromises.push(calculateMonthData(trendYear, trendMonth));
      }

      const trendResults = await Promise.all(trendPromises);
      setTrendData(trendResults.filter((d): d is MonthlyTrendData => d !== null));

    } catch (error: unknown) {
      toast({
        title: 'Erro ao carregar dados',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with filters */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle>Relatórios Financeiros</CardTitle>
              <CardDescription>
                DRE e DFC calculados automaticamente
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {months.map((month) => (
                    <SelectItem key={month.value} value={month.value}>
                      {month.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {years.map((year) => (
                    <SelectItem key={year} value={year}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs value={activeReport} onValueChange={setActiveReport}>
            <TabsList className="mb-6">
              <TabsTrigger value="dre" className="gap-2">
                <BarChart3 className="h-4 w-4" />
                DRE
              </TabsTrigger>
              <TabsTrigger value="dfc" className="gap-2">
                <TrendingUp className="h-4 w-4" />
                DFC
              </TabsTrigger>
            </TabsList>

            <TabsContent value="dre">
              {data && (
                <DREReport 
                  data={data} 
                  month={selectedMonth} 
                  year={selectedYear}
                  trendData={trendData}
                />
              )}
            </TabsContent>

            <TabsContent value="dfc">
              {data && (
                <DFCReport 
                  data={data} 
                  month={selectedMonth} 
                  year={selectedYear}
                  trendData={trendData}
                />
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
