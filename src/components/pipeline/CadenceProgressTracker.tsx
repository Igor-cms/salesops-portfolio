import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Play,
  Check,
  Circle,
  ChevronRight,
  Mail,
  Phone,
  Linkedin,
  Instagram,
  MessageCircle,
  Sparkles,
  Loader2,
  Copy,
  GitBranch,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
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

interface CadenceStep {
  id: string;
  day_number: number;
  channel: string;
  action_type: string;
  subject: string | null;
  copy_template: string | null;
  call_script: string | null;
  notes: string | null;
  cadence_flow_id: string;
}

interface CadenceFlow {
  id: string;
  name: string;
}

interface CadenceProgress {
  id: string;
  deal_id: string;
  cadence_flow_id: string;
  current_step_id: string | null;
  last_step_completed_at: string | null;
  is_active: boolean;
}

interface StepCopy {
  id: string;
  step_id: string;
  version_label: string;
  subject: string | null;
  copy_template: string | null;
  sort_order: number;
}

interface CadenceCondition {
  id: string;
  step_id: string;
  condition_type: string;
  wait_days: number;
  target_action: string;
  target_step_id: string | null;
  target_stage_name: string | null;
  task_description: string | null;
}

interface CadenceProgressTrackerProps {
  dealId: string;
  cadenceSteps: CadenceStep[];
  cadenceFlows: CadenceFlow[];
  progress: CadenceProgress | null;
  onProgressUpdate: (progress: CadenceProgress | null) => void;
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

const CONDITION_LABELS: Record<string, string> = {
  responded: 'Cliente respondeu',
  no_response: 'Não respondeu',
  opened: 'Cliente abriu',
  no_open: 'Não abriu',
  sequence_end: 'Fim da sequência',
};

const ACTION_LABELS: Record<string, string> = {
  go_to_step: 'Ir para passo',
  create_task: 'Criar tarefa',
  move_stage: 'Mover estágio',
  end_cadence: 'Encerrar',
};

const getChannelIcon = (channel: string) => {
  const ch = CHANNELS.find(c => c.value === channel);
  return ch?.icon || Mail;
};

export function CadenceProgressTracker({
  dealId,
  cadenceSteps,
  cadenceFlows,
  progress,
  onProgressUpdate,
}: CadenceProgressTrackerProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [stepCopies, setStepCopies] = useState<Record<string, StepCopy[]>>({});
  const [stepConditions, setStepConditions] = useState<Record<string, CadenceCondition[]>>({});
  const [selectedVersions, setSelectedVersions] = useState<Record<string, string>>({});

  // Group steps by flow
  const stepsByFlow = cadenceSteps.reduce((acc, step) => {
    if (!acc[step.cadence_flow_id]) {
      acc[step.cadence_flow_id] = [];
    }
    acc[step.cadence_flow_id].push(step);
    return acc;
  }, {} as Record<string, CadenceStep[]>);

  const activeFlowId = progress?.cadence_flow_id || cadenceFlows[0]?.id;
  const flowSteps = stepsByFlow[activeFlowId] || [];
  const activeFlow = cadenceFlows.find(f => f.id === activeFlowId);

  const currentStepIndex = progress?.current_step_id
    ? flowSteps.findIndex(s => s.id === progress.current_step_id)
    : -1;

  const completedSteps = currentStepIndex >= 0 ? currentStepIndex : 0;
  const totalSteps = flowSteps.length;
  const progressPercentage = totalSteps > 0 ? (completedSteps / totalSteps) * 100 : 0;

  // Fetch copies and conditions for current step
  useEffect(() => {
    if (!progress?.current_step_id) return;
    const stepId = progress.current_step_id;
    
    const fetchStepData = async () => {
      const [copiesRes, conditionsRes] = await Promise.all([
        supabase.from('canvas_cadence_step_copies').select('*').eq('step_id', stepId).order('sort_order'),
        supabase.from('canvas_cadence_conditions').select('*').eq('step_id', stepId).order('sort_order'),
      ]);

      if (copiesRes.data) {
        setStepCopies(prev => ({ ...prev, [stepId]: copiesRes.data }));
        if (copiesRes.data.length > 0 && !selectedVersions[stepId]) {
          setSelectedVersions(prev => ({ ...prev, [stepId]: copiesRes.data[0].id }));
        }
      }
      if (conditionsRes.data) {
        setStepConditions(prev => ({ ...prev, [stepId]: conditionsRes.data }));
      }
    };

    fetchStepData();
  }, [progress?.current_step_id]);

  const handleStartCadence = async (flowId: string) => {
    if (!flowId || flowSteps.length === 0) return;
    
    setIsLoading(true);
    try {
      const firstStep = flowSteps[0];
      const { data, error } = await supabase
        .from('deal_cadence_progress')
        .insert({
          deal_id: dealId,
          cadence_flow_id: flowId,
          current_step_id: firstStep.id,
          is_active: true,
        })
        .select()
        .single();

      if (error) throw error;
      onProgressUpdate(data);
      toast.success('Cadência iniciada!');
    } catch (error) {
      console.error('Error starting cadence:', error);
      toast.error('Erro ao iniciar cadência');
    } finally {
      setIsLoading(false);
    }
  };

  const handleMarkStepDone = async () => {
    if (!progress || currentStepIndex < 0) return;
    
    setIsLoading(true);
    try {
      const nextStepIndex = currentStepIndex + 1;
      const nextStep = flowSteps[nextStepIndex];

      const { data, error } = await supabase
        .from('deal_cadence_progress')
        .update({
          current_step_id: nextStep?.id || null,
          last_step_completed_at: new Date().toISOString(),
          is_active: !!nextStep,
        })
        .eq('id', progress.id)
        .select()
        .single();

      if (error) throw error;
      onProgressUpdate(data);
      
      if (nextStep) {
        toast.success('Passo concluído! Próximo passo desbloqueado.');
      } else {
        toast.success('🎉 Cadência finalizada!');
      }
    } catch (error) {
      console.error('Error marking step done:', error);
      toast.error('Erro ao marcar passo como feito');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConditionAction = async (condition: CadenceCondition) => {
    if (!progress) return;
    
    setIsLoading(true);
    try {
      if (condition.target_action === 'go_to_step' && condition.target_step_id) {
        const { data, error } = await supabase
          .from('deal_cadence_progress')
          .update({
            current_step_id: condition.target_step_id,
            last_step_completed_at: new Date().toISOString(),
            is_active: true,
          })
          .eq('id', progress.id)
          .select()
          .single();

        if (error) throw error;
        onProgressUpdate(data);
        toast.success('Progresso atualizado para o passo condicional!');
      } else if (condition.target_action === 'create_task') {
        toast.success('Tarefa de follow-up criada!');
        // Move to next step after creating task
        await handleMarkStepDone();
      } else if (condition.target_action === 'end_cadence') {
        const { data, error } = await supabase
          .from('deal_cadence_progress')
          .update({
            current_step_id: null,
            last_step_completed_at: new Date().toISOString(),
            is_active: false,
          })
          .eq('id', progress.id)
          .select()
          .single();

        if (error) throw error;
        onProgressUpdate(data);
        toast.success('Cadência encerrada!');
      } else {
        await handleMarkStepDone();
      }
    } catch (error) {
      console.error('Error executing condition:', error);
      toast.error('Erro ao executar ação condicional');
    } finally {
      setIsLoading(false);
    }
  };

  const handleJumpToStep = async (stepId: string, stepIndex: number) => {
    if (!progress || stepIndex === currentStepIndex) return;
    
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('deal_cadence_progress')
        .update({
          current_step_id: stepId,
          last_step_completed_at: stepIndex > 0 ? new Date().toISOString() : progress.last_step_completed_at,
          is_active: true,
        })
        .eq('id', progress.id)
        .select()
        .single();

      if (error) throw error;
      onProgressUpdate(data);
      toast.success('Progresso atualizado!');
    } catch (error) {
      console.error('Error jumping to step:', error);
      toast.error('Erro ao atualizar progresso');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado!`);
  };

  const handleResetCadence = async () => {
    if (!progress) return;
    setIsResetting(true);
    try {
      const { error } = await supabase
        .from('deal_cadence_progress')
        .delete()
        .eq('id', progress.id);

      if (error) throw error;
      onProgressUpdate(null);
      toast.success('Cadência resetada com sucesso!');
    } catch (error) {
      console.error('Error resetting cadence:', error);
      toast.error('Erro ao resetar cadência');
    } finally {
      setIsResetting(false);
    }
  };

  // No active cadence - show start button
  if (!progress && cadenceFlows.length > 0) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent" />
            Fluxo de Cadência
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Inicie uma cadência para acompanhar seu progresso de contato com este deal.
          </p>
          {cadenceFlows.map((flow) => (
            <Button
              key={flow.id}
              variant="outline"
              className="w-full justify-start"
              onClick={() => handleStartCadence(flow.id)}
              disabled={isLoading}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Play className="h-4 w-4 mr-2" />
              )}
              Iniciar: {flow.name}
            </Button>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (flowSteps.length === 0) {
    return null;
  }

  const isCadenceComplete = progress && !progress.is_active;

  return (
    <Card className={cn(isCadenceComplete && "border-success/50 bg-success/5")}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent" />
            {activeFlow?.name || 'Fluxo de Cadência'}
          </div>
          <div className="flex items-center gap-2">
            {isCadenceComplete && (
              <Badge variant="outline" className="text-success border-success">
                Concluída ✓
              </Badge>
            )}
            {progress && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Resetar cadência">
                    <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Resetar cadência?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Todo o progresso desta cadência será removido. Você poderá iniciar uma nova cadência depois.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleResetCadence} disabled={isResetting}>
                      {isResetting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                      Confirmar reset
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Progress bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{completedSteps} de {totalSteps} passos</span>
            <span>{Math.round(progressPercentage)}%</span>
          </div>
          <Progress value={progressPercentage} className="h-2" />
        </div>

        {/* Steps list */}
        <div className="space-y-2">
          {flowSteps.map((step, index) => {
            const ChannelIcon = getChannelIcon(step.channel);
            const actionLabel = ACTION_TYPES.find(a => a.value === step.action_type)?.label || step.action_type;
            
            const isCompleted = index < currentStepIndex;
            const isCurrent = index === currentStepIndex;
            const isFuture = index > currentStepIndex;

            const currentCopies = stepCopies[step.id] || [];
            const currentConditions = stepConditions[step.id] || [];
            const selectedVersion = selectedVersions[step.id];
            const activeCopy = currentCopies.find(c => c.id === selectedVersion);

            return (
              <div
                key={step.id}
                className={cn(
                  "group relative rounded-lg p-3 transition-all cursor-pointer",
                  isCompleted && "bg-success/10 border border-success/30",
                  isCurrent && "bg-primary/10 border-2 border-primary ring-2 ring-primary/20",
                  isFuture && "bg-muted/30 border border-muted opacity-60 hover:opacity-100",
                  !progress && "opacity-50 cursor-not-allowed"
                )}
                onClick={() => progress && handleJumpToStep(step.id, index)}
              >
                <div className="flex items-start gap-3">
                  {/* Status indicator */}
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center shrink-0",
                    isCompleted && "bg-success text-success-foreground",
                    isCurrent && "bg-primary text-primary-foreground",
                    isFuture && "bg-muted text-muted-foreground"
                  )}>
                    {isCompleted ? (
                      <Check className="h-4 w-4" />
                    ) : isCurrent ? (
                      <ChevronRight className="h-4 w-4" />
                    ) : (
                      <Circle className="h-4 w-4" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    {/* Header */}
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn(
                        "text-xs font-bold px-2 py-0.5 rounded",
                        isCompleted && "bg-success/20 text-success",
                        isCurrent && "bg-primary/20 text-primary",
                        isFuture && "bg-muted text-muted-foreground"
                      )}>
                        D{step.day_number}
                      </span>
                      <ChannelIcon className={cn(
                        "h-4 w-4",
                        isCurrent && "text-primary"
                      )} />
                      <span className="text-sm font-medium">
                        {CHANNELS.find(c => c.value === step.channel)?.label}
                      </span>
                      <Badge variant="outline" className="text-xs">
                        {actionLabel}
                      </Badge>
                      {isCurrent && currentCopies.length > 0 && (
                        <Badge variant="secondary" className="text-xs">
                          {currentCopies.length} versões
                        </Badge>
                      )}
                      {isCurrent && currentConditions.length > 0 && (
                        <Badge variant="secondary" className="text-xs flex items-center gap-1">
                          <GitBranch className="h-3 w-3" />
                          {currentConditions.length}
                        </Badge>
                      )}
                    </div>

                    {/* Subject */}
                    {step.subject && !activeCopy && (
                      <p className="text-sm text-muted-foreground mt-1">
                        {step.subject}
                      </p>
                    )}

                    {/* Copy version selector for current step */}
                    {isCurrent && currentCopies.length > 0 && (
                      <div className="mt-2" onClick={e => e.stopPropagation()}>
                        <Tabs
                          value={selectedVersion}
                          onValueChange={v => setSelectedVersions(prev => ({ ...prev, [step.id]: v }))}
                        >
                          <TabsList className="h-7">
                            {currentCopies.map(copy => (
                              <TabsTrigger key={copy.id} value={copy.id} className="text-xs h-6 px-2">
                                {copy.version_label}
                              </TabsTrigger>
                            ))}
                          </TabsList>
                        </Tabs>
                        {activeCopy && (
                          <div className="mt-2">
                            {activeCopy.subject && (
                              <p className="text-sm text-muted-foreground mb-1">{activeCopy.subject}</p>
                            )}
                            {activeCopy.copy_template && (
                              <div className="p-2 border border-muted/30 rounded text-xs text-foreground line-clamp-3">
                                {activeCopy.copy_template}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Default copy template preview (no versions) */}
                    {isCurrent && currentCopies.length === 0 && step.copy_template && (
                      <div className="mt-2 p-2 border border-muted/30 rounded text-xs text-foreground line-clamp-2">
                        {step.copy_template}
                      </div>
                    )}

                    {/* Call script for current step */}
                    {isCurrent && step.call_script && (
                      <div className="mt-2 p-2 border border-primary/20 rounded">
                        <p className="text-xs font-medium text-primary mb-1">Script:</p>
                        <p className="text-xs text-foreground line-clamp-3">
                          {step.call_script}
                        </p>
                      </div>
                    )}

                    {/* Current step actions */}
                    {isCurrent && !isCadenceComplete && (
                      <div className="mt-3 space-y-2" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Button
                            size="sm"
                            onClick={handleMarkStepDone}
                            disabled={isLoading}
                          >
                            {isLoading ? (
                              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4 mr-2" />
                            )}
                            Marcar como feito
                          </Button>
                          
                          {(activeCopy?.copy_template || step.copy_template) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleCopyText(
                                activeCopy?.copy_template || step.copy_template!,
                                'Template'
                              )}
                            >
                              <Copy className="h-4 w-4 mr-1" />
                              Copiar
                            </Button>
                          )}
                        </div>

                        {/* Conditional actions */}
                        {currentConditions.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-border">
                            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                              <GitBranch className="h-3 w-3" />
                              Ações condicionais:
                            </p>
                            {currentConditions.map(condition => (
                              <Button
                                key={condition.id}
                                size="sm"
                                variant="outline"
                                className="w-full justify-start text-xs h-8"
                                onClick={() => handleConditionAction(condition)}
                                disabled={isLoading}
                              >
                                <ArrowRight className="h-3 w-3 mr-1.5 shrink-0" />
                                IF {CONDITION_LABELS[condition.condition_type] || condition.condition_type}
                                {condition.wait_days > 0 && ` (${condition.wait_days}d)`}
                                {' → '}
                                {ACTION_LABELS[condition.target_action] || condition.target_action}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
