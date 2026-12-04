import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { parseJsonField } from "@/lib/parseJsonField";
import {
  Settings, Clock, MessageSquare, HelpCircle, Target, Plus, Trash2,
  GripVertical, ChevronDown, ChevronRight, User, Eye, Save, Check, Building
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useAutoCalculatedGoals } from "@/hooks/useAutoCalculatedGoals";
import { todayInTimezone, diffCommonFields, notifyCheckinOwner } from "@/lib/checkinSync";
import { TIMEZONES } from "@/lib/timezones";
import { DeveloperTasksSection } from "./DeveloperTasksSection";
import { DeveloperGoalsSection } from "./DeveloperGoalsSection";
import { parseCheckinJsonRecords } from "./checkinJson";

interface Profile {
  id: string;
  full_name: string;
  email: string;
}

interface Client {
  id: string;
  name: string;
}

interface TeamCheckinSettingsV2Props {
  teamMembers: Profile[];
  allClients: Client[];
}

interface ClientSettingsData {
  checkin_time: string;
  checkout_time: string;
  timezone: string;
  manager_direction: string | null;
  manager_question: string | null;
  use_auto_calculated_revenue: boolean;
  use_auto_calculated_meetings: boolean;
  override_daily_revenue: number | null;
  override_daily_meetings: number | null;
  override_daily_orders: number | null;
  checkin_enabled: boolean;
  sales_function: string | null;
}

interface CustomGoal {
  id?: string;
  goal_name: string;
  goal_type: string;
  monthly_target: number;
  daily_target: number | null;
  is_auto_calculated: boolean;
  sort_order: number;
  parent_goal_id?: string | null;
  parent_std_metric?: string | null;
  is_new?: boolean;
}

// Metas padrão que podem ser meta-mãe de uma submeta.
const STD_PARENTS: { key: string; label: string }[] = [
  { key: 'meetings', label: 'Reuniões Marcadas' },
  { key: 'orders', label: 'Leads Validados' },
  { key: 'revenue', label: 'Atividades' },
];
const STD_PARENT_LABEL: Record<string, string> = Object.fromEntries(STD_PARENTS.map((s) => [s.key, s.label]));

const GOAL_TYPES = [
  { value: 'currency', label: 'Moeda (R$)' },
  { value: 'number', label: 'Número' },
  { value: 'percentage', label: 'Percentual (%)' },
];

interface MemberSettingsCardV2Props {
  member: Profile;
  allClients: Client[];
  initialCheckinCount?: number;
}

