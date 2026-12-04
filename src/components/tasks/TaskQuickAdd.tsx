import { Plus } from 'lucide-react';

interface TaskQuickAddProps {
  onAdd: (title: string) => Promise<unknown>;
  onOpenDialog?: () => void;
  placeholder?: string;
}

export function TaskQuickAdd({ onOpenDialog, placeholder = "Add task" }: TaskQuickAddProps) {
  const handleClick = () => {
    if (onOpenDialog) {
      onOpenDialog();
    }
  };

  return (
    <div 
      className="flex items-center gap-2 p-3 border border-dashed border-border rounded-lg bg-muted/20 cursor-pointer hover:bg-muted/40 hover:border-primary/40 transition-colors"
      onClick={handleClick}
    >
      <Plus className="h-4 w-4 text-muted-foreground flex-shrink-0" />
      <span className="text-sm text-muted-foreground">
        {placeholder}
      </span>
    </div>
  );
}
