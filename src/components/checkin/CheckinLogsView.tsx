import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar, Sun, Moon, Check, X, HelpCircle, ChevronLeft, ChevronRight, Eye, RefreshCw, RotateCcw, Loader2, Pencil, LogOut, XCircle, CheckCircle2, Circle, MessageSquare } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { format, startOfMonth, endOfMonth, subMonths, addMonths, eachDayOfInterval, isWeekend } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useAuth } from "@/contexts/AuthContext";
import { fetchCheckinTeamRoles } from '@/lib/checkinTeam';
import { STD_ATIVIDADES, resolveStdTarget, subGoalIds } from '@/lib/checkinStdGoals';
import { CheckinPreviewDialog } from "./CheckinPreviewDialog";
import { CheckinEditDialog } from "./CheckinEditDialog";
import { UnifiedCheckoutDialog } from "./UnifiedCheckoutDialog";
import { toast } from "sonner";
import { parseJsonField } from "@/lib/parseJsonField";

interface CustomGoalAchieved {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  achieved: number;
}

interface CheckinTask {
  id: string;
  title: string;
  type?: string;
  selected?: boolean;
  start_time?: string | null;
  end_time?: string | null;
  status?: string;
  done_at?: string | null;
}

interface CheckinGoalTarget {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
}

type CheckoutEntry = CustomGoalAchieved | CheckinTask;

interface CheckinLog {
  id: string;
  log_date: string;
  user_id: string;
  checkin_at: string | null;
  checkout_at: string | null;
  checkin_can_achieve: boolean | null;
  checkin_observation: string | null;
  daily_revenue_target: number;
  daily_meetings_target: number;
  daily_orders_target: number | null;
  checkout_revenue_achieved: number | null;
  checkout_meetings_achieved: number | null;
  checkout_orders_achieved: number | null;
  checkout_comments: string | null;
  checkout_difference_explanation: string | null;
  custom_goals_targets: CheckinGoalTarget[];
  checkout_custom_goals_achieved: CheckoutEntry[] | null;
  priorities: CheckinTask[] | null;
  selected_funnel_stages: string[] | null;
  manager_direction: string | null;
  manager_question: string | null;
  client_id: string;
  client_name?: string;
}

interface Profile {
  id: string;
  full_name: string;
  email: string;
}

interface Client {
  id: string;
  name: string;
}

interface CheckinLogsViewProps {
  clientId?: string; // Now optional - if not provided, shows all clients
  userId?: string;
  showUserSelector?: boolean;
}