function MemberSettingsCardV2({ member, allClients, initialCheckinCount = 0 }: MemberSettingsCardV2Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [enabledClientIds, setEnabledClientIds] = useState<Set<string>>(new Set());
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [clientSettingsMap, setClientSettingsMap] = useState<Map<string, ClientSettingsData>>(new Map());
  const [assignedClients, setAssignedClients] = useState<Client[]>([]);

  const fetchAssignedClients = async () => {
    const { data: assignments } = await supabase
      .from('client_user_assignments')
      .select('client_id')
      .eq('user_id', member.id);
    
    if (!assignments || assignments.length === 0) {
      setAssignedClients([]);
      return;
    }
    
    const assignedIds = assignments.map(a => a.client_id);
    const filtered = allClients.filter(c => assignedIds.includes(c.id));
    setAssignedClients(filtered);
  };

  useEffect(() => {
    if (isOpen && !hasLoaded) {
      fetchAssignedClients();
      fetchAllClientSettings();
      setHasLoaded(true);
    }
  }, [isOpen, hasLoaded]);

  const fetchAllClientSettings = async () => {
    setIsLoading(true);
    try {
      const { data } = await supabase
        .from('daily_checkin_settings')
        .select('*')
        .eq('user_id', member.id);

      if (data) {
        const enabled = new Set<string>();
        const settingsMap = new Map<string, ClientSettingsData>();
        
        data.forEach(s => {
          if (s.checkin_enabled !== 'false') {
            enabled.add(s.client_id);
          }
          settingsMap.set(s.client_id, {
            checkin_time: s.checkin_time?.substring(0, 5) || '06:30',
            checkout_time: s.checkout_time?.substring(0, 5) || '12:45',
            timezone: s.timezone || 'America/Sao_Paulo',
            manager_direction: s.manager_direction,
            manager_question: s.manager_question,
            use_auto_calculated_revenue: !!(s.use_auto_calculated_revenue ?? true),
            use_auto_calculated_meetings: !!(s.use_auto_calculated_meetings ?? true),
            override_daily_revenue: Number(s.override_daily_revenue) || undefined,
            override_daily_meetings: Number(s.override_daily_meetings) || undefined,
            override_daily_orders: Number(s.override_daily_orders) || undefined,
            checkin_enabled: s.checkin_enabled !== 'false',
            sales_function: s.sales_function ?? null
          });
        });

        setEnabledClientIds(enabled);
        setClientSettingsMap(settingsMap);
        
        // Auto-select first enabled client for configuration
        if (enabled.size > 0) {
          setSelectedClientId([...enabled][0]);
        }
      }
    } catch (error) {
      console.error('Error fetching settings:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClientToggle = async (clientId: string, enabled: boolean) => {
    const newEnabled = new Set(enabledClientIds);
    
    if (enabled) {
      newEnabled.add(clientId);
    } else {
      newEnabled.delete(clientId);
    }
    
    setEnabledClientIds(newEnabled);

    // Get existing settings or defaults
    const existingSettings = clientSettingsMap.get(clientId) || {
      checkin_time: '06:30',
      checkout_time: '12:45',
      timezone: 'America/Sao_Paulo',
      manager_direction: null,
      manager_question: null,
      use_auto_calculated_revenue: true,
      use_auto_calculated_meetings: true,
      override_daily_revenue: null,
      override_daily_meetings: null,
      override_daily_orders: null,
      checkin_enabled: enabled
    };

    try {
      const { error } = await supabase
        .from('daily_checkin_settings')
        .upsert({
          user_id: member.id,
          client_id: clientId,
          checkin_time: existingSettings.checkin_time + ':00',
          checkout_time: existingSettings.checkout_time + ':00',
          timezone: existingSettings.timezone,
          checkin_enabled: enabled
        } as unknown as Database["public"]["Tables"]["daily_checkin_settings"]["Insert"], {
          onConflict: 'user_id,client_id',
        });

      if (error) throw error;

      // Update local state
      setClientSettingsMap(prev => {
        const newMap = new Map(prev);
        newMap.set(clientId, { ...existingSettings, checkin_enabled: enabled });
        return newMap;
      });

      const client = assignedClients.find(c => c.id === clientId);
      toast.success(
        enabled 
          ? `Check-in habilitado para ${client?.name}`
          : `Check-in desabilitado para ${client?.name}`
      );

      // If enabling and no client is selected, select this one
      if (enabled && !selectedClientId) {
        setSelectedClientId(clientId);
      }
    } catch (error) {
      console.error('Error toggling client:', error);
      toast.error("Erro ao salvar");
      // Rollback
      if (enabled) {
        newEnabled.delete(clientId);
      } else {
        newEnabled.add(clientId);
      }
      setEnabledClientIds(newEnabled);
    }
  };

  // Use loaded count if available, otherwise use initial count from parent
  const displayCount = hasLoaded ? enabledClientIds.size : initialCheckinCount;

  return (
    <Card className={`overflow-hidden border-l-4 ${displayCount > 0 ? 'border-l-primary' : 'border-l-muted-foreground/30'}`}>
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer hover:bg-muted/50 transition-colors">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className={`h-10 w-10 rounded-full flex items-center justify-center ${displayCount > 0 ? 'bg-primary/10' : 'bg-muted'}`}>
                  <User className={`h-5 w-5 ${displayCount > 0 ? 'text-primary' : 'text-muted-foreground'}`} />
                </div>
                <div className="text-left">
                  <CardTitle className="text-base">{member.full_name || member.email}</CardTitle>
                  <p className="text-sm text-muted-foreground">{member.email}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {displayCount > 0 ? (
                  <Badge variant="secondary" className="gap-1">
                    <Building className="h-3 w-3" />
                    {displayCount} cliente{displayCount !== 1 ? 's' : ''}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">
                    Nenhum check-in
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
                {/* Client Selection */}
                <div className="space-y-3">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <Building className="h-4 w-4" />
                    Clientes para Check-in
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Selecione para quais clientes este colaborador deve fazer check-in diário
                  </p>
                  <div className="flex flex-wrap gap-2 p-4 border rounded-lg bg-muted/30">
                    {assignedClients.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Nenhum cliente atribuído a este colaborador.
                      </p>
                    ) : (
                      assignedClients.map(client => (
                        <div 
                          key={client.id}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                            enabledClientIds.has(client.id) 
                              ? 'bg-primary/10 border-primary text-primary' 
                              : 'bg-background hover:bg-muted'
                          }`}
                          onClick={() => handleClientToggle(client.id, !enabledClientIds.has(client.id))}
                        >
                          <Checkbox 
                            checked={enabledClientIds.has(client.id)}
                            onCheckedChange={(checked) => handleClientToggle(client.id, !!checked)}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <span className="text-sm font-medium">{client.name}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Settings per Client */}
                {enabledClientIds.size > 0 && (
                  <div className="space-y-4">
                    <Label className="text-sm font-medium flex items-center gap-2">
                      <Settings className="h-4 w-4" />
                      Configurar Detalhes
                    </Label>
                    
                    <Tabs 
                      value={selectedClientId || ''} 
                      onValueChange={setSelectedClientId}
                      className="w-full"
                    >
                      <TabsList className="w-full flex-wrap h-auto gap-1">
                        {[...enabledClientIds].map(clientId => {
                          const client = assignedClients.find(c => c.id === clientId);
                          return (
                            <TabsTrigger 
                              key={clientId} 
                              value={clientId}
                              className="text-xs"
                            >
                              {client?.name}
                            </TabsTrigger>
                          );
                        })}
                      </TabsList>

                      {[...enabledClientIds].map(clientId => (
                        <TabsContent key={clientId} value={clientId} className="mt-4">
                          <ClientSettingsForm 
                            member={member}
                            clientId={clientId}
                            clientName={assignedClients.find(c => c.id === clientId)?.name || ''}
                            initialSettings={clientSettingsMap.get(clientId)}
                            onSettingsChange={(settings) => {
                              setClientSettingsMap(prev => {
                                const newMap = new Map(prev);
                                newMap.set(clientId, settings);
                                return newMap;
                              });
                            }}
                          />
                        </TabsContent>
                      ))}
                    </Tabs>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function DevTasksPreview({ memberId, clientId }: { memberId: string; clientId: string }) {
  const [tasks, setTasks] = useState<{ id: string; title: string; description: string | null }[]>([]);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const fetchData = async () => {
      // Fetch active tasks
      const { data } = await supabase
        .from("developer_checkin_tasks")
        .select("id, title, description")
        .eq("user_id", memberId)
        .eq("client_id", clientId)
        .eq("is_active", true)
        .order("sort_order", { ascending: true });
      setTasks(data || []);

      // Fetch last checkout to identify completed tasks
      const { data: logs } = await supabase
        .from("daily_checkin_logs")
        .select("checkout_custom_goals_achieved, priorities")
        .eq("user_id", memberId)
        .eq("client_id", clientId)
        .not("checkout_at", "is", null)
        .order("log_date", { ascending: false })
        .limit(1);

      if (logs && logs.length > 0) {
        const log = logs[0];
        const goalsArray = parseCheckinJsonRecords(log.checkout_custom_goals_achieved);
        const priorities = parseCheckinJsonRecords(log.priorities);
        const doneIds = new Set<string>();
        const goalsMap = new Map<string, Record<string, unknown>>();
        goalsArray.forEach((goal) => {
          if (typeof goal.id === "string") goalsMap.set(goal.id, goal);
        });

        if (priorities.length > 0) {
          priorities.forEach((priority) => {
            if (typeof priority.id === "string" && goalsMap.get(priority.id)?.status === "done") {
              doneIds.add(priority.id);
            }
          });
        }
        setCompletedIds(doneIds);
      }
    };
    fetchData();
  }, [memberId, clientId]);

  // Filter: preview shows only non-completed tasks
  const activeTasks = tasks.filter(t => !completedIds.has(t.id));
  const completedTasks = tasks.filter(t => completedIds.has(t.id));

  if (tasks.length === 0) {
    return (
      <div className="text-xs text-muted-foreground text-center py-2">
        Nenhuma tarefa configurada para este desenvolvedor.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label className="text-xs flex items-center gap-1">
        <Target className="h-3 w-3" />
        Tarefas do Dia
      </Label>
      <div className="space-y-1.5">
        {activeTasks.map((task) => (
          <div key={task.id} className="flex items-start gap-2 bg-muted rounded-lg p-2">
            <Checkbox disabled checked={false} className="mt-0.5" />
            <div>
              <div className="text-xs font-medium">{task.title}</div>
              {task.description && (
                <div className="text-[10px] text-muted-foreground">{task.description}</div>
              )}
            </div>
          </div>
        ))}
        {completedTasks.map((task) => (
          <div key={task.id} className="flex items-start gap-2 bg-muted/50 rounded-lg p-2 opacity-60">
            <Check className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
            <div>
              <div className="text-xs font-medium line-through text-muted-foreground">{task.title}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ClientSettingsFormProps {
  member: Profile;
  clientId: string;
  clientName: string;
  initialSettings?: ClientSettingsData;
  onSettingsChange: (settings: ClientSettingsData) => void;
}

function ClientSettingsForm({ member, clientId, clientName, initialSettings, onSettingsChange }: ClientSettingsFormProps) {
  const { user, profile } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [isDeveloper, setIsDeveloper] = useState(false);
  // Carimbo da última gravação das configurações deste usuário/cliente.
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Settings state
  const [checkinTime, setCheckinTime] = useState(initialSettings?.checkin_time || "06:30");
  const [checkoutTime, setCheckoutTime] = useState(initialSettings?.checkout_time || "12:45");
  const [timezone, setTimezone] = useState(initialSettings?.timezone || "America/Sao_Paulo");
  const [direction, setDirection] = useState(initialSettings?.manager_direction || "");
  const [question, setQuestion] = useState(initialSettings?.manager_question || "");
  const [useAutoRevenue, setUseAutoRevenue] = useState(initialSettings?.use_auto_calculated_revenue ?? true);
  const [useAutoMeetings, setUseAutoMeetings] = useState(initialSettings?.use_auto_calculated_meetings ?? true);
  const [overrideRevenue, setOverrideRevenue] = useState<string>(initialSettings?.override_daily_revenue?.toString() || "");
  const [overrideMeetings, setOverrideMeetings] = useState<string>(initialSettings?.override_daily_meetings?.toString() || "");
  const [overrideOrders, setOverrideOrders] = useState<string>(initialSettings?.override_daily_orders?.toString() || "");
  const [salesFunction, setSalesFunction] = useState<string>(initialSettings?.sales_function || "auto");
  const [customGoals, setCustomGoals] = useState<CustomGoal[]>([]);
  const [goalsToDelete, setGoalsToDelete] = useState<string[]>([]);
  const [hasLoadedGoals, setHasLoadedGoals] = useState(false);

  const { calculatedGoals, hasUserGoals, isLoading: isLoadingGoals } = useAutoCalculatedGoals(member.id, clientId);

  // Detect if member is a developer
  useEffect(() => {
    const checkRole = async () => {
      const { data } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', member.id)
        .eq('role', 'developer')
        .maybeSingle();
      setIsDeveloper(!!data);
    };
    checkRole();
  }, [member.id]);

  // Carrega o carimbo de "última gravação" persistido (updated_at).
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase
        .from('daily_checkin_settings')
        .select('updated_at')
        .eq('user_id', member.id)
        .eq('client_id', clientId)
        .maybeSingle();
      if (active) setLastSavedAt(data?.updated_at ?? null);
    })();
    return () => { active = false; };
  }, [member.id, clientId]);

  useEffect(() => {
    if (!hasLoadedGoals) {
      fetchCustomGoals();
      setHasLoadedGoals(true);
    }
  }, [clientId, hasLoadedGoals]);

  // Update local state when initialSettings change (tab switch)
  useEffect(() => {
    if (initialSettings) {
      setCheckinTime(initialSettings.checkin_time || "06:30");
      setCheckoutTime(initialSettings.checkout_time || "12:45");
      setTimezone(initialSettings.timezone || "America/Sao_Paulo");
      setDirection(initialSettings.manager_direction || "");
      setQuestion(initialSettings.manager_question || "");
      setUseAutoRevenue(initialSettings.use_auto_calculated_revenue ?? true);
      setUseAutoMeetings(initialSettings.use_auto_calculated_meetings ?? true);
      setOverrideRevenue(initialSettings.override_daily_revenue?.toString() || "");
      setOverrideMeetings(initialSettings.override_daily_meetings?.toString() || "");
      setOverrideOrders(initialSettings.override_daily_orders?.toString() || "");
      setSalesFunction(initialSettings.sales_function || "auto");
    }
    setHasLoadedGoals(false);
  }, [clientId]);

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
        sort_order: g.sort_order ?? 0,
        parent_goal_id: g.parent_goal_id ?? null,
        parent_std_metric: g.parent_std_metric ?? null
      })));
    }
    setGoalsToDelete([]);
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
        parent_goal_id: null,
        parent_std_metric: null,
        is_new: true
      }
    ]);
  };

  const handleUpdateGoal = (index: number, field: keyof CustomGoal, value: string | number | boolean | null) => {
    const updated = [...customGoals];
    updated[index] = { ...updated[index], [field]: value };
    setCustomGoals(updated);
  };

  // Define a meta-mãe: 'none' (nenhuma), 'std:<metric>' (meta padrão) ou um id
  // de meta personalizada. Mantém os dois campos mutuamente exclusivos.
  const handleSetParent = (index: number, v: string) => {
    const updated = [...customGoals];
    if (v === 'none') {
      updated[index] = { ...updated[index], parent_goal_id: null, parent_std_metric: null };
    } else if (v.startsWith('std:')) {
      updated[index] = { ...updated[index], parent_std_metric: v.slice(4), parent_goal_id: null };
    } else {
      updated[index] = { ...updated[index], parent_goal_id: v, parent_std_metric: null };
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

  const handleSave = async () => {
    setIsSaving(true);
    const savedAtIso = new Date().toISOString();
    try {
      const settings: ClientSettingsData = {
        checkin_time: checkinTime,
        checkout_time: checkoutTime,
        timezone,
        manager_direction: direction || null,
        manager_question: question || null,
        use_auto_calculated_revenue: false,
        use_auto_calculated_meetings: false,
        override_daily_revenue: overrideRevenue ? parseFloat(overrideRevenue) : null,
        override_daily_meetings: overrideMeetings ? parseInt(overrideMeetings) : null,
        override_daily_orders: overrideOrders ? parseInt(overrideOrders) : null,
        checkin_enabled: true
      };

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
          use_auto_calculated_revenue: false,
          use_auto_calculated_meetings: false,
          override_daily_revenue: settings.override_daily_revenue,
          override_daily_meetings: settings.override_daily_meetings,
          override_daily_orders: settings.override_daily_orders,
          use_auto_calculated_orders: false,
          checkin_enabled: true,
          sales_function: salesFunction === 'auto' ? null : salesFunction,
          updated_at: savedAtIso
        } as unknown as Database["public"]["Tables"]["daily_checkin_settings"]["Insert"], {
          onConflict: 'user_id,client_id',
        });

      if (settingsError) throw settingsError;

      // Soft delete removed goals
      if (goalsToDelete.length > 0) {
        // Fetch old data for audit
        const { data: oldGoals } = await supabase
          .from('daily_checkin_goals')
          .select('*')
          .in('id', goalsToDelete);

        await supabase
          .from('daily_checkin_goals')
          .update({ deleted_at: new Date().toISOString(), deleted_by: (await supabase.auth.getUser()).data.user?.id })
          .in('id', goalsToDelete);

        // Insert audit logs
        for (const oldGoal of (oldGoals || [])) {
          await supabase.from('checkin_audit_log').insert({
            table_name: 'daily_checkin_goals',
            record_id: oldGoal.id,
            action: 'delete',
            old_data: oldGoal,
            performed_by: (await supabase.auth.getUser()).data.user?.id,
            client_id: clientId,
            user_id: member.id,
          });
        }
      }

      // Save custom goals — sempre conferindo erro E linhas afetadas. Sem o
      // .select()/checagem, um UPDATE bloqueado por RLS (ex.: owner sem a role
      // 'manager' antes da migration) voltava como sucesso com 0 linhas e o
      // gestor via "salvo" sem nada persistir.
      for (const goal of customGoals) {
        if (!goal.goal_name.trim()) continue;

        if (goal.is_new || !goal.id) {
          const { data: ins, error: insErr } = await supabase
            .from('daily_checkin_goals')
            .insert({
              user_id: member.id,
              client_id: clientId,
              goal_name: goal.goal_name,
              goal_type: goal.goal_type,
              monthly_target: goal.monthly_target,
              daily_target: String(goal.daily_target),
              is_auto_calculated: goal.is_auto_calculated,
              sort_order: goal.sort_order,
              parent_goal_id: goal.parent_goal_id ?? null,
              parent_std_metric: goal.parent_std_metric ?? null
            } as unknown as Database["public"]["Tables"]["daily_checkin_goals"]["Insert"])
            .select('id');
          if (insErr) throw insErr;
          if (!ins || ins.length === 0) throw new Error(`Sem permissão para criar a meta "${goal.goal_name}".`);
        } else {
          const { data: upd, error: updErr } = await supabase
            .from('daily_checkin_goals')
            .update({
              goal_name: goal.goal_name,
              goal_type: goal.goal_type,
              monthly_target: goal.monthly_target,
              daily_target: String(goal.daily_target),
              is_auto_calculated: goal.is_auto_calculated,
              sort_order: goal.sort_order,
              parent_goal_id: goal.parent_goal_id ?? null,
              parent_std_metric: goal.parent_std_metric ?? null
            } as unknown as Database["public"]["Tables"]["daily_checkin_goals"]["Update"])
            .eq('id', goal.id)
            .select('id');
          if (updErr) throw updErr;
          if (!upd || upd.length === 0) throw new Error(`Sem permissão para atualizar a meta "${goal.goal_name}" (a edição não foi salva).`);
        }
      }

      // === Sincronização com o check-in ABERTO do dia atual ===
      // Regra: apenas o log de hoje, ainda sem check-out, é atualizado. Dias
      // anteriores e check-ins já encerrados (com check-out) ficam como estão.
      // O dono recebe o alerta de alteração. Falhas aqui não quebram o salvar.
      try {
        const today = todayInTimezone(timezone);
        const { data: openLog } = await supabase
          .from('daily_checkin_logs')
          .select('id, log_date, manager_direction, manager_question, daily_meetings_target, daily_orders_target, daily_revenue_target')
          .eq('user_id', member.id)
          .eq('client_id', clientId)
          .eq('log_date', today)
          .is('checkout_at', null)
          .order('checkin_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (openLog) {
          const logUpdate: Database["public"]["Tables"]["daily_checkin_logs"]["Update"] = {
            manager_direction: direction || null,
            manager_question: question || null,
          };
          // Só sobrescreve uma meta quando há override explícito; em branco,
          // mantém o valor que já está no check-in do dia.
          if (overrideMeetings !== "") logUpdate.daily_meetings_target = parseInt(overrideMeetings) || 0;
          if (overrideOrders !== "") logUpdate.daily_orders_target = parseInt(overrideOrders) || 0;
          if (overrideRevenue !== "") logUpdate.daily_revenue_target = parseFloat(overrideRevenue) || 0;

          const before = {
            manager_direction: openLog.manager_direction ?? null,
            manager_question: openLog.manager_question ?? null,
            daily_meetings_target: openLog.daily_meetings_target || 0,
            daily_orders_target: openLog.daily_orders_target || 0,
            daily_revenue_target: openLog.daily_revenue_target || 0,
          };
          const after = {
            manager_direction: direction || null,
            manager_question: question || null,
            daily_meetings_target: 'daily_meetings_target' in logUpdate ? logUpdate.daily_meetings_target : before.daily_meetings_target,
            daily_orders_target: 'daily_orders_target' in logUpdate ? logUpdate.daily_orders_target : before.daily_orders_target,
            daily_revenue_target: 'daily_revenue_target' in logUpdate ? logUpdate.daily_revenue_target : before.daily_revenue_target,
          };

          await supabase.from('daily_checkin_logs').update(logUpdate).eq('id', openLog.id);

          await notifyCheckinOwner({
            ownerId: member.id,
            editorId: user?.id,
            editorName: profile?.full_name || profile?.email || 'O gestor',
            logId: openLog.id,
            logDate: openLog.log_date,
            clientName,
            changes: diffCommonFields(before, after),
          });
        }
      } catch (syncErr) {
        console.error('Falha ao sincronizar Configurações com o check-in aberto do dia:', syncErr);
      }

      setGoalsToDelete([]);
      setLastSavedAt(savedAtIso);
      onSettingsChange(settings);
      toast.success(`Configurações de ${clientName} salvas!`);
      setShowPreview(true);
    } catch (error) {
      console.error('Error saving settings:', error);
      toast.error(error instanceof Error && error.message ? error.message : "Erro ao salvar configurações");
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
    daily_orders_target: parseInt(overrideOrders) || 0,
    custom_goals: customGoals.filter(g => g.goal_name.trim()).map(g => ({
      id: g.id || 'new',
      goal_name: g.goal_name,
      goal_type: g.goal_type,
      daily_target: g.daily_target || 0,
      monthly_target: g.monthly_target,
      parent_goal_id: g.parent_goal_id ?? null
    }))
  };

  const timezoneLabel = TIMEZONES.find(tz => tz.value === timezone)?.label || timezone;

  return (
    <div className="space-y-6 p-4 border rounded-lg bg-muted/20">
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

      {isDeveloper ? (
        <div className="space-y-6">
          <DeveloperTasksSection memberId={member.id} clientId={clientId} />
          <div className="border-t" />
          {/* Sem clientId: a métrica é da pessoa e soma todas as contas. */}
          <DeveloperGoalsSection memberId={member.id} />
        </div>
      ) : (
        <>
          {/* Função nesta conta (SDR / AE) */}
          <div className="space-y-2">
            <h3 className="text-sm font-medium flex items-center gap-2">
              <User className="h-4 w-4" />
              Função nesta conta
            </h3>
            <Select value={salesFunction} onValueChange={setSalesFunction}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automático (pela alocação)</SelectItem>
                <SelectItem value="sdr">SDR</SelectItem>
                <SelectItem value="ae">Account Executive (AE)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Define se o check-in, o check-out e a reunião diária mostram a visão de SDR ou de AE
              para esta conta. Em "Automático", o sistema decide pela alocação de receita.
            </p>
          </div>

          {/* Daily Goals */}
          <div className="space-y-4">
            <h3 className="text-sm font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              Metas Diárias
            </h3>
            {isLoadingGoals ? (
              <div className="text-sm text-muted-foreground">Calculando...</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 border rounded-lg bg-background space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">Reuniões Marcadas</Label>
                  </div>
                  <Input
                    type="number"
                    min="0"
                    value={overrideMeetings}
                    onChange={(e) => setOverrideMeetings(e.target.value)}
                    placeholder="Valor"
                    className="h-8"
                  />
                </div>

                <div className="p-3 border rounded-lg bg-background space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">Leads Validados</Label>
                  </div>
                  <Input
                    type="number"
                    min="0"
                    value={overrideOrders}
                    onChange={(e) => setOverrideOrders(e.target.value)}
                    placeholder="Valor"
                    className="h-8"
                  />
                </div>

                <div className="p-3 border rounded-lg bg-background space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm">Atividades</Label>
                  </div>
                  <Input
                    type="number"
                    min="0"
                    value={overrideRevenue}
                    onChange={(e) => setOverrideRevenue(e.target.value)}
                    placeholder="Valor"
                    className="h-8"
                  />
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
                {customGoals.map((goal, index) => {
                  // Possíveis pais: outras metas salvas que NÃO são submetas (1 nível).
                  const parentOptions = customGoals.filter(
                    (g) => g.id && g.id !== goal.id && !g.parent_goal_id && g.goal_name.trim(),
                  );
                  const isParent = customGoals.some((g) => g.parent_goal_id && g.parent_goal_id === goal.id);
                  const childrenSum = customGoals
                    .filter((g) => g.parent_goal_id === goal.id)
                    .reduce((s, g) => s + (Number(g.daily_target) || 0), 0);
                  return (
                  <div key={goal.id || index} className="flex items-center gap-2 p-2 border rounded-lg bg-background">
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
                      <SelectTrigger className="w-24 h-8">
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
                    {/* Submeta de: meta-mãe = uma padrão (Reuniões/Leads/Atividades)
                        ou outra meta personalizada salva. */}
                    {!isParent && (
                      <Select
                        value={
                          goal.parent_std_metric
                            ? `std:${goal.parent_std_metric}`
                            : (goal.parent_goal_id ?? 'none')
                        }
                        onValueChange={(v) => handleSetParent(index, v)}
                      >
                        <SelectTrigger className="w-40 h-8" title="Tornar esta meta uma submeta de outra">
                          <SelectValue placeholder="Submeta de…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Não é submeta</SelectItem>
                          {STD_PARENTS.map((s) => (
                            <SelectItem key={s.key} value={`std:${s.key}`}>
                              Submeta de: {s.label}
                            </SelectItem>
                          ))}
                          {parentOptions.map((p) => (
                            <SelectItem key={p.id} value={p.id as string}>
                              Submeta de: {p.goal_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    {isParent ? (
                      <div
                        className="flex h-8 w-24 items-center justify-center rounded-md border bg-muted text-xs font-medium"
                        title="Meta da soma das submetas"
                      >
                        Σ {childrenSum}
                      </div>
                    ) : (
                      <Input
                        type="number"
                        value={goal.daily_target ?? ""}
                        onChange={(e) => handleUpdateGoal(index, 'daily_target', e.target.value ? parseFloat(e.target.value) : null)}
                        placeholder="Meta diária"
                        className="w-24 h-8"
                      />
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => handleRemoveGoal(index)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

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
          {isSaving ? "Salvando..." : "Salvar"}
        </Button>
        <Button
          variant="outline"
          onClick={() => setShowPreview(!showPreview)}
        >
          <Eye className="h-4 w-4 mr-2" />
          {showPreview ? "Ocultar Preview" : "Ver Preview"}
        </Button>
      </div>

      {/* Registro visual da última gravação das configurações */}
      {lastSavedAt && (
        <p className="text-xs text-muted-foreground">
          Salvo a última vez em{" "}
          {new Date(lastSavedAt).toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      )}

  {/* Check-in Preview */}
      {showPreview && (
        <div className="mt-4 p-4 border-2 border-primary/20 rounded-lg bg-primary/5">
          <div className="flex items-center gap-2 mb-4">
            <Eye className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium text-primary">Preview do Check-in - {clientName}</span>
          </div>
          
          <div className="space-y-4 bg-background rounded-lg p-4 border">
            <div className="text-center border-b pb-3">
              <h4 className="font-semibold flex items-center justify-center gap-2">
                ☀️ Bom dia! Check-in Diário
              </h4>
              <p className="text-xs text-muted-foreground">
                {isDeveloper ? "Selecione as tarefas que pretende realizar hoje" : "Revise suas metas e prioridades para hoje"}
              </p>
            </div>

            {isDeveloper ? (
              <DevTasksPreview memberId={member.id} clientId={clientId} />
            ) : (
              <div className="space-y-2">
                <Label className="text-xs flex items-center gap-1">
                  <Target className="h-3 w-3" />
                  Metas do Dia
                </Label>
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-muted rounded-lg p-2 text-center">
                    <div className="text-[10px] text-muted-foreground">Reuniões Marcadas</div>
                    <div className="font-semibold text-xs">{effectiveGoals.daily_meetings_target}</div>
                  </div>
                  <div className="bg-muted rounded-lg p-2 text-center">
                    <div className="text-[10px] text-muted-foreground">Leads Validados</div>
                    <div className="font-semibold text-xs">{effectiveGoals.daily_orders_target}</div>
                  </div>
                  <div className="bg-muted rounded-lg p-2 text-center">
                    <div className="text-[10px] text-muted-foreground">Atividades</div>
                    <div className="font-semibold text-xs">{effectiveGoals.daily_revenue_target}</div>
                  </div>
                </div>

                {effectiveGoals.custom_goals.length > 0 && (() => {
                  const all = effectiveGoals.custom_goals;
                  const childrenOf = (id: string) => all.filter((g) => g.parent_goal_id === id);
                  const topLevel = all.filter((g) => !g.parent_goal_id);
                  return (
                    <div className="grid grid-cols-3 gap-2">
                      {topLevel.map((goal) => {
                        const children = childrenOf(goal.id);
                        const target = children.length
                          ? children.reduce((s, c) => s + (Number(c.daily_target) || 0), 0)
                          : goal.daily_target;
                        return (
                          <div key={goal.id} className="bg-muted rounded-lg p-2 text-center">
                            <div className="text-[10px] text-muted-foreground truncate">{goal.goal_name}</div>
                            <div className="font-semibold text-xs">{formatValue(target, goal.goal_type)}</div>
                            {children.length > 0 && (
                              <div className="mt-1 space-y-0.5 border-t border-border/50 pt-1 text-left">
                                {children.map((c) => (
                                  <div key={c.id} className="flex justify-between gap-1 text-[10px]">
                                    <span className="min-w-0 truncate text-muted-foreground">{c.goal_name}</span>
                                    <span className="tabular-nums">{formatValue(c.daily_target, c.goal_type)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}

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

            {question && (
              <div className="bg-accent/50 rounded-lg p-2">
                <Label className="text-xs font-medium">Pergunta do Gestor:</Label>
                <p className="text-xs text-muted-foreground italic">"{question}"</p>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">{isDeveloper ? "Acredita que consegue completar as tarefas?" : "Acredita que consegue atingir a meta?"}</Label>
              <div className="flex gap-3 text-xs">
                <span className="text-muted-foreground">○ Sim</span>
                <span className="text-muted-foreground">○ Não</span>
                <span className="text-muted-foreground">○ Talvez</span>
              </div>
            </div>

            <Button size="sm" className="w-full" disabled>
              <Check className="h-3 w-3 mr-1" />
              Confirmar Check-in
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TeamCheckinSettingsV2({ teamMembers, allClients }: TeamCheckinSettingsV2Props) {
  const [checkinCounts, setCheckinCounts] = useState<Map<string, number>>(new Map());
  const [isLoadingCounts, setIsLoadingCounts] = useState(true);

  useEffect(() => {
    const fetchCheckinCounts = async () => {
      try {
        const { data } = await supabase
          .from('daily_checkin_settings')
          .select('user_id, client_id')
          .eq('checkin_enabled', 'true');

        if (data) {
          const counts = new Map<string, number>();
          data.forEach(row => {
            counts.set(row.user_id, (counts.get(row.user_id) || 0) + 1);
          });
          setCheckinCounts(counts);
        }
      } catch (error) {
        console.error('Error fetching checkin counts:', error);
      } finally {
        setIsLoadingCounts(false);
      }
    };

    fetchCheckinCounts();
  }, []);

  if (teamMembers.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          Nenhum colaborador encontrado
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="p-4 bg-primary/10 border border-primary/20 rounded-lg">
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-primary" />
          <div>
            <p className="text-sm font-medium text-primary">Configuração de Check-ins</p>
            <p className="text-xs text-muted-foreground mt-1">
              Para cada colaborador, selecione os clientes para os quais ele deve fazer check-in diário.
              Depois, configure horários e metas específicos por cliente.
            </p>
          </div>
        </div>
      </div>
      
      <div className="space-y-3">
        {[...teamMembers].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((member) => (
          <MemberSettingsCardV2 
            key={member.id} 
            member={member} 
            allClients={allClients}
            initialCheckinCount={checkinCounts.get(member.id) || 0}
          />
        ))}
      </div>
    </div>
  );
}
