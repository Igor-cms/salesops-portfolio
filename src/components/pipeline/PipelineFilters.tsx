import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { X, Filter, SortAsc, SortDesc, Clock, Layers, CircleDot, Trophy, XCircle, ListFilter, Activity } from 'lucide-react';
import { cn } from '@/lib/utils';

export type DealStatusFilter = 'open' | 'won' | 'lost' | 'all';
type DealSortBy = 'amount' | 'date' | 'stage' | 'name' | 'activity';

const SORT_BY_VALUES: Record<DealSortBy, true> = {
  amount: true,
  date: true,
  stage: true,
  name: true,
  activity: true,
};

function isDealSortBy(value: string): value is DealSortBy {
  return Object.prototype.hasOwnProperty.call(SORT_BY_VALUES, value);
}

interface Stage {
  id: string;
  name: string;
  order: number;
}

interface Pipeline {
  id: string;
  name: string;
}

interface PipelineFiltersProps {
  stages: Stage[];
  pipelines?: Pipeline[];
  selectedPipeline?: string;
  onPipelineChange?: (pipeline: string) => void;
  selectedStages: string[];
  onStagesChange: (stages: string[]) => void;
  overdueFilter: boolean;
  onOverdueChange: (overdue: boolean) => void;
  sortBy: DealSortBy;
  onSortByChange: (sortBy: DealSortBy) => void;
  sortOrder: 'asc' | 'desc';
  onSortOrderChange: (order: 'asc' | 'desc') => void;
  activeFiltersCount: number;
  onClearFilters: () => void;
  statusFilter?: DealStatusFilter;
  onStatusChange?: (status: DealStatusFilter) => void;
  activityTypeFilter?: string;
  onActivityTypeChange?: (type: string) => void;
}

// Normalize stage name for deduplication (handles whitespace, case, diacritics)
const normalizeKey = (name: string): string => {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
};

