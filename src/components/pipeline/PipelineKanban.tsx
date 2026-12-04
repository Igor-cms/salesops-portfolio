import { useState, useMemo } from 'react';
import {
  DndContext,
  DragOverlay,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import StageColumn from './StageColumn';
import DealCard from './DealCard';
import { useToast } from '@/hooks/use-toast';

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

interface PipelineKanbanProps {
  deals: Deal[];
  stages: Stage[];
  currency: string;
  onDealMove?: (dealId: string, newStageId: string) => Promise<void>;
  organizationsMap?: Map<string, import('@/types/pipeline').Organization>;
  onDealClick?: (deal: Deal) => void;
}

export default function PipelineKanban({ deals, stages, currency, onDealMove, organizationsMap, onDealClick }: PipelineKanbanProps) {
  const { toast } = useToast();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [localDeals, setLocalDeals] = useState(deals);
  const [overId, setOverId] = useState<string | null>(null);

  // Update local deals when props change
  useMemo(() => {
    setLocalDeals(deals);
  }, [deals]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const activeDeal = activeId ? localDeals.find(d => d.id === activeId) : null;

  const dealsByStage = useMemo(() => {
    const grouped: Record<string, Deal[]> = {};
    stages.forEach(stage => {
      grouped[stage.id] = localDeals.filter(d => d.stage_id === stage.id);
    });
    // Add "Unknown" stage for deals without matching stage
    const unknownDeals = localDeals.filter(d => !stages.some(s => s.id === d.stage_id));
    if (unknownDeals.length > 0) {
      grouped['unknown'] = unknownDeals;
    }
    return grouped;
  }, [localDeals, stages]);

  const allStages = useMemo(() => {
    const stageList = [...stages].sort((a, b) => a.order - b.order);
    const unknownDeals = localDeals.filter(d => !stages.some(s => s.id === d.stage_id));
    if (unknownDeals.length > 0) {
      stageList.push({ id: 'unknown', name: 'Unknown Stage', order: 999 });
    }
    return stageList;
  }, [stages, localDeals]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event;
    setOverId(over?.id as string | null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverId(null);

    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    // Find the deal and its current stage
    const activeDeal = localDeals.find(d => d.id === activeId);
    if (!activeDeal) return;

    // Determine target stage - could be a stage column or another deal
    let targetStageId: string;
    
    // Check if dropped on a stage column
    if (allStages.some(s => s.id === overId)) {
      targetStageId = overId;
    } else {
      // Dropped on another deal - find that deal's stage
      const targetDeal = localDeals.find(d => d.id === overId);
      if (targetDeal) {
        targetStageId = targetDeal.stage_id || 'unknown';
      } else {
        return;
      }
    }

    // If same stage, no need to update
    if (activeDeal.stage_id === targetStageId) return;

    // Optimistic update
    setLocalDeals(prev => 
      prev.map(d => d.id === activeId ? { ...d, stage_id: targetStageId } : d)
    );

    // Call the move handler
    if (onDealMove) {
      try {
        await onDealMove(activeId, targetStageId);
        toast({
          title: 'Deal Moved',
          description: `"${activeDeal.title}" moved to new stage`,
        });
      } catch (error) {
        // Revert on error
        setLocalDeals(prev => 
          prev.map(d => d.id === activeId ? { ...d, stage_id: activeDeal.stage_id } : d)
        );
        toast({
          title: 'Error',
          description: 'Failed to move deal. Note: This is a local change only - Pipedrive sync is read-only.',
          variant: 'destructive',
        });
      }
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="w-full overflow-x-auto pb-4">
        <div className="flex gap-4 min-h-[500px]" style={{ minWidth: `${allStages.length * 300}px` }}>
          {allStages.map(stage => (
            <StageColumn
              key={stage.id}
              stage={stage}
              deals={dealsByStage[stage.id] || []}
              currency={currency}
              isOver={overId === stage.id}
              organizationsMap={organizationsMap}
              onDealClick={onDealClick}
            />
          ))}
        </div>
      </div>

      <DragOverlay>
        {activeDeal ? (
          <div className="w-[280px]">
            <DealCard deal={activeDeal} currency={currency} isDragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}