import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, ChevronDown, ChevronRight, Plus, Pencil, Trash2, MessageSquare, ArrowRight } from "lucide-react";

interface Meeting {
  id: string;
  pdi_id: string;
  meeting_date: string;
  notes: string | null;
  next_steps: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface OneOnOneMeetingsListProps {
  pdiId: string;
  canEdit: boolean;
  currentUserId: string | null;
}

export function OneOnOneMeetingsList({ pdiId, canEdit, currentUserId }: OneOnOneMeetingsListProps) {
  const { toast } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [openItems, setOpenItems] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  const [formData, setFormData] = useState({ meeting_date: "", notes: "", next_steps: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchMeetings();
  }, [pdiId]);

  const fetchMeetings = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("pdi_one_on_one_meetings" as any)
      .select("*")
      .eq("pdi_id", pdiId)
      .order("meeting_date", { ascending: false });

    if (error) {
      console.error("Error fetching meetings:", error);
    } else {
      const meetingsData = (data || []) as unknown as Meeting[];
      setMeetings(meetingsData);
      // Auto-open the most recent one
      if (meetingsData.length > 0) {
        setOpenItems(new Set([meetingsData[0].id]));
      }
    }
    setLoading(false);
  };

  const toggleItem = (id: string) => {
    setOpenItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openNewDialog = () => {
    setEditingMeeting(null);
    setFormData({ meeting_date: format(new Date(), "yyyy-MM-dd"), notes: "", next_steps: "" });
    setDialogOpen(true);
  };

  const openEditDialog = (meeting: Meeting) => {
    setEditingMeeting(meeting);
    setFormData({
      meeting_date: meeting.meeting_date,
      notes: meeting.notes || "",
      next_steps: meeting.next_steps || "",
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.meeting_date) {
      toast({ title: "Data é obrigatória", variant: "destructive" });
      return;
    }
    setSaving(true);

    if (editingMeeting) {
      const { error } = await supabase
        .from("pdi_one_on_one_meetings" as any)
        .update({
          meeting_date: formData.meeting_date,
          notes: formData.notes || null,
          next_steps: formData.next_steps || null,
        } as any)
        .eq("id", editingMeeting.id);

      if (error) {
        toast({ title: "Erro ao atualizar encontro", variant: "destructive" });
      } else {
        toast({ title: "Encontro atualizado!" });
      }
    } else {
      const { error } = await supabase
        .from("pdi_one_on_one_meetings" as any)
        .insert({
          pdi_id: pdiId,
          meeting_date: formData.meeting_date,
          notes: formData.notes || null,
          next_steps: formData.next_steps || null,
          created_by: currentUserId,
        } as any);

      if (error) {
        toast({ title: "Erro ao criar encontro", variant: "destructive" });
        console.error(error);
      } else {
        toast({ title: "Encontro registrado!" });
      }
    }

    setSaving(false);
    setDialogOpen(false);
    fetchMeetings();
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase
      .from("pdi_one_on_one_meetings" as any)
      .delete()
      .eq("id", id);

    if (error) {
      toast({ title: "Erro ao excluir encontro", variant: "destructive" });
    } else {
      toast({ title: "Encontro excluído" });
      fetchMeetings();
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Encontros 1:1</h3>
          <p className="text-sm text-muted-foreground">
            Histórico de reuniões e acompanhamento
          </p>
        </div>
        {canEdit && (
          <Button onClick={openNewDialog} size="sm" className="gap-2">
            <Plus className="h-4 w-4" />
            Novo Encontro
          </Button>
        )}
      </div>

      {/* Empty state */}
      {meetings.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <CalendarDays className="h-12 w-12 text-muted-foreground/40 mb-4" />
            <p className="text-muted-foreground font-medium">Nenhum encontro registrado</p>
            <p className="text-sm text-muted-foreground/70 mt-1">
              Registre o primeiro encontro 1:1 para começar o acompanhamento.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Timeline */}
      {meetings.length > 0 && (
        <div className="relative">
          {/* Vertical line */}
          <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-border" />

          <div className="space-y-4">
            {meetings.map((meeting, index) => {
              const isOpen = openItems.has(meeting.id);
              const isAuthor = meeting.created_by === currentUserId;
              const dateFormatted = format(parseISO(meeting.meeting_date), "dd 'de' MMMM, yyyy", { locale: ptBR });

              return (
                <Collapsible
                  key={meeting.id}
                  open={isOpen}
                  onOpenChange={() => toggleItem(meeting.id)}
                >
                  <div className="relative pl-12">
                    {/* Timeline dot */}
                    <div className={`absolute left-3.5 top-4 h-3 w-3 rounded-full border-2 border-background ${index === 0 ? 'bg-primary' : 'bg-muted-foreground/40'}`} />

                    <Card className={`transition-shadow ${isOpen ? 'shadow-md' : 'shadow-sm'}`}>
                      <CollapsibleTrigger asChild>
                        <CardHeader className="cursor-pointer hover:bg-muted/30 transition-colors p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              {isOpen ? (
                                <ChevronDown className="h-4 w-4 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="h-4 w-4 text-muted-foreground" />
                              )}
                              <CalendarDays className="h-4 w-4 text-primary" />
                              <span className="font-semibold text-foreground">{dateFormatted}</span>
                            </div>
                            {canEdit && isAuthor && (
                              <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => openEditDialog(meeting)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive hover:text-destructive"
                                  onClick={() => handleDelete(meeting.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            )}
                          </div>
                        </CardHeader>
                      </CollapsibleTrigger>

                      <CollapsibleContent>
                        <CardContent className="pt-0 pb-4 px-4 space-y-4">
                          {/* Notes */}
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                              <MessageSquare className="h-4 w-4" />
                              Notas da Conversa
                            </div>
                            <div className="bg-muted/30 rounded-md p-3 text-sm whitespace-pre-wrap text-foreground">
                              {meeting.notes || <span className="text-muted-foreground italic">Sem notas registradas</span>}
                            </div>
                          </div>

                          {/* Next steps */}
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                              <ArrowRight className="h-4 w-4" />
                              Próximos Passos
                            </div>
                            <div className="bg-muted/30 rounded-md p-3 text-sm whitespace-pre-wrap text-foreground">
                              {meeting.next_steps || <span className="text-muted-foreground italic">Sem próximos passos definidos</span>}
                            </div>
                          </div>
                        </CardContent>
                      </CollapsibleContent>
                    </Card>
                  </div>
                </Collapsible>
              );
            })}
          </div>
        </div>
      )}

      {/* Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingMeeting ? "Editar Encontro" : "Novo Encontro 1:1"}</DialogTitle>
            <DialogDescription>
              Registre as notas da conversa e os próximos passos acordados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="meeting_date">Data do Encontro</Label>
              <Input
                id="meeting_date"
                type="date"
                value={formData.meeting_date}
                onChange={(e) => setFormData(p => ({ ...p, meeting_date: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Notas da Conversa</Label>
              <Textarea
                id="notes"
                placeholder="O que foi discutido..."
                rows={5}
                value={formData.notes}
                onChange={(e) => setFormData(p => ({ ...p, notes: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="next_steps">Próximos Passos</Label>
              <Textarea
                id="next_steps"
                placeholder="Ações acordadas para o próximo período..."
                rows={4}
                value={formData.next_steps}
                onChange={(e) => setFormData(p => ({ ...p, next_steps: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Salvando..." : editingMeeting ? "Atualizar" : "Registrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
