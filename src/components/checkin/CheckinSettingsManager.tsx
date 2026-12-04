import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Settings, Clock, MessageSquare, HelpCircle, Target, Plus, Trash2, GripVertical, Link } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { PIPEDRIVE_ACTIVITY_TYPES, PIPEDRIVE_METRIC_TYPES } from "@/hooks/useActivitiesStatus";

interface CheckinSettingsManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  userName: string;
  clientId: string;
}

interface CustomGoal {
  id?: string;
  goal_name: string;
  goal_type: string;
  monthly_target: number;
  daily_target: number | null;
  is_auto_calculated: boolean;
  sort_order: number;
  is_new?: boolean;
  // Pipedrive integration
  is_pipedrive_linked: boolean;
  pipedrive_metric_type: string | null;
  pipedrive_activity_types: string[];
}

interface ManagerQuestion {
  id: string;
  question: string;
  required: boolean;
}

const TIMEZONES = [
  { value: 'America/Sao_Paulo', label: 'Brasília (BRT)' },
  { value: 'America/Manaus', label: 'Manaus (AMT)' },
  { value: 'America/Recife', label: 'Recife (BRT)' },
  { value: 'America/Fortaleza', label: 'Fortaleza (BRT)' },
  { value: 'America/Cuiaba', label: 'Cuiabá (AMT)' },
  { value: 'America/Porto_Velho', label: 'Porto Velho (AMT)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco (ACT)' },
];

const GOAL_TYPES = [
  { value: 'currency', label: 'Moeda (R$)' },
  { value: 'number', label: 'Número' },
  { value: 'percentage', label: 'Percentual (%)' },
];

