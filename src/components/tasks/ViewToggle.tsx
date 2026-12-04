import { Button } from '@/components/ui/button';
import { LayoutList, Kanban, Table2 } from 'lucide-react';

export type TaskViewMode = 'list' | 'kanban' | 'table';

interface ViewToggleProps {
  activeView: TaskViewMode;
  onViewChange: (view: TaskViewMode) => void;
}

export function ViewToggle({ activeView, onViewChange }: ViewToggleProps) {
  const views = [
    { id: 'list' as TaskViewMode, icon: LayoutList, label: 'List' },
    { id: 'kanban' as TaskViewMode, icon: Kanban, label: 'Board' },
    { id: 'table' as TaskViewMode, icon: Table2, label: 'Table' },
  ];

  return (
    <div className="flex items-center border rounded-lg p-1 bg-muted/30">
      {views.map((view) => (
        <Button
          key={view.id}
          variant={activeView === view.id ? 'default' : 'ghost'}
          size="sm"
          onClick={() => onViewChange(view.id)}
          className="gap-2"
        >
          <view.icon className="h-4 w-4" />
          <span className="hidden sm:inline">{view.label}</span>
        </Button>
      ))}
    </div>
  );
}
