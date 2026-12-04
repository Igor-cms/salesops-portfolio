import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { 
  Target, Users, DollarSign, Calendar,
  Plus, Trash2, ChevronDown, ChevronRight, Save, User,
  Percent, Hash, ListTodo, TrendingUp
} from 'lucide-react';

interface TeamMember {
  id: string;
  full_name: string;
  email: string;
}

interface Planning {
  id: string;
  revenue_target: number | null;
  aov_target: number | null;
}

interface Allocation {
  id?: string;
  user_id: string;
  allocation_type: 'percentage' | 'fixed';
  revenue_allocation: number;
  revenue_allocation_percent: number;
  meetings_allocation: number;
  meetings_allocation_percent: number;
  notes?: string;
  tasks: Task[];
  user?: TeamMember;
}

interface Task {
  id?: string;
  task_name: string;
  task_type: 'number' | 'currency' | 'percentage';
  target_value: number;
  actual_value: number;
  contributes_to: string | null;
  tracking_mode: 'auto' | 'manual';
  sort_order: number;
  is_new?: boolean;
}

interface PlanningGoalAllocationProps {
  clientId: string;
  planning: Planning | null;
  teamMembers: TeamMember[];
  isManager: boolean;
  currency?: string;
  onRefresh: () => void;
}

const TASK_TYPES = [
  { value: 'number', label: 'Número', icon: Hash },
  { value: 'currency', label: 'Moeda', icon: DollarSign },
  { value: 'percentage', label: 'Percentual (%)', icon: Percent },
];

function taskTypeFromValue(value: string): Task['task_type'] {
  if (value === 'currency' || value === 'percentage' || value === 'number') return value;
  return 'number';
}

const CONTRIBUTES_OPTIONS = [
  { value: 'none', label: 'Nenhum (Independente)' },
  { value: 'revenue', label: 'Contribui para Receita' },
  { value: 'meetings', label: 'Contribui para Reuniões Marcadas' },
];

function getErrorMessage(error: unknown): string | undefined {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return undefined;
}

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const getMonthName = (month: number) => MONTH_NAMES[month - 1] || '';

const formatTaskValueForDescription = (value: number, taskType: string, currency: string) => {
  if (taskType === 'currency') {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(value);
  }
  if (taskType === 'percentage') {
    return `${value}%`;
  }
  return value.toString();
};

