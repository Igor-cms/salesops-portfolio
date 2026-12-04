// @ts-nocheck
import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { MessageSquare, Send, Pencil, Trash2, X, Save, Loader2, Lock, Eye } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface Feedback {
  id: string;
  pdi_id: string;
  author_id: string;
  feedback_content: string;
  is_private: boolean;
  created_at: string;
  updated_at: string;
  author?: {
    full_name: string | null;
    email: string;
  };
}

interface ManagerFeedbackSectionProps {
  pdiId: string;
  currentUserId: string | null;
  canAddFeedback: boolean;
}

export function ManagerFeedbackSection({ 
  pdiId, 
  currentUserId, 
  canAddFeedback 
}: ManagerFeedbackSectionProps) {
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [newFeedback, setNewFeedback] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editIsPrivate, setEditIsPrivate] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    fetchFeedbacks();
  }, [pdiId]);

  const fetchFeedbacks = async () => {
    try {
      const { data, error } = await supabase
        .from('pdi_manager_feedback')
        .select(`
          *,
          author:profiles!pdi_manager_feedback_author_id_fkey (
            full_name,
            email
          )
        `)
        .eq('pdi_id', pdiId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setFeedbacks(data || []);
    } catch (error) {
      console.error('Error fetching feedbacks:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!newFeedback.trim() || !currentUserId) return;

    setSubmitting(true);
    try {
      const { data, error } = await supabase
        .from('pdi_manager_feedback')
        .insert({
          pdi_id: pdiId,
          author_id: currentUserId,
          feedback_content: newFeedback.trim(),
          is_private: isPrivate,
        })
        .select(`
          *,
          author:profiles!pdi_manager_feedback_author_id_fkey (
            full_name,
            email
          )
        `)
        .single();

      if (error) throw error;

      setFeedbacks([data, ...feedbacks]);
      setNewFeedback("");
      setIsPrivate(false);
      toast({
        title: "Feedback adicionado!",
        description: isPrivate 
          ? "Feedback privado registrado (visível apenas para gestores)."
          : "Seu feedback foi registrado com sucesso.",
      });
    } catch (error) {
      console.error('Error adding feedback:', error);
      toast({
        title: "Erro ao adicionar feedback",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (id: string) => {
    if (!editContent.trim()) return;

    try {
      const { error } = await supabase
        .from('pdi_manager_feedback')
        .update({ 
          feedback_content: editContent.trim(),
          is_private: editIsPrivate,
        })
        .eq('id', id);

      if (error) throw error;

      setFeedbacks(feedbacks.map(f => 
        f.id === id 
          ? { ...f, feedback_content: editContent.trim(), is_private: editIsPrivate, updated_at: new Date().toISOString() }
          : f
      ));
      setEditingId(null);
      setEditContent("");
      setEditIsPrivate(false);
      toast({
        title: "Feedback atualizado!",
      });
    } catch (error) {
      console.error('Error updating feedback:', error);
      toast({
        title: "Erro ao atualizar feedback",
        variant: "destructive",
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase
        .from('pdi_manager_feedback')
        .delete()
        .eq('id', id);

      if (error) throw error;

      setFeedbacks(feedbacks.filter(f => f.id !== id));
      toast({
        title: "Feedback removido!",
      });
    } catch (error) {
      console.error('Error deleting feedback:', error);
      toast({
        title: "Erro ao remover feedback",
        variant: "destructive",
      });
    }
  };

  const startEditing = (feedback: Feedback) => {
    setEditingId(feedback.id);
    setEditContent(feedback.feedback_content);
    setEditIsPrivate(feedback.is_private);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditContent("");
    setEditIsPrivate(false);
  };

  const getInitials = (name: string | null, email: string) => {
    if (name) {
      return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
    }
    return email.slice(0, 2).toUpperCase();
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Feedback de Gestão
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5" />
          Feedback de Gestão
        </CardTitle>
        <CardDescription>
          Observações e orientações da liderança sobre o desenvolvimento do colaborador
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Add new feedback form */}
        {canAddFeedback && (
          <div className="space-y-3 pb-4 border-b">
            <Textarea
              value={newFeedback}
              onChange={(e) => setNewFeedback(e.target.value)}
              placeholder="Adicione suas observações sobre o desenvolvimento do colaborador..."
              rows={3}
            />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Switch
                  id="is-private"
                  checked={isPrivate}
                  onCheckedChange={setIsPrivate}
                />
                <Label htmlFor="is-private" className="text-sm flex items-center gap-1.5 cursor-pointer">
                  <Lock className="h-3.5 w-3.5" />
                  Privado (visível apenas para gestores)
                </Label>
              </div>
              <Button 
                onClick={handleSubmit} 
                disabled={!newFeedback.trim() || submitting}
                size="sm"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-2" />
                )}
                Enviar Feedback
              </Button>
            </div>
          </div>
        )}

        {/* Feedback list */}
        {feedbacks.length === 0 ? (
          <p className="text-muted-foreground text-center py-6 italic">
            Nenhum feedback registrado ainda.
          </p>
        ) : (
          <div className="space-y-4">
            {feedbacks.map((feedback) => (
              <div 
                key={feedback.id} 
                className={`p-4 rounded-lg border ${feedback.is_private ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800' : 'bg-muted/50'}`}
              >
                <div className="flex items-start gap-3">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="text-xs">
                      {getInitials(feedback.author?.full_name || null, feedback.author?.email || '')}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm">
                          {feedback.author?.full_name || feedback.author?.email}
                        </span>
                        {feedback.is_private && (
                          <Badge variant="outline" className="text-xs bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700">
                            <Lock className="h-3 w-3 mr-1" />
                            Privado
                          </Badge>
                        )}
                        <span className="text-muted-foreground text-xs">
                          {format(new Date(feedback.created_at), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
                        </span>
                        {feedback.updated_at !== feedback.created_at && (
                          <span className="text-muted-foreground text-xs">(editado)</span>
                        )}
                      </div>
                      {currentUserId === feedback.author_id && !editingId && (
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => startEditing(feedback)}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Remover feedback?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Esta ação não pode ser desfeita. O feedback será permanentemente removido.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDelete(feedback.id)}>
                                  Remover
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      )}
                    </div>
                    {editingId === feedback.id ? (
                      <div className="mt-2 space-y-3">
                        <Textarea
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          rows={3}
                        />
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Switch
                              id={`edit-private-${feedback.id}`}
                              checked={editIsPrivate}
                              onCheckedChange={setEditIsPrivate}
                            />
                            <Label htmlFor={`edit-private-${feedback.id}`} className="text-sm flex items-center gap-1.5 cursor-pointer">
                              <Lock className="h-3.5 w-3.5" />
                              Privado
                            </Label>
                          </div>
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" onClick={cancelEditing}>
                              <X className="h-4 w-4 mr-1" />
                              Cancelar
                            </Button>
                            <Button size="sm" onClick={() => handleUpdate(feedback.id)}>
                              <Save className="h-4 w-4 mr-1" />
                              Salvar
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-foreground mt-1 whitespace-pre-wrap text-sm">
                        {feedback.feedback_content}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
