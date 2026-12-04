import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Building2, Calendar, GripVertical } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { Organization } from '@/types/pipeline';
import { OrganizationHoverCard } from './OrganizationHoverCard';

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
}

interface DealCardProps {
  deal: Deal;
  currency: string;
  isDragging?: boolean;
  organization?: Organization | null;
  onDealClick?: (deal: Deal) => void;
}

export default function DealCard({ deal, currency, isDragging, organization, onDealClick }: DealCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: deal.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency,
    }).format(value);
  };

  const isOverdue = deal.expected_close_date && new Date(deal.expected_close_date) < new Date();

  return (
    <Card
      ref={setNodeRef}
      style={style}
      className={`p-3 cursor-grab active:cursor-grabbing transition-all hover:shadow-md ${
        isDragging ? 'opacity-50 shadow-lg ring-2 ring-primary' : ''
      }`}
      onClick={() => onDealClick?.(deal)}
      {...attributes}
      {...listeners}
    >
      <div className="flex items-start gap-2">
        <GripVertical className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <p className={cn(
              "font-medium text-sm truncate flex-1",
              deal.status === 'won' && "text-success",
              deal.status === 'lost' && "text-destructive"
            )}>
              {deal.title || 'Untitled Deal'}
            </p>
            <p className="font-bold text-sm text-primary whitespace-nowrap">
              {formatCurrency(deal.amount || 0)}
            </p>
          </div>

          {deal.organization_name && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Building2 className="h-3 w-3" />
              <span className="truncate">{deal.organization_name}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {deal.expected_close_date && (
              <Badge 
                variant={isOverdue ? 'destructive' : 'secondary'} 
                className="text-xs gap-1"
              >
                <Calendar className="h-3 w-3" />
                {format(new Date(deal.expected_close_date), 'MMM d')}
              </Badge>
            )}
            {deal.owner_email && (
              <span className="text-xs text-muted-foreground truncate">
                {deal.owner_email.split('@')[0]}
              </span>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}