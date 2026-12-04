import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { Building2, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, isToday } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { computeDealCommissionOriginal } from '@/lib/dealCommission';

export interface SaleRow {
  id: string;
  pipedrive_id: string;
  title: string | null;
  amount: number | null;
  organization_name: string | null;
  won_date: string | null;
  pipeline_id: string | null;
  pipeline_name?: string;
  owner_email: string | null;
  client_id: string | null;
  client_name?: string;
  client_currency?: string;
  assigned_sales_rep_id: string | null;
  assigned_sales_rep_name?: string;
  commission_amount: number | null;
}

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
}

interface SalesTableProps {
  sales: SaleRow[];
  loading?: boolean;
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onAssignRep?: (saleId: string, repId: string | null) => void;
  onUpdateCommission?: (saleId: string, commission: number | null) => void;
  canEdit: boolean;
  profiles: Profile[];
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export default function SalesTable({
  sales,
  loading,
  page,
  pageSize,
  totalCount,
  onPageChange,
  onPageSizeChange,
  onAssignRep,
  onUpdateCommission,
  canEdit,
  profiles,
}: SalesTableProps) {
  // Format currency based on the sale's client currency
  const formatCurrency = (value: number, currency: string = 'BRL') => {
    const currencySymbols: Record<string, string> = {
      'BRL': 'R$',
      'USD': '$',
      'EUR': '€'
    };
    
    // Usa locale para formatação numérica (separadores de milhar e decimal)
    const locale = currency === 'BRL' ? 'pt-BR' : currency === 'EUR' ? 'de-DE' : 'en-US';
    const formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
    
    const symbol = currencySymbols[currency] || currency;
    return `${symbol} ${formatted}`;
  };
  const totalPages = Math.ceil(totalCount / pageSize);
  const [editingCommission, setEditingCommission] = useState<string | null>(null);
  const [commissionValue, setCommissionValue] = useState<string>('');

  const getRowClassName = (wonDate: string | null) => {
    if (!wonDate) return '';
    const date = new Date(wonDate);
    if (isToday(date)) return 'bg-primary/10 border-l-2 border-l-primary';
    return '';
  };

  const handleCommissionBlur = (saleId: string, originalAmount: number | null) => {
    if (onUpdateCommission) {
      const parsed = parseFloat(commissionValue);
      const newValue = isNaN(parsed) ? null : parsed;
      // Only update if value actually changed
      if (newValue !== originalAmount) {
        onUpdateCommission(saleId, newValue);
      }
    }
    setEditingCommission(null);
    setCommissionValue('');
  };

  const handleCommissionKeyDown = (e: React.KeyboardEvent, saleId: string, originalAmount: number | null) => {
    if (e.key === 'Enter') {
      handleCommissionBlur(saleId, originalAmount);
    } else if (e.key === 'Escape') {
      setEditingCommission(null);
      setCommissionValue('');
    }
  };

  const startEditingCommission = (saleId: string, currentAmount: number | null, saleAmount: number | null) => {
    setEditingCommission(saleId);
    // Default to 1% of sale amount if no commission set
    const defaultCommission = currentAmount ?? (saleAmount ? saleAmount * 0.01 : 0);
    setCommissionValue(defaultCommission.toFixed(2));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-pulse text-muted-foreground">Carregando vendas...</div>
      </div>
    );
  }

  if (sales.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
        <Building2 className="h-12 w-12 mb-4 opacity-50" />
        <p>Nenhuma venda encontrada</p>
        <p className="text-sm">Tente ajustar os filtros</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="text-foreground font-semibold">Empresa</TableHead>
              <TableHead className="text-foreground font-semibold">Título</TableHead>
              <TableHead className="text-foreground font-semibold">Funil</TableHead>
              <TableHead className="text-center text-foreground font-semibold">Data</TableHead>
              <TableHead className="text-right text-foreground font-semibold">Valor</TableHead>
              <TableHead className="text-foreground font-semibold">Cliente</TableHead>
              <TableHead className="text-foreground font-semibold">Vendedor</TableHead>
              <TableHead className="text-right text-foreground font-semibold">Comissão</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.map((sale) => {
              const displayCommission = computeDealCommissionOriginal(sale.commission_amount, sale.amount);
              const currency = sale.client_currency || 'BRL';

              return (
                <TableRow key={sale.id} className={cn(getRowClassName(sale.won_date))}>
                  <TableCell className="font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary flex-shrink-0" />
                      <span className="text-foreground">{sale.organization_name || '—'}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-foreground max-w-[200px] truncate" title={sale.title || ''}>
                    {sale.title || '—'}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{sale.pipeline_name || '—'}</Badge>
                  </TableCell>
                  <TableCell className="text-center text-foreground">
                    <div className="flex flex-col items-center">
                      <span className="font-medium text-foreground">
                        {sale.won_date
                          ? format(new Date(sale.won_date + 'T12:00:00'), 'dd/MM/yyyy', { locale: ptBR })
                          : '—'}
                      </span>
                      {sale.won_date && isToday(new Date(sale.won_date + 'T12:00:00')) && (
                        <Badge variant="outline" className="text-[10px] mt-1">
                          Hoje
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right text-foreground font-medium">
                    {sale.amount != null ? formatCurrency(sale.amount, currency) : '—'}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{sale.client_name || '—'}</Badge>
                  </TableCell>
                  <TableCell>
                    {canEdit && onAssignRep ? (
                      <Select
                        value={sale.assigned_sales_rep_id || 'unassigned'}
                        onValueChange={(value) => onAssignRep(sale.id, value === 'unassigned' ? null : value)}
                      >
                        <SelectTrigger className="w-[150px]">
                          <SelectValue placeholder="Selecionar...">
                            {sale.assigned_sales_rep_name || 'Não atribuído'}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unassigned">Não atribuído</SelectItem>
                          {profiles.map((profile) => (
                            <SelectItem key={profile.id} value={profile.id}>
                              {profile.full_name || profile.email}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="text-foreground">{sale.assigned_sales_rep_name || '—'}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {canEdit && onUpdateCommission ? (
                      editingCommission === sale.id ? (
                        <Input
                          type="number"
                          step="0.01"
                          value={commissionValue}
                          onChange={(e) => setCommissionValue(e.target.value)}
                          onBlur={() => handleCommissionBlur(sale.id, sale.commission_amount)}
                          onKeyDown={(e) => handleCommissionKeyDown(e, sale.id, sale.commission_amount)}
                          className="w-[120px] text-right"
                          autoFocus
                        />
                      ) : (
                        <Button
                          variant="ghost"
                          className="h-auto p-1 font-medium text-foreground hover:bg-muted"
                          onClick={() => startEditingCommission(sale.id, sale.commission_amount, sale.amount)}
                        >
                          {formatCurrency(displayCommission, currency)}
                        </Button>
                      )
                    ) : (
                      <span className="text-foreground font-medium">
                        {formatCurrency(displayCommission, currency)}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Exibindo</span>
          <Select
            value={pageSize.toString()}
            onValueChange={(v) => onPageSizeChange(parseInt(v))}
          >
            <SelectTrigger className="w-[70px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size} value={size.toString()}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span>de {totalCount} vendas</span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          >
            <ChevronLeft className="h-4 w-4" />
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {page} de {totalPages || 1}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
          >
            Próxima
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
