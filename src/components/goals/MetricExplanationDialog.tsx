// @ts-nocheck
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Inbox, Check } from 'lucide-react';

export interface MetricDetailItem {
  primary: string;
  secondary?: string;
  tertiary?: string;
  amount?: string;
  status?: 'done' | 'pending';
}

interface MetricExplanationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  items: MetricDetailItem[];
  isLoading?: boolean;
  emptyMessage?: string;
}

export function MetricExplanationDialog({
  open,
  onOpenChange,
  title,
  description,
  items,
  isLoading,
  emptyMessage = 'Nenhum dado detalhado disponível para este card.',
}: MetricExplanationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center text-sm text-muted-foreground">
            <Inbox className="h-8 w-8 mb-2 opacity-50" />
            <p>{emptyMessage}</p>
          </div>
        ) : (
          <ScrollArea className="max-h-[60vh] pr-3">
            <ul className="space-y-2">
              {items.map((item, i) => {
                const isDone = item.status === 'done';
                const isPending = item.status === 'pending';
                return (
                  <li
                    key={i}
                    className={
                      isDone
                        ? 'rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 flex items-start justify-between gap-3'
                        : isPending
                          ? 'rounded-md border border-dashed border-border bg-muted/20 p-3 flex items-start justify-between gap-3 opacity-60'
                          : 'rounded-md border bg-muted/30 p-3 flex items-start justify-between gap-3'
                    }
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={
                          isDone
                            ? 'text-sm font-medium text-emerald-700 dark:text-emerald-300 line-through truncate flex items-center gap-1'
                            : 'text-sm font-medium text-foreground truncate'
                        }
                      >
                        {isDone && <Check className="h-3 w-3 shrink-0" />}
                        <span className="truncate">{item.primary}</span>
                      </p>
                      {item.secondary && (
                        <p className="text-xs text-muted-foreground truncate">{item.secondary}</p>
                      )}
                      {item.tertiary && (
                        <p className="text-xs text-muted-foreground truncate">{item.tertiary}</p>
                      )}
                    </div>
                    {item.amount && (
                      <span className="text-sm font-semibold text-foreground whitespace-nowrap">
                        {item.amount}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}
      </DialogContent>
    </Dialog>
  );
}
