import { useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { CalendarDays } from 'lucide-react';
import { useLastMeetingNote, usePublishMeetingNote } from '@/hooks/useAccountPortal';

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

/**
 * Bloco C — notas da última reunião. O cliente vê apenas o resumo publicado
 * (client_summary, ou o summary bruto se não houver curadoria). A equipe ganha
 * controle de publicação e um editor do resumo curado.
 */
export default function PortalLastMeetingSection({ clientId, isStaff }: Props) {
  const { data: note, isLoading } = useLastMeetingNote(clientId);
  const publish = usePublishMeetingNote(clientId);
  const [draft, setDraft] = useState<string | null>(null);

  const displaySummary = note ? (note.client_summary?.trim() || note.summary || '') : '';
  const editorValue = draft ?? note?.client_summary ?? '';

  const handleSave = () => {
    if (!note) return;
    publish.mutate(
      { id: note.id, client_summary: editorValue },
      {
        onSuccess: () => {
          toast.success('Client summary saved.');
          setDraft(null);
        },
        onError: () => toast.error("Couldn't save."),
      },
    );
  };

  const handleToggle = (checked: boolean) => {
    if (!note) return;
    publish.mutate(
      { id: note.id, client_visible: checked },
      {
        onSuccess: () => toast.success(checked ? 'Published to the client.' : 'Unpublished.'),
        onError: () => toast.error("Couldn't update."),
      },
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="text-base">Latest meeting</CardTitle>
          {note && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5" />
              {formatDate(note.occurred_at || note.created_at)}
              {(note.title || note.guest_company) && (
                <span>· {note.title || note.guest_company}</span>
              )}
            </p>
          )}
        </div>
        {isStaff && note && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-muted-foreground">Published</span>
            <Switch checked={note.client_visible} onCheckedChange={handleToggle} />
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-24 w-full rounded-lg" />
        ) : !note ? (
          <p className="py-4 text-sm text-muted-foreground">No meeting recorded yet.</p>
        ) : (
          <>
            {/* O que o cliente vê */}
            {displaySummary ? (
              <div className="rounded-md bg-muted/40 p-3">
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{displaySummary}</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {isStaff ? 'No summary generated for this meeting.' : 'Summary not available yet.'}
              </p>
            )}

            {/* Para o cliente, aviso se nada publicado */}
            {!isStaff && !note.client_visible && (
              <p className="text-xs text-muted-foreground">
                This meeting hasn't been published by the team yet.
              </p>
            )}

            {/* Editor da equipe: resumo curado para o cliente */}
            {isStaff && (
              <div className="space-y-2 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">
                    Client-facing summary
                  </p>
                  {!note.client_summary?.trim() && (
                    <Badge variant="outline" className="text-[10px]">
                      using internal summary
                    </Badge>
                  )}
                </div>
                <Textarea
                  value={editorValue}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Optional: write a client-facing version of the summary. If empty, the internal summary is shown."
                  rows={5}
                />
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    onClick={handleSave}
                    disabled={publish.isPending || draft === null}
                  >
                    Save summary
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
