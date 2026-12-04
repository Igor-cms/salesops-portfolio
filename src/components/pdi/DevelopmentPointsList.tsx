import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Plus,
  Loader2,
  ChevronDown,
  ChevronRight,
  Target,
  Calendar,
  Trash2,
  CheckCircle2,
  Circle,
  AlertCircle,
  Pencil,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface DevelopmentPoint {
  id: string;
  pdi_id: string;
  title: string;
  description: string | null;
  category: string | null;
  priority: number;
  status: string;
  target_date: string | null;
  completion_date: string | null;
  notes: string | null;
  created_at: string;
}

interface ActionItem {
  id: string;
  development_point_id: string;
  action_description: string;
  due_date: string | null;
  is_completed: boolean;
  completed_at: string | null;
}

interface DevelopmentPointsListProps {
  pdiId: string;
  canEdit: boolean;
}

const CATEGORIES = [
  { value: "technical", label: "Técnico" },
  { value: "behavioral", label: "Comportamental" },
  { value: "leadership", label: "Liderança" },
  { value: "sales", label: "Vendas" },
];

const STATUS_OPTIONS = [
  { value: "pending", label: "Pendente", color: "bg-gray-500" },
  { value: "in_progress", label: "Em Progresso", color: "bg-blue-500" },
  { value: "completed", label: "Concluído", color: "bg-green-500" },
];

