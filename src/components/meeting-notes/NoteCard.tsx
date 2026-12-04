import { useState } from 'react';
import { Check, X, Trash2, Phone, FileText, Video, CheckCircle2, ChevronDown, ChevronRight, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { MeetingNote, MeetingActionItem, MeetingNoteSource } from '@/hooks/useMeetingNotes';

const SOURCE_META: Record<MeetingNoteSource, { label: string; icon: LucideIcon }> = {
  google_meet: { label: 'Google Meet', icon: Video },
  manual_note: { label: 'Anotação', icon: FileText },
  phone_call: { label: 'Telefone', icon: Phone },
};

const PRIORITY_LABEL: Record<string, string> = {
  low: 'Baixa', medium: 'Média', high: 'Alta', urgent: 'Urgente',
};

interface Profile { id: string; full_name: string | null; email: string }

interface NoteCardProps {
  note: MeetingNote;
  profiles: Profile[];
  clientName?: string;
  onApprove: (item: MeetingActionItem, overrides: { assignee?: string; dueDate?: string | null; priority?: string }) => void;
  onReject: (itemId: string) => void;
  onDelete: (noteId: string) => void;
}

function ActionItemRow({ item, profiles, onApprove, onReject }: {
  item: MeetingActionItem;
  profiles: Profile[];
  onApprove: NoteCardProps['onApprove'];
  onReject: NoteCardProps['onReject'];
}) {
  const [assignee, setAssignee] = useState(item.suggested_assignee || '');
  const [dueDate, setDueDate] = useState(item.suggested_due_date || '');
  const [priority, setPriority] = useState(item.suggested_priority || 'medium');

  if (item.status === 'approved') {
    return (
      <div className="flex items-center gap-2 rounded-md border border-border/50 bg-muted/30 px-3 py-2 text-sm">
        <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
        <span className="line-through text-muted-foreground">{item.title}</span>
        <Badge variant="outline" className="ml-auto">Tarefa criada</Badge>
      </div>
    );
  }

  if (item.status === 'rejected') {
    return (
      <div className="flex items-center gap-2 rounded-md border border-border/50 px-3 py-2 text-sm opacity-50">
        <X className="h-4 w-4 shrink-0" />
        <span className="line-through">{item.title}</span>
        <Badge variant="outline" className="ml-auto">Rejeitada</Badge>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-border bg-card px-3 py-2.5 space-y-2">
      <div>
        <p className="text-sm font-medium">{item.title}</p>
        {item.description && <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={assignee} onValueChange={setAssignee}>
          <SelectTrigger className="h-8 w-[170px] text-xs">
            <SelectValue placeholder="Responsável" />
          </SelectTrigger>
          <SelectContent>
            {profiles.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.full_name || p.email}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="h-8 w-[150px] text-xs"
        />
        <Select value={priority} onValueChange={setPriority}>
          <SelectTrigger className="h-8 w-[110px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PRIORITY_LABEL).map(([v, l]) => (
              <SelectItem key={v} value={v}>{l}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto flex gap-1.5">
          <Button
            size="sm"
            className="h-8 gap-1"
            onClick={() => onApprove(item, { assignee: assignee || undefined, dueDate: dueDate || null, priority })}
          >
            <Check className="h-3.5 w-3.5" /> Aprovar
          </Button>
          <Button size="sm" variant="ghost" className="h-8 gap-1" onClick={() => onReject(item.id)}>
            <X className="h-3.5 w-3.5" /> Rejeitar
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function NoteCard({ note, profiles, clientName, onApprove, onReject, onDelete }: NoteCardProps) {
  const [expanded, setExpanded] = useState(true);
  const meta = SOURCE_META[note.source] || SOURCE_META.manual_note;
  const SourceIcon = meta.icon;
  const items = note.meeting_action_items || [];
  const pendingCount = items.filter((i) => i.status === 'proposed').length;
  const dateLabel = note.occurred_at || note.created_at
    ? new Date(note.occurred_at || note.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <button onClick={() => setExpanded((e) => !e)} className="mt-0.5 text-muted-foreground">
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold truncate">{note.title || note.guest_company || 'Reunião'}</h3>
              <Badge variant="secondary" className="gap-1 text-xs">
                <SourceIcon className="h-3 w-3" /> {meta.label}
              </Badge>
              {pendingCount > 0 && (
                <Badge className="text-xs">{pendingCount} atividade(s) p/ revisar</Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {[clientName, note.guest_company, dateLabel].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => onDelete(note.id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-4">
          {note.summary && (
            <div className="rounded-md bg-muted/40 p-3">
              <p className="text-xs font-medium text-muted-foreground mb-1">Resumo</p>
              <p className="text-sm whitespace-pre-wrap leading-relaxed">{note.summary}</p>
            </div>
          )}

          {items.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Atividades</p>
              {items.map((item) => (
                <ActionItemRow
                  key={item.id}
                  item={item}
                  profiles={profiles}
                  onApprove={onApprove}
                  onReject={onReject}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma atividade foi extraída desta conversa.</p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
