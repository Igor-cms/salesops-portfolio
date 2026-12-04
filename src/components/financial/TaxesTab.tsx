import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Pencil, Plus, Trash2, Calculator, Clock, CheckCircle, AlertTriangle } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { TaxDialog } from './TaxDialog';
import { format, parseISO, isAfter, isBefore, startOfMonth, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { getErrorMessage } from './financialDatabase';

interface Tax {
  id: string;
  name: string;
  type: 'percentage' | 'fixed';
  value: number;
  applies_to: 'salary' | 'revenue' | 'commission' | 'all' | 'other';
  reference_month: string;
  due_date: string;
  paid_at: string | null;
  payment_amount: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

const APPLIES_TO_LABELS: Record<string, string> = {
  salary: 'Salário',
  revenue: 'Receita',
  commission: 'Comissão',
  all: 'Todos',
  other: 'Outros',
};

export function TaxesTab() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [taxes, setTaxes] = useState<Tax[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedTax, setSelectedTax] = useState<Tax | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [taxToDelete, setTaxToDelete] = useState<Tax | null>(null);
  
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

  useEffect(() => {
    fetchTaxes();
  }, [selectedYear, selectedMonth]);

  const fetchTaxes = async () => {
    setLoading(true);
    try {
      const startDate = `${selectedYear}-${selectedMonth}-01`;
      const endDate = format(endOfMonth(parseISO(startDate)), 'yyyy-MM-dd');

      const { data, error } = await supabase
        .from('taxes')
        .select('*')
        .gte('reference_month', startDate)
        .lte('reference_month', endDate)
        .order('due_date', { ascending: true });

      if (error) throw error;
      setTaxes((data || []) as Tax[]);
    } catch (error: unknown) {
      toast({
        title: 'Erro ao carregar impostos',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = () => {
    setSelectedTax(null);
    setDialogOpen(true);
  };

  const handleEdit = (tax: Tax) => {
    setSelectedTax(tax);
    setDialogOpen(true);
  };

  const handleDelete = (tax: Tax) => {
    setTaxToDelete(tax);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!taxToDelete) return;

    try {
      const { error } = await supabase
        .from('taxes')
        .delete()
        .eq('id', taxToDelete.id);

      if (error) throw error;

      toast({
        title: 'Sucesso',
        description: 'Imposto excluído com sucesso.',
      });

      fetchTaxes();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao excluir',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setDeleteDialogOpen(false);
      setTaxToDelete(null);
    }
  };

  const handleMarkAsPaid = async (tax: Tax) => {
    try {
      const { error } = await supabase
        .from('taxes')
        .update({
          paid_at: new Date().toISOString(),
          payment_amount: tax.value,
        })
        .eq('id', tax.id);

      if (error) throw error;

      toast({
        title: 'Sucesso',
        description: 'Imposto marcado como pago.',
      });

      fetchTaxes();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao atualizar',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const handleSave = async (data: Omit<Tax, 'id' | 'created_at' | 'created_by'>) => {
    if (!user) return;

    try {
      if (selectedTax) {
        // Update existing
        const { error } = await supabase
          .from('taxes')
          .update({
            name: data.name,
            type: data.type,
            value: data.value,
            applies_to: data.applies_to,
            reference_month: data.reference_month,
            due_date: data.due_date,
            paid_at: data.paid_at,
            payment_amount: data.payment_amount,
            notes: data.notes,
          })
          .eq('id', selectedTax.id);

        if (error) throw error;
      } else {
        // Create new
        const { error } = await supabase
          .from('taxes')
          .insert({
            name: data.name,
            type: data.type,
            value: data.value,
            applies_to: data.applies_to,
            reference_month: data.reference_month,
            due_date: data.due_date,
            paid_at: data.paid_at,
            payment_amount: data.payment_amount,
            notes: data.notes,
            created_by: user.id,
          });

        if (error) throw error;
      }

      toast({
        title: 'Sucesso',
        description: selectedTax ? 'Imposto atualizado.' : 'Imposto cadastrado.',
      });

      setDialogOpen(false);
      fetchTaxes();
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

  const getStatusBadge = (tax: Tax) => {
    if (tax.paid_at) {
      return (
        <Badge variant="outline" className="border-primary/30 text-primary">
          <CheckCircle className="h-3 w-3 mr-1" />
          Pago
        </Badge>
      );
    }

    const dueDate = parseISO(tax.due_date);
    const today = new Date();

    if (isBefore(dueDate, today)) {
      return (
        <Badge variant="destructive">
          <AlertTriangle className="h-3 w-3 mr-1" />
          Vencido
        </Badge>
      );
    }

    return (
      <Badge variant="secondary">
        <Clock className="h-3 w-3 mr-1" />
        Pendente
      </Badge>
    );
  };

  // Calculate totals
  const totalPending = taxes.filter(t => !t.paid_at).reduce((sum, t) => sum + t.value, 0);
  const totalPaid = taxes.filter(t => t.paid_at).reduce((sum, t) => sum + (t.payment_amount || t.value), 0);
  const overdueCount = taxes.filter(t => !t.paid_at && isBefore(parseISO(t.due_date), new Date())).length;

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
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Pendente</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalPending)}</div>
            <p className="text-xs text-muted-foreground">
              {taxes.filter(t => !t.paid_at).length} impostos a pagar
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Pago</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{formatCurrency(totalPaid)}</div>
            <p className="text-xs text-muted-foreground">
              {taxes.filter(t => t.paid_at).length} impostos pagos
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Vencidos</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${overdueCount > 0 ? 'text-destructive' : ''}`}>
              {overdueCount}
            </div>
            <p className="text-xs text-muted-foreground">
              {overdueCount > 0 ? 'Atenção necessária' : 'Tudo em dia'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Taxes Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle>Impostos</CardTitle>
              <CardDescription>
                Gerencie os impostos e obrigações fiscais
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
              <Button onClick={handleAdd}>
                <Plus className="h-4 w-4 mr-2" />
                Adicionar
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Imposto</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Aplica-se a</TableHead>
                <TableHead>Vencimento</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-center">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {taxes.map((tax) => (
                <TableRow key={tax.id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">{tax.name}</p>
                      {tax.notes && (
                        <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {tax.notes}
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {tax.type === 'percentage' ? 'Percentual' : 'Fixo'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {tax.type === 'percentage' ? `${tax.value}%` : formatCurrency(tax.value)}
                  </TableCell>
                  <TableCell>{APPLIES_TO_LABELS[tax.applies_to]}</TableCell>
                  <TableCell>
                    {format(parseISO(tax.due_date), 'dd/MM/yyyy', { locale: ptBR })}
                  </TableCell>
                  <TableCell>{getStatusBadge(tax)}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-center gap-1">
                      {!tax.paid_at && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleMarkAsPaid(tax)}
                          title="Marcar como pago"
                        >
                          <CheckCircle className="h-4 w-4 text-primary" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEdit(tax)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(tax)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {taxes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    Nenhum imposto cadastrado para este período
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Dialogs */}
      <TaxDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        tax={selectedTax}
        onSave={handleSave}
        defaultMonth={`${selectedYear}-${selectedMonth}-01`}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Imposto</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o imposto "{taxToDelete?.name}"? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