export function DevelopmentPointsList({ pdiId, canEdit }: DevelopmentPointsListProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [points, setPoints] = useState<DevelopmentPoint[]>([]);
  const [actionItems, setActionItems] = useState<Record<string, ActionItem[]>>({});
  const [expandedPoints, setExpandedPoints] = useState<Set<string>>(new Set());
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingPoint, setEditingPoint] = useState<DevelopmentPoint | null>(null);
  const [savingPoint, setSavingPoint] = useState(false);

  // Form state for new/edit point
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formCategory, setFormCategory] = useState("technical");
  const [formPriority, setFormPriority] = useState(1);
  const [formTargetDate, setFormTargetDate] = useState("");
  const [formNotes, setFormNotes] = useState("");

  useEffect(() => {
    fetchPoints();
  }, [pdiId]);

  const fetchPoints = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('pdi_development_points')
        .select('*')
        .eq('pdi_id', pdiId)
        .order('priority', { ascending: true });

      if (error) throw error;
      setPoints(data || []);

      // Fetch action items for all points
      if (data && data.length > 0) {
        const pointIds = data.map(p => p.id);
        const { data: actions, error: actionsError } = await supabase
          .from('pdi_action_items')
          .select('*')
          .in('development_point_id', pointIds)
          .order('created_at', { ascending: true });

        if (!actionsError && actions) {
          const groupedActions: Record<string, ActionItem[]> = {};
          actions.forEach(action => {
            if (!groupedActions[action.development_point_id]) {
              groupedActions[action.development_point_id] = [];
            }
            groupedActions[action.development_point_id].push(action);
          });
          setActionItems(groupedActions);
        }
      }
    } catch (error) {
      console.error('Error fetching points:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddPoint = async () => {
    if (!formTitle.trim()) {
      toast({ title: "Título é obrigatório", variant: "destructive" });
      return;
    }

    setSavingPoint(true);
    try {
      const { error } = await supabase
        .from('pdi_development_points')
        .insert({
          pdi_id: pdiId,
          title: formTitle,
          description: formDescription || null,
          category: formCategory,
          priority: formPriority,
          target_date: formTargetDate || null,
          notes: formNotes || null,
        });

      if (error) throw error;

      toast({ title: "Ponto de desenvolvimento adicionado!" });
      setShowAddDialog(false);
      resetForm();
      fetchPoints();
    } catch (error) {
      console.error('Error adding point:', error);
      toast({ title: "Erro ao adicionar", variant: "destructive" });
    } finally {
      setSavingPoint(false);
    }
  };

  const handleEditPoint = async () => {
    if (!editingPoint || !formTitle.trim()) {
      toast({ title: "Título é obrigatório", variant: "destructive" });
      return;
    }

    setSavingPoint(true);
    try {
      const { error } = await supabase
        .from('pdi_development_points')
        .update({
          title: formTitle,
          description: formDescription || null,
          category: formCategory,
          priority: formPriority,
          target_date: formTargetDate || null,
          notes: formNotes || null,
        })
        .eq('id', editingPoint.id);

      if (error) throw error;

      toast({ title: "Ponto de desenvolvimento atualizado!" });
      setEditingPoint(null);
      resetForm();
      fetchPoints();
    } catch (error) {
      console.error('Error updating point:', error);
      toast({ title: "Erro ao atualizar", variant: "destructive" });
    } finally {
      setSavingPoint(false);
    }
  };

  const openEditDialog = (point: DevelopmentPoint) => {
    setFormTitle(point.title);
    setFormDescription(point.description || "");
    setFormCategory(point.category || "technical");
    setFormPriority(point.priority);
    setFormTargetDate(point.target_date || "");
    setFormNotes(point.notes || "");
    setEditingPoint(point);
  };

  const handleUpdateStatus = async (pointId: string, newStatus: string) => {
    try {
      const updates: Partial<DevelopmentPoint> = {
        status: newStatus,
        completion_date: newStatus === 'completed' ? new Date().toISOString().split('T')[0] : null,
      };

      const { error } = await supabase
        .from('pdi_development_points')
        .update(updates)
        .eq('id', pointId);

      if (error) throw error;

      setPoints(points.map(p => 
        p.id === pointId ? { ...p, ...updates } : p
      ));
      toast({ title: "Status atualizado!" });
    } catch (error) {
      console.error('Error updating status:', error);
      toast({ title: "Erro ao atualizar", variant: "destructive" });
    }
  };

  const handleDeletePoint = async (pointId: string) => {
    if (!confirm('Tem certeza que deseja excluir este ponto de desenvolvimento?')) return;

    try {
      const { error } = await supabase
        .from('pdi_development_points')
        .delete()
        .eq('id', pointId);

      if (error) throw error;

      setPoints(points.filter(p => p.id !== pointId));
      toast({ title: "Ponto excluído!" });
    } catch (error) {
      console.error('Error deleting point:', error);
      toast({ title: "Erro ao excluir", variant: "destructive" });
    }
  };

  const handleAddAction = async (pointId: string, description: string, dueDate?: string) => {
    try {
      const { data, error } = await supabase
        .from('pdi_action_items')
        .insert({
          development_point_id: pointId,
          action_description: description,
          due_date: dueDate || null,
        })
        .select()
        .single();

      if (error) throw error;

      setActionItems(prev => ({
        ...prev,
        [pointId]: [...(prev[pointId] || []), data],
      }));
      toast({ title: "Ação adicionada!" });
    } catch (error) {
      console.error('Error adding action:', error);
      toast({ title: "Erro ao adicionar ação", variant: "destructive" });
    }
  };

  const handleToggleAction = async (action: ActionItem) => {
    try {
      const updates = {
        is_completed: !action.is_completed,
        completed_at: !action.is_completed ? new Date().toISOString() : null,
      };

      const { error } = await supabase
        .from('pdi_action_items')
        .update(updates)
        .eq('id', action.id);

      if (error) throw error;

      setActionItems(prev => ({
        ...prev,
        [action.development_point_id]: prev[action.development_point_id].map(a =>
          a.id === action.id ? { ...a, ...updates } : a
        ),
      }));
    } catch (error) {
      console.error('Error toggling action:', error);
    }
  };

  const resetForm = () => {
    setFormTitle("");
    setFormDescription("");
    setFormCategory("technical");
    setFormPriority(1);
    setFormTargetDate("");
    setFormNotes("");
  };

  const toggleExpanded = (pointId: string) => {
    const newExpanded = new Set(expandedPoints);
    if (newExpanded.has(pointId)) {
      newExpanded.delete(pointId);
    } else {
      newExpanded.add(pointId);
    }
    setExpandedPoints(newExpanded);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case 'in_progress':
        return <AlertCircle className="h-4 w-4 text-blue-500" />;
      default:
        return <Circle className="h-4 w-4 text-gray-400" />;
    }
  };

  const getCategoryLabel = (category: string | null) => {
    return CATEGORIES.find(c => c.value === category)?.label || category;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Pontos de Desenvolvimento</h2>
        {canEdit && (
          <Dialog open={showAddDialog} onOpenChange={(open) => { setShowAddDialog(open); if (!open) resetForm(); }}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4 mr-2" />
                Adicionar Ponto
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Novo Ponto de Desenvolvimento</DialogTitle>
                <DialogDescription>
                  Adicione uma área que precisa ser desenvolvida
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 mt-4">
                <div>
                  <Label>Título *</Label>
                  <Input
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Ex: Melhorar técnicas de negociação"
                  />
                </div>
                <div>
                  <Label>Descrição</Label>
                  <Textarea
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Descreva o ponto de desenvolvimento..."
                    rows={3}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Categoria</Label>
                    <Select value={formCategory} onValueChange={setFormCategory}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORIES.map(cat => (
                          <SelectItem key={cat.value} value={cat.value}>
                            {cat.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Prioridade</Label>
                    <Select 
                      value={formPriority.toString()} 
                      onValueChange={(v) => setFormPriority(parseInt(v))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1 - Alta</SelectItem>
                        <SelectItem value="2">2 - Média</SelectItem>
                        <SelectItem value="3">3 - Baixa</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label>Data Alvo</Label>
                  <Input
                    type="date"
                    value={formTargetDate}
                    onChange={(e) => setFormTargetDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Notas</Label>
                  <Textarea
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Observações adicionais..."
                    rows={2}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowAddDialog(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={handleAddPoint} disabled={savingPoint}>
                    {savingPoint && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Adicionar
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}

        {/* Edit Dialog */}
        <Dialog open={!!editingPoint} onOpenChange={(open) => { if (!open) { setEditingPoint(null); resetForm(); } }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Editar Ponto de Desenvolvimento</DialogTitle>
              <DialogDescription>
                Atualize os dados do ponto de desenvolvimento
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div>
                <Label>Título *</Label>
                <Input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ex: Melhorar técnicas de negociação"
                />
              </div>
              <div>
                <Label>Descrição</Label>
                <Textarea
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Descreva o ponto de desenvolvimento..."
                  rows={3}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Categoria</Label>
                  <Select value={formCategory} onValueChange={setFormCategory}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map(cat => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Prioridade</Label>
                  <Select 
                    value={formPriority.toString()} 
                    onValueChange={(v) => setFormPriority(parseInt(v))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 - Alta</SelectItem>
                      <SelectItem value="2">2 - Média</SelectItem>
                      <SelectItem value="3">3 - Baixa</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label>Data Alvo</Label>
                <Input
                  type="date"
                  value={formTargetDate}
                  onChange={(e) => setFormTargetDate(e.target.value)}
                />
              </div>
              <div>
                <Label>Notas</Label>
                <Textarea
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Observações adicionais..."
                  rows={2}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => { setEditingPoint(null); resetForm(); }}>
                  Cancelar
                </Button>
                <Button onClick={handleEditPoint} disabled={savingPoint}>
                  {savingPoint && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Salvar
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {points.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Target className="h-12 w-12 mx-auto mb-4 opacity-30" />
            <p>Nenhum ponto de desenvolvimento cadastrado</p>
            {canEdit && (
              <p className="text-sm mt-2">
                Clique em "Adicionar Ponto" para começar
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {points.map((point) => (
            <Card key={point.id}>
              <Collapsible
                open={expandedPoints.has(point.id)}
                onOpenChange={() => toggleExpanded(point.id)}
              >
                <CollapsibleTrigger asChild>
                  <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors py-4">
                    <div className="flex items-center gap-3">
                      {expandedPoints.has(point.id) ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                      {getStatusIcon(point.status)}
                      <div className="flex-1">
                        <CardTitle className="text-base">{point.title}</CardTitle>
                        <CardDescription className="flex items-center gap-2 mt-1">
                          <Badge variant="outline" className="text-xs">
                            {getCategoryLabel(point.category)}
                          </Badge>
                          {point.target_date && (
                            <span className="flex items-center gap-1 text-xs">
                              <Calendar className="h-3 w-3" />
                              {new Date(point.target_date).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                          <span className="text-xs">
                            P{point.priority}
                          </span>
                        </CardDescription>
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <Select
                            value={point.status}
                            onValueChange={(v) => handleUpdateStatus(point.id, v)}
                          >
                            <SelectTrigger className="w-[130px] h-8">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {STATUS_OPTIONS.map(opt => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditDialog(point)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeletePoint(point.id)}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>

                <CollapsibleContent>
                  <CardContent className="pt-0 space-y-4">
                    {point.description && (
                      <p className="text-sm text-muted-foreground">
                        {point.description}
                      </p>
                    )}

                    {/* Action Items */}
                    <div className="space-y-2">
                      <Label className="text-sm font-medium">Ações</Label>
                      {(actionItems[point.id] || []).map((action) => (
                        <div
                          key={action.id}
                          className="flex items-center gap-2 p-2 rounded-md bg-muted/50"
                        >
                          <Checkbox
                            checked={action.is_completed}
                            onCheckedChange={() => handleToggleAction(action)}
                            disabled={!canEdit}
                          />
                          <span className={`flex-1 ${action.is_completed ? "line-through text-muted-foreground" : ""}`}>
                            {action.action_description}
                          </span>
                          {action.due_date && (
                            <span className="text-xs text-muted-foreground flex items-center gap-1 shrink-0">
                              <Calendar className="h-3 w-3" />
                              {new Date(action.due_date).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                        </div>
                      ))}
                      
                      {canEdit && (
                        <AddActionInput
                          onAdd={(description, dueDate) => handleAddAction(point.id, description, dueDate)}
                        />
                      )}
                    </div>

                    {point.notes && (
                      <div>
                        <Label className="text-sm font-medium">Notas</Label>
                        <p className="text-sm text-muted-foreground mt-1">
                          {point.notes}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AddActionInput({ onAdd }: { onAdd: (description: string, dueDate?: string) => void }) {
  const [value, setValue] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  const handleSubmit = () => {
    if (value.trim()) {
      onAdd(value.trim(), dueDate || undefined);
      setValue("");
      setDueDate("");
      setIsAdding(false);
    }
  };

  if (!isAdding) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => setIsAdding(true)}
        className="w-full"
      >
        <Plus className="h-4 w-4 mr-2" />
        Adicionar Ação
      </Button>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Descreva a ação..."
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
          autoFocus
          className="flex-1"
        />
      </div>
      <div className="flex gap-2 items-center">
        <div className="flex items-center gap-2 flex-1">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <Input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-40"
            placeholder="Data limite"
          />
          <span className="text-xs text-muted-foreground">Data limite (opcional)</span>
        </div>
        <Button size="sm" onClick={handleSubmit}>
          Adicionar
        </Button>
        <Button variant="outline" size="sm" onClick={() => { setIsAdding(false); setValue(""); setDueDate(""); }}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}