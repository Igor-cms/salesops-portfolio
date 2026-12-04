import { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Deal, Stage } from '@/types/pipeline';
import { cn } from '@/lib/utils';
import { 
  Building2, 
  Calendar, 
  AlertCircle,
  ChevronRight,
  Clock,
} from 'lucide-react';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface PipelineListProps {
  deals: (Deal & { org_pipedrive_id?: string | null })[];
  stages: Stage[];
  currency: string;
  onDealClick: (deal: Deal) => void;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export function PipelineList({ deals, stages, currency, onDealClick }: PipelineListProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);
  const [goToPageInput, setGoToPageInput] = useState('');

  // Reset to page 1 when the deals list changes (e.g. filter change)
  useEffect(() => {
    setCurrentPage(1);
    setGoToPageInput('');
  }, [deals]);

  const getStageName = (stageId: string | null): string => {
    if (!stageId) return 'Desconhecida';
    const stage = stages.find(s => s.id === stageId);
    return stage?.name || `Etapa ${stageId}`;
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency,
    }).format(value);
  };

  const isOverdue = (date: string | null) => {
    return date && new Date(date) < new Date();
  };

  const getDaysUntilClose = (date: string | null) => {
    if (!date) return null;
    const closeDate = new Date(date);
    const today = new Date();
    const diffTime = closeDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  if (deals.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-12 text-center">
          <AlertCircle className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <h3 className="font-medium mb-1">Nenhum deal encontrado</h3>
          <p className="text-sm text-muted-foreground">
            Ajuste os filtros ou sincronize com o Pipedrive
          </p>
        </CardContent>
      </Card>
    );
  }

  // Pagination logic
  const totalPages = Math.ceil(deals.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedDeals = deals.slice(startIndex, endIndex);

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
      setGoToPageInput('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleItemsPerPageChange = (value: string) => {
    const newItemsPerPage = parseInt(value);
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
    setGoToPageInput('');
  };

  const handleGoToPage = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const page = parseInt(goToPageInput);
      if (!isNaN(page) && page >= 1 && page <= totalPages) {
        handlePageChange(page);
      }
    }
  };

  // Generate page numbers to display
  const getPageNumbers = () => {
    const pages: (number | 'ellipsis')[] = [];
    
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      
      if (currentPage > 3) {
        pages.push('ellipsis');
      }
      
      for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) {
        pages.push(i);
      }
      
      if (currentPage < totalPages - 2) {
        pages.push('ellipsis');
      }
      
      pages.push(totalPages);
    }
    
    return pages;
  };

  return (
    <div className="space-y-4">
      {/* Results info and controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">
          Mostrando {startIndex + 1}-{Math.min(endIndex, deals.length)} de {deals.length} deals
        </span>
        
        <div className="flex items-center gap-3 flex-wrap">
          {/* Items per page selector */}
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground whitespace-nowrap">Itens por página:</span>
            <Select value={itemsPerPage.toString()} onValueChange={handleItemsPerPageChange}>
              <SelectTrigger className="w-[70px] h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map(size => (
                  <SelectItem key={size} value={size.toString()}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Go to page input */}
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground whitespace-nowrap">Ir para:</span>
              <Input
                type="number"
                min={1}
                max={totalPages}
                value={goToPageInput}
                onChange={(e) => setGoToPageInput(e.target.value)}
                onKeyDown={handleGoToPage}
                placeholder={currentPage.toString()}
                className="w-[60px] h-8 text-center"
              />
              <span className="text-muted-foreground">de {totalPages}</span>
            </div>
          )}
        </div>
      </div>

      {/* Deals list */}
      <div className="space-y-2">
        {paginatedDeals.map(deal => {
          const overdue = isOverdue(deal.expected_close_date);
          const daysUntil = getDaysUntilClose(deal.expected_close_date);

          return (
            <Card 
              key={deal.id}
              className="cursor-pointer hover:bg-muted/50 transition-all hover:shadow-md group"
              onClick={() => onDealClick(deal)}
            >
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  {/* Main info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className={cn(
                        "font-semibold truncate",
                        deal.status === 'won' && "text-success",
                        deal.status === 'lost' && "text-destructive"
                      )}>
                        {deal.title || 'Sem título'}
                      </h3>
                      <Badge 
                        variant={overdue ? 'destructive' : 'secondary'}
                        className="shrink-0"
                      >
                        {getStageName(deal.stage_id)}
                      </Badge>
                    </div>
                    
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      {deal.organization_name && (
                        <span className="flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5" />
                          {deal.organization_name}
                        </span>
                      )}
                      {deal.expected_close_date && (
                        <span className={`flex items-center gap-1 ${overdue ? 'text-destructive' : ''}`}>
                          <Calendar className="h-3.5 w-3.5" />
                          {format(new Date(deal.expected_close_date + 'T12:00:00'), "dd 'de' MMM", { locale: ptBR })}
                          {daysUntil !== null && (
                            <span className={`text-xs ${overdue ? 'text-destructive' : 'text-muted-foreground'}`}>
                              ({daysUntil > 0 ? `${daysUntil}d` : `${Math.abs(daysUntil)}d atraso`})
                            </span>
                          )}
                        </span>
                      )}
                      {deal.owner_email && (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {deal.owner_email.split('@')[0]}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Value */}
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold text-primary">
                      {formatCurrency(deal.amount || 0)}
                    </p>
                  </div>

                  {/* Arrow */}
                  <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <Pagination className="mt-6">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious 
                onClick={() => handlePageChange(currentPage - 1)}
                className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
              />
            </PaginationItem>
            
            {getPageNumbers().map((page, index) => (
              <PaginationItem key={index}>
                {page === 'ellipsis' ? (
                  <PaginationEllipsis />
                ) : (
                  <PaginationLink
                    onClick={() => handlePageChange(page)}
                    isActive={currentPage === page}
                    className="cursor-pointer"
                  >
                    {page}
                  </PaginationLink>
                )}
              </PaginationItem>
            ))}
            
            <PaginationItem>
              <PaginationNext 
                onClick={() => handlePageChange(currentPage + 1)}
                className={currentPage === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </div>
  );
}
