import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  MessageSquare,
  Plus,
  ChevronDown,
  ChevronUp,
  Edit2,
  Trash2,
  Loader2,
  Save,
  X,
  User,
} from 'lucide-react';

interface PipedriveNote {
  id: number;
  content: string;
  add_time: string;
  update_time: string;
  user: { name: string; email: string } | null;
  active_flag: boolean;
}

interface DealNotesSectionProps {
  dealPipedriveId: string;
  clientId: string;
  open: boolean;
}

export function DealNotesSection({ dealPipedriveId, clientId, open }: DealNotesSectionProps) {
  const [notes, setNotes] = useState<PipedriveNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editContent, setEditContent] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const PREVIEW_COUNT = 2;

  useEffect(() => {
    if (open && dealPipedriveId) {
      fetchNotes();
    } else {
      setNotes([]);
      setExpanded(false);
      setCreating(false);
      setEditingId(null);
    }
  }, [open, dealPipedriveId]);

  const fetchNotes = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-notes', {
        body: { action: 'list', client_id: clientId, deal_pipedrive_id: dealPipedriveId },
      });
      if (error) throw error;
      setNotes(data?.notes || []);
    } catch (err) {
      console.error('Error fetching notes:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!newContent.trim()) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-notes', {
        body: { action: 'create', client_id: clientId, deal_pipedrive_id: dealPipedriveId, content: newContent },
      });
      if (error) throw error;
      toast.success('Nota criada!');
      setNewContent('');
      setCreating(false);
      await fetchNotes();
    } catch (err) {
      console.error('Error creating note:', err);
      toast.error('Erro ao criar nota');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (noteId: number) => {
    if (!editContent.trim()) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-notes', {
        body: { action: 'update', client_id: clientId, note_id: noteId, content: editContent },
      });
      if (error) throw error;
      toast.success('Nota atualizada!');
      setEditingId(null);
      setEditContent('');
      await fetchNotes();
    } catch (err) {
      console.error('Error updating note:', err);
      toast.error('Erro ao atualizar nota');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: number) => {
    setDeletingId(noteId);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-notes', {
        body: { action: 'delete', client_id: clientId, note_id: noteId },
      });
      if (error) throw error;
      toast.success('Nota removida!');
      setNotes(prev => prev.filter(n => n.id !== noteId));
    } catch (err) {
      console.error('Error deleting note:', err);
      toast.error('Erro ao remover nota');
    } finally {
      setDeletingId(null);
    }
  };

  const startEdit = (note: PipedriveNote) => {
    setEditingId(note.id);
    // Strip HTML tags for editing in textarea
    const div = document.createElement('div');
    div.innerHTML = note.content;
    setEditContent(div.textContent || div.innerText || '');
  };

  const visibleNotes = expanded ? notes : notes.slice(0, PREVIEW_COUNT);
  const hasMore = notes.length > PREVIEW_COUNT;

  if (loading) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
            Notas do Deal
          </CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
            Notas do Deal ({notes.length})
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={() => setCreating(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            Nova Nota
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Create new note */}
        {creating && (
          <div className="space-y-2 p-3 rounded-lg border border-primary/20 bg-primary/5">
            <Textarea
              placeholder="Escreva sua nota..."
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              className="min-h-[80px] text-sm"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setCreating(false); setNewContent(''); }}
                disabled={saving}
              >
                <X className="h-3.5 w-3.5 mr-1" />
                Cancelar
              </Button>
              <Button
                size="sm"
                onClick={handleCreate}
                disabled={!newContent.trim() || saving}
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1" />}
                Salvar
              </Button>
            </div>
          </div>
        )}

        {/* Notes list */}
        {notes.length === 0 && !creating ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            Nenhuma nota encontrada para este deal.
          </p>
        ) : (
          <>
            {visibleNotes.map((note) => (
              <div
                key={note.id}
                className="group relative p-3 rounded-lg border border-border bg-card hover:bg-secondary transition-colors"
              >
                {editingId === note.id ? (
                  <div className="space-y-2">
                    <Textarea
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="min-h-[80px] text-sm"
                      autoFocus
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => { setEditingId(null); setEditContent(''); }}
                        disabled={saving}
                      >
                        <X className="h-3.5 w-3.5 mr-1" />
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleUpdate(note.id)}
                        disabled={!editContent.trim() || saving}
                      >
                        {saving ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Save className="h-3.5 w-3.5 mr-1" />}
                        Salvar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Note content - render HTML safely */}
                    <div
                      className="text-sm text-foreground prose prose-sm max-w-none prose-p:text-foreground prose-strong:text-foreground prose-headings:text-foreground dark:prose-invert [&_img]:max-w-full [&_img]:rounded-md [&_img]:my-2"
                      dangerouslySetInnerHTML={{ __html: note.content }}
                    />

                    {/* Metadata */}
                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {note.user && (
                          <span className="flex items-center gap-1">
                            <User className="h-3 w-3" />
                            {note.user.name}
                          </span>
                        )}
                        <span>
                          {format(new Date(note.update_time || note.add_time), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                        </span>
                      </div>

                      {/* Action buttons */}
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => startEdit(note)}
                        >
                          <Edit2 className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-destructive hover:text-destructive"
                          onClick={() => handleDelete(note.id)}
                          disabled={deletingId === note.id}
                        >
                          {deletingId === note.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ))}

            {/* Expand/collapse */}
            {hasMore && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5 mr-1" />
                    Mostrar menos
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5 mr-1" />
                    Ver todas ({notes.length})
                  </>
                )}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
