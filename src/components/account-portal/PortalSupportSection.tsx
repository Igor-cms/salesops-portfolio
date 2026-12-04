import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { LifeBuoy, Link2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSupportTickets, SupportStatus, SUPPORT_DEAL_URL } from '@/hooks/useSupportTickets';

interface Props {
  clientId: string;
  isStaff: boolean;
}

// Portal é em inglês (cliente final).
const STATUS_EN: Record<SupportStatus, { label: string; className: string }> = {
  open: { label: 'Open', className: 'bg-sky-500/15 text-sky-300' },
  in_progress: { label: 'In progress', className: 'bg-amber-500/15 text-amber-300' },
  waiting_client: { label: 'Waiting on you', className: 'bg-purple-500/15 text-purple-300' },
  resolved: { label: 'Resolved', className: 'bg-emerald-500/15 text-emerald-300' },
  closed: { label: 'Closed', className: 'bg-muted text-muted-foreground' },
};

const ORDER: SupportStatus[] = ['waiting_client', 'in_progress', 'open', 'resolved', 'closed'];

export default function PortalSupportSection({ clientId }: Props) {
  const { tickets, isLoading } = useSupportTickets(clientId);

  const sorted = useMemo(
    () => [...tickets].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)),
    [tickets],
  );

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <LifeBuoy className="h-4 w-4 text-primary" /> Support
        </CardTitle>
        {!isLoading && tickets.length > 0 && (
          <span className="text-xs text-muted-foreground">{tickets.length} item(s)</span>
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
          </div>
        ) : sorted.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">No open support items right now.</p>
        ) : (
          <div className="space-y-3">
            {sorted.map((t) => {
              const status = STATUS_EN[t.status] ?? STATUS_EN.open;
              return (
                <div key={t.id} className="rounded-lg border border-border bg-card/50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{t.title}</p>
                    <Badge variant="secondary" className={cn('shrink-0 text-[10px]', status.className)}>
                      {status.label}
                    </Badge>
                  </div>
                  {t.problem && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground/80">Issue: </span>
                      {t.problem}
                    </p>
                  )}
                  {t.needed_to_proceed && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground/80">What we need: </span>
                      {t.needed_to_proceed}
                    </p>
                  )}
                  {t.deal_pipedrive_id && (
                    <a
                      href={SUPPORT_DEAL_URL(t.deal_pipedrive_id)}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-primary/80 hover:underline"
                    >
                      <Link2 className="h-3 w-3" /> Linked deal
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