export function PlanningGoalAllocation({ 
  clientId, 
  planning, 
  teamMembers, 
  isManager,
  currency = 'BRL',
  onRefresh 
}: PlanningGoalAllocationProps) {
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedUsers, setExpandedUsers] = useState<Set<string>>(new Set());
  const [savingUsers, setSavingUsers] = useState<Set<string>>(new Set());
  const [actuals, setActuals] = useState<Record<string, { revenue: number; meetings: number }>>({});

  useEffect(() => {
    if (planning?.id) {
      fetchAllocations();
      fetchActuals();
    } else {
      setIsLoading(false);
    }
  }, [planning?.id, clientId]);

  const fetchAllocations = async () => {
    if (!planning?.id) return;
    setIsLoading(true);

    const { data: allocData, error: allocError } = await supabase
      .from('user_goal_allocations')
      .select('*')
      .eq('planning_id', planning.id);

    if (allocError) {
      console.error('Error fetching allocations:', allocError);
      setIsLoading(false);
      return;
    }

    // Fetch tasks for each allocation
    const allocationsWithTasks: Allocation[] = await Promise.all(
      (allocData || []).map(async (alloc) => {
        const { data: tasksData } = await supabase
          .from('user_goal_tasks')
          .select('*')
          .eq('allocation_id', alloc.id)
          .eq('is_active', true)
          .order('sort_order');

        const member = teamMembers.find(m => m.id === alloc.user_id);
        return {
          ...alloc,
          allocation_type: alloc.allocation_type as 'percentage' | 'fixed',
          tasks: (tasksData || []).map(t => ({
            ...t,
            task_type: t.task_type as 'number' | 'currency' | 'percentage',
            tracking_mode: t.tracking_mode as 'auto' | 'manual',
          })),
          user: member,
        };
      })
    );

    setAllocations(allocationsWithTasks);
    setIsLoading(false);
  };

  const fetchActuals = async () => {
    if (!planning?.id) return;

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];

    const newActuals: Record<string, { revenue: number; meetings: number }> = {};

    for (const member of teamMembers) {
      // Get user's email for Pipedrive matching
      const { data: profile } = await supabase
        .from('profiles')
        .select('email')
        .eq('id', member.id)
        .single();

      let revenue = 0;
      let meetings = 0;

      if (profile?.email) {
        // Fetch deals won
        const { data: deals } = await supabase
          .from('pipedrive_deals')
          .select('amount')
          .eq('client_id', clientId)
          .eq('owner_email', profile.email)
          .eq('status', 'won')
          .gte('won_date', monthStart)
          .lte('won_date', monthEnd);

        revenue = deals?.reduce((sum, d) => sum + (Number(d.amount) || 0), 0) || 0;
      }

      // Fetch meetings booked
      const { data: meetingsData } = await supabase
        .from('meetings')
        .select('id')
        .eq('client_id', clientId)
        .eq('performer_user_id', member.id)
        .gte('scheduled_at', monthStart)
        .lte('scheduled_at', monthEnd);

      meetings = meetingsData?.length || 0;

      newActuals[member.id] = { revenue, meetings };
    }

    setActuals(newActuals);
  };

  const handleAddAllocation = (userId: string) => {
    const member = teamMembers.find(m => m.id === userId);
    const newAllocation: Allocation = {
      user_id: userId,
      allocation_type: 'fixed',
      revenue_allocation: 0,
      revenue_allocation_percent: 0,
      meetings_allocation: 0,
      meetings_allocation_percent: 0,
      tasks: [],
      user: member,
    };
    setAllocations([...allocations, newAllocation]);
    setExpandedUsers(new Set([...expandedUsers, userId]));
  };

  const handleUpdateAllocation = <K extends keyof Allocation,>(
    userId: string,
    field: K,
    value: Allocation[K],
  ) => {
    setAllocations(allocations.map(a => 
      a.user_id === userId ? { ...a, [field]: value } : a
    ));
  };

  const handleAddTask = (userId: string) => {
    setAllocations(allocations.map(a => {
      if (a.user_id !== userId) return a;
      return {
        ...a,
        tasks: [
          ...a.tasks,
          {
            task_name: '',
            task_type: 'number' as const,
            target_value: 0,
            actual_value: 0,
            contributes_to: null,
            tracking_mode: 'manual' as const,
            sort_order: a.tasks.length,
            is_new: true,
          }
        ]
      };
    }));
  };

  const handleUpdateTask = <K extends keyof Task,>(
    userId: string,
    taskIndex: number,
    field: K,
    value: Task[K],
  ) => {
    setAllocations(allocations.map(a => {
      if (a.user_id !== userId) return a;
      const newTasks = [...a.tasks];
      newTasks[taskIndex] = { ...newTasks[taskIndex], [field]: value };
      return { ...a, tasks: newTasks };
    }));
  };

  const handleRemoveTask = (userId: string, taskIndex: number) => {
    setAllocations(allocations.map(a => {
      if (a.user_id !== userId) return a;
      return { ...a, tasks: a.tasks.filter((_, i) => i !== taskIndex) };
    }));
  };

  const syncGoalTaskToTasks = async (
    goalTaskId: string,
    taskName: string,
    targetValue: number,
    actualValue: number,
    contributesTo: string | null,
    taskType: string,
    userId: string,
    month: number,
    year: number
  ) => {
    // Check if task already exists for this goal_task
    const { data: existingTask } = await supabase
      .from('tasks')
      .select('id')
      .eq('goal_task_id', goalTaskId)
      .maybeSingle();

    const contributesLabel = contributesTo 
      ? CONTRIBUTES_OPTIONS.find(o => o.value === contributesTo)?.label || 'Independente'
      : 'Independente';

    const description = `📊 Tarefa de Apoio - Metas de ${getMonthName(month)}/${year}\nMeta: ${formatTaskValueForDescription(targetValue, taskType, currency)}\nContribui para: ${contributesLabel}`;

    const taskData = {
      title: taskName,
      description,
      assigned_to: userId,
      client_id: clientId,
      priority: 'medium',
      status: actualValue >= targetValue && targetValue > 0 ? 'completed' : 'pending',
      goal_task_id: goalTaskId,
    };

    if (existingTask) {
      const { error } = await supabase.from('tasks').update(taskData).eq('id', existingTask.id);
      if (error) throw new Error(`Tarefa de apoio "${taskName}": ${error.message}`);
    } else {
      const { error } = await supabase.from('tasks').insert(taskData);
      if (error) throw new Error(`Tarefa de apoio "${taskName}": ${error.message}`);
    }
  };

  const handleSaveAllocation = async (userId: string) => {
    if (!planning?.id) {
      toast.error('Sem planejamento mensal para este cliente — crie o planejamento antes de salvar as metas.');
      return;
    }

    const allocation = allocations.find(a => a.user_id === userId);
    if (!allocation) {
      toast.error('Alocação não encontrada — recarregue a página e tente de novo.');
      return;
    }

    setSavingUsers(new Set([...savingUsers, userId]));

    // Get current month/year from planning
    const now = new Date();
    const planningMonth = now.getMonth() + 1;
    const planningYear = now.getFullYear();

    try {
      // Upsert allocation
      const { data: allocResult, error: allocError } = await supabase
        .from('user_goal_allocations')
        .upsert({
          id: allocation.id,
          planning_id: planning.id,
          user_id: userId,
          client_id: clientId,
          allocation_type: allocation.allocation_type,
          revenue_allocation: allocation.revenue_allocation,
          revenue_allocation_percent: allocation.revenue_allocation_percent,
          meetings_allocation: allocation.meetings_allocation,
          meetings_allocation_percent: allocation.meetings_allocation_percent,
          notes: allocation.notes || null,
        }, { onConflict: 'planning_id,user_id' })
        .select()
        .single();

      if (allocError) throw allocError;

      // Save tasks and sync to tasks table
      for (const task of allocation.tasks) {
        if (!task.task_name.trim()) continue;

        let savedTaskId = task.id;

        if (task.is_new || !task.id) {
          // Erros aqui eram engolidos (sem checar `error`) — a atividade sumia
          // e o toast dizia "salvo com sucesso". Agora qualquer falha aparece.
          const { data: insertedTask, error: taskInsertError } = await supabase
            .from('user_goal_tasks')
            .insert({
              allocation_id: allocResult.id,
              user_id: userId,
              task_name: task.task_name,
              task_type: task.task_type,
              target_value: task.target_value,
              actual_value: task.actual_value,
              contributes_to: task.contributes_to || null,
              tracking_mode: task.tracking_mode,
              sort_order: task.sort_order,
            })
            .select('id')
            .single();
          if (taskInsertError) throw new Error(`Atividade "${task.task_name}": ${taskInsertError.message}`);

          savedTaskId = insertedTask?.id;
        } else {
          const { error: taskUpdateError } = await supabase
            .from('user_goal_tasks')
            .update({
              task_name: task.task_name,
              task_type: task.task_type,
              target_value: task.target_value,
              actual_value: task.actual_value,
              contributes_to: task.contributes_to || null,
              tracking_mode: task.tracking_mode,
              sort_order: task.sort_order,
            })
            .eq('id', task.id);
          if (taskUpdateError) throw new Error(`Atividade "${task.task_name}": ${taskUpdateError.message}`);
        }

        // Sync to tasks table
        if (savedTaskId) {
          await syncGoalTaskToTasks(
            savedTaskId,
            task.task_name,
            task.target_value,
            task.actual_value,
            task.contributes_to,
            task.task_type,
            userId,
            planningMonth,
            planningYear
          );
        }
      }

      toast.success('Alocação salva com sucesso!');
      fetchAllocations();
    } catch (error: unknown) {
      console.error('Error saving allocation:', error);
      const message = getErrorMessage(error) ?? '';
      toast.error(message ? `Erro ao salvar: ${message}` : 'Erro ao salvar alocação');
    } finally {
      setSavingUsers(new Set([...savingUsers].filter(u => u !== userId)));
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: currency }).format(value);
  };

  const getProgressColor = (percent: number) => {
    if (percent >= 100) return 'bg-green-500';
    if (percent >= 70) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const toggleExpanded = (userId: string) => {
    const newExpanded = new Set(expandedUsers);
    if (newExpanded.has(userId)) {
      newExpanded.delete(userId);
    } else {
      newExpanded.add(userId);
    }
    setExpandedUsers(newExpanded);
  };

  // Calculate totals
  const totalAllocatedRevenue = allocations.reduce((sum, a) => sum + (a.revenue_allocation || 0), 0);
  const totalAllocatedMeetings = allocations.reduce((sum, a) => sum + (a.meetings_allocation || 0), 0);

  const unallocatedMembers = teamMembers.filter(m => !allocations.find(a => a.user_id === m.id));

  if (!planning) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <Target className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">Nenhum Planejamento Encontrado</h3>
          <p className="text-muted-foreground">
            Crie um planejamento mensal para este cliente antes de alocar metas.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map(i => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Planning Summary Header */}
      <Card className="bg-gradient-to-r from-primary/10 to-primary/5 border-primary/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Meta do Planejamento
          </CardTitle>
          <CardDescription>
            Aloque as metas do planejamento mensal entre os membros da equipe
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-background rounded-lg border">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <DollarSign className="h-4 w-4" />
                Receita
              </div>
              <div className="text-2xl font-bold">{formatCurrency(planning.revenue_target || 0)}</div>
              <div className="flex items-center gap-1 mt-2">
                <Progress 
                  value={planning.revenue_target ? (totalAllocatedRevenue / planning.revenue_target) * 100 : 0} 
                  className="h-2 flex-1"
                />
                <span className="text-xs text-muted-foreground">
                  {formatCurrency(totalAllocatedRevenue)} alocado
                </span>
              </div>
            </div>
            <div className="p-4 bg-background rounded-lg border">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                <Calendar className="h-4 w-4" />
                Reuniões Marcadas
              </div>
              <div className="text-2xl font-bold">{totalAllocatedMeetings}</div>
              <div className="text-xs text-muted-foreground mt-2">
                Total alocado para a equipe
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Team Allocations */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Users className="h-5 w-5" />
            Alocação por Colaborador
          </h3>
          {isManager && unallocatedMembers.length > 0 && (
            <Select onValueChange={handleAddAllocation}>
              <SelectTrigger className="w-[200px]">
                <Plus className="h-4 w-4 mr-2" />
                <SelectValue placeholder="Adicionar colaborador" />
              </SelectTrigger>
              <SelectContent>
                {[...unallocatedMembers].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map(member => (
                  <SelectItem key={member.id} value={member.id}>
                    {member.full_name || member.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {allocations.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center">
              <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">
                Nenhuma alocação definida. Adicione colaboradores para distribuir as metas.
              </p>
            </CardContent>
          </Card>
        ) : (
          allocations.map(allocation => {
            const isExpanded = expandedUsers.has(allocation.user_id);
            const isSaving = savingUsers.has(allocation.user_id);
            const userActual = actuals[allocation.user_id] || { revenue: 0, meetings: 0 };

            return (
              <Card key={allocation.user_id}>
                <Collapsible open={isExpanded} onOpenChange={() => toggleExpanded(allocation.user_id)}>
                  <CollapsibleTrigger asChild>
                    <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                            <User className="h-5 w-5 text-primary" />
                          </div>
                          <div className="text-left">
                            <CardTitle className="text-base">
                              {allocation.user?.full_name || allocation.user?.email || 'Usuário'}
                            </CardTitle>
                            <div className="flex items-center gap-3 text-sm text-muted-foreground">
                              <span>{formatCurrency(allocation.revenue_allocation)}</span>
                              <span>{allocation.meetings_allocation} reuniões marcadas</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {allocation.tasks.length > 0 && (
                            <Badge variant="secondary">
                              <ListTodo className="h-3 w-3 mr-1" />
                              {allocation.tasks.length} tarefas
                            </Badge>
                          )}
                          {isExpanded ? (
                            <ChevronDown className="h-5 w-5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-5 w-5 text-muted-foreground" />
                          )}
                        </div>
                      </div>
                    </CardHeader>
                  </CollapsibleTrigger>

                  <CollapsibleContent>
                    <CardContent className="border-t pt-4 space-y-6">
                      {/* Primary Metrics */}
                      <div className="space-y-4">
                        <h4 className="text-sm font-medium flex items-center gap-2">
                          <Target className="h-4 w-4" />
                          Metas Diretas
                        </h4>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="space-y-2">
                            <Label className="flex items-center gap-1">
                              <DollarSign className="h-3 w-3" />
                              Meta de Receita
                            </Label>
                            <Input
                              type="number"
                              value={allocation.revenue_allocation}
                              onChange={(e) => handleUpdateAllocation(allocation.user_id, 'revenue_allocation', Number(e.target.value))}
                              disabled={!isManager}
                            />
                            {(() => {
                              const percent = allocation.revenue_allocation > 0 ? (userActual.revenue / allocation.revenue_allocation) * 100 : 0;
                              return (
                                <div className="space-y-1">
                                  <Progress value={Math.min(percent, 100)} className={`h-2 ${getProgressColor(percent)}`} />
                                  <div className="flex justify-between text-xs text-muted-foreground">
                                    <span>Atual: {formatCurrency(userActual.revenue)}</span>
                                    <span>{percent.toFixed(0)}%</span>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                          <div className="space-y-2">
                            <Label className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              Meta de Reuniões Marcadas
                            </Label>
                            <Input
                              type="number"
                              value={allocation.meetings_allocation}
                              onChange={(e) => handleUpdateAllocation(allocation.user_id, 'meetings_allocation', Number(e.target.value))}
                              disabled={!isManager}
                            />
                            {(() => {
                              const percent = allocation.meetings_allocation > 0 ? (userActual.meetings / allocation.meetings_allocation) * 100 : 0;
                              return (
                                <div className="space-y-1">
                                  <Progress value={Math.min(percent, 100)} className={`h-2 ${getProgressColor(percent)}`} />
                                  <div className="flex justify-between text-xs text-muted-foreground">
                                    <span>Atual: {userActual.meetings}</span>
                                    <span>{percent.toFixed(0)}%</span>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      {/* Supporting Tasks */}
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-medium flex items-center gap-2">
                            <ListTodo className="h-4 w-4" />
                            Tarefas de Apoio
                          </h4>
                          {isManager && (
                            <Button 
                              variant="outline" 
                              size="sm" 
                              onClick={() => handleAddTask(allocation.user_id)}
                            >
                              <Plus className="h-4 w-4 mr-1" />
                              Adicionar
                            </Button>
                          )}
                        </div>

                        {allocation.tasks.length === 0 ? (
                          <div className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-lg">
                            Nenhuma tarefa de apoio. {isManager && 'Adicione tarefas que contribuem para as metas.'}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {allocation.tasks.map((task, index) => (
                              <div key={task.id || index} className="flex items-center gap-2 p-3 border rounded-lg bg-muted/30">
                                <div className="flex-1 grid grid-cols-1 sm:grid-cols-4 gap-2">
                                  <Input
                                    value={task.task_name}
                                    onChange={(e) => handleUpdateTask(allocation.user_id, index, 'task_name', e.target.value)}
                                    placeholder="Nome da tarefa"
                                    disabled={!isManager}
                                  />
                                  <Select 
                                    value={task.task_type} 
                                    onValueChange={(v) => handleUpdateTask(allocation.user_id, index, 'task_type', taskTypeFromValue(v))}
                                    disabled={!isManager}
                                  >
                                    <SelectTrigger>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {TASK_TYPES.map(t => (
                                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <Input
                                    type="number"
                                    value={task.target_value}
                                    onChange={(e) => handleUpdateTask(allocation.user_id, index, 'target_value', Number(e.target.value))}
                                    placeholder="Meta"
                                    disabled={!isManager}
                                  />
                                  <Select 
                                    value={task.contributes_to || 'none'} 
                                    onValueChange={(v) => handleUpdateTask(allocation.user_id, index, 'contributes_to', v === 'none' ? null : v)}
                                    disabled={!isManager}
                                  >
                                    <SelectTrigger>
                                      <SelectValue placeholder="Contribui para..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {CONTRIBUTES_OPTIONS.map(opt => (
                                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                {isManager && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="text-destructive"
                                    onClick={() => handleRemoveTask(allocation.user_id, index)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Save Button */}
                      {isManager && (
                        <div className="flex justify-end pt-2 border-t">
                          <Button onClick={() => handleSaveAllocation(allocation.user_id)} disabled={isSaving}>
                            <Save className="h-4 w-4 mr-2" />
                            {isSaving ? 'Salvando...' : 'Salvar Alocação'}
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </CollapsibleContent>
                </Collapsible>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