export function CheckinLogsView({ clientId, userId, showUserSelector = false }: CheckinLogsViewProps) {
  const { 
    user,
    effectiveIsOwner, 
    effectiveIsDeveloper, 
    effectiveIsManager, 
    effectiveCanManageCheckins 
  } = useAuth();
  const canViewAllUsers = effectiveIsOwner || effectiveIsManager || effectiveIsDeveloper;
  const canRecalculateLogs = effectiveIsOwner || effectiveIsManager || effectiveCanManageCheckins;
  const [logs, setLogs] = useState<CheckinLog[]>([]);
  const [users, setUsers] = useState<Profile[]>([]);
  const [clients, setClients] = useState<Map<string, string>>(new Map());
  const [selectedUserId, setSelectedUserId] = useState<string>(userId || "");
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [isLoading, setIsLoading] = useState(true);
  const [isRecalculating, setIsRecalculating] = useState<string | null>(null);
  const [previewLog, setPreviewLog] = useState<CheckinLog | null>(null);
  const [previewType, setPreviewType] = useState<'checkin' | 'checkout'>('checkin');
  const [showPreview, setShowPreview] = useState(false);
  const [editLog, setEditLog] = useState<CheckinLog | null>(null);
  const [showEdit, setShowEdit] = useState(false);
  const [stageNames, setStageNames] = useState<Map<string, string>>(new Map());
  const [checkoutLog, setCheckoutLog] = useState<CheckinLog | null>(null);
  const [showCheckout, setShowCheckout] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'with_checkin' | 'missing_checkin'>('all');

  // Sync editLog with the latest fetched data: after fetchLogs updates `logs`,
  // ensure the open dialog receives the fresh log object so the form re-initializes.
  useEffect(() => {
    if (!editLog) return;
    const fresh = logs.find(l => l.id === editLog.id);
    if (fresh && fresh !== editLog) setEditLog(fresh);
  }, [logs]);

  const [clientsLoaded, setClientsLoaded] = useState(false);

  // Config VIVA do gestor (metas + direção) por `${user_id}|${client_id}`.
  // Fonte da verdade da exibição: o check-in registrado reflete o que o gestor
  // tem configurado AGORA, batendo com a reunião diária (em vez do snapshot
  // congelado em custom_goals_targets, que defasava quando o gestor editava).
  type LiveCfg = { goals: { id: string; goal_name: string; goal_type: string; daily_target: number; parent_goal_id: string | null }[]; manager_direction: string | null };
  const [liveConfig, setLiveConfig] = useState<Map<string, LiveCfg>>(new Map());

  // Step 1: Load clients first
  useEffect(() => {
    fetchClients();
  }, []);

  // Step 2: Load users after clients are loaded (if user selector is shown)
  useEffect(() => {
    if (clientsLoaded && showUserSelector) {
      fetchUsers();
    } else if (clientsLoaded && !showUserSelector && !userId) {
      // No user selector and no userId — nothing to load
      setIsLoading(false);
    }
  }, [clientsLoaded, showUserSelector, canViewAllUsers, clientId]);

  // Step 3: Set default user after users are loaded
  useEffect(() => {
    if (showUserSelector && users.length > 0 && !selectedUserId) {
      setSelectedUserId(users[0].id);
    } else if (showUserSelector && users.length === 0 && clientsLoaded) {
      // Users loaded but none found — stop loading
      setIsLoading(false);
    }
  }, [users, showUserSelector, selectedUserId, clientsLoaded]);

  // Step 4: Fetch logs when we have a valid user and clients are loaded
  useEffect(() => {
    const targetUserId = userId || selectedUserId;
    if (targetUserId && clientsLoaded) {
      fetchLogs();
    }
  }, [selectedUserId, userId, currentMonth, clientsLoaded]);

  const fetchClients = async () => {
    const { data } = await supabase
      .from('clients')
      .select('id, name')
      .eq('is_active', true);
    
    if (data) {
      const clientMap = new Map<string, string>();
      data.forEach(c => clientMap.set(c.id, c.name));
      setClients(clientMap);
    }
    setClientsLoaded(true);
  };

  const fetchUsers = async () => {
    // Quem pode ser escolhido no seletor: sales_rep e developer sempre, gestor e
    // owner só com check-in habilitado. Ver src/lib/checkinTeam.ts.
    const teamRoles = await fetchCheckinTeamRoles();
    const salesRepIds = [...teamRoles.keys()];
    const salesRepIdsSet = new Set(salesRepIds);
    
    let profileList: Profile[] = [];

    // Owners and managers can see all approved sales_rep users
    if (canViewAllUsers) {
      if (salesRepIds.length > 0) {
        const { data } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .eq('is_approved', true)
          .neq('is_active', 'false')
          .in('id', salesRepIds);
        profileList = data || [];
      }
    } else if (clientId) {
      const { data: assignmentData } = await supabase
        .from('client_user_assignments')
        .select('user_id')
        .eq('client_id', clientId);

      if (assignmentData) {
        const assignedIds = assignmentData.map(a => a.user_id).filter(id => salesRepIdsSet.has(id));
        if (assignedIds.length > 0) {
          const { data } = await supabase
            .from('profiles')
            .select('id, full_name, email')
            .eq('is_approved', true)
            .neq('is_active', 'false')
            .in('id', assignedIds);
          profileList = data || [];
        }
      }
    }

    setUsers(profileList);
    // Don't set selectedUserId here - let the useEffect handle it
  };

  const fetchLogs = async () => {
    setIsLoading(true);
    const targetUserId = userId || selectedUserId;

    // Handle "all" option or missing user
    if (!targetUserId) {
      setIsLoading(false);
      return;
    }

    const start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
    const end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');

    // Fetch all check-ins for the user(s), regardless of client
    let query = supabase
      .from('daily_checkin_logs')
      .select('*')
      .gte('log_date', start)
      .lte('log_date', end)
      .order('log_date', { ascending: false });

    // If "all" selected, fetch for all users; otherwise single user
    if (targetUserId === 'all') {
      const userIds = users.map(u => u.id);
      if (userIds.length > 0) {
        query = query.in('user_id', userIds);
      } else {
        setLogs([]);
        setIsLoading(false);
        return;
      }
    } else {
      query = query.eq('user_id', targetUserId);
    }

    // Only filter by client if explicitly provided
    if (clientId) {
      query = query.eq('client_id', clientId);
    }

    const { data, error } = await query;

    try {
      if (!error && data) {
        // Parse TEXT-stored JSON fields and add client names
        const logsWithClientNames = data.map(log => {
          const parseJsonField = (val: unknown) => {
            if (Array.isArray(val)) return val;
            if (typeof val === 'string') {
              try { const parsed = JSON.parse(val); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
            }
            return [];
          };
          return {
            ...log,
            client_name: clients.get(log.client_id) || 'Cliente desconhecido',
            selected_funnel_stages: parseJsonField<string>(log.selected_funnel_stages),
            custom_goals_targets: parseJsonField<CheckinGoalTarget>(log.custom_goals_targets),
            checkout_custom_goals_achieved: parseJsonField<CheckoutEntry>(log.checkout_custom_goals_achieved),
          };
        }) as unknown as CheckinLog[];
        setLogs(logsWithClientNames);

        // Config VIVA do gestor para os usuários exibidos — exibida no lugar do
        // snapshot, para o check-in registrado bater com a reunião diária.
        const logUserIds = Array.from(new Set(logsWithClientNames.map(l => l.user_id).filter(Boolean)));
        if (logUserIds.length > 0) {
          const [goalsRes, settingsRes] = await Promise.all([
            supabase
              .from('daily_checkin_goals')
              .select('user_id, client_id, id, goal_name, goal_type, daily_target, monthly_target, is_auto_calculated, sort_order, parent_goal_id')
              .in('user_id', logUserIds)
              .eq('is_active', true)
              .is('deleted_at', null)
              .order('sort_order', { ascending: true }),
            supabase
              .from('daily_checkin_settings')
              .select('user_id, client_id, manager_direction')
              .in('user_id', logUserIds),
          ]);
          const cfg = new Map<string, LiveCfg>();
          const ensure = (k: string) => { if (!cfg.has(k)) cfg.set(k, { goals: [], manager_direction: null }); return cfg.get(k)!; };
          for (const g of goalsRes.data || []) {
            const entry = ensure(`${g.user_id}|${g.client_id}`);
            const daily = g.is_auto_calculated && g.monthly_target
              ? Math.ceil(Number(g.monthly_target) / 22)
              : (Number(g.daily_target) || 0);
            entry.goals.push({ id: g.id, goal_name: g.goal_name, goal_type: g.goal_type, daily_target: daily, parent_goal_id: g.parent_goal_id ?? null });
          }
          for (const s of settingsRes.data || []) {
            ensure(`${s.user_id}|${s.client_id}`).manager_direction = s.manager_direction ?? null;
          }
          setLiveConfig(cfg);
        } else {
          setLiveConfig(new Map());
        }

        // Fetch stage names for all selected stages
        const allStageIds = new Set<string>();
        logsWithClientNames.forEach(log => {
          parseJsonField<string>(log.selected_funnel_stages).forEach(id => allStageIds.add(id));
        });

        if (allStageIds.size > 0) {
          const { data: stagesData } = await supabase
            .from('pipedrive_stages')
            .select('id, name')
            .in('id', Array.from(allStageIds));

          if (stagesData) {
            const stageMap = new Map<string, string>();
            stagesData.forEach(s => stageMap.set(s.id, s.name));
            setStageNames(stageMap);
          }
        }
      }
    } catch (err) {
      console.error('Error processing check-in logs:', err);
    }
    setIsLoading(false);
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const formatValue = (value: number, type: string) => {
    if (type === 'currency') return formatCurrency(value);
    if (type === 'percentage') return `${value}%`;
    return Math.round(value).toString();
  };

  const getAchievementBadge = (achieved: number | null, target: number) => {
    if (achieved === null) return null;
    if (target === 0) return null;
    const ratio = achieved / target;
    if (ratio >= 1) return <Badge className="bg-green-500">100%+</Badge>;
    if (ratio >= 0.7) return <Badge className="bg-yellow-500">{Math.round(ratio * 100)}%</Badge>;
    return <Badge variant="destructive">{Math.round(ratio * 100)}%</Badge>;
  };

  const openCheckinPreview = (log: CheckinLog) => {
    setPreviewLog(log);
    setPreviewType('checkin');
    setShowPreview(true);
  };

  const openCheckoutPreview = (log: CheckinLog) => {
    setPreviewLog(log);
    setPreviewType('checkout');
    setShowPreview(true);
  };

  const openEditDialog = (log: CheckinLog) => {
    setEditLog(log);
    setShowEdit(true);
  };

  const openCheckoutDialog = (log: CheckinLog) => {
    setCheckoutLog(log);
    setShowCheckout(true);
  };

  const handleCheckoutComplete = () => {
    fetchLogs();
    setShowCheckout(false);
    setCheckoutLog(null);
  };

  const getStageName = (stageId: string) => stageNames.get(stageId) || stageId;

  // Helper: recalculate targets
  const recalculateTargets = async (log: CheckinLog) => {
    const targetUserId = log.user_id || selectedUserId || userId;
    
    const [settingsRes, allocationsRes, customGoalsRes] = await Promise.all([
      supabase
        .from('daily_checkin_settings')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('client_id', log.client_id)
        .maybeSingle(),
      supabase
        .from('user_goal_allocations')
        .select('meetings_allocation, revenue_allocation')
        .eq('user_id', targetUserId)
        .eq('client_id', log.client_id)
        .maybeSingle(),
      supabase
        .from('daily_checkin_goals')
        .select('id, goal_name, goal_type, daily_target, monthly_target, is_auto_calculated')
        .eq('user_id', targetUserId)
        .eq('client_id', log.client_id)
        .eq('is_active', true)
        // Soft-delete only sets deleted_at (is_active stays true), so without this
        // filter a recalculate would re-inject removed goals into the log snapshot.
        .is('deleted_at', null)
    ]);

    const settings = settingsRes.data;
    const allocations = allocationsRes.data;
    const customGoals = customGoalsRes.data || [];

    if (!settings) {
      throw new Error("Configurações não encontradas para este usuário/cliente");
    }

    const calculatedGoals = allocations ? {
      daily_meetings_target: Math.ceil((allocations.meetings_allocation || 0) / 22),
      daily_revenue_target: Math.ceil((allocations.revenue_allocation || 0) / 22)
    } : null;

    const getMeetings = () => {
      if (settings.use_auto_calculated_meetings && calculatedGoals?.daily_meetings_target) {
        return calculatedGoals.daily_meetings_target;
      }
      return settings.override_daily_meetings || 0;
    };

    const getRevenue = () => {
      if (settings.use_auto_calculated_revenue && calculatedGoals?.daily_revenue_target) {
        return Math.round(calculatedGoals.daily_revenue_target);
      }
      return Math.round(Number(settings.override_daily_revenue) || 0);
    };

    const newMeetings = getMeetings();
    const newRevenue = getRevenue();

    const customGoalsTargets = customGoals.map(goal => ({
      id: goal.id,
      goal_name: goal.goal_name,
      goal_type: goal.goal_type,
      daily_target: goal.is_auto_calculated && goal.monthly_target 
        ? Math.ceil(goal.monthly_target / 22) 
        : (Number(goal.daily_target) || 0)
    }));

    const { data: updatedData, error } = await supabase
      .from('daily_checkin_logs')
      .update({
        daily_meetings_target: newMeetings,
        // Com submetas penduradas em Atividades, a meta e a soma delas. Sem isto,
        // um "Recalcular" devolvia a meta ao valor cru da configuracao e ela
        // voltava a divergir do realizado, que e somado.
        daily_revenue_target: resolveStdTarget(
          subGoalIds(customGoals, STD_ATIVIDADES),
          customGoals,
          newRevenue,
        ),
        custom_goals_targets: JSON.stringify(customGoalsTargets)
      })
      .eq('id', log.id)
      .select('id');

    if (error) throw error;

    if (!updatedData || updatedData.length === 0) {
      throw new Error("Sem permissão para atualizar este registro");
    }

    return { newMeetings, newRevenue, customGoalsCount: customGoalsTargets.length };
  };

  // Helper: recalculate results
  const recalculateResults = async (log: CheckinLog) => {
    const logDate = log.log_date;
    const clientId = log.client_id;
    
    const { data: meetingsData } = await supabase
      .from('meetings')
      .select('id')
      .eq('performer_user_id', log.user_id)
      .eq('client_id', clientId)
      .gte('created_at', `${logDate}T00:00:00`)
      .lte('created_at', `${logDate}T23:59:59`);

    const { data: stagesData } = await supabase
      .from('pipedrive_stages')
      .select('pipedrive_id')
      .eq('client_id', clientId)
      .ilike('name', '%initial outreach%');

    let prospectionsCount = 0;
    if (stagesData && stagesData.length > 0) {
      const initialOutreachStageIds = stagesData.map(s => s.pipedrive_id);
      
      const { data: dealsData } = await supabase
        .from('pipedrive_deals')
        .select('id, pipedrive_stage_change_time, pipedrive_add_time')
        .eq('client_id', clientId)
        .in('stage_id', initialOutreachStageIds);
      
      const dayStart = new Date(`${logDate}T00:00:00`);
      const dayEnd = new Date(`${logDate}T23:59:59`);
      
      prospectionsCount = (dealsData || []).filter(deal => {
        const stageChangeTime = deal.pipedrive_stage_change_time ? new Date(deal.pipedrive_stage_change_time) : null;
        const addTime = deal.pipedrive_add_time ? new Date(deal.pipedrive_add_time) : null;
        const relevantTime = stageChangeTime || addTime;
        
        if (!relevantTime) return false;
        return relevantTime >= dayStart && relevantTime <= dayEnd;
      }).length;
    }

    const { data: activitiesData } = await supabase
      .from('pipedrive_activities')
      .select('id')
      .eq('client_id', clientId)
      .eq('done', true)
      .eq('due_date', logDate);

    const newMeetings = meetingsData?.length || 0;
    const newRevenue = activitiesData?.length || 0;

    const { data: updatedData, error } = await supabase
      .from('daily_checkin_logs')
      .update({
        checkout_meetings_achieved: newMeetings,
        checkout_revenue_achieved: newRevenue
      })
      .eq('id', log.id)
      .select('id');

    if (error) throw error;

    if (!updatedData || updatedData.length === 0) {
      throw new Error("Sem permissão para atualizar este registro");
    }

    return { newMeetings, newRevenue };
  };

  // Unified recalculate function
  const handleRecalculate = async (log: CheckinLog) => {
    setIsRecalculating(log.id);
    try {
      // Always recalculate targets
      await recalculateTargets(log);
      
      // Only recalculate results if checkout exists
      if (log.checkout_at) {
        await recalculateResults(log);
      }
      
      toast.success(log.checkout_at 
        ? "Metas e resultados recalculados com sucesso!" 
        : "Metas recalculadas com sucesso!"
      );
      fetchLogs();
    } catch (error: unknown) {
      console.error('Error recalculating:', error);
      toast.error(error.message || "Erro ao recalcular");
    } finally {
      setIsRecalculating(null);
    }
  };


  // Calculate working days in the month (Mon-Fri, up to today)
  const workingDaysInMonth = useMemo(() => {
    const today = new Date();
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = today < endOfMonth(currentMonth) ? today : endOfMonth(currentMonth);
    
    const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
    return days.filter(d => !isWeekend(d)).map(d => format(d, 'yyyy-MM-dd'));
  }, [currentMonth]);

  // Identify missing check-in days per user
  const missingCheckinDays = useMemo(() => {
    if (statusFilter !== 'missing_checkin') return [];
    
    const targetUserIds = selectedUserId === 'all' 
      ? users.map(u => u.id) 
      : selectedUserId ? [selectedUserId] : [];
    
    const missing: Array<{ date: string; userId: string; userName: string }> = [];
    
    targetUserIds.forEach(uid => {
      const userLogs = logs.filter(l => l.user_id === uid);
      const userCheckinDates = new Set(userLogs.filter(l => l.checkin_at).map(l => l.log_date));
      const user = users.find(u => u.id === uid);
      
      workingDaysInMonth.forEach(day => {
        if (!userCheckinDates.has(day)) {
          missing.push({
            date: day,
            userId: uid,
            userName: user?.full_name || user?.email || 'Desconhecido'
          });
        }
      });
    });
    
    return missing.sort((a, b) => b.date.localeCompare(a.date));
  }, [statusFilter, selectedUserId, logs, users, workingDaysInMonth]);

  // Filter logs based on status filter
  const filteredLogs = useMemo(() => {
    if (statusFilter === 'with_checkin') {
      return logs.filter(l => l.checkin_at);
    }
    if (statusFilter === 'missing_checkin') {
      return []; // Show missing days instead
    }
    return logs;
  }, [logs, statusFilter]);

  // Group logs by date
  const logsByDate = filteredLogs.reduce((acc, log) => {
    const date = log.log_date;
    if (!acc[date]) {
      acc[date] = [];
    }
    acc[date].push(log);
    return acc;
  }, {} as Record<string, CheckinLog[]>);

  // Get user name for display
  const getUserName = (userId: string) => {
    const user = users.find(u => u.id === userId);
    return user?.full_name || user?.email || 'Desconhecido';
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Histórico de Check-ins
              </CardTitle>
              {!clientId && (
                <p className="text-xs text-muted-foreground mt-1">
                  Mostrando check-ins de todos os clientes
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => fetchLogs()}
                disabled={isLoading}
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              </Button>
              <Button variant="outline" size="icon" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-semibold min-w-[120px] text-center px-3 py-1 rounded-md bg-background/60 backdrop-blur-sm border border-border/50 text-foreground dark:!text-white">
                {format(currentMonth, 'MMMM yyyy', { locale: ptBR })}
              </span>
              <Button variant="outline" size="icon" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {showUserSelector && users.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder="Selecione um usuário" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os usuários</SelectItem>
                  {[...users].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.full_name || user.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as 'all' | 'with_checkin' | 'missing_checkin')}>
                <SelectTrigger className="w-full sm:w-48">
                  <SelectValue placeholder="Filtrar por status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os dias</SelectItem>
                  <SelectItem value="with_checkin">Com check-in</SelectItem>
                  <SelectItem value="missing_checkin">Sem check-in</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-muted-foreground">Carregando...</div>
          ) : statusFilter === 'missing_checkin' ? (
            missingCheckinDays.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                Todos os check-ins foram realizados nos dias úteis deste período 🎉
              </div>
            ) : (
              <div className="space-y-2">
                {missingCheckinDays.map((item, idx) => (
                  <div key={`${item.userId}-${item.date}-${idx}`} className="border rounded-lg p-4 bg-destructive/10 dark:bg-destructive/20">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="destructive" className="gap-1">
                          <XCircle className="h-3 w-3" />
                          Sem check-in
                        </Badge>
                        <span className="font-medium">
                          {format(new Date(item.date + 'T12:00:00'), "EEEE, dd 'de' MMMM", { locale: ptBR })}
                        </span>
                      </div>
                      {selectedUserId === 'all' && (
                        <span className="text-sm text-muted-foreground">
                          {item.userName}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : filteredLogs.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Nenhum check-in encontrado para este período
            </div>
          ) : (
            <div className="space-y-4">
              {Object.entries(logsByDate).map(([date, dateLogs]) => (
                <div key={date} className="space-y-2">
                  <h3 className="font-semibold text-sm text-muted-foreground border-b pb-1">
                    {format(new Date(date + 'T12:00:00'), "EEEE, dd 'de' MMMM", { locale: ptBR })}
                  </h3>
                  {dateLogs.map((log) => {
                    const customAchieved = parseJsonField<CheckoutEntry>(log.checkout_custom_goals_achieved);
                    
                    return (
                      <div key={log.id} className="border rounded-lg p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 flex-wrap">
                            {/* User badge when "all" is selected */}
                            {selectedUserId === 'all' && (
                              <Badge variant="secondary" className="bg-primary/10 text-primary">
                                {getUserName(log.user_id)}
                              </Badge>
                            )}
                            {/* Client badge */}
                            <Badge variant="outline" className="bg-muted">
                              {log.client_name}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            {/* Edit button for managers. O gate olha as DUAS pontas:
                                gestor e owner registram só o check-out, e a linha deles
                                nasce sem checkin_at. Exigir check-in aqui deixava esse
                                registro sem nenhuma forma de correção. O diálogo já sabe
                                lidar: abre na aba Check-out e desabilita a de Check-in. */}
                            {canRecalculateLogs && (log.checkin_at || log.checkout_at) && (
                              <Button 
                                variant="outline" 
                                size="sm" 
                                className="gap-1 h-7 text-xs"
                                onClick={() => openEditDialog(log)}
                              >
                                <Pencil className="h-3 w-3" />
                                Editar
                              </Button>
                            )}
                            {/* Edit own check-out button for sales reps */}
                            {!canRecalculateLogs && log.checkout_at && user?.id === log.user_id && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="gap-1 h-7 text-xs"
                                onClick={() => openEditDialog(log)}
                              >
                                <Pencil className="h-3 w-3" />
                                Editar
                              </Button>
                            )}
                            {/* Unified recalculate button */}
                            {canRecalculateLogs && log.checkin_at && (
                              <Button 
                                variant="outline" 
                                size="sm" 
                                className="gap-1 h-7 text-xs text-primary border-primary/30 hover:bg-primary/10"
                                onClick={() => handleRecalculate(log)}
                                disabled={isRecalculating === log.id}
                              >
                                {isRecalculating === log.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <RefreshCw className="h-3 w-3" />
                                )}
                                Recalcular
                              </Button>
                            )}
                            {log.checkin_at && (
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="gap-1 h-7 text-xs"
                                onClick={() => openCheckinPreview(log)}
                              >
                                <Eye className="h-3 w-3" />
                                <Sun className="h-3 w-3" />
                                Ver Check-in
                              </Button>
                            )}
                            {log.checkout_at ? (
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="gap-1 h-7 text-xs"
                                onClick={() => openCheckoutPreview(log)}
                              >
                                <Eye className="h-3 w-3" />
                                <Moon className="h-3 w-3" />
                                Ver Check-out
                              </Button>
                            ) : log.checkin_at ? (
                              <Button 
                                variant="default" 
                                size="sm" 
                                className="gap-1 h-7 text-xs"
                                onClick={() => openCheckoutDialog(log)}
                              >
                                <LogOut className="h-3 w-3" />
                                Fazer Check-out
                              </Button>
                            ) : null}
                          </div>
                        </div>

                        {/* Check-in info */}
                        {log.checkin_at && (() => {
                          const isDevCheckin = Array.isArray(log.priorities) && log.priorities.length > 0 && log.priorities[0]?.type === 'dev_task';
                          return (
                          <div className="bg-muted/50 rounded-lg p-3 space-y-2">
                            <div className="flex items-center gap-2 text-sm">
                              <Sun className="h-4 w-4 text-primary" />
                              <span className="font-medium">Check-in</span>
                              <span className="text-muted-foreground">
                                {format(new Date(log.checkin_at), 'HH:mm')}
                              </span>
                              {log.checkin_can_achieve === true && (
                                <Badge className="bg-green-500 gap-1"><Check className="h-3 w-3" />Sim</Badge>
                              )}
                              {log.checkin_can_achieve === false && (
                                <Badge variant="destructive" className="gap-1"><X className="h-3 w-3" />Não</Badge>
                              )}
                              {log.checkin_can_achieve === null && log.checkin_observation && (
                                <Badge variant="secondary" className="gap-1"><HelpCircle className="h-3 w-3" />Talvez</Badge>
                              )}
                            </div>
                            {isDevCheckin ? (
                              <div className="space-y-1 text-xs">
                                {(log.priorities ?? []).map((task, idx) => {
                                  const ach = customAchieved.find(
                                    (entry): entry is CheckinTask => entry.id === task.id && 'status' in entry,
                                  );
                                  const isDone = ach?.status === 'done';
                                  const doneAt = ach?.done_at;
                                  return (
                                  <div key={task.id || idx} className="flex items-center gap-1.5">
                                    {isDone ? (
                                      <CheckCircle2 className="h-3 w-3 text-green-500" />
                                    ) : (
                                      <Circle className="h-3 w-3 text-muted-foreground" />
                                    )}
                                    {(task.start_time || task.end_time) && (
                                      <span className="rounded bg-muted px-1 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground shrink-0">
                                        {String(task.start_time || '--:--').slice(0, 5)}–{String(task.end_time || '--:--').slice(0, 5)}
                                      </span>
                                    )}
                                    <span className={isDone ? '' : 'text-muted-foreground'}>{task.title}</span>
                                    {isDone && doneAt && (
                                      <span className="text-[10px] text-green-600 shrink-0">✓ {format(new Date(doneAt), 'HH:mm')}</span>
                                    )}
                                  </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="grid grid-cols-3 gap-2 text-xs">
                                <div>Meta Reuniões Marcadas: {log.daily_meetings_target}</div>
                                <div>Meta Leads Validados: {log.daily_orders_target ?? 0}</div>
                                <div>Meta Atividades: {log.daily_revenue_target}</div>
                              </div>
                            )}
                            {(() => {
                              // Read from log snapshot (custom_goals_targets) — the same
                              // source the editor saves to — so edits persist in the card.
                              const snapshotGoals = Array.isArray(log.custom_goals_targets)
                                ? log.custom_goals_targets
                                : [];
                              if (isDevCheckin || snapshotGoals.length === 0) return null;
                              return (
                                <div className="grid grid-cols-3 gap-2 text-xs mt-2 pt-2 border-t border-border/50">
                                  {snapshotGoals.map((goal) => (
                                    <div key={goal.id}>
                                      Meta {goal.goal_name}: {formatValue(Number(goal.daily_target) || 0, goal.goal_type || 'number')}
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}
                            {log.checkin_observation && (
                              <p className="text-sm text-muted-foreground italic">
                                "{log.checkin_observation}"
                              </p>
                            )}
                            {(() => {
                              const liveDir = liveConfig.get(`${log.user_id}|${log.client_id}`)?.manager_direction ?? null;
                              return liveDir ? (
                                <div className="space-y-1 pt-2 border-t border-border/50">
                                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                                    <MessageSquare className="h-3.5 w-3.5" />
                                    Direcionamento do dia
                                  </div>
                                  <div className="bg-primary/10 border border-primary/20 rounded-lg p-2 text-xs">
                                    {liveDir}
                                  </div>
                                </div>
                              ) : null;
                            })()}
                          </div>
                          );
                        })()}

                        {/* Check-out info */}
                        {log.checkout_at && (() => {
                          const checkoutGoals = parseJsonField<CheckoutEntry>(log.checkout_custom_goals_achieved);
                          const isDevCheckout = checkoutGoals.length > 0 && 'status' in (checkoutGoals[0] || {});
                          return (
                          <div className="bg-muted/50 rounded-lg p-3 space-y-2">
                            <div className="flex items-center gap-2 text-sm">
                              <Moon className="h-4 w-4 text-primary" />
                              <span className="font-medium">Check-out</span>
                              <span className="text-muted-foreground">
                                {format(new Date(log.checkout_at), 'HH:mm')}
                              </span>
                            </div>
                            {isDevCheckout ? (
                              <div className="space-y-1 text-xs">
                                {checkoutGoals.filter((task): task is CheckinTask => 'status' in task).map((task, idx) => (
                                  <div key={task.id || idx} className="flex items-center gap-1.5">
                                    {task.status === 'done' ? (
                                      <CheckCircle2 className="h-3 w-3 text-green-500" />
                                    ) : (
                                      <Circle className="h-3 w-3 text-muted-foreground" />
                                    )}
                                    {(task.start_time || task.end_time) && (
                                      <span className="rounded bg-muted px-1 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground shrink-0">
                                        {String(task.start_time || '--:--').slice(0, 5)}–{String(task.end_time || '--:--').slice(0, 5)}
                                      </span>
                                    )}
                                    <span className={task.status !== 'done' ? 'text-muted-foreground' : ''}>{task.title}</span>
                                    {task.status === 'done' && task.done_at && (
                                      <span className="text-[10px] text-green-600 shrink-0">✓ {format(new Date(task.done_at), 'HH:mm')}</span>
                                    )}
                                  </div>
                                ))}
                                {/* Extra tasks */}
                                {log.checkout_comments && (
                                  <p className="text-sm text-muted-foreground italic mt-2">
                                    "{log.checkout_comments}"
                                  </p>
                                )}
                              </div>
                            ) : (
                              <>
                                <div className="grid grid-cols-3 gap-2 text-xs">
                                  <div className="flex items-center gap-1">
                                    Reuniões Marcadas: {log.checkout_meetings_achieved || 0}
                                    {getAchievementBadge(log.checkout_meetings_achieved, log.daily_meetings_target)}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    Leads Validados: {log.checkout_orders_achieved || 0}
                                    {getAchievementBadge(log.checkout_orders_achieved, log.daily_orders_target ?? 0)}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    Atividades: {log.checkout_revenue_achieved || 0}
                                    {getAchievementBadge(log.checkout_revenue_achieved, log.daily_revenue_target)}
                                  </div>
                                </div>
                                
                                {/* Custom Goals Achieved */}
                                {customAchieved.length > 0 && (
                                  <div className="grid grid-cols-3 gap-2 text-xs mt-2 pt-2 border-t border-border/50">
                                    {customAchieved.filter((goal): goal is CustomGoalAchieved => 'achieved' in goal).map((goal) => (
                                      <div key={goal.id} className="flex items-center gap-1">
                                        {goal.goal_name}: {formatValue(goal.achieved, goal.goal_type)}
                                        {getAchievementBadge(goal.achieved, goal.daily_target)}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {log.checkout_difference_explanation && (
                                  <p className="text-sm text-amber-600">
                                    <strong>Explicação:</strong> {log.checkout_difference_explanation}
                                  </p>
                                )}
                                {log.checkout_comments && (
                                  <p className="text-sm text-muted-foreground italic">
                                    "{log.checkout_comments}"
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <CheckinPreviewDialog
        open={showPreview}
        onOpenChange={setShowPreview}
        log={previewLog}
        type={previewType}
        stageName={getStageName}
      />

      <CheckinEditDialog
        open={showEdit}
        onOpenChange={setShowEdit}
        log={editLog}
        onSave={fetchLogs}
        checkoutOnly={!canRecalculateLogs}
      />

      {checkoutLog && (
        <UnifiedCheckoutDialog
          open={showCheckout}
          onOpenChange={(open) => {
            setShowCheckout(open);
            if (!open) setCheckoutLog(null);
          }}
          userId={checkoutLog.user_id}
          userClients={[{ 
            id: checkoutLog.client_id, 
            name: checkoutLog.client_name || clients.get(checkoutLog.client_id) || 'Cliente' 
          }]}
          onComplete={handleCheckoutComplete}
          targetDate={checkoutLog.log_date}
        />
      )}
    </>
  );
}
