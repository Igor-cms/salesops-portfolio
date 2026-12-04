import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { 
  Plus, 
  ClipboardList, 
  Edit2, 
  Trash2, 
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Circle
} from 'lucide-react';

interface CanvasProcess {
  id: string;
  canvas_id: string;
  name: string;
  description: string | null;
  steps: string | null;
  frequency: string | null;
  responsible: string | null;
  is_active: boolean;
  sort_order: number;
}

interface Props {
  canvasId: string;
}

const FREQUENCY_OPTIONS = [
  { value: 'per_order', label: 'Por pedido' },
  { value: 'daily', label: 'Diário' },
  { value: 'weekly', label: 'Semanal' },
  { value: 'monthly', label: 'Mensal' },
  { value: 'as_needed', label: 'Quando necessário' },
];

export function CanvasProcessesList({ canvasId }: Props) {
  const { user } = useAuth();
  const [processes, setProcesses] = useState<CanvasProcess[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Process dialog state
  const [showProcessDialog, setShowProcessDialog] = useState(false);
  const [editingProcess, setEditingProcess] = useState<CanvasProcess | null>(null);
  const [processForm, setProcessForm] = useState({
    name: '',
    description: '',
    steps: '',
    frequency: '',
    responsible: '',
  });
  
  // Expanded processes
  const [expandedProcesses, setExpandedProcesses] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchData();
  }, [canvasId]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('canvas_processes')
        .select('*')
        .eq('canvas_id', canvasId)
        .order('sort_order', { ascending: true });

      if (error) throw error;
      setProcesses(data || []);
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Erro ao carregar processos');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenProcessDialog = (process?: CanvasProcess) => {
    if (process) {
      setEditingProcess(process);
      setProcessForm({
        name: process.name,
        description: process.description || '',
        steps: process.steps || '',
        frequency: process.frequency || '',
        responsible: process.responsible || '',
      });
    } else {
      setEditingProcess(null);
      setProcessForm({
        name: '',
        description: '',
        steps: '',
        frequency: '',
        responsible: '',
      });
    }
    setShowProcessDialog(true);
  };

  const handleSaveProcess = async () => {
    if (!processForm.name.trim()) {
      toast.error('Nome do processo é obrigatório');
      return;
    }

    try {
      if (editingProcess) {
        const { error } = await supabase
          .from('canvas_processes')
          .update({
            name: processForm.name,
            description: processForm.description || null,
            steps: processForm.steps || null,
            frequency: processForm.frequency || null,
            responsible: processForm.responsible || null,
          })
          .eq('id', editingProcess.id);

        if (error) throw error;
        
        setProcesses(prev => prev.map(p => 
          p.id === editingProcess.id 
            ? { ...p, ...processForm }
            : p
        ));
        toast.success('Processo atualizado!');
      } else {
        const { data, error } = await supabase
          .from('canvas_processes')
          .insert({
            canvas_id: canvasId,
            name: processForm.name,
            description: processForm.description || null,
            steps: processForm.steps || null,
            frequency: processForm.frequency || null,
            responsible: processForm.responsible || null,
            sort_order: processes.length,
            created_by: user?.id,
          })
          .select()
          .single();

        if (error) throw error;
        setProcesses(prev => [...prev, data]);
        toast.success('Processo adicionado!');
      }
      setShowProcessDialog(false);
    } catch (error) {
      console.error('Error saving process:', error);
      toast.error('Erro ao salvar processo');
    }
  };

  const handleDeleteProcess = async (processId: string) => {
    if (!confirm('Excluir este processo?')) return;
    
    try {
      const { error } = await supabase
        .from('canvas_processes')
        .delete()
        .eq('id', processId);

      if (error) throw error;
      setProcesses(prev => prev.filter(p => p.id !== processId));
      toast.success('Processo excluído!');
    } catch (error) {
      console.error('Error deleting process:', error);
      toast.error('Erro ao excluir processo');
    }
  };

  const handleToggleProcessActive = async (process: CanvasProcess) => {
    try {
      const { error } = await supabase
        .from('canvas_processes')
        .update({ is_active: !process.is_active })
        .eq('id', process.id);

      if (error) throw error;
      setProcesses(prev => prev.map(p => 
        p.id === process.id 
          ? { ...p, is_active: !p.is_active }
          : p
      ));
    } catch (error) {
      console.error('Error toggling process:', error);
      toast.error('Erro ao atualizar processo');
    }
  };

  const toggleProcessExpanded = (processId: string) => {
    setExpandedProcesses(prev => {
      const next = new Set(prev);
      if (next.has(processId)) {
        next.delete(processId);
      } else {
        next.add(processId);
      }
      return next;
    });
  };

  const getFrequencyLabel = (value: string | null) => {
    const option = FREQUENCY_OPTIONS.find(o => o.value === value);
    return option?.label || value || '';
  };

  if (loading) {
    return (
      <Card className="animate-pulse">
        <CardHeader><div className="h-6 w-32 bg-muted rounded" /></CardHeader>
        <CardContent><div className="h-48 bg-muted rounded" /></CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <ClipboardList className="h-5 w-5" />
            Processos Paralelos
          </CardTitle>
          <Button size="sm" onClick={() => handleOpenProcessDialog()}>
            <Plus className="h-4 w-4 mr-1" />
            Adicionar
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {processes.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <ClipboardList className="h-10 w-10 mx-auto mb-2 opacity-50" />
              <p className="text-sm">Nenhum processo cadastrado</p>
            </div>
          ) : (
            processes.map((process) => (
              <Collapsible 
                key={process.id} 
                open={expandedProcesses.has(process.id)}
                onOpenChange={() => toggleProcessExpanded(process.id)}
              >
                <div className={`border rounded-lg overflow-hidden ${!process.is_active ? 'opacity-60' : ''}`}>
                  <CollapsibleTrigger asChild>
                    <div className="flex items-center justify-between p-3 cursor-pointer hover:bg-muted/50 transition-colors">
                      <div className="flex items-center gap-3">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleProcessActive(process);
                          }}
                        >
                          {process.is_active ? (
                            <CheckCircle2 className="h-4 w-4 text-green-500" />
                          ) : (
                            <Circle className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                        <div>
                          <span className="font-medium">{process.name}</span>
                          {process.frequency && (
                            <Badge variant="secondary" className="ml-2 text-xs">
                              {getFrequencyLabel(process.frequency)}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-7 w-7"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenProcessDialog(process);
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteProcess(process.id);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                        {expandedProcesses.has(process.id) ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                    </div>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="px-3 pb-3 pt-0 space-y-2 border-t bg-muted/30">
                      {process.description && (
                        <p className="text-sm text-muted-foreground pt-2">{process.description}</p>
                      )}
                      {process.steps && (
                        <div className="text-sm">
                          <span className="font-medium">Passos:</span>
                          <pre className="mt-1 whitespace-pre-wrap text-muted-foreground font-sans">
                            {process.steps}
                          </pre>
                        </div>
                      )}
                      {process.responsible && (
                        <div className="text-sm">
                          <span className="font-medium">Responsável:</span>
                          <span className="ml-2 text-muted-foreground">{process.responsible}</span>
                        </div>
                      )}
                    </div>
                  </CollapsibleContent>
                </div>
              </Collapsible>
            ))
          )}
        </CardContent>
      </Card>

      {/* Process Dialog */}
      <Dialog open={showProcessDialog} onOpenChange={setShowProcessDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingProcess ? 'Editar Processo' : 'Adicionar Processo'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Nome do Processo *</Label>
              <Input
                value={processForm.name}
                onChange={(e) => setProcessForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Ex: Quote DHL, Registrar no Huss"
              />
            </div>
            <div>
              <Label>Descrição</Label>
              <Textarea
                value={processForm.description}
                onChange={(e) => setProcessForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Breve descrição do processo..."
                rows={2}
              />
            </div>
            <div>
              <Label>Passos</Label>
              <Textarea
                value={processForm.steps}
                onChange={(e) => setProcessForm(prev => ({ ...prev, steps: e.target.value }))}
                placeholder="1. Primeiro passo&#10;2. Segundo passo&#10;3. Terceiro passo"
                rows={4}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Frequência</Label>
                <Select
                  value={processForm.frequency}
                  onValueChange={(value) => setProcessForm(prev => ({ ...prev, frequency: value }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCY_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Responsável</Label>
                <Input
                  value={processForm.responsible}
                  onChange={(e) => setProcessForm(prev => ({ ...prev, responsible: e.target.value }))}
                  placeholder="Quem executa"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowProcessDialog(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveProcess}>
              {editingProcess ? 'Salvar' : 'Adicionar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