export function PipelineFilters({
  stages,
  pipelines = [],
  selectedPipeline = 'all',
  onPipelineChange,
  selectedStages,
  onStagesChange,
  overdueFilter,
  onOverdueChange,
  sortBy,
  onSortByChange,
  sortOrder,
  onSortOrderChange,
  activeFiltersCount,
  onClearFilters,
  statusFilter = 'open',
  onStatusChange,
  activityTypeFilter = 'all',
  onActivityTypeChange,
}: PipelineFiltersProps) {

  return (
    <Card className="border-border/50 bg-card">
      <CardContent className="p-4 space-y-4">
        {/* Top row: Status filter, Pipeline filter, Overdue, Sort */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Status Filter */}
          {onStatusChange && (
            <div className="flex items-center gap-1 border border-border rounded-lg p-1 bg-muted/30">
              <Button
                variant={statusFilter === 'open' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => onStatusChange('open')}
                className={cn(
                  "gap-1.5 h-7 px-2.5",
                  statusFilter === 'open' && "bg-primary text-primary-foreground"
                )}
              >
                <CircleDot className="h-3.5 w-3.5" />
                Abertos
              </Button>
              <Button
                variant={statusFilter === 'won' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => onStatusChange('won')}
                className={cn(
                  "gap-1.5 h-7 px-2.5",
                  statusFilter === 'won' && "bg-green-600 hover:bg-green-700 text-white"
                )}
              >
                <Trophy className="h-3.5 w-3.5" />
                Ganhos
              </Button>
              <Button
                variant={statusFilter === 'lost' ? 'default' : 'ghost'}
                size="sm"
                onClick={() => onStatusChange('lost')}
                className={cn(
                  "gap-1.5 h-7 px-2.5",
                  statusFilter === 'lost' && "bg-red-600 hover:bg-red-700 text-white"
                )}
              >
                <XCircle className="h-3.5 w-3.5" />
                Perdidos
              </Button>
              <Button
                variant={statusFilter === 'all' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => onStatusChange('all')}
                className="gap-1.5 h-7 px-2.5"
              >
                <ListFilter className="h-3.5 w-3.5" />
                Todos
              </Button>
            </div>
          )}

          {/* Pipeline Filter */}
          {pipelines.length > 0 && onPipelineChange && (
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-foreground" />
              <Select value={selectedPipeline} onValueChange={onPipelineChange}>
                <SelectTrigger className="w-[180px] bg-background border-border text-foreground font-medium">
                  <SelectValue placeholder="Todos os funis" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border">
                  <SelectItem value="all" className="text-foreground font-medium">Todos os funis</SelectItem>
                  {pipelines.map(pipeline => (
                    <SelectItem key={pipeline.id} value={pipeline.id} className="text-foreground">
                      {pipeline.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Overdue Filter */}
          <Button
            variant={overdueFilter ? 'default' : 'outline'}
            size="sm"
            onClick={() => onOverdueChange(!overdueFilter)}
            className={cn(
              "gap-2 font-medium",
              !overdueFilter && "border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground"
            )}
          >
            <Clock className="h-4 w-4" />
            Atrasados
            {overdueFilter && <Badge variant="secondary" className="h-5 w-5 p-0 justify-center text-xs">!</Badge>}
          </Button>

          {/* Activity Type Filter */}
          {onActivityTypeChange && (
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-foreground" />
              <Select value={activityTypeFilter} onValueChange={onActivityTypeChange}>
                <SelectTrigger className="w-[180px] bg-background border-border text-foreground font-medium">
                  <SelectValue placeholder="Próxima atividade" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border">
                  <SelectItem value="all" className="text-foreground font-medium">Todas atividades</SelectItem>
                  <SelectItem value="call" className="text-foreground">Ligação</SelectItem>
                  <SelectItem value="meeting" className="text-foreground">Reunião</SelectItem>
                  <SelectItem value="email" className="text-foreground">E-mail</SelectItem>
                  <SelectItem value="whatsapp" className="text-foreground">WhatsApp</SelectItem>
                  <SelectItem value="task" className="text-foreground">Tarefa</SelectItem>
                  <SelectItem value="deadline" className="text-foreground">Prazo</SelectItem>
                  <SelectItem value="no_activity" className="text-foreground">Sem atividade</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex-1" />

          {/* Sort By */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-foreground font-medium">Ordenar:</span>
            <Select value={sortBy} onValueChange={(v) => { if (isDealSortBy(v)) onSortByChange(v); }}>
              <SelectTrigger className="w-[140px] bg-background border-border text-foreground font-medium">
                <SelectValue placeholder="Ordenar por" />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border">
                <SelectItem value="amount" className="text-foreground">Valor</SelectItem>
                <SelectItem value="date" className="text-foreground">Data prevista</SelectItem>
                <SelectItem value="activity" className="text-foreground">Data de atividade</SelectItem>
                <SelectItem value="stage" className="text-foreground">Etapa</SelectItem>
                <SelectItem value="name" className="text-foreground">Nome</SelectItem>
              </SelectContent>
            </Select>
            
            <Button
              variant="outline"
              size="icon"
              onClick={() => onSortOrderChange(sortOrder === 'asc' ? 'desc' : 'asc')}
              className="border-border bg-background text-foreground hover:bg-accent"
            >
              {sortOrder === 'asc' ? (
                <SortAsc className="h-4 w-4" />
              ) : (
                <SortDesc className="h-4 w-4" />
              )}
            </Button>
          </div>

          {/* Clear Filters */}
          {activeFiltersCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onClearFilters}
              className="gap-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
              Limpar ({activeFiltersCount})
            </Button>
          )}
        </div>

        {/* Stage chips row */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-foreground" />
            <span className="text-sm font-medium text-foreground">Etapas:</span>
            {selectedStages.length === 0 && (
              <span className="text-sm text-muted-foreground">(todas)</span>
            )}
          </div>
        <div className="flex flex-wrap gap-2">
            {(() => {
              // Group stages by normalized key, keeping display label, all IDs, and min order
              const stageGroups = new Map<string, { label: string; ids: string[]; minOrder: number }>();
              
              stages.forEach(stage => {
                const key = normalizeKey(stage.name);
                if (!stageGroups.has(key)) {
                  stageGroups.set(key, { label: stage.name.trim(), ids: [], minOrder: stage.order });
                } else {
                  // Keep the minimum order for consistent positioning
                  const group = stageGroups.get(key)!;
                  group.minOrder = Math.min(group.minOrder, stage.order);
                }
                stageGroups.get(key)!.ids.push(stage.id);
              });

              return Array.from(stageGroups.entries())
                .sort(([, a], [, b]) => a.minOrder - b.minOrder)
                .map(([key, { label, ids }]) => {
                  const isSelected = ids.some(id => selectedStages.includes(id));
                  return (
                    <button
                      key={key}
                      onClick={() => {
                        if (isSelected) {
                          onStagesChange(selectedStages.filter(id => !ids.includes(id)));
                        } else {
                          onStagesChange(Array.from(new Set([...selectedStages, ...ids])));
                        }
                      }}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-sm font-medium transition-all border",
                        isSelected
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-muted/50 text-foreground border-border hover:bg-muted hover:border-primary/50"
                      )}
                    >
                      {label}
                    </button>
                  );
                });
            })()}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
