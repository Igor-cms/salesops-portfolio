import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  Plus, TrendingUp, TrendingDown, Calendar as CalendarIcon, 
  ArrowUpCircle, ArrowDownCircle, CheckCircle, Clock, XCircle 
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { TransactionDialog } from './TransactionDialog';
import { TransactionCalendar } from './TransactionCalendar';
import { TransactionsList } from './TransactionsList';
import { format, startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getErrorMessage, type FinancialDatabase } from './financialDatabase';

export interface Transaction {
  id: string;
  type: 'income' | 'expense';
  category: string;
  description: string;
  amount: number;
  expected_date: string;
  actual_date: string | null;
  status: 'pending' | 'paid' | 'received' | 'cancelled';
  client_id: string | null;
  user_id: string | null;
  recurrence: 'once' | 'monthly' | 'quarterly' | 'annual';
  notes: string | null;
  created_by: string | null;
  created_at: string;
  client?: { name: string } | null;
  profile?: { full_name: string | null } | null;
}

interface Client {
  id: string;
  name: string;
}

const db = supabase as unknown as FinancialDatabase;

export function TransactionsTab() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');

  // Filters
  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear().toString());
  const [selectedMonth, setSelectedMonth] = useState((currentDate.getMonth() + 1).toString().padStart(2, '0'));
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');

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

  useEffect(() => {
    fetchData();
  }, [selectedYear, selectedMonth]);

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
        .lte('expected_date', endDate)
        .order('expected_date', { ascending: true });

      if (transactionsError) throw transactionsError;
      setTransactions((transactionsData || []) as Transaction[]);

      // Fetch clients for the dialog
      const { data: clientsData, error: clientsError } = await db
        .from<Client>('clients')
        .select('id, name')
        .eq('is_active', true)
        .order('name');

      if (clientsError) throw clientsError;
      setClients(clientsData || []);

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

  const handleAdd = (date?: Date) => {
    setSelectedTransaction(null);
    setDialogOpen(true);
  };

  const handleEdit = (transaction: Transaction) => {
    setSelectedTransaction(transaction);
    setDialogOpen(true);
  };

  const handleDelete = async (transaction: Transaction) => {
    try {
      const { error } = await supabase
        .from('financial_transactions')
        .delete()
        .eq('id', transaction.id);

      if (error) throw error;

      toast({
        title: 'Sucesso',
        description: 'Transação excluída com sucesso.',
      });

      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao excluir',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const handleStatusChange = async (transaction: Transaction, newStatus: Transaction['status']) => {
    try {
      const updateData: Partial<Pick<Transaction, 'status' | 'actual_date'>> = { status: newStatus };
      
      if (newStatus === 'paid' || newStatus === 'received') {
        updateData.actual_date = new Date().toISOString().split('T')[0];
      } else if (newStatus === 'pending') {
        updateData.actual_date = null;
      }

      const { error } = await supabase
        .from('financial_transactions')
        .update(updateData)
        .eq('id', transaction.id);

      if (error) throw error;

      toast({
        title: 'Sucesso',
        description: 'Status atualizado.',
      });

      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao atualizar',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const handleSave = async (data: Omit<Transaction, 'id' | 'created_at' | 'created_by' | 'client' | 'profile'>) => {
    if (!user) return;

    try {
      if (selectedTransaction) {
        const { error } = await supabase
          .from('financial_transactions')
          .update({
            type: data.type,
            category: data.category,
            description: data.description,
            amount: data.amount,
            expected_date: data.expected_date,
            actual_date: data.actual_date,
            status: data.status,
            client_id: data.client_id,
            user_id: data.user_id,
            recurrence: data.recurrence,
            notes: data.notes,
          })
          .eq('id', selectedTransaction.id);

        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('financial_transactions')
          .insert({
            type: data.type,
            category: data.category,
            description: data.description,
            amount: data.amount,
            expected_date: data.expected_date,
            actual_date: data.actual_date,
            status: data.status,
            client_id: data.client_id,
            user_id: data.user_id,
            recurrence: data.recurrence,
            notes: data.notes,
            created_by: user.id,
          });

        if (error) throw error;
      }

      toast({
        title: 'Sucesso',
        description: selectedTransaction ? 'Transação atualizada.' : 'Transação cadastrada.',
      });

      setDialogOpen(false);
      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao salvar',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  // Filter transactions
  const filteredTransactions = transactions.filter(t => {
    if (filterType === 'all') return true;
    return t.type === filterType;
  });

  // Calculate totals
  const totalIncome = transactions
    .filter(t => t.type === 'income' && t.status !== 'cancelled')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = transactions
    .filter(t => t.type === 'expense' && t.status !== 'cancelled')
    .reduce((sum, t) => sum + t.amount, 0);

  const pendingIncome = transactions
    .filter(t => t.type === 'income' && t.status === 'pending')
    .reduce((sum, t) => sum + t.amount, 0);

  const pendingExpense = transactions
    .filter(t => t.type === 'expense' && t.status === 'pending')
    .reduce((sum, t) => sum + t.amount, 0);

  const balance = totalIncome - totalExpense;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Recebimentos</CardTitle>
            <ArrowUpCircle className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{formatCurrency(totalIncome)}</div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(pendingIncome)} pendente
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pagamentos</CardTitle>
            <ArrowDownCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{formatCurrency(totalExpense)}</div>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(pendingExpense)} pendente
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Saldo Previsto</CardTitle>
            {balance >= 0 ? (
              <TrendingUp className="h-4 w-4 text-primary" />
            ) : (
              <TrendingDown className="h-4 w-4 text-destructive" />
            )}
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${balance >= 0 ? 'text-primary' : 'text-destructive'}`}>
              {formatCurrency(balance)}
            </div>
            <p className="text-xs text-muted-foreground">
              Receitas - Despesas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Transações</CardTitle>
            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{transactions.length}</div>
            <p className="text-xs text-muted-foreground">
              {transactions.filter(t => t.status === 'pending').length} pendentes
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle>Transações</CardTitle>
              <CardDescription>
                Gerencie recebimentos e pagamentos
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={filterType}
                onValueChange={(value) => {
                  if (value === 'all' || value === 'income' || value === 'expense') {
                    setFilterType(value);
                  }
                }}
              >
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="income">Recebimentos</SelectItem>
                  <SelectItem value="expense">Pagamentos</SelectItem>
                </SelectContent>
              </Select>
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
              <Button onClick={() => handleAdd()}>
                <Plus className="h-4 w-4 mr-2" />
                Adicionar
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs
            value={viewMode}
            onValueChange={(value) => {
              if (value === 'calendar' || value === 'list') setViewMode(value);
            }}
            className="space-y-4"
          >
            <TabsList>
              <TabsTrigger value="calendar">
                <CalendarIcon className="h-4 w-4 mr-2" />
                Calendário
              </TabsTrigger>
              <TabsTrigger value="list">
                <TrendingUp className="h-4 w-4 mr-2" />
                Lista
              </TabsTrigger>
            </TabsList>

            <TabsContent value="calendar">
              <TransactionCalendar
                transactions={filteredTransactions}
                selectedYear={parseInt(selectedYear)}
                selectedMonth={parseInt(selectedMonth)}
                onEdit={handleEdit}
                onAdd={handleAdd}
              />
            </TabsContent>

            <TabsContent value="list">
              <TransactionsList
                transactions={filteredTransactions}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onStatusChange={handleStatusChange}
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* Dialog */}
      <TransactionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        transaction={selectedTransaction}
        clients={clients}
        onSave={handleSave}
        defaultDate={`${selectedYear}-${selectedMonth}-01`}
      />
    </div>
  );
}
