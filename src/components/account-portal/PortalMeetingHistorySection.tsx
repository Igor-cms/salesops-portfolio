import { useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { CalendarDays, ChevronDown, ChevronUp, History } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useClientMeetingNotes, usePublishMeetingNote, type LastMeetingNote } from '@/hooks/useAccountPortal';

interface Props {
  clientId: string;
  isStaff: boolean;
}

function formatDate(value: string | null): string {
  if (!value) return '';
  try {
    return new Date(value).toLocaleDateString('en-US', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch {
    return '';
  }
}

function MeetingItem({
  note,
  isStaff,
  onToggle,
}: {
  note: LastMeetingNote;
  isStaff: boolean;
  onToggle: (note: LastMeetingNote, checked: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const summary = note.client_summary?.trim() || note.summary || '';
  const heading = note.title || note.guest_company || 'Meeting';

  return (
    <div className="rounded-lg border border-border bg-card/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
        >
          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{heading}</p>
            <p className="text-xs text-muted-foreground">{formatDate(note.occurred_at || note.created_at)}</p>
          </div>
        </button>
        <div className="flex shrink-0 items-center gap-2">
          {isStaff &&
            (note.client_visible ? (
              <Badge variant="outline" className="text-[10px] text-emerald-400">published</Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">draft</Badge>
            ))}
          {isStaff && <Switch checked={note.client_visible} onCheckedChange={(c) => onToggle(note, c)} />}
          {summary && (
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setOpen((o) => !o)}>
              {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          )}
        </div>
      </div>
      {open && (
        <div className="mt-2 rounded-md bg-muted/40 p-3">
          {summary ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{summary}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No summary available.</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Histórico completo de reuniões publicadas. Para o cliente externo, o RLS já
 * filtra; no preview "ver como cliente" (isStaff=false), filtramos client-side
 * para refletir exatamente o que o cliente veria.
 */
export default function PortalMeetingHistorySection({ clientId, isStaff }: Props) {
  const { data: notes, isLoading } = useClientMeetingNotes(clientId, !isStaff);
  const publish = usePublishMeetingNote(clientId);

  const handleToggle = (note: LastMeetingNote, checked: boolean) => {
    publish.mutate(
      { id: note.id, client_visible: checked },
      {
        onSuccess: () => toast.success(checked ? 'Published to the client.' : 'Unpublished.'),
        onError: () => toast.error("Couldn't update."),
      },
    );
  };

  // O bloco "Latest meeting" já mostra a primeira; aqui focamos no histórico.
  const history = (notes ?? []).slice(1);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="h-4 w-4 text-primary" /> Meeting history
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-14 rounded-lg" />
            <Skeleton className="h-14 rounded-lg" />
          </div>
        ) : history.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">
            {isStaff ? 'No earlier meetings recorded.' : 'No earlier meetings published yet.'}
          </p>
        ) : (
          <div className={cn('space-y-2')}>
            {history.map((note) => (
              <MeetingItem key={note.id} note={note} isStaff={isStaff} onToggle={handleToggle} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
