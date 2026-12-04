import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Plus, Trash2, GitBranch, ArrowRight, CheckSquare, MoveRight, XCircle } from 'lucide-react';

interface CadenceCondition {
  id: string;
  step_id: string;
  condition_type: string;
  wait_days: number;
  target_action: string;
  target_step_id: string | null;
  target_stage_name: string | null;
  task_description: string | null;
  sort_order: number;
}

interface CadenceStep {
  id: string;
  day_number: number;
  channel: string;
  action_type: string;
  subject: string | null;
}

interface CadenceStepConditionsProps {
  stepId: string;
  allSteps: CadenceStep[];
}

const CONDITION_TYPES = [
  { value: 'responded', label: 'Cliente respondeu', icon: '✉️' },
  { value: 'no_response', label: 'Cliente não respondeu', icon: '⏳' },
  { value: 'opened', label: 'Cliente abriu', icon: '👁️' },
  { value: 'no_open', label: 'Cliente não abriu', icon: '🚫' },
  { value: 'sequence_end', label: 'Fim da sequência', icon: '🏁' },
];

const TARGET_ACTIONS = [
  { value: 'go_to_step', label: 'Ir para passo', icon: ArrowRight },
  { value: 'create_task', label: 'Criar tarefa', icon: CheckSquare },
  { value: 'move_stage', label: 'Mover estágio', icon: MoveRight },
  { value: 'end_cadence', label: 'Encerrar cadência', icon: XCircle },
];

