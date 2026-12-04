import { useState, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { DollarSign, Building2, TrendingUp } from 'lucide-react';

export interface TodaySale {
  id: string;
  title: string | null;
  amount: number | null;
  organization_name: string | null;
  person_name: string | null;
  won_date: string;
  client_id: string;
  client_name?: string;
  assigned_sales_rep_id?: string | null;
  owner_email?: string | null;
  pipeline_id?: string | null;
  pipeline_name?: string | null;
  commission_amount?: number | null;
}

export interface SalesRep {
  id: string;
  full_name: string | null;
}

interface TodaySalesCardProps {
  sales: TodaySale[];
  salesReps: SalesRep[];
  showClientColumn?: boolean;
  canAssignSales?: boolean;
  onAssignSalesRep?: (saleId: string, salesRepId: string | null) => void;
  onCommissionChange?: (saleId: string, amount: number | null) => void;
  currency?: string;
}

export default function TodaySalesCard({
  sales,
  salesReps,
  showClientColumn = false,
  canAssignSales = false,
  onAssignSalesRep,
  onCommissionChange,
  currency = 'BRL',
}: TodaySalesCardProps) {
  // Local state for commission inputs
  const [commissionValues, setCommissionValues] = useState<Record<string, string>>({});

  const handleCommissionBlur = useCallback((saleId: string, initialValue: number | null) => {
    const inputValue = commissionValues[saleId];
    
    // If no input value was changed, skip
    if (inputValue === undefined) return;
    
    const numValue = inputValue === '' ? null : parseFloat(inputValue);
    
    // Only save if value actually changed
    if (numValue !== initialValue) {
      onCommissionChange?.(saleId, numValue);
    }
  }, [commissionValues, onCommissionChange]);

  const handleCommissionInputChange = useCallback((saleId: string, value: string) => {
    setCommissionValues(prev => ({ ...prev, [saleId]: value }));
  }, []);
  const totalAmount = sales.reduce((sum, sale) => sum + (sale.amount || 0), 0);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency,
    }).format(value);
  };

  const getSalesRepName = (salesRepId: string | null) => {
    if (!salesRepId) return null;
    const rep = salesReps.find((r) => r.id === salesRepId);
    return rep?.full_name || 'Desconhecido';
  };

  if (sales.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-lg">
              <TrendingUp className="h-5 w-5 text-primary" />
              Vendas de Hoje
            </CardTitle>
          </div>
          <CardDescription>
            Vendas fechadas hoje e atribuição de vendedor
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-4">
            Nenhuma venda registrada hoje
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <TrendingUp className="h-5 w-5 text-primary" />
            Vendas de Hoje
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <DollarSign className="h-3 w-3" />
              {sales.length} {sales.length === 1 ? 'venda' : 'vendas'}
            </Badge>
            <Badge className="gap-1 bg-success text-success-foreground hover:bg-success/90">
              <DollarSign className="h-3 w-3" />
              {formatCurrency(totalAmount)}
            </Badge>
          </div>
        </div>
        <CardDescription>
          Vendas fechadas hoje e atribuição de vendedor
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-center">Empresa</TableHead>
                <TableHead className="text-center">Título</TableHead>
                <TableHead className="text-center">Funil</TableHead>
                <TableHead className="text-center">Valor</TableHead>
                {showClientColumn && <TableHead className="text-center">Cliente</TableHead>}
                <TableHead className="text-center">Vendedor</TableHead>
                <TableHead className="text-center">Comissão</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sales.map((sale) => (
                <TableRow key={sale.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      {sale.organization_name || '—'}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">
                    {sale.title || '—'}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="outline" className="text-xs">
                      {sale.pipeline_name || '—'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center font-medium text-success">
                    {sale.amount ? formatCurrency(sale.amount) : '—'}
                  </TableCell>
                  {showClientColumn && (
                    <TableCell className="text-center">
                      <Badge variant="outline">{sale.client_name}</Badge>
                    </TableCell>
                  )}
                  <TableCell className="text-center">
                    {canAssignSales ? (
                      <Select
                        value={sale.assigned_sales_rep_id || 'none'}
                        onValueChange={(value) =>
                          onAssignSalesRep?.(sale.id, value === 'none' ? null : value)
                        }
                      >
                        <SelectTrigger className="w-[160px] mx-auto">
                          <SelectValue placeholder="Selecionar..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Não atribuído</SelectItem>
                          {salesReps.map((rep) => (
                            <SelectItem key={rep.id} value={rep.id}>
                              {rep.full_name || 'Sem nome'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="text-sm">
                        {getSalesRepName(sale.assigned_sales_rep_id) || (
                          <span className="text-muted-foreground">Não atribuído</span>
                        )}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    {canAssignSales ? (
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0,00"
                        className="w-[120px] text-right mx-auto"
                        value={commissionValues[sale.id] ?? (sale.commission_amount?.toString() || ((sale.amount || 0) * 0.01).toFixed(2))}
                        onChange={(e) => handleCommissionInputChange(sale.id, e.target.value)}
                        onBlur={() => handleCommissionBlur(sale.id, sale.commission_amount ?? null)}
                      />
                    ) : (
                      <span className="text-sm">
                        {sale.commission_amount != null 
                          ? formatCurrency(sale.commission_amount)
                          : formatCurrency((sale.amount || 0) * 0.01)
                        }
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
