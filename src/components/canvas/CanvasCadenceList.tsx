import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { 
  Plus, 
  Mail, 
  Phone, 
  Instagram, 
  Linkedin,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Edit2,
  Trash2,
  Copy,
  Files,
} from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { CadenceStepCopyVersions } from './CadenceStepCopyVersions';
import { CadenceStepConditions } from './CadenceStepConditions';

interface CadenceFlow {
  id: string;
  canvas_id: string;
  name: string;
  description: string | null;
  target_stage_id: string | null;
  is_active: boolean;
}

interface CadenceStep {
  id: string;
  cadence_flow_id: string;
  day_number: number;
  channel: string;
  action_type: string;
  subject: string | null;
  copy_template: string | null;
  call_script: string | null;
  notes: string | null;
  sort_order: number;
}

interface StageConfig {
  id: string;
  stage_name: string;
  stage_order: number;
}

interface CanvasCadenceListProps {
  canvasId: string;
  clientId: string;
  pipelineId: string;
}

const CHANNELS = [
  { value: 'email', label: 'Email', icon: Mail },
  { value: 'call', label: 'Ligação', icon: Phone },
  { value: 'instagram', label: 'Instagram', icon: Instagram },
  { value: 'linkedin', label: 'LinkedIn', icon: Linkedin },
  { value: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
];

const ACTION_TYPES = [
  { value: 'initial_contact', label: 'Contato Inicial' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'breakup', label: 'Breakup' },
  { value: 'call_script', label: 'Script de Ligação' },
  { value: 'social_touch', label: 'Toque Social' },
];

function getErrorDetails(error: unknown): { code: string | null; message: string } {
  if (typeof error !== 'object' || error === null) return { code: null, message: '' };
  return {
    code: 'code' in error && typeof error.code === 'string' ? error.code : null,
    message: 'message' in error && typeof error.message === 'string' ? error.message : '',
  };
}

const getChannelIcon = (channel: string) => {
  const ch = CHANNELS.find(c => c.value === channel);
  return ch?.icon || Mail;
};

export function CanvasCadenceList({ canvasId, clientId, pipelineId }: CanvasCadenceListProps) {
  const [loading, setLoading] = useState(true);
  const [flows, setFlows] = useState<CadenceFlow[]>([]);
  const [steps, setSteps] = useState<CadenceStep[]>([]);
  const [stages, setStages] = useState<StageConfig[]>([]);
  const [expandedFlows, setExpandedFlows] = useState<Set<string>>(new Set());
  const [expandedStepIds, setExpandedStepIds] = useState<Set<string>>(new Set());

  const STEP_PREVIEW_LENGTH = 120;

  const toggleStepExpand = (id: string) => {
    setExpandedStepIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const [showNewFlowDialog, setShowNewFlowDialog] = useState(false);
  const [showEditFlowDialog, setShowEditFlowDialog] = useState(false);
  const [showStepDialog, setShowStepDialog] = useState(false);
  const [selectedFlowId, setSelectedFlowId] = useState<string | null>(null);
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editingFlow, setEditingFlow] = useState<CadenceFlow | null>(null);
  const [newFlow, setNewFlow] = useState({ name: '', description: '', target_stage_id: '' });
  const [editFlowForm, setEditFlowForm] = useState({ name: '', description: '', target_stage_id: '' });
  const [stepForm, setStepForm] = useState<Partial<CadenceStep>>({
    day_number: 0,
    channel: 'email',
    action_type: 'initial_contact',
    subject: '',
    copy_template: '',
    call_script: '',
    notes: '',
  });

  const resetStepForm = () => {
    setStepForm({
      day_number: 0,
      channel: 'email',
      action_type: 'initial_contact',
      subject: '',
      copy_template: '',
      call_script: '',
      notes: '',
    });
    setEditingStepId(null);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch canvas stage configs
      const { data: fetchedStages, error: stagesError } = await supabase
        .from('canvas_stage_config')
        .select('id, stage_name, stage_order')
        .eq('canvas_id', canvasId)
        .order('stage_order', { ascending: true });

      if (stagesError) throw stagesError;
      let stagesData = fetchedStages;

      // If no canvas stages configured, auto-create from pipedrive_stages
      if (!stagesData || stagesData.length === 0) {
        const { data: pipedriveStages, error: psError } = await supabase
          .from('pipedrive_stages')
          .select('pipedrive_id, name, stage_order')
          .eq('client_id', clientId)
          .eq('pipeline_id', pipelineId)
          .eq('active_flag', true)
          .order('stage_order', { ascending: true });

        if (!psError && pipedriveStages && pipedriveStages.length > 0) {
          const inserts = pipedriveStages.map(ps => ({
            canvas_id: canvasId,
            pipedrive_stage_id: ps.pipedrive_id,
            stage_name: ps.name,
            stage_order: ps.stage_order ?? 0,
          }));

          const { data: created, error: createError } = await supabase
            .from('canvas_stage_config')
            .insert(inserts)
            .select('id, stage_name, stage_order');

          if (!createError && created) {
            stagesData = created;
          }
        }
      }

      setStages(stagesData || []);

      // Fetch cadence flows
      const { data: flowsData, error: flowsError } = await supabase
        .from('canvas_cadence_flows')
        .select('*')
        .eq('canvas_id', canvasId)
        .eq('is_active', true)
        .order('created_at', { ascending: true });

      if (flowsError) throw flowsError;
      setFlows(flowsData || []);

      if (flowsData && flowsData.length > 0) {
        const flowIds = flowsData.map(f => f.id);
        const { data: stepsData, error: stepsError } = await supabase
          .from('canvas_cadence_steps')
          .select('*')
          .in('cadence_flow_id', flowIds)
          .order('day_number', { ascending: true });

        if (stepsError) throw stepsError;
        setSteps(stepsData || []);
      } else {
        setSteps([]);
      }
    } catch (error) {
      console.error('Error fetching cadences:', error);
      toast.error('Erro ao carregar cadências');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [canvasId, clientId, pipelineId]);

  const toggleFlow = (flowId: string) => {
    setExpandedFlows(prev => {
      const newSet = new Set(prev);
      if (newSet.has(flowId)) {
        newSet.delete(flowId);
      } else {
        newSet.add(flowId);
      }
      return newSet;
    });
  };

  const handleCreateFlow = async () => {
    if (!newFlow.name.trim()) {
      toast.error('Nome é obrigatório');
      return;
    }

    if (!newFlow.target_stage_id) {
      toast.error('Selecione uma etapa do funil');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('canvas_cadence_flows')
        .insert({
          canvas_id: canvasId,
          name: newFlow.name,
          description: newFlow.description || null,
          target_stage_id: newFlow.target_stage_id,
        })
        .select()
        .single();

      if (error) throw error;

      setFlows(prev => [...prev, data]);
      setNewFlow({ name: '', description: '', target_stage_id: '' });
      setShowNewFlowDialog(false);
      toast.success('Fluxo de cadência criado!');
    } catch (error: unknown) {
      console.error('Error creating flow:', error);
      const details = getErrorDetails(error);
      if (details.code === '23503' && details.message.includes('target_stage_id')) {
        toast.error('Etapa do funil inválida. Selecione uma etapa configurada e tente novamente.');
      } else {
        toast.error('Erro ao criar fluxo');
      }
    }
  };

  const handleEditFlow = (flow: CadenceFlow) => {
    setEditingFlow(flow);
    setEditFlowForm({
      name: flow.name,
      description: flow.description || '',
      target_stage_id: flow.target_stage_id || '',
    });
    setShowEditFlowDialog(true);
  };

  const handleUpdateFlow = async () => {
    if (!editingFlow || !editFlowForm.name.trim()) {
      toast.error('Nome é obrigatório');
      return;
    }

    try {
      const { error } = await supabase
        .from('canvas_cadence_flows')
        .update({
          name: editFlowForm.name,
          description: editFlowForm.description || null,
          target_stage_id: editFlowForm.target_stage_id || null,
        })
        .eq('id', editingFlow.id);

      if (error) throw error;

      setFlows(prev => prev.map(f => 
        f.id === editingFlow.id 
          ? { ...f, name: editFlowForm.name, description: editFlowForm.description || null, target_stage_id: editFlowForm.target_stage_id || null }
          : f
      ));
      
      setShowEditFlowDialog(false);
      setEditingFlow(null);
      toast.success('Cadência atualizada!');
    } catch (error) {
      console.error('Error updating flow:', error);
      toast.error('Erro ao atualizar cadência');
    }
  };

  const handleDeleteFlow = async (flowId: string) => {
    try {
      // Delete all steps first
      const { error: stepsError } = await supabase
        .from('canvas_cadence_steps')
        .delete()
        .eq('cadence_flow_id', flowId);

      if (stepsError) throw stepsError;

      // Delete the flow
      const { error: flowError } = await supabase
        .from('canvas_cadence_flows')
        .delete()
        .eq('id', flowId);

      if (flowError) throw flowError;

      setFlows(prev => prev.filter(f => f.id !== flowId));
      setSteps(prev => prev.filter(s => s.cadence_flow_id !== flowId));
      toast.success('Cadência removida!');
    } catch (error) {
      console.error('Error deleting flow:', error);
      toast.error('Erro ao remover cadência');
    }
  };

  const handleSaveStep = async () => {
    if (!selectedFlowId) return;

    try {
      if (editingStepId) {
        // Update existing step
        const { error } = await supabase
          .from('canvas_cadence_steps')
          .update({
            day_number: stepForm.day_number || 0,
            channel: stepForm.channel || 'email',
            action_type: stepForm.action_type || 'initial_contact',
            subject: stepForm.subject || null,
            copy_template: stepForm.copy_template || null,
            call_script: stepForm.call_script || null,
            notes: stepForm.notes || null,
          })
          .eq('id', editingStepId);

        if (error) throw error;

        setSteps(prev => prev.map(s => 
          s.id === editingStepId 
            ? { ...s, ...stepForm } as CadenceStep
            : s
        ));
        toast.success('Passo atualizado!');
      } else {
        // Create new step
        const { data, error } = await supabase
          .from('canvas_cadence_steps')
          .insert({
            cadence_flow_id: selectedFlowId,
            day_number: stepForm.day_number || 0,
            channel: stepForm.channel || 'email',
            action_type: stepForm.action_type || 'initial_contact',
            subject: stepForm.subject || null,
            copy_template: stepForm.copy_template || null,
            call_script: stepForm.call_script || null,
            notes: stepForm.notes || null,
            sort_order: steps.filter(s => s.cadence_flow_id === selectedFlowId).length,
          })
          .select()
          .single();

        if (error) throw error;

        setSteps(prev => [...prev, data]);
        toast.success('Passo adicionado!');
      }

      resetStepForm();
      setShowStepDialog(false);
    } catch (error) {
      console.error('Error saving step:', error);
      toast.error('Erro ao salvar passo');
    }
  };

  const handleEditStep = (step: CadenceStep, flowId: string) => {
    setEditingStepId(step.id);
    setSelectedFlowId(flowId);
    setStepForm({
      day_number: step.day_number,
      channel: step.channel,
      action_type: step.action_type,
      subject: step.subject || '',
      copy_template: step.copy_template || '',
      call_script: step.call_script || '',
      notes: step.notes || '',
    });
    setShowStepDialog(true);
  };

  const handleDeleteStep = async (stepId: string) => {
    try {
      const { error } = await supabase
        .from('canvas_cadence_steps')
        .delete()
        .eq('id', stepId);

      if (error) throw error;

      setSteps(prev => prev.filter(s => s.id !== stepId));
      toast.success('Passo removido!');
    } catch (error) {
      console.error('Error deleting step:', error);
      toast.error('Erro ao remover passo');
    }
  };

  const handleCopyStepText = (step: CadenceStep) => {
    const textToCopy = step.copy_template || step.call_script;
    if (!textToCopy) {
      toast.error('Nenhum texto para copiar');
      return;
    }
    navigator.clipboard.writeText(textToCopy);
    toast.success('Texto copiado!');
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold text-foreground">Fluxos de Cadência</h3>
        <Dialog open={showNewFlowDialog} onOpenChange={setShowNewFlowDialog}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4 mr-2" />
              Nova Cadência
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Novo Fluxo de Cadência</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div>
                <label className="text-sm font-medium mb-1 block">Nome</label>
                <Input 
                  value={newFlow.name}
                  onChange={(e) => setNewFlow(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="Ex: New Clients (Outbound)"
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Etapa do Funil *</label>
                <Select 
                  value={newFlow.target_stage_id}
                  onValueChange={(v) => setNewFlow(prev => ({ ...prev, target_stage_id: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a etapa que esta cadência apoia" />
                  </SelectTrigger>
                  <SelectContent>
                    {stages.map(stage => (
                      <SelectItem key={stage.id} value={stage.id}>{stage.stage_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Descrição</label>
                <Textarea 
                  value={newFlow.description}
                  onChange={(e) => setNewFlow(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Objetivo deste fluxo de cadência"
                  rows={2}
                />
              </div>
              <Button onClick={handleCreateFlow} className="w-full">
                Criar Fluxo
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {flows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Mail className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">Nenhum Fluxo de Cadência</h3>
            <p className="text-muted-foreground mb-4">
              Crie fluxos de cadência com templates de email, scripts de ligação e mais
            </p>
            <Button onClick={() => setShowNewFlowDialog(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Criar Primeiro Fluxo
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {flows.map((flow) => {
            // Sort steps by day_number
            const flowSteps = steps
              .filter(s => s.cadence_flow_id === flow.id)
              .sort((a, b) => a.day_number - b.day_number);
            const isExpanded = expandedFlows.has(flow.id);

            return (
              <Collapsible key={flow.id} open={isExpanded}>
                <Card>
                  <CardHeader className="py-4">
                    <div className="flex items-center justify-between">
                      <CollapsibleTrigger asChild>
                        <div 
                          className="flex items-center gap-3 cursor-pointer hover:bg-secondary/50 transition-colors flex-1 -ml-2 -my-2 p-2 rounded"
                          onClick={() => toggleFlow(flow.id)}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-5 w-5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-5 w-5 text-muted-foreground" />
                          )}
                          <div>
                            <CardTitle className="text-base">{flow.name}</CardTitle>
                            {flow.description && (
                              <p className="text-sm text-muted-foreground mt-1">{flow.description}</p>
                            )}
                          </div>
                        </div>
                      </CollapsibleTrigger>
                      <div className="flex items-center gap-2">
                        {flow.target_stage_id && (
                          <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">
                            {stages.find(s => s.id === flow.target_stage_id)?.stage_name || 'Etapa'}
                          </Badge>
                        )}
                        <Badge variant="secondary">{flowSteps.length} passos</Badge>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-8 w-8"
                          onClick={() => handleEditFlow(flow)}
                        >
                          <Edit2 className="h-4 w-4 text-muted-foreground hover:text-primary" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Remover Cadência?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Esta ação irá remover a cadência "{flow.name}" e todos os seus passos. 
                                Esta ação não pode ser desfeita.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteFlow(flow.id)}>
                                Remover
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  </CardHeader>

                  <CollapsibleContent>
                    <CardContent className="border-t border-border pt-4">
                      {/* Timeline of steps */}
                      <div className="space-y-3">
                        {flowSteps.map((step, index) => {
                          const ChannelIcon = getChannelIcon(step.channel);
                          const actionLabel = ACTION_TYPES.find(a => a.value === step.action_type)?.label || step.action_type;

                          return (
                            <div key={step.id} className="flex gap-4 items-start">
                              {/* Day indicator */}
                              <div className="flex flex-col items-center">
                              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-medium text-primary">
                                  D{step.day_number >= 0 ? step.day_number : step.day_number}
                                </div>
                                {index < flowSteps.length - 1 && (
                                  <div className="w-px h-full min-h-[2rem] bg-border mt-2" />
                                )}
                              </div>

                              {/* Step content */}
                              <div className="flex-1 bg-secondary/30 rounded-lg p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <ChannelIcon className="h-4 w-4 text-primary" />
                                    <span className="font-medium text-sm">{CHANNELS.find(c => c.value === step.channel)?.label}</span>
                                    <Badge variant="outline" className="text-xs">{actionLabel}</Badge>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {(step.copy_template || step.call_script) && (
                                      <Button 
                                        variant="ghost" 
                                        size="icon" 
                                        className="h-6 w-6"
                                        onClick={() => handleCopyStepText(step)}
                                      >
                                        <Copy className="h-3 w-3 text-muted-foreground hover:text-primary" />
                                      </Button>
                                    )}
                                    <Button 
                                      variant="ghost" 
                                      size="icon" 
                                      className="h-6 w-6"
                                      onClick={() => handleEditStep(step, flow.id)}
                                    >
                                      <Edit2 className="h-3 w-3 text-muted-foreground hover:text-primary" />
                                    </Button>
                                    <Button 
                                      variant="ghost" 
                                      size="icon" 
                                      className="h-6 w-6"
                                      onClick={() => handleDeleteStep(step.id)}
                                    >
                                      <Trash2 className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                                    </Button>
                                  </div>
                                </div>

                                {step.subject && (
                                  <p className="text-sm font-medium">{step.subject}</p>
                                )}

                                {step.copy_template && (() => {
                                  const text = step.copy_template!;
                                  const needsTruncation = text.length > STEP_PREVIEW_LENGTH;
                                  const isExpanded = expandedStepIds.has(`copy-${step.id}`);
                                  const displayText = needsTruncation && !isExpanded
                                    ? text.slice(0, STEP_PREVIEW_LENGTH).trimEnd() + '…'
                                    : text;
                                  return (
                                    <div className="bg-background/50 p-2 rounded">
                                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">{displayText}</p>
                                      {needsTruncation && (
                                        <Button variant="link" size="sm" className="h-auto p-0 mt-1 text-xs text-primary" onClick={() => toggleStepExpand(`copy-${step.id}`)}>
                                          {isExpanded ? (<>Ver menos <ChevronUp className="h-3 w-3 ml-0.5" /></>) : (<>Ver mais <ChevronDown className="h-3 w-3 ml-0.5" /></>)}
                                        </Button>
                                      )}
                                    </div>
                                  );
                                })()}

                                {step.call_script && (() => {
                                  const text = step.call_script!;
                                  const needsTruncation = text.length > STEP_PREVIEW_LENGTH;
                                  const isExpanded = expandedStepIds.has(`script-${step.id}`);
                                  const displayText = needsTruncation && !isExpanded
                                    ? text.slice(0, STEP_PREVIEW_LENGTH).trimEnd() + '…'
                                    : text;
                                  return (
                                    <div className="bg-primary/5 p-2 rounded">
                                      <p className="text-xs font-medium text-primary mb-1">Script:</p>
                                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">{displayText}</p>
                                      {needsTruncation && (
                                        <Button variant="link" size="sm" className="h-auto p-0 mt-1 text-xs text-primary" onClick={() => toggleStepExpand(`script-${step.id}`)}>
                                          {isExpanded ? (<>Ver menos <ChevronUp className="h-3 w-3 ml-0.5" /></>) : (<>Ver mais <ChevronDown className="h-3 w-3 ml-0.5" /></>)}
                                        </Button>
                                      )}
                                    </div>
                                  );
                                })()}

                                {step.notes && (
                                  <p className="text-xs text-muted-foreground italic">{step.notes}</p>
                                )}

                                {/* Copy Versions - Collapsible */}
                                {step.channel !== 'call' && (
                                  <Collapsible>
                                    <CollapsibleTrigger className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors py-1 group">
                                      <ChevronRight className="h-3 w-3 transition-transform group-data-[state=open]:rotate-90" />
                                      <Files className="h-3 w-3" />
                                      Versões de Copy
                                    </CollapsibleTrigger>
                                    <CollapsibleContent>
                                      <CadenceStepCopyVersions stepId={step.id} channel={step.channel} />
                                    </CollapsibleContent>
                                  </Collapsible>
                                )}

                                {/* Conditional Branching - Collapsible */}
                                <Collapsible>
                                  <CollapsibleTrigger className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors py-1 group">
                                    <ChevronRight className="h-3 w-3 transition-transform group-data-[state=open]:rotate-90" />
                                    Condições (IF/THEN)
                                  </CollapsibleTrigger>
                                  <CollapsibleContent>
                                    <CadenceStepConditions stepId={step.id} allSteps={flowSteps} />
                                  </CollapsibleContent>
                                </Collapsible>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Add step button */}
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className="mt-4"
                        onClick={() => {
                          resetStepForm();
                          setSelectedFlowId(flow.id);
                          setShowStepDialog(true);
                        }}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Adicionar Passo
                      </Button>
                    </CardContent>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            );
          })}
        </div>
      )}

      {/* Edit Flow Dialog */}
      <Dialog open={showEditFlowDialog} onOpenChange={(open) => {
        setShowEditFlowDialog(open);
        if (!open) setEditingFlow(null);
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Cadência</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <label className="text-sm font-medium mb-1 block">Nome</label>
              <Input 
                value={editFlowForm.name}
                onChange={(e) => setEditFlowForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Ex: New Clients (Outbound)"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Etapa do Funil</label>
              <Select 
                value={editFlowForm.target_stage_id}
                onValueChange={(v) => setEditFlowForm(prev => ({ ...prev, target_stage_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a etapa que esta cadência apoia" />
                </SelectTrigger>
                <SelectContent>
                  {stages.map(stage => (
                    <SelectItem key={stage.id} value={stage.id}>{stage.stage_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Descrição</label>
              <Textarea 
                value={editFlowForm.description}
                onChange={(e) => setEditFlowForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Objetivo deste fluxo de cadência"
                rows={2}
              />
            </div>
            <Button onClick={handleUpdateFlow} className="w-full">
              Salvar Alterações
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Step Dialog (Create/Edit) */}
      <Dialog open={showStepDialog} onOpenChange={(open) => {
        setShowStepDialog(open);
        if (!open) resetStepForm();
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingStepId ? 'Editar Passo da Cadência' : 'Novo Passo da Cadência'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4 max-h-[60vh] overflow-y-auto">
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="text-sm font-medium mb-1 block">Dia</label>
                <Input 
                  type="number"
                  value={stepForm.day_number ?? 0}
                  onChange={(e) => setStepForm(prev => ({ ...prev, day_number: parseInt(e.target.value) || 0 }))}
                  placeholder="Ex: -1 para antes, 1 para depois"
                />
                <p className="text-xs text-muted-foreground mt-1">Use negativos para antes (D-1)</p>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Canal</label>
                <Select 
                  value={stepForm.channel}
                  onValueChange={(v) => setStepForm(prev => ({ ...prev, channel: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHANNELS.map(ch => (
                      <SelectItem key={ch.value} value={ch.value}>{ch.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Tipo</label>
                <Select 
                  value={stepForm.action_type}
                  onValueChange={(v) => setStepForm(prev => ({ ...prev, action_type: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACTION_TYPES.map(at => (
                      <SelectItem key={at.value} value={at.value}>{at.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {(stepForm.channel === 'email' || stepForm.channel === 'linkedin') && (
              <div>
                <label className="text-sm font-medium mb-1 block">Assunto</label>
                <Input 
                  value={stepForm.subject || ''}
                  onChange={(e) => setStepForm(prev => ({ ...prev, subject: e.target.value }))}
                  placeholder="Assunto do email"
                />
              </div>
            )}

            {stepForm.channel !== 'call' && (
              <div>
                <label className="text-sm font-medium mb-1 block">Template de Copy</label>
                <Textarea 
                  value={stepForm.copy_template || ''}
                  onChange={(e) => setStepForm(prev => ({ ...prev, copy_template: e.target.value }))}
                  placeholder="Template da mensagem..."
                  rows={4}
                />
              </div>
            )}

            {stepForm.channel === 'call' && (
              <div>
                <label className="text-sm font-medium mb-1 block">Script de Ligação</label>
                <Textarea 
                  value={stepForm.call_script || ''}
                  onChange={(e) => setStepForm(prev => ({ ...prev, call_script: e.target.value }))}
                  placeholder="Pontos principais da ligação..."
                  rows={4}
                />
              </div>
            )}

            <div>
              <label className="text-sm font-medium mb-1 block">Notas</label>
              <Input 
                value={stepForm.notes || ''}
                onChange={(e) => setStepForm(prev => ({ ...prev, notes: e.target.value }))}
                placeholder="Observações adicionais"
              />
            </div>

            <Button onClick={handleSaveStep} className="w-full">
              {editingStepId ? 'Salvar Alterações' : 'Adicionar Passo'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
