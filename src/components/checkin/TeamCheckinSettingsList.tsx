import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { 
  Settings, Clock, MessageSquare, HelpCircle, Target, Plus, Trash2, 
  GripVertical, ChevronDown, ChevronRight, User, Eye, Save, Check, Building, UserPlus, AlertTriangle
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { useAutoCalculatedGoals } from "@/hooks/useAutoCalculatedGoals";

interface Profile {
  id: string;
  full_name: string;
  email: string;
}

interface TeamCheckinSettingsListProps {
  clientId: string;
  clientName?: string;
  teamMembers: Profile[];
}

interface CheckinSettingsData {
  checkin_time: string;
  checkout_time: string;
  timezone: string;
  manager_direction: string | null;
  manager_question: string | null;
  use_auto_calculated_revenue: boolean;
  use_auto_calculated_meetings: boolean;
  override_daily_revenue: number | null;
  override_daily_meetings: number | null;
  checkin_enabled: boolean;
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
}

import { TIMEZONES } from "@/lib/timezones";

const GOAL_TYPES = [
  { value: 'currency', label: 'Moeda (R$)' },
  { value: 'number', label: 'Número' },
  { value: 'percentage', label: 'Percentual (%)' },
];

interface MemberSettingsCardProps {
  member: Profile;
  clientId: string;
  clientName?: string;
  initialHasSettings?: boolean;
  initialCheckinTime?: string;
  initialCheckinEnabled?: boolean;
  isAssignedToClient?: boolean;
  onAssignmentChange?: () => void;
}

function MemberSettingsCard({ 
  member, 
  clientId, 
  clientName,
  initialHasSettings = false, 
  initialCheckinTime,
  initialCheckinEnabled = true,
  isAssignedToClient = true,
  onAssignmentChange
}: MemberSettingsCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [hasSettings, setHasSettings] = useState(initialHasSettings);
  const [checkinEnabled, setCheckinEnabled] = useState(initialCheckinEnabled);
  const [showAssignmentDialog, setShowAssignmentDialog] = useState(false);
  const [pendingCheckinEnabled, setPendingCheckinEnabled] = useState(false);

  // Settings state
  const [checkinTime, setCheckinTime] = useState("06:30");
  const [checkoutTime, setCheckoutTime] = useState("12:45");
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  const [direction, setDirection] = useState("");
  const [question, setQuestion] = useState("");
  const [useAutoRevenue, setUseAutoRevenue] = useState(true);
  const [useAutoMeetings, setUseAutoMeetings] = useState(true);
  const [overrideRevenue, setOverrideRevenue] = useState<string>("");
  const [overrideMeetings, setOverrideMeetings] = useState<string>("");
  const [checkinTimeDisplay, setCheckinTimeDisplay] = useState(initialCheckinTime || "06:30");
  const [customGoals, setCustomGoals] = useState<CustomGoal[]>([]);
  const [goalsToDelete, setGoalsToDelete] = useState<string[]>([]);

  const { calculatedGoals, userGoals, isLoading: isLoadingGoals, hasUserGoals } = useAutoCalculatedGoals(member.id, clientId);

  useEffect(() => {
    if (isOpen && !hasLoaded) {
      fetchSettings();
      fetchCustomGoals();
      setHasLoaded(true);
    }
  }, [isOpen, hasLoaded]);

  const fetchSettings = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('daily_checkin_settings')
        .select('*')
        .eq('user_id', member.id)
        .eq('client_id', clientId)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setHasSettings(true);
        const time = data.checkin_time.substring(0, 5);
        setCheckinTime(time);
        setCheckinTimeDisplay(time);
        setCheckoutTime(data.checkout_time.substring(0, 5));
        setTimezone(data.timezone);
        setDirection(data.manager_direction || "");
        setQuestion(data.manager_question || "");
        setUseAutoRevenue(!!(data.use_auto_calculated_revenue ?? true));
        setUseAutoMeetings(!!(data.use_auto_calculated_meetings ?? true));
        setOverrideRevenue(data.override_daily_revenue?.toString() || "");
        setOverrideMeetings(data.override_daily_meetings?.toString() || "");
        setCheckinEnabled(data.checkin_enabled !== 'false' && data.checkin_enabled !== 'false');
      } else {
        setHasSettings(false);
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
      .eq('user_id', member.id)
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
        sort_order: g.sort_order ?? 0
      })));
    }
    setGoalsToDelete([]);
  };

  const handleCheckinEnabledToggle = async (enabled: boolean) => {
    // If enabling and member is NOT assigned to this client, show dialog
    if (enabled && !isAssignedToClient) {
      setPendingCheckinEnabled(true);
      setShowAssignmentDialog(true);
      return;
    }

    // Otherwise, just save the setting
    await saveCheckinEnabled(enabled);
  };

  const saveCheckinEnabled = async (enabled: boolean) => {
    try {
      const { error } = await supabase
        .from('daily_checkin_settings')
        .upsert({
          user_id: member.id,
          client_id: clientId,
          checkin_time: checkinTime + ':00',
          checkout_time: checkoutTime + ':00',
          timezone,
          checkin_enabled: enabled
        } as unknown as Database["public"]["Tables"]["daily_checkin_settings"]["Insert"], {
          onConflict: 'user_id,client_id',
        });

      if (error) throw error;

      setCheckinEnabled(enabled);
      setHasSettings(true);
      toast.success(enabled 
        ? `Check-in habilitado para ${member.full_name || member.email}`
        : `Check-in desabilitado para ${member.full_name || member.email}`
      );
    } catch (error) {
      console.error('Error saving checkin_enabled:', error);
      toast.error("Erro ao salvar configuração");
    }
  };

  const handleAddToTeam = async () => {
    try {
      // Add to client_user_assignments
      const { error } = await supabase
        .from('client_user_assignments')
        .insert({
          client_id: clientId,
          user_id: member.id
        });

      if (error) throw error;

      // Now enable checkin
      await saveCheckinEnabled(true);
      
      toast.success(`${member.full_name || member.email} adicionado ao time de ${clientName}`);
      setShowAssignmentDialog(false);
      onAssignmentChange?.();
    } catch (error) {
      console.error('Error adding to team:', error);
      toast.error("Erro ao adicionar ao time");
    }
  };

  const handleTemporaryHelp = async () => {
    // Just enable checkin without adding to team
    await saveCheckinEnabled(true);
    setShowAssignmentDialog(false);
  };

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
        is_new: true
      }
    ]);
  };

  const handleUpdateGoal = (index: number, field: keyof CustomGoal, value: string | number | boolean | null) => {
    const updated = [...customGoals];
    updated[index] = { ...updated[index], [field]: value };
    setCustomGoals(updated);
  };

  const handleRemoveGoal = (index: number) => {
    const goal = customGoals[index];
    if (goal.id) {
      setGoalsToDelete([...goalsToDelete, goal.id]);
    }
    setCustomGoals(customGoals.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const { error: settingsError } = await supabase
        .from('daily_checkin_settings')
        .upsert({
          user_id: member.id,
          client_id: clientId,
          checkin_time: checkinTime + ':00',
          checkout_time: checkoutTime + ':00',
          timezone,
          manager_direction: direction || null,
          manager_question: question || null,
          use_auto_calculated_revenue: useAutoRevenue,
          use_auto_calculated_meetings: useAutoMeetings,
          override_daily_revenue: !useAutoRevenue && overrideRevenue ? parseFloat(overrideRevenue) : null,
          override_daily_meetings: !useAutoMeetings && overrideMeetings ? parseInt(overrideMeetings) : null,
          checkin_enabled: checkinEnabled
        } as unknown as Database["public"]["Tables"]["daily_checkin_settings"]["Insert"], {
          onConflict: 'user_id,client_id',
        });

      if (settingsError) throw settingsError;

      // Soft delete removed goals
      if (goalsToDelete.length > 0) {
        const currentUser = (await supabase.auth.getUser()).data.user?.id;
        const { data: oldGoals } = await supabase
          .from('daily_checkin_goals')
          .select('*')
          .in('id', goalsToDelete);

        await supabase
          .from('daily_checkin_goals')
          .update({ deleted_at: new Date().toISOString(), deleted_by: currentUser })
          .in('id', goalsToDelete);

        for (const oldGoal of (oldGoals || [])) {
          await supabase.from('checkin_audit_log').insert({
            table_name: 'daily_checkin_goals',
            record_id: oldGoal.id,
            action: 'delete',
            old_data: oldGoal,
            performed_by: currentUser,
            client_id: clientId,
            user_id: member.id,
          });
        }
      }

      // Save custom goals
      for (const goal of customGoals) {
        if (!goal.goal_name.trim()) continue;

        if (goal.is_new || !goal.id) {
          await supabase
            .from('daily_checkin_goals')
            .insert({
              user_id: member.id,
              client_id: clientId,
              goal_name: goal.goal_name,
              goal_type: goal.goal_type,
              monthly_target: goal.monthly_target,
              daily_target: String(goal.daily_target),
              is_auto_calculated: goal.is_auto_calculated,
              sort_order: goal.sort_order
            } as unknown as Database["public"]["Tables"]["daily_checkin_goals"]["Insert"]);
        } else {
          await supabase
            .from('daily_checkin_goals')
            .update({
              goal_name: goal.goal_name,
              goal_type: goal.goal_type,
              monthly_target: goal.monthly_target,
              daily_target: String(goal.daily_target),
              is_auto_calculated: goal.is_auto_calculated,
              sort_order: goal.sort_order
            } as unknown as Database["public"]["Tables"]["daily_checkin_goals"]["Update"])
            .eq('id', goal.id);
        }
      }

      setHasSettings(true);
      setGoalsToDelete([]);
      toast.success(`Configurações de ${member.full_name || member.email} salvas!`);
      setShowPreview(true);
    } catch (error) {
      console.error('Error saving settings:', error);
      toast.error("Erro ao salvar configurações");
    } finally {
      setIsSaving(false);
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const formatValue = (value: number, type: string) => {
    if (type === 'currency') return formatCurrency(value);
    if (type === 'percentage') return `${value}%`;
    return Math.round(value).toString();
  };

  // Calculate effective goals for preview
  const effectiveGoals = {
    daily_revenue_target: useAutoRevenue
      ? (calculatedGoals?.daily_revenue_target || 0)
      : (parseFloat(overrideRevenue) || 0),
    daily_meetings_target: useAutoMeetings
      ? (calculatedGoals?.daily_meetings_target || 0)
      : (parseInt(overrideMeetings) || 0),
    custom_goals: customGoals.filter(g => g.goal_name.trim()).map(g => ({
      id: g.id || 'new',
      goal_name: g.goal_name,
      goal_type: g.goal_type,
      daily_target: g.daily_target || 0,
      monthly_target: g.monthly_target
    }))
  };

  const timezoneLabel = TIMEZONES.find(tz => tz.value === timezone)?.label || timezone;

  return (
    <>
      <Card className={`overflow-hidden border-l-4 ${checkinEnabled ? 'border-l-primary' : 'border-l-muted-foreground/30'}`}>
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger asChild>
            <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`h-10 w-10 rounded-full flex items-center justify-center ${checkinEnabled ? 'bg-primary/10' : 'bg-muted'}`}>
                    <User className={`h-5 w-5 ${checkinEnabled ? 'text-primary' : 'text-muted-foreground'}`} />
                  </div>
                  <div className="text-left">
                    <CardTitle className="text-base">{member.full_name || member.email}</CardTitle>
                    <p className="text-sm text-muted-foreground">{member.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!isAssignedToClient && (
                    <Badge variant="outline" className="text-amber-600 border-amber-300 gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      Não alocado
                    </Badge>
                  )}
                  {hasSettings ? (
                    <Badge variant={checkinEnabled ? "secondary" : "outline"} className="gap-1">
                      <Clock className="h-3 w-3" />
                      {checkinTimeDisplay}
                      {!checkinEnabled && <span className="text-muted-foreground">(desativado)</span>}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">
                      Não configurado
                    </Badge>
                  )}
                  {isOpen ? (
                    <ChevronDown className="h-5 w-5 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
              </div>
            </CardHeader>
          </CollapsibleTrigger>

          <CollapsibleContent>
            <CardContent className="border-t pt-6 space-y-6">
              {isLoading ? (
                <div className="py-8 text-center text-muted-foreground">Carregando...</div>
              ) : (
                <>
                  {/* Check-in Enable Toggle */}
                  <div className="p-4 bg-muted/50 rounded-lg border">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">Check-in habilitado para este cliente</Label>
                        <p className="text-xs text-muted-foreground mt-1">
                          {checkinEnabled 
                            ? "Este colaborador receberá notificações de check-in para este cliente"
                            : "Check-in desativado - colaborador não receberá notificações"}
                        </p>
                      </div>
                      <Switch 
                        checked={checkinEnabled} 
                        onCheckedChange={handleCheckinEnabledToggle}
                      />
                    </div>
                  </div>

                  {checkinEnabled && (
                    <>
                      {/* Times Section */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-medium flex items-center gap-2">
                          <Clock className="h-4 w-4" />
                          Horários
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="space-y-2">
                            <Label>Horário Check-in</Label>
                            <Input
                              type="time"
                              value={checkinTime}
                              onChange={(e) => setCheckinTime(e.target.value)}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Horário Check-out</Label>
                            <Input
                              type="time"
                              value={checkoutTime}
                              onChange={(e) => setCheckoutTime(e.target.value)}
                            />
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
                      </div>

                      {/* Daily Goals */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-medium flex items-center gap-2">
                          <Target className="h-4 w-4" />
                          Metas Diárias
                        </h3>
                        {/* Warning when auto-calculated is enabled but no monthly goals */}
                        {!hasUserGoals && (useAutoRevenue || useAutoMeetings) && (
                          <div className="p-3 border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 rounded-lg">
                            <p className="text-sm text-amber-700 dark:text-amber-400">
                              ⚠️ Cálculo automático ativado, mas <strong>sem metas mensais configuradas</strong> para este membro. 
                              Configure as metas na página de <strong>Goals/Planning</strong> ou desative o auto-cálculo e defina valores manuais.
                            </p>
                          </div>
                        )}
                        {isLoadingGoals ? (
                          <div className="text-sm text-muted-foreground">Calculando...</div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Meetings Scheduled */}
                            <div className="p-3 border rounded-lg bg-muted/30 space-y-2">
                              <div className="flex items-center justify-between">
                                <Label className="text-sm">Reuniões Agendadas/dia</Label>
                                <div className="flex items-center gap-1">
                                  <span className="text-xs text-muted-foreground">Auto</span>
                                  <Switch checked={useAutoMeetings} onCheckedChange={setUseAutoMeetings} />
                                </div>
                              </div>
                              {useAutoMeetings ? (
                                <div className="text-lg font-semibold">{calculatedGoals?.daily_meetings_target || 0}</div>
                              ) : (
                                <Input
                                  type="number"
                                  value={overrideMeetings}
                                  onChange={(e) => setOverrideMeetings(e.target.value)}
                                  placeholder="Valor"
                                  className="h-8"
                                />
                              )}
                            </div>

                            {/* Activities Done */}
                            <div className="p-3 border rounded-lg bg-muted/30 space-y-2">
                              <div className="flex items-center justify-between">
                                <Label className="text-sm">Atividades Feitas/dia</Label>
                                <div className="flex items-center gap-1">
                                  <span className="text-xs text-muted-foreground">Auto</span>
                                  <Switch checked={useAutoRevenue} onCheckedChange={setUseAutoRevenue} />
                                </div>
                              </div>
                              {useAutoRevenue ? (
                                <div className="text-lg font-semibold">{calculatedGoals?.daily_revenue_target || 0}</div>
                              ) : (
                                <Input
                                  type="number"
                                  value={overrideRevenue}
                                  onChange={(e) => setOverrideRevenue(e.target.value)}
                                  placeholder="Valor"
                                  className="h-8"
                                />
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Custom Goals */}
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-medium flex items-center gap-2">
                            <Target className="h-4 w-4" />
                            Metas Personalizadas
                          </h3>
                          <Button variant="outline" size="sm" onClick={handleAddGoal}>
                            <Plus className="h-4 w-4 mr-1" />
                            Adicionar
                          </Button>
                        </div>
                        
                        {customGoals.length === 0 ? (
                          <div className="text-sm text-muted-foreground text-center py-3 border border-dashed rounded-lg">
                            Nenhuma meta personalizada
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {customGoals.map((goal, index) => (
                              <div key={goal.id || index} className="flex items-center gap-2 p-2 border rounded-lg bg-muted/30">
                                <GripVertical className="h-4 w-4 text-muted-foreground" />
                                <Input
                                  value={goal.goal_name}
                                  onChange={(e) => handleUpdateGoal(index, 'goal_name', e.target.value)}
                                  placeholder="Nome"
                                  className="flex-1 h-8"
                                />
                                <Select 
                                  value={goal.goal_type} 
                                  onValueChange={(v) => handleUpdateGoal(index, 'goal_type', v)}
                                >
                                  <SelectTrigger className="w-28 h-8">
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
                                <Input
                                  type="number"
                                  value={goal.daily_target ?? ""}
                                  onChange={(e) => handleUpdateGoal(index, 'daily_target', e.target.value ? parseFloat(e.target.value) : null)}
                                  placeholder="Meta diária"
                                  className="w-24 h-8"
                                />
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive"
                                  onClick={() => handleRemoveGoal(index)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Manager Messages */}
                      <div className="space-y-4">
                        <h3 className="text-sm font-medium flex items-center gap-2">
                          <MessageSquare className="h-4 w-4" />
                          Mensagens do Gestor
                        </h3>
                        <div className="space-y-3">
                          <div className="space-y-2">
                            <Label>Direcionamento do dia</Label>
                            <Textarea
                              placeholder="Mensagem para o rep ver no check-in..."
                              value={direction}
                              onChange={(e) => setDirection(e.target.value)}
                              rows={2}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label className="flex items-center gap-2">
                              <HelpCircle className="h-3 w-3" />
                              Pergunta para o rep
                            </Label>
                            <Textarea
                              placeholder="Pergunta que o rep deve responder..."
                              value={question}
                              onChange={(e) => setQuestion(e.target.value)}
                              rows={2}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 pt-4 border-t">
                        <Button onClick={handleSave} disabled={isSaving}>
                          <Save className="h-4 w-4 mr-2" />
                          {isSaving ? "Salvando..." : "Salvar Configurações"}
                        </Button>
                        <Button 
                          variant="outline" 
                          onClick={() => setShowPreview(!showPreview)}
                        >
                          <Eye className="h-4 w-4 mr-2" />
                          {showPreview ? "Ocultar Preview" : "Ver Preview"}
                        </Button>
                      </div>

                      {/* Check-in Preview */}
                      {showPreview && (
                        <div className="mt-4 p-4 border-2 border-primary/20 rounded-lg bg-primary/5">
                          <div className="flex items-center gap-2 mb-4">
                            <Eye className="h-4 w-4 text-primary" />
                            <span className="text-sm font-medium text-primary">Preview do Check-in</span>
                          </div>
                          
                          <div className="space-y-4 bg-background rounded-lg p-4 border">
                            {/* Header */}
                            <div className="text-center border-b pb-3">
                              <h4 className="font-semibold flex items-center justify-center gap-2">
                                ☀️ Bom dia! Check-in Diário
                              </h4>
                              <p className="text-xs text-muted-foreground">
                                Revise suas metas e prioridades para hoje
                              </p>
                            </div>

                            {/* Goals */}
                            <div className="space-y-2">
                              <Label className="text-xs flex items-center gap-1">
                                <Target className="h-3 w-3" />
                                Metas do Dia
                              </Label>
                              <div className="grid grid-cols-2 gap-2">
                                <div className="bg-muted rounded-lg p-2 text-center">
                                  <div className="text-[10px] text-muted-foreground">Reuniões Agendadas</div>
                                  <div className="font-semibold text-xs">
                                    {effectiveGoals.daily_meetings_target}
                                  </div>
                                </div>
                                <div className="bg-muted rounded-lg p-2 text-center">
                                  <div className="text-[10px] text-muted-foreground">Atividades Feitas</div>
                                  <div className="font-semibold text-xs">
                                    {effectiveGoals.daily_revenue_target}
                                  </div>
                                </div>
                              </div>

                              {/* Custom Goals in Preview */}
                              {effectiveGoals.custom_goals.length > 0 && (
                                <div className="grid grid-cols-3 gap-2">
                                  {effectiveGoals.custom_goals.map((goal) => (
                                    <div key={goal.id} className="bg-muted rounded-lg p-2 text-center">
                                      <div className="text-[10px] text-muted-foreground truncate">{goal.goal_name}</div>
                                      <div className="font-semibold text-xs">
                                        {formatValue(goal.daily_target, goal.goal_type)}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Manager Direction */}
                            {direction && (
                              <div className="space-y-1">
                                <Label className="text-xs flex items-center gap-1">
                                  <MessageSquare className="h-3 w-3" />
                                  Direcionamento do Gestor
                                </Label>
                                <div className="bg-primary/10 border border-primary/20 rounded-lg p-2 text-xs">
                                  {direction}
                                </div>
                              </div>
                            )}

                            {/* Manager Question */}
                            {question && (
                              <div className="bg-accent/50 rounded-lg p-2">
                                <Label className="text-xs font-medium">Pergunta do Gestor:</Label>
                                <p className="text-xs text-muted-foreground italic">"{question}"</p>
                              </div>
                            )}

                            {/* Can Achieve */}
                            <div className="space-y-1">
                              <Label className="text-xs">Acredita que consegue atingir a meta?</Label>
                              <div className="flex gap-3 text-xs">
                                <span className="text-muted-foreground">○ Sim</span>
                                <span className="text-muted-foreground">○ Não</span>
                                <span className="text-muted-foreground">○ Talvez</span>
                              </div>
                            </div>

                            {/* Submit Button */}
                            <Button size="sm" className="w-full" disabled>
                              <Check className="h-3 w-3 mr-1" />
                              Confirmar Check-in
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Assignment Dialog */}
      <AlertDialog open={showAssignmentDialog} onOpenChange={setShowAssignmentDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5" />
              Adicionar ao time?
            </AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{member.full_name || member.email}</strong> não está atribuído ao cliente <strong>{clientName}</strong>. 
              O que você deseja fazer?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <Button variant="outline" onClick={handleTemporaryHelp}>
              Ajuda pontual (só check-in)
            </Button>
            <AlertDialogAction onClick={handleAddToTeam}>
              Adicionar ao time permanentemente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function TeamCheckinSettingsList({ clientId, clientName, teamMembers }: TeamCheckinSettingsListProps) {
  const [existingSettings, setExistingSettings] = useState<Record<string, { hasSettings: boolean; checkinTime: string; checkinEnabled: boolean }>>({});
  const [assignedUsers, setAssignedUsers] = useState<Set<string>>(new Set());

  useEffect(() => {
    const fetchAllData = async () => {
      // Fetch existing settings
      const { data: settingsData } = await supabase
        .from('daily_checkin_settings')
        .select('user_id, checkin_time, checkin_enabled')
        .eq('client_id', clientId);
      
      if (settingsData) {
        const settingsMap: Record<string, { hasSettings: boolean; checkinTime: string; checkinEnabled: boolean }> = {};
        settingsData.forEach(s => {
          settingsMap[s.user_id] = {
            hasSettings: true,
            checkinTime: s.checkin_time.substring(0, 5),
            checkinEnabled: s.checkin_enabled !== 'false' && s.checkin_enabled !== 'false'
          };
        });
        setExistingSettings(settingsMap);
      }

      // Fetch client user assignments
      const { data: assignmentsData } = await supabase
        .from('client_user_assignments')
        .select('user_id')
        .eq('client_id', clientId);

      if (assignmentsData) {
        setAssignedUsers(new Set(assignmentsData.map(a => a.user_id)));
      }
    };
    
    if (clientId && teamMembers.length > 0) {
      fetchAllData();
    }
  }, [clientId, teamMembers]);

  const handleAssignmentChange = async () => {
    // Refresh assignments
    const { data: assignmentsData } = await supabase
      .from('client_user_assignments')
      .select('user_id')
      .eq('client_id', clientId);

    if (assignmentsData) {
      setAssignedUsers(new Set(assignmentsData.map(a => a.user_id)));
    }
  };

  if (teamMembers.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          Nenhum membro da equipe encontrado
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Client header - clear indication of which client is being configured */}
      {clientName && (
        <div className="p-4 bg-primary/10 border border-primary/20 rounded-lg">
          <div className="flex items-center gap-2">
            <Building className="h-5 w-5 text-primary" />
            <div>
              <p className="text-sm font-medium text-primary">Configurando check-ins para:</p>
              <p className="text-lg font-bold">{clientName}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            As configurações abaixo serão aplicadas apenas para este cliente. 
            Se o colaborador atende múltiplos clientes, configure cada cliente separadamente.
          </p>
        </div>
      )}
      
      <div className="space-y-3">
        {[...teamMembers].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((member) => (
          <MemberSettingsCard 
            key={member.id} 
            member={member} 
            clientId={clientId}
            clientName={clientName}
            initialHasSettings={existingSettings[member.id]?.hasSettings || false}
            initialCheckinTime={existingSettings[member.id]?.checkinTime}
            initialCheckinEnabled={existingSettings[member.id]?.checkinEnabled ?? true}
            isAssignedToClient={assignedUsers.has(member.id)}
            onAssignmentChange={handleAssignmentChange}
          />
        ))}
      </div>
    </div>
  );
}