export function CheckinSettingsManager({
  open,
  onOpenChange,
  userId,
  userName,
  clientId
}: CheckinSettingsManagerProps) {
  const [checkinTime, setCheckinTime] = useState("06:30");
  const [checkoutTime, setCheckoutTime] = useState("12:45");
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  const [direction, setDirection] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  
  // Multiple questions
  const [questions, setQuestions] = useState<ManagerQuestion[]>([]);
  
  // Custom goals state
  const [customGoals, setCustomGoals] = useState<CustomGoal[]>([]);
  const [goalsToDelete, setGoalsToDelete] = useState<string[]>([]);

  useEffect(() => {
    if (open && userId && clientId) {
      fetchSettings();
      fetchCustomGoals();
    }
  }, [open, userId, clientId]);

  const fetchSettings = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('daily_checkin_settings')
        .select('*')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setCheckinTime(data.checkin_time.substring(0, 5));
        setCheckoutTime(data.checkout_time.substring(0, 5));
        setTimezone(data.timezone);
        setDirection(data.manager_direction || "");
        
        // Load multiple questions - handle JSON parsing
        const rawQuestions = data.manager_questions;
        let loadedQuestions: ManagerQuestion[] = [];
        if (Array.isArray(rawQuestions)) {
          loadedQuestions = rawQuestions as unknown as ManagerQuestion[];
        }
        
        if (loadedQuestions.length === 0 && data.manager_question) {
          // Migrate old single question
          setQuestions([{ id: crypto.randomUUID(), question: data.manager_question, required: false }]);
        } else {
          setQuestions(loadedQuestions);
        }
      } else {
        setCheckinTime("06:30");
        setCheckoutTime("12:45");
        setTimezone("America/Sao_Paulo");
        setDirection("");
        setQuestions([]);
      }
    } catch (error) {
      console.error('Error fetching settings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchCustomGoals = async () => {
    const { data, error } = await supabase
      .from('daily_checkin_goals')
      .select('*')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true });

    if (!error && data) {
      setCustomGoals(data.map(g => ({
        id: g.id,
        goal_name: g.goal_name,
        goal_type: g.goal_type,
        monthly_target: g.monthly_target ?? 0,
        daily_target: Number(g.daily_target) || 0,
        is_auto_calculated: g.is_auto_calculated ?? true,
        sort_order: g.sort_order ?? 0,
        is_pipedrive_linked: !!g.is_pipedrive_linked,
        pipedrive_metric_type: g.pipedrive_metric_type ?? null,
        pipedrive_activity_types: (g.pipedrive_activity_types as unknown as string[] | null) ?? [],
      })));
    }
    setGoalsToDelete([]);
  };

  // Question handlers
  const handleAddQuestion = () => {
    setQuestions([
      ...questions,
      { id: crypto.randomUUID(), question: "", required: false }
    ]);
  };

  const handleUpdateQuestion = (index: number, field: keyof ManagerQuestion, value: string | boolean) => {
    const updated = [...questions];
    updated[index] = { ...updated[index], [field]: value };
    setQuestions(updated);
  };

  const handleRemoveQuestion = (index: number) => {
    setQuestions(questions.filter((_, i) => i !== index));
  };

  // Goal handlers
  const handleAddGoal = () => {
    setCustomGoals([
      ...customGoals,
      {
        goal_name: "",
        goal_type: "number",
        monthly_target: 0,
        daily_target: null,
        is_auto_calculated: false,
        sort_order: customGoals.length,
        is_new: true,
        is_pipedrive_linked: false,
        pipedrive_metric_type: null,
        pipedrive_activity_types: [],
      }
    ]);
  };

  const handleUpdateGoal = (index: number, field: keyof CustomGoal, value: string | number | boolean | null) => {
    const updated = [...customGoals];
    updated[index] = { ...updated[index], [field]: value };
    
    // If enabling Pipedrive link, set default metric type
    if (field === 'is_pipedrive_linked' && value === true && !updated[index].pipedrive_metric_type) {
      updated[index].pipedrive_metric_type = 'activities_done';
    }
    
    setCustomGoals(updated);
  };

  const handleRemoveGoal = (index: number) => {
    const goal = customGoals[index];
    if (goal.id) {
      setGoalsToDelete([...goalsToDelete, goal.id]);
    }
    setCustomGoals(customGoals.filter((_, i) => i !== index));
  };

  const handleActivityTypeToggle = (goalIndex: number, activityType: string) => {
    const goal = customGoals[goalIndex];
    const current = goal.pipedrive_activity_types || [];
    const updated = current.includes(activityType)
      ? current.filter(t => t !== activityType)
      : [...current, activityType];
    handleUpdateGoal(goalIndex, 'pipedrive_activity_types', updated);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Filter out empty questions
      const validQuestions = questions.filter(q => q.question.trim());
      
      // Save settings
      const { error: settingsError } = await supabase
        .from('daily_checkin_settings')
        .upsert({
          user_id: userId,
          client_id: clientId,
          checkin_time: checkinTime + ':00',
          checkout_time: checkoutTime + ':00',
          timezone,
          manager_direction: direction || null,
          manager_questions: validQuestions as unknown as Database["public"]["Tables"]["daily_checkin_settings"]["Update"]["manager_questions"],
          // Keep old field for backwards compatibility
          manager_question: validQuestions.length > 0 ? validQuestions[0].question : null,
        }, { onConflict: 'user_id,client_id' });

      if (settingsError) throw settingsError;

      // Soft delete removed goals
      if (goalsToDelete.length > 0) {
        const currentUser = (await supabase.auth.getUser()).data.user?.id;
        const { data: oldGoals } = await supabase
          .from('daily_checkin_goals')
          .select('*')
          .in('id', goalsToDelete);

        const { error: deleteError } = await supabase
          .from('daily_checkin_goals')
          .update({ deleted_at: new Date().toISOString(), deleted_by: currentUser })
          .in('id', goalsToDelete);
        
        if (deleteError) throw deleteError;

        for (const oldGoal of (oldGoals || [])) {
          await supabase.from('checkin_audit_log').insert({
            table_name: 'daily_checkin_goals',
            record_id: oldGoal.id,
            action: 'delete',
            old_data: oldGoal,
            performed_by: currentUser,
            client_id: clientId,
            user_id: userId,
          });
        }
      }

      // Save custom goals
      for (const goal of customGoals) {
        if (!goal.goal_name.trim()) continue;

        if (goal.is_new || !goal.id) {
          // Insert new goal
          const { error } = await supabase
            .from('daily_checkin_goals')
            .insert({
              user_id: userId,
              client_id: clientId,
              goal_name: goal.goal_name,
              goal_type: goal.goal_type,
              monthly_target: goal.monthly_target,
              daily_target: String(goal.daily_target),
              is_auto_calculated: goal.is_auto_calculated,
              sort_order: goal.sort_order,
              is_pipedrive_linked: String(goal.is_pipedrive_linked),
              pipedrive_metric_type: goal.pipedrive_metric_type,
              pipedrive_activity_types: goal.pipedrive_activity_types?.join(',') || null,
            } as unknown as Database["public"]["Tables"]["daily_checkin_goals"]["Insert"]);
          if (error) throw error;
        } else {
          // Update existing goal
          const { error } = await supabase
            .from('daily_checkin_goals')
            .update({
              goal_name: goal.goal_name,
              goal_type: goal.goal_type,
              monthly_target: goal.monthly_target,
              daily_target: String(goal.daily_target),
              is_auto_calculated: goal.is_auto_calculated,
              sort_order: goal.sort_order,
              is_pipedrive_linked: String(goal.is_pipedrive_linked),
              pipedrive_metric_type: goal.pipedrive_metric_type,
              pipedrive_activity_types: goal.pipedrive_activity_types?.join(',') || null,
            } as unknown as Database["public"]["Tables"]["daily_checkin_goals"]["Update"])
            .eq('id', goal.id);
          if (error) throw error;
        }
      }

      toast.success("Configurações salvas com sucesso!");
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving settings:', error);
      toast.error("Erro ao salvar configurações");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Configurar Check-in/Check-out
          </DialogTitle>
          <DialogDescription>
            Configure os horários, metas e mensagens para {userName}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-8 text-center text-muted-foreground">Carregando...</div>
        ) : (
          <div className="space-y-6 py-4">
            {/* Times Section */}
            <div className="space-y-4">
              <h3 className="text-sm font-medium flex items-center gap-2">
                <Clock className="h-4 w-4" />
                Horários
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="checkin">Horário Check-in</Label>
                  <Input
                    id="checkin"
                    type="time"
                    value={checkinTime}
                    onChange={(e) => setCheckinTime(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="checkout">Horário Check-out</Label>
                  <Input
                    id="checkout"
                    type="time"
                    value={checkoutTime}
                    onChange={(e) => setCheckoutTime(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Fuso Horário</Label>
                <Select value={timezone} onValueChange={setTimezone}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIMEZONES.map((tz) => (
                      <SelectItem key={tz.value} value={tz.value}>
                        {tz.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Custom Goals Section (replaces fixed metrics) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium flex items-center gap-2">
                  <Target className="h-4 w-4" />
                  Métricas do Check-in
                </h3>
                <Button variant="outline" size="sm" onClick={handleAddGoal}>
                  <Plus className="h-4 w-4 mr-1" />
                  Adicionar Métrica
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Defina métricas personalizadas. Você pode vincular métricas ao Pipedrive para cálculo automático.
              </p>
              
              {customGoals.length === 0 ? (
                <div className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-lg">
                  Nenhuma métrica configurada. Clique em "Adicionar Métrica" para criar.
                </div>
              ) : (
                <div className="space-y-3">
                  {customGoals.map((goal, index) => (
                    <div key={goal.id || index} className="p-3 border rounded-lg bg-muted/30 space-y-3">
                      <div className="flex items-start gap-2">
                        <GripVertical className="h-5 w-5 text-muted-foreground mt-2 cursor-move flex-shrink-0" />
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <Label className="text-xs">Nome da Métrica</Label>
                            <Input
                              value={goal.goal_name}
                              onChange={(e) => handleUpdateGoal(index, 'goal_name', e.target.value)}
                              placeholder="Ex: Ligações, Reuniões..."
                            />
                          </div>
                          <div>
                            <Label className="text-xs">Tipo</Label>
                            <Select 
                              value={goal.goal_type} 
                              onValueChange={(v) => handleUpdateGoal(index, 'goal_type', v)}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {GOAL_TYPES.map((type) => (
                                  <SelectItem key={type.value} value={type.value}>
                                    {type.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-xs">Meta Diária</Label>
                            <Input
                              type="number"
                              value={goal.daily_target ?? ""}
                              onChange={(e) => handleUpdateGoal(index, 'daily_target', e.target.value ? parseFloat(e.target.value) : null)}
                              placeholder="Ex: 5"
                              disabled={goal.is_pipedrive_linked}
                            />
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive flex-shrink-0"
                          onClick={() => handleRemoveGoal(index)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      
                      {/* Pipedrive Integration */}
                      <div className="flex items-center gap-3 pl-7">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={goal.is_pipedrive_linked}
                            onCheckedChange={(checked) => handleUpdateGoal(index, 'is_pipedrive_linked', checked)}
                          />
                          <Label className="text-xs flex items-center gap-1">
                            <Link className="h-3 w-3" />
                            Vincular ao Pipedrive
                          </Label>
                        </div>
                      </div>
                      
                      {goal.is_pipedrive_linked && (
                        <div className="pl-7 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label className="text-xs">Tipo de Métrica</Label>
                              <Select 
                                value={goal.pipedrive_metric_type || 'activities_done'} 
                                onValueChange={(v) => handleUpdateGoal(index, 'pipedrive_metric_type', v)}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {PIPEDRIVE_METRIC_TYPES.map((type) => (
                                    <SelectItem key={type.value} value={type.value}>
                                      {type.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          
                          <div>
                            <Label className="text-xs mb-2 block">Filtrar por Tipo de Atividade (opcional)</Label>
                            <div className="flex flex-wrap gap-2">
                              {PIPEDRIVE_ACTIVITY_TYPES.map((type) => (
                                <div key={type.value} className="flex items-center gap-1">
                                  <Checkbox
                                    id={`activity-${index}-${type.value}`}
                                    checked={goal.pipedrive_activity_types.includes(type.value)}
                                    onCheckedChange={() => handleActivityTypeToggle(index, type.value)}
                                  />
                                  <Label htmlFor={`activity-${index}-${type.value}`} className="text-xs cursor-pointer">
                                    {type.label}
                                  </Label>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Direction */}
            <div className="space-y-2">
              <Label htmlFor="direction" className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                Direcionamento do dia
              </Label>
              <Textarea
                id="direction"
                placeholder="Adicione um direcionamento ou mensagem para o rep ver no check-in..."
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
                rows={3}
              />
            </div>

            {/* Multiple Questions */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium flex items-center gap-2">
                  <HelpCircle className="h-4 w-4" />
                  Perguntas para o Rep
                </h3>
                <Button variant="outline" size="sm" onClick={handleAddQuestion}>
                  <Plus className="h-4 w-4 mr-1" />
                  Adicionar Pergunta
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Adicione perguntas que o rep deve responder no check-in. Cada pergunta terá seu próprio espaço de resposta.
              </p>
              
              {questions.length === 0 ? (
                <div className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-lg">
                  Nenhuma pergunta configurada. Clique em "Adicionar Pergunta" para criar.
                </div>
              ) : (
                <div className="space-y-3">
                  {questions.map((q, index) => (
                    <div key={q.id} className="flex items-start gap-2 p-3 border rounded-lg bg-muted/30">
                      <div className="flex-1 space-y-2">
                        <Textarea
                          value={q.question}
                          onChange={(e) => handleUpdateQuestion(index, 'question', e.target.value)}
                          placeholder={`Pergunta ${index + 1}...`}
                          rows={2}
                        />
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={`required-${q.id}`}
                            checked={q.required}
                            onCheckedChange={(checked) => handleUpdateQuestion(index, 'required', checked)}
                          />
                          <Label htmlFor={`required-${q.id}`} className="text-xs cursor-pointer">
                            Resposta obrigatória
                          </Label>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        onClick={() => handleRemoveQuestion(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? "Salvando..." : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