export function CadenceStepConditions({ stepId, allSteps }: CadenceStepConditionsProps) {
  const [conditions, setConditions] = useState<CadenceCondition[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [newCondition, setNewCondition] = useState({
    condition_type: 'no_response',
    wait_days: 3,
    target_action: 'go_to_step',
    target_step_id: '',
    target_stage_name: '',
    task_description: '',
  });

  useEffect(() => {
    fetchConditions();
  }, [stepId]);

  const fetchConditions = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('canvas_cadence_conditions')
        .select('*')
        .eq('step_id', stepId)
        .order('sort_order', { ascending: true });

      if (error) throw error;
      setConditions(data || []);
    } catch (error) {
      console.error('Error fetching conditions:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddCondition = async () => {
    try {
      const { data, error } = await supabase
        .from('canvas_cadence_conditions')
        .insert({
          step_id: stepId,
          condition_type: newCondition.condition_type,
          wait_days: newCondition.wait_days,
          target_action: newCondition.target_action,
          target_step_id: newCondition.target_action === 'go_to_step' && newCondition.target_step_id ? newCondition.target_step_id : null,
          target_stage_name: newCondition.target_action === 'move_stage' ? newCondition.target_stage_name || null : null,
          task_description: newCondition.target_action === 'create_task' ? newCondition.task_description || null : null,
          sort_order: conditions.length,
        })
        .select()
        .single();

      if (error) throw error;
      setConditions(prev => [...prev, data]);
      setShowAdd(false);
      setNewCondition({
        condition_type: 'no_response',
        wait_days: 3,
        target_action: 'go_to_step',
        target_step_id: '',
        target_stage_name: '',
        task_description: '',
      });
      toast.success('Condição adicionada!');
    } catch (error) {
      console.error('Error adding condition:', error);
      toast.error('Erro ao adicionar condição');
    }
  };

  const handleDeleteCondition = async (id: string) => {
    try {
      const { error } = await supabase
        .from('canvas_cadence_conditions')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setConditions(prev => prev.filter(c => c.id !== id));
      toast.success('Condição removida!');
    } catch (error) {
      console.error('Error deleting condition:', error);
      toast.error('Erro ao remover condição');
    }
  };

  const getConditionLabel = (type: string) => CONDITION_TYPES.find(c => c.value === type)?.label || type;
  const getConditionIcon = (type: string) => CONDITION_TYPES.find(c => c.value === type)?.icon || '❓';
  const getActionLabel = (action: string) => TARGET_ACTIONS.find(a => a.value === action)?.label || action;

  const otherSteps = allSteps.filter(s => s.id !== stepId);

  if (loading) return null;

  return (
    <div className="space-y-3 mt-3 border-t border-border pt-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-foreground flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-primary" />
          Condições (IF/THEN)
        </h4>
        <Button variant="outline" size="sm" onClick={() => setShowAdd(!showAdd)}>
          <Plus className="h-3 w-3 mr-1" />
          Adicionar Condição
        </Button>
      </div>

      {/* Existing conditions */}
      {conditions.length > 0 && (
        <div className="space-y-2">
          {conditions.map(condition => {
            const targetStep = otherSteps.find(s => s.id === condition.target_step_id);
            return (
              <div key={condition.id} className="flex items-center gap-2 bg-secondary/30 rounded-lg p-2 text-sm">
                <span className="text-base">{getConditionIcon(condition.condition_type)}</span>
                <span className="text-muted-foreground">IF</span>
                <Badge variant="outline" className="text-xs">
                  {getConditionLabel(condition.condition_type)}
                </Badge>
                {condition.wait_days > 0 && (
                  <span className="text-xs text-muted-foreground">
                    após {condition.wait_days}d
                  </span>
                )}
                <ArrowRight className="h-3 w-3 text-muted-foreground" />
                <Badge variant="secondary" className="text-xs">
                  {getActionLabel(condition.target_action)}
                </Badge>
                {condition.target_action === 'go_to_step' && targetStep && (
                  <span className="text-xs text-muted-foreground">
                    → D{targetStep.day_number} ({targetStep.channel})
                  </span>
                )}
                {condition.target_action === 'move_stage' && condition.target_stage_name && (
                  <span className="text-xs text-muted-foreground">
                    → {condition.target_stage_name}
                  </span>
                )}
                {condition.target_action === 'create_task' && condition.task_description && (
                  <span className="text-xs text-muted-foreground truncate max-w-[150px]">
                    → {condition.task_description}
                  </span>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 ml-auto shrink-0"
                  onClick={() => handleDeleteCondition(condition.id)}
                >
                  <Trash2 className="h-3 w-3 text-destructive" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {/* Add condition form */}
      {showAdd && (
        <div className="bg-secondary/20 rounded-lg p-3 space-y-3 border border-border">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Condição</label>
              <Select value={newCondition.condition_type} onValueChange={v => setNewCondition(prev => ({ ...prev, condition_type: v }))}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONDITION_TYPES.map(ct => (
                    <SelectItem key={ct.value} value={ct.value}>
                      {ct.icon} {ct.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Dias de espera</label>
              <Input
                type="number"
                value={newCondition.wait_days}
                onChange={e => setNewCondition(prev => ({ ...prev, wait_days: parseInt(e.target.value) || 0 }))}
                className="h-8 text-xs"
                min={0}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium mb-1 block text-muted-foreground">Ação</label>
            <Select value={newCondition.target_action} onValueChange={v => setNewCondition(prev => ({ ...prev, target_action: v }))}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TARGET_ACTIONS.map(a => (
                  <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {newCondition.target_action === 'go_to_step' && otherSteps.length > 0 && (
            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Passo destino</label>
              <Select value={newCondition.target_step_id} onValueChange={v => setNewCondition(prev => ({ ...prev, target_step_id: v }))}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Selecione o passo" />
                </SelectTrigger>
                <SelectContent>
                  {otherSteps.map(s => (
                    <SelectItem key={s.id} value={s.id}>
                      D{s.day_number} - {s.channel} {s.subject ? `(${s.subject})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {newCondition.target_action === 'move_stage' && (
            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Nome do estágio</label>
              <Input
                value={newCondition.target_stage_name}
                onChange={e => setNewCondition(prev => ({ ...prev, target_stage_name: e.target.value }))}
                placeholder="Ex: No Response"
                className="h-8 text-xs"
              />
            </div>
          )}

          {newCondition.target_action === 'create_task' && (
            <div>
              <label className="text-xs font-medium mb-1 block text-muted-foreground">Descrição da tarefa</label>
              <Input
                value={newCondition.task_description}
                onChange={e => setNewCondition(prev => ({ ...prev, task_description: e.target.value }))}
                placeholder="Ex: Follow-up manual com o lead"
                className="h-8 text-xs"
              />
            </div>
          )}

          <div className="flex gap-2">
            <Button size="sm" onClick={handleAddCondition} className="text-xs h-7">
              Salvar Condição
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowAdd(false)} className="text-xs h-7">
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {conditions.length === 0 && !showAdd && (
        <p className="text-xs text-muted-foreground">
          Adicione condições para criar ramificações inteligentes no fluxo (ex: IF não respondeu após 3 dias → enviar próximo email).
        </p>
      )}
    </div>
  );
}
