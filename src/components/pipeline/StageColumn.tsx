import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import DealCard from './DealCard';
import { Organization } from '@/types/pipeline';

interface Deal {
  id: string;
  pipedrive_id: string;
  title: string | null;
  amount: number | null;
  status: string | null;
  stage_id: string | null;
  organization_name: string | null;
  expected_close_date: string | null;
  owner_email: string | null;
  org_pipedrive_id?: string | null;
}

interface Stage {
  id: string;
  name: string;
  order: number;
}

interface StageColumnProps {
  stage: Stage;
  deals: Deal[];
  currency: string;
  isOver?: boolean;
  organizationsMap?: Map<string, Organization>;
  onDealClick?: (deal: Deal) => void;
}

export default function StageColumn({ stage, deals, currency, isOver, organizationsMap, onDealClick }: StageColumnProps) {
  const { setNodeRef } = useDroppable({
    id: stage.id,
  });

  const totalValue = deals.reduce((sum, d) => sum + (d.amount || 0), 0);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency,
      notation: 'compact',
    }).format(value);
  };

  return (
    <Card 
      ref={setNodeRef}
      className={`flex flex-col w-[280px] flex-shrink-0 transition-colors ${
        isOver ? 'ring-2 ring-primary bg-primary/5' : ''
      }`}
    >
      <CardHeader className="pb-2 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base font-bold truncate flex-1">
            {stage.name}
          </CardTitle>
          <Badge variant="secondary" className="text-xs flex-shrink-0">
            {deals.length}
          </Badge>
        </div>
        <p className="text-sm font-medium text-primary">
          {formatCurrency(totalValue)}
        </p>
      </CardHeader>
      <CardContent className="flex-1 p-2 pt-0 overflow-y-auto max-h-[60vh]">
        <SortableContext items={deals.map(d => d.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2 p-1">
            {deals.map(deal => (
              <DealCard 
                key={deal.id} 
                deal={deal} 
                currency={currency}
                organization={deal.org_pipedrive_id ? organizationsMap?.get(deal.org_pipedrive_id) : undefined}
                onDealClick={onDealClick}
              />
            ))}
            {deals.length === 0 && (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No deals in this stage
              </div>
            )}
          </div>
        </SortableContext>
      </CardContent>
    </Card>
  );
}