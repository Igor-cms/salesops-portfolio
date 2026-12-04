import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useClient, Client, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/layout/AppLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUrlTab } from '@/hooks/useUrlState';
import { toast } from 'sonner';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Checkbox } from '@/components/ui/checkbox';
import { PlanningGoalAllocation } from '@/components/goals/PlanningGoalAllocation';
import { resolveMonthlyRevenueTarget } from '@/lib/monthlyRevenueTarget';
import { ExecutiveSummaryCard } from '@/components/goals/ExecutiveSummaryCard';
import { WeeklyOverviewSection } from '@/components/goals/WeeklyOverviewSection';
import { getBusinessDaysInRange } from '@/hooks/useBusinessDays';

import type { LucideIcon } from 'lucide-react';
import {
  Target,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  Plus,
  Calendar,
  DollarSign,
  Users,
  Edit,
  Bell,
  Trophy,
  AlertTriangle,
  FileText,
  UserPlus,
  Building2,
  EyeOff,
  Eye,
} from 'lucide-react';

interface UserGoal {
  id: string;
  user_id: string;
  client_id: string;
  year: number;
  month: number;
  monthly_revenue_target: number;
  monthly_meetings_target: number;
  weekly_revenue_target: number;
  weekly_meetings_target: number;
  daily_revenue_target: number;
  daily_meetings_target: number;
  notes: string | null;
  user?: {
    full_name: string;
    email: string;
  };
  client?: {
    id: string;
    name: string;
    currency: string | null;
  };
}

interface UserActuals {
  monthlyRevenue: number;
  monthlyMeetings: number;
  weeklyRevenue: number;
  weeklyMeetings: number;
  dailyRevenue: number;
  dailyMeetings: number;
  // Meetings booked by user (from checkout logs)
  monthlyMeetingsBooked: number;
  weeklyMeetingsBooked: number;
  dailyMeetingsBooked: number;
}

interface TeamMember {
  id: string;
  full_name: string;
  email: string;
}

interface ClientWithGoals {
  client: Client;
  goals: UserGoal[];
  actuals: Record<string, UserActuals>;
  planning: { 
    id: string; 
    revenue_target: number | null; 
    aov_target: number | null;
    executive_summary: string | null;
  } | null;
  teamMembers: TeamMember[];
}

// app_settings key holding the GLOBAL visibility of the Goals client-details
// section (below "Visão por Período"). Shared across all users/devices.
const GOALS_HIDDEN_SETTING_KEY = 'goals_client_details_hidden';

export default function Goals() {
  const { profile, effectiveIsManager, effectiveIsOwner, effectiveIsDeveloper, user, effectiveUserId } = useAuth();
  const { clients } = useClient();
  const [isLoading, setIsLoading] = useState(true);
  const [clientsData, setClientsData] = useState<ClientWithGoals[]>([]);
  const [selectedClientTab, setSelectedClientTab] = useState<string>('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  
  const [editingGoal, setEditingGoal] = useState<UserGoal | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [selectedClientForGoal, setSelectedClientForGoal] = useState<string>('');
  const [formData, setFormData] = useState({
    monthly_revenue_target: 0,
    monthly_meetings_target: 0,
    weekly_revenue_target: 0,
    weekly_meetings_target: 0,
    daily_revenue_target: 0,
    daily_meetings_target: 0,
    notes: '',
  });
  const [autoCalculate, setAutoCalculate] = useState(true);
  const [notifiedGoals, setNotifiedGoals] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useUrlTab('allocation');
  const [hideClientDetails, setHideClientDetails] = useState(false);

  // Only these roles may toggle the GLOBAL client-details visibility.
  const canToggleClientDetails = effectiveIsOwner || effectiveIsManager || effectiveIsDeveloper;

  // Global, server-persisted visibility of the client-details section below
  // "Visão por Período". The flag lives in app_settings (key
  // 'goals_client_details_hidden') so the state is shared across ALL users and
  // devices — not per-browser. Everyone can READ it (RLS); only authorized roles
  // can WRITE it. We load it on mount and subscribe to realtime changes so a
  // toggle by an authorized user updates every open page immediately, and a
  // refresh / new visitor always sees the current global state.
  useEffect(() => {
    const loadHiddenState = async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', GOALS_HIDDEN_SETTING_KEY)
        .maybeSingle();
      if (data?.value && typeof data.value.hidden === 'boolean') {
        setHideClientDetails(data.value.hidden);
      }
    };
    loadHiddenState();

    const channel = supabase
      .channel('goals-client-details-visibility')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'app_settings', filter: `key=eq.${GOALS_HIDDEN_SETTING_KEY}` },
        (payload) => {
          const next = payload?.new?.value?.hidden;
          if (typeof next === 'boolean') setHideClientDetails(next);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const toggleHideClientDetails = async () => {
    // Defense-in-depth: RLS already blocks unauthorized writes, but never even
    // attempt the write (or flip the UI) for users without permission.
    if (!canToggleClientDetails) return;

    const next = !hideClientDetails;
    setHideClientDetails(next); // optimistic — realtime will confirm for others
    const { error } = await supabase
      .from('app_settings')
      .upsert(
        {
          key: GOALS_HIDDEN_SETTING_KEY,
          value: { hidden: next },
          updated_at: new Date().toISOString(),
          updated_by: user?.id ?? null,
        },
        { onConflict: 'key' }
      );
    if (error) {
      setHideClientDetails(!next); // revert on failure
      toast.error('Não foi possível salvar a configuração de visualização.');
    }
  };

  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  // Real business days (Mon–Fri) in the current month, replacing the old fixed
  // 22-days / 4-weeks approximation so this planning preview stays consistent
  // with the live per-period calculation in "Visão por Período". The rate base
  // stays nominal (no holiday discount here) — holidays shrink the goal at
  // display time, per period, in the Visão por Período card.
  const workingDaysInMonth = Math.max(
    getBusinessDaysInRange(
      startOfMonth(new Date(currentYear, currentMonth - 1)),
      endOfMonth(new Date(currentYear, currentMonth - 1))
    ),
    1
  );

  // Auto-calculate weekly and daily targets from monthly. Weekly is derived from
  // the daily rate over a nominal 5-day week, keeping daily and weekly coherent.
  const calculateDailyTarget = (monthly: number) => Math.round((monthly / workingDaysInMonth) * 100) / 100;
  const calculateWeeklyTarget = (monthly: number) => Math.round(calculateDailyTarget(monthly) * 5 * 100) / 100;

  // Handle monthly target change with auto-calculation
  const handleMonthlyChange = (field: 'revenue' | 'meetings', value: number) => {
    const newFormData = { ...formData };

    if (field === 'revenue') {
      newFormData.monthly_revenue_target = value;
      if (autoCalculate) {
        newFormData.weekly_revenue_target = calculateWeeklyTarget(value);
        newFormData.daily_revenue_target = calculateDailyTarget(value);
      }
    } else if (field === 'meetings') {
      newFormData.monthly_meetings_target = value;
      if (autoCalculate) {
        newFormData.weekly_meetings_target = Math.round(calculateWeeklyTarget(value));
        newFormData.daily_meetings_target = Math.round(calculateDailyTarget(value));
      }
    }
    
    setFormData(newFormData);
  };

  // Get user's assigned clients
  const getUserClients = async (): Promise<Client[]> => {
    if (!user) return [];

    // Use effective values for ViewAs mode
    const targetUserId = effectiveUserId || user.id;

    if (effectiveIsManager || effectiveIsOwner) {
      // Managers/owners can see all clients
      const { data } = await supabase
        .from('clients')
        .select('id, name, country, currency, logo_url, is_active, pipedrive_api_key, pipedrive_pipeline_id, excluded_owner_emails')
        .eq('is_active', true)
        .order('name');
      return data || [];
    } else {
      // Sales reps see only assigned clients
      const { data: assignments } = await supabase
        .from('client_user_assignments')
        .select('client_id')
        .eq('user_id', targetUserId);

      if (!assignments || assignments.length === 0) return [];

      const clientIds = assignments.map(a => a.client_id);
      const { data } = await supabase
        .from('clients')
        .select('id, name, country, currency, logo_url, is_active, pipedrive_api_key, pipedrive_pipeline_id, excluded_owner_emails')
        .in('id', clientIds)
        .eq('is_active', true)
        .order('name');
      return data || [];
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [user, effectiveIsManager, effectiveUserId]);

  const fetchAllData = async () => {
    if (!user) return;
    setIsLoading(true);

    try {
      const userClients = await getUserClients();
      
      if (userClients.length === 0) {
        setClientsData([]);
        setIsLoading(false);
        return;
      }

      // Set first client as default tab if no tab selected
      if (selectedClientTab === 'all' && userClients.length > 0) {
        // Keep 'all' as default
      }

      const allClientsData: ClientWithGoals[] = [];

      for (const client of userClients) {
        const clientData = await fetchDataForClient(client);
        allClientsData.push(clientData);
      }

      setClientsData(allClientsData);
    } catch (error) {
      console.error('Error fetching goals:', error);
      toast.error('Error loading goals');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDataForClient = async (client: Client): Promise<ClientWithGoals> => {
    // Fetch monthly planning for this client
    const [{ data: planningData }, { data: funnelTargets }] = await Promise.all([
      supabase
        .from('monthly_planning')
        .select('id, revenue_target, aov_target, executive_summary')
        .eq('client_id', client.id)
        .eq('year', currentYear)
        .eq('month', currentMonth)
        .maybeSingle(),
      // Metas por funil: viram a meta da conta quando o campo único está vazio.
      supabase
        .from('pipeline_monthly_targets')
        .select('revenue_target')
        .eq('client_id', client.id)
        .eq('year', currentYear)
        .eq('month', currentMonth),
    ]);

    // O planejamento segue com o id (a alocação por pessoa depende dele), mas a
    // meta exibida passa pela regra: vazia no campo único = soma dos funis.
    const planningComMeta = planningData
      ? {
          ...planningData,
          revenue_target: resolveMonthlyRevenueTarget(
            planningData.revenue_target,
            (funnelTargets ?? []).map((t) => t.revenue_target),
          ),
        }
      : planningData;

    // Fetch goals
    let goalsQuery = supabase
      .from('user_goals')
      .select('*')
      .eq('client_id', client.id)
      .eq('year', currentYear)
      .eq('month', currentMonth);

    if (!effectiveIsManager && !effectiveIsOwner && effectiveUserId) {
      goalsQuery = goalsQuery.eq('user_id', effectiveUserId);
    }

    const { data: goalsData } = await goalsQuery;

    // Fetch user profiles for each goal
    let goalsWithUsers: UserGoal[] = [];
    if (goalsData && goalsData.length > 0) {
      const userIds = [...new Set(goalsData.map(g => g.user_id))];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', userIds);

      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
      goalsWithUsers = goalsData.map(g => ({
        ...g,
        user: profileMap.get(g.user_id),
        client: { id: client.id, name: client.name, currency: client.currency }
      }));
    }

    // Fetch actuals
    const actuals: Record<string, UserActuals> = {};
    if (goalsData && goalsData.length > 0) {
      const userIds = [...new Set(goalsData.map(g => g.user_id))];
      for (const userId of userIds) {
        actuals[userId] = await fetchActualsForUser(userId, client.id);
      }
    }

    // Fetch team members
    let teamMembers: TeamMember[] = [];
    if (effectiveIsOwner) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('is_approved', true);
      teamMembers = profiles || [];
    } else if (effectiveIsManager) {
      const { data: assignments } = await supabase
        .from('client_user_assignments')
        .select('user_id')
        .eq('client_id', client.id);

      if (assignments) {
        const userIds = assignments.map(a => a.user_id);
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds);
        teamMembers = profiles || [];
      }
    }

    return {
      client,
      goals: goalsWithUsers,
      actuals,
      planning: planningComMeta,
      teamMembers
    };
  };

  const fetchActualsForUser = async (userId: string, clientId: string): Promise<UserActuals> => {
    const today = new Date();
    const monthStart = startOfMonth(today);
    const monthEnd = endOfMonth(today);
    const weekStart = startOfWeek(today, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(today, { weekStartsOn: 1 });
    const dayStart = new Date(today.setHours(0, 0, 0, 0));
    const dayEnd = new Date(today.setHours(23, 59, 59, 999));

    const todayDate = format(today, 'yyyy-MM-dd');
    const weekStartDate = format(weekStart, 'yyyy-MM-dd');
    const weekEndDate = format(weekEnd, 'yyyy-MM-dd');
    const monthStartDate = format(monthStart, 'yyyy-MM-dd');
    const monthEndDate = format(monthEnd, 'yyyy-MM-dd');

    // Get meetings count (scheduled_at = meetings happening in that period)
    const { data: monthlyMeetings } = await supabase
      .from('meetings')
      .select('id')
      .eq('client_id', clientId)
      .eq('performer_user_id', userId)
      .gte('scheduled_at', monthStart.toISOString())
      .lte('scheduled_at', monthEnd.toISOString());

    const { data: weeklyMeetings } = await supabase
      .from('meetings')
      .select('id')
      .eq('client_id', clientId)
      .eq('performer_user_id', userId)
      .gte('scheduled_at', weekStart.toISOString())
      .lte('scheduled_at', weekEnd.toISOString());

    const { data: dailyMeetings } = await supabase
      .from('meetings')
      .select('id')
      .eq('client_id', clientId)
      .eq('performer_user_id', userId)
      .gte('scheduled_at', dayStart.toISOString())
      .lte('scheduled_at', dayEnd.toISOString());

    // Get meetings booked by the user (checkout_meetings_achieved = meetings booked that day)
    const { data: weeklyCheckoutLogs } = await supabase
      .from('daily_checkin_logs')
      .select('log_date, checkout_meetings_achieved')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .gte('log_date', weekStartDate)
      .lte('log_date', weekEndDate);

    const { data: monthlyCheckoutLogs } = await supabase
      .from('daily_checkin_logs')
      .select('log_date, checkout_meetings_achieved')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .gte('log_date', monthStartDate)
      .lte('log_date', monthEndDate);

    const weeklyMeetingsBooked = (weeklyCheckoutLogs || []).reduce(
      (sum, l) => sum + (l.checkout_meetings_achieved || 0), 0
    );
    const monthlyMeetingsBooked = (monthlyCheckoutLogs || []).reduce(
      (sum, l) => sum + (l.checkout_meetings_achieved || 0), 0
    );
    const dailyLog = (weeklyCheckoutLogs || []).find(l => l.log_date === todayDate);
    const dailyMeetingsBooked = dailyLog?.checkout_meetings_achieved || 0;

    // Get deals
    const { data: userProfile } = await supabase
      .from('profiles')
      .select('email')
      .eq('id', userId)
      .single();

    let monthlyRevenue = 0;
    let weeklyRevenue = 0;
    let dailyRevenue = 0;

    if (userProfile?.email) {
      const { data: monthlyDeals } = await supabase
        .from('pipedrive_deals')
        .select('amount')
        .eq('client_id', clientId)
        .eq('owner_email', userProfile.email)
        .eq('status', 'won')
        .gte('won_date', monthStart.toISOString())
        .lte('won_date', monthEnd.toISOString());

      monthlyRevenue = monthlyDeals?.reduce((sum, d) => sum + (Number(d.amount) || 0), 0) || 0;

      const { data: weeklyDeals } = await supabase
        .from('pipedrive_deals')
        .select('amount')
        .eq('client_id', clientId)
        .eq('owner_email', userProfile.email)
        .eq('status', 'won')
        .gte('won_date', weekStart.toISOString())
        .lte('won_date', weekEnd.toISOString());

      weeklyRevenue = weeklyDeals?.reduce((sum, d) => sum + (Number(d.amount) || 0), 0) || 0;

      const { data: dailyDeals } = await supabase
        .from('pipedrive_deals')
        .select('amount')
        .eq('client_id', clientId)
        .eq('owner_email', userProfile.email)
        .eq('status', 'won')
        .gte('won_date', dayStart.toISOString())
        .lte('won_date', dayEnd.toISOString());

      dailyRevenue = dailyDeals?.reduce((sum, d) => sum + (Number(d.amount) || 0), 0) || 0;
    }

    return {
      monthlyRevenue,
      monthlyMeetings: monthlyMeetings?.length || 0,
      weeklyRevenue,
      weeklyMeetings: weeklyMeetings?.length || 0,
      dailyRevenue,
      dailyMeetings: dailyMeetings?.length || 0,
      monthlyMeetingsBooked,
      weeklyMeetingsBooked,
      dailyMeetingsBooked,
    };
  };

  const handleSaveGoal = async () => {
    const targetClientId = editingGoal?.client_id || selectedClientForGoal;
    if (!targetClientId) {
      toast.error('Selecione um cliente');
      return;
    }

    const targetUserId = editingGoal?.user_id || selectedUserId || user?.id;
    if (!targetUserId) {
      toast.error('Selecione um membro da equipe');
      return;
    }

    try {
      const goalData = {
        user_id: targetUserId,
        client_id: targetClientId,
        year: currentYear,
        month: currentMonth,
        ...formData,
      };

      if (editingGoal) {
        const { error } = await supabase
          .from('user_goals')
          .update(goalData)
          .eq('id', editingGoal.id);

        if (error) throw error;
        toast.success('Meta atualizada');
      } else {
        const { error } = await supabase
          .from('user_goals')
          .insert(goalData);

        if (error) throw error;
        toast.success('Meta criada');
      }

      setIsDialogOpen(false);
      setEditingGoal(null);
      resetForm();
      fetchAllData();
    } catch (error: unknown) {
      console.error('Error saving goal:', error);
      toast.error(error instanceof Error && error.message ? error.message : 'Erro ao salvar meta');
    }
  };

  const openEditDialog = (goal: UserGoal) => {
    setEditingGoal(goal);
    setFormData({
      monthly_revenue_target: goal.monthly_revenue_target,
      monthly_meetings_target: goal.monthly_meetings_target,
      weekly_revenue_target: goal.weekly_revenue_target,
      weekly_meetings_target: goal.weekly_meetings_target,
      daily_revenue_target: goal.daily_revenue_target,
      daily_meetings_target: goal.daily_meetings_target,
      notes: goal.notes || '',
    });
    
    const expectedWeeklyRevenue = calculateWeeklyTarget(goal.monthly_revenue_target);
    const expectedDailyRevenue = calculateDailyTarget(goal.monthly_revenue_target);
    const isAutoCalculated = 
      Math.abs(goal.weekly_revenue_target - expectedWeeklyRevenue) < 1 &&
      Math.abs(goal.daily_revenue_target - expectedDailyRevenue) < 1;
    setAutoCalculate(isAutoCalculated);
    
    setIsDialogOpen(true);
  };

  const resetForm = () => {
    setFormData({
      monthly_revenue_target: 0,
      monthly_meetings_target: 0,
      weekly_revenue_target: 0,
      weekly_meetings_target: 0,
      daily_revenue_target: 0,
      daily_meetings_target: 0,
      notes: '',
    });
    setSelectedUserId('');
    setSelectedClientForGoal('');
    setAutoCalculate(true);
  };

  const formatCurrency = (value: number, currency?: string | null) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency || 'BRL',
    }).format(value);
  };

  const getProgressStatus = (actual: number, target: number) => {
    if (target === 0) return { status: 'neutral', percent: 0 };
    const percent = (actual / target) * 100;
    if (percent >= 100) return { status: 'success', percent };
    if (percent >= 70) return { status: 'warning', percent };
    return { status: 'danger', percent };
  };

  // Get all goals across all clients
  const allGoals = clientsData.flatMap(cd => cd.goals);
  const allActuals = clientsData.reduce((acc, cd) => ({ ...acc, ...cd.actuals }), {} as Record<string, UserActuals>);

  // Get current client data based on selected tab
  const currentClientData = selectedClientTab === 'all' 
    ? null 
    : clientsData.find(cd => cd.client.id === selectedClientTab);

  const GoalProgressCard = ({ 
    title, 
    icon: Icon, 
    monthlyActual, 
    monthlyTarget, 
    weeklyActual, 
    weeklyTarget, 
    dailyActual, 
    dailyTarget,
    isCurrency = false,
    currency = 'BRL'
  }: {
    title: string;
    icon: LucideIcon;
    monthlyActual: number;
    monthlyTarget: number;
    weeklyActual: number;
    weeklyTarget: number;
    dailyActual: number;
    dailyTarget: number;
    isCurrency?: boolean;
    currency?: string;
  }) => {
    const formatValue = (v: number) => isCurrency ? formatCurrency(v, currency) : v.toString();
    const monthlyProgress = getProgressStatus(monthlyActual, monthlyTarget);
    const weeklyProgress = getProgressStatus(weeklyActual, weeklyTarget);
    const dailyProgress = getProgressStatus(dailyActual, dailyTarget);

    return (
      <Card className="overflow-hidden">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10">
              <Icon className="h-4 w-4 text-primary" />
            </div>
            <CardTitle className="text-base">{title}</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Monthly */}
          <div className="space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Mensal</span>
              <span className="font-medium">
                {formatValue(monthlyActual)} / {formatValue(monthlyTarget)}
              </span>
            </div>
            <Progress 
              value={Math.min(monthlyProgress.percent, 100)} 
              className={`h-2 ${monthlyProgress.status === 'success' ? '[&>div]:bg-success' : monthlyProgress.status === 'warning' ? '[&>div]:bg-warning' : '[&>div]:bg-destructive'}`}
            />
            <div className="flex justify-end">
              <Badge variant={monthlyProgress.status === 'success' ? 'default' : monthlyProgress.status === 'warning' ? 'secondary' : 'destructive'} className="text-xs">
                {monthlyProgress.percent.toFixed(0)}%
              </Badge>
            </div>
          </div>

          {/* Weekly */}
          <div className="space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Semanal</span>
              <span className="font-medium">
                {formatValue(weeklyActual)} / {formatValue(weeklyTarget)}
              </span>
            </div>
            <Progress 
              value={Math.min(weeklyProgress.percent, 100)} 
              className={`h-2 ${weeklyProgress.status === 'success' ? '[&>div]:bg-success' : weeklyProgress.status === 'warning' ? '[&>div]:bg-warning' : '[&>div]:bg-destructive'}`}
            />
            <div className="flex justify-end">
              <Badge variant={weeklyProgress.status === 'success' ? 'default' : weeklyProgress.status === 'warning' ? 'secondary' : 'destructive'} className="text-xs">
                {weeklyProgress.percent.toFixed(0)}%
              </Badge>
            </div>
          </div>

          {/* Daily */}
          <div className="space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Diário</span>
              <span className="font-medium">
                {formatValue(dailyActual)} / {formatValue(dailyTarget)}
              </span>
            </div>
            <Progress 
              value={Math.min(dailyProgress.percent, 100)} 
              className={`h-2 ${dailyProgress.status === 'success' ? '[&>div]:bg-success' : dailyProgress.status === 'warning' ? '[&>div]:bg-warning' : '[&>div]:bg-destructive'}`}
            />
            <div className="flex justify-end">
              <Badge variant={dailyProgress.status === 'success' ? 'default' : dailyProgress.status === 'warning' ? 'secondary' : 'destructive'} className="text-xs">
                {dailyProgress.percent.toFixed(0)}%
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  const renderGoalsForClient = (clientData: ClientWithGoals) => {
    const { client, goals, actuals, planning, teamMembers } = clientData;

    if (goals.length === 0 && !effectiveIsManager && !effectiveIsOwner) {
      return (
        <Card>
          <CardContent className="py-8 text-center">
            <Target className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold mb-2">Sem metas definidas</h3>
            <p className="text-muted-foreground">
              Não há metas definidas para você em {client.name} este mês.
            </p>
          </CardContent>
        </Card>
      );
    }

    // For sales reps, show their own goals
    if (!effectiveIsManager && !effectiveIsOwner) {
      const myGoal = goals.find(g => g.user_id === effectiveUserId);
      const myActuals = effectiveUserId ? actuals[effectiveUserId] : null;

      if (myGoal && myActuals) {
        return (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <GoalProgressCard
              title="Receita"
              icon={DollarSign}
              monthlyActual={myActuals.monthlyRevenue}
              monthlyTarget={myGoal.monthly_revenue_target}
              weeklyActual={myActuals.weeklyRevenue}
              weeklyTarget={myGoal.weekly_revenue_target}
              dailyActual={myActuals.dailyRevenue}
              dailyTarget={myGoal.daily_revenue_target}
              isCurrency
              currency={client.currency || 'BRL'}
            />
            <GoalProgressCard
              title="Reuniões Marcadas"
              icon={Users}
              monthlyActual={myActuals.monthlyMeetingsBooked}
              monthlyTarget={myGoal.monthly_meetings_target}
              weeklyActual={myActuals.weeklyMeetingsBooked}
              weeklyTarget={myGoal.weekly_meetings_target}
              dailyActual={myActuals.dailyMeetingsBooked}
              dailyTarget={myGoal.daily_meetings_target}
            />
            <GoalProgressCard
              title="Reuniões com data para a semana atual"
              icon={Calendar}
              monthlyActual={myActuals.monthlyMeetings}
              monthlyTarget={myGoal.monthly_meetings_target}
              weeklyActual={myActuals.weeklyMeetings}
              weeklyTarget={myGoal.weekly_meetings_target}
              dailyActual={myActuals.dailyMeetings}
              dailyTarget={myGoal.daily_meetings_target}
            />
          </div>
        );
      }
    }

    // For managers/owners
    return (
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="allocation" className="gap-2">
            <FileText className="h-4 w-4" />
            Alocação
          </TabsTrigger>
          <TabsTrigger value="individual" className="gap-2">
            <UserPlus className="h-4 w-4" />
            Metas Individuais
          </TabsTrigger>
        </TabsList>

        <TabsContent value="allocation">
          <PlanningGoalAllocation
            clientId={client.id}
            planning={planning}
            teamMembers={teamMembers}
            isManager={effectiveIsManager || effectiveIsOwner}
            currency={client.currency || 'BRL'}
            onRefresh={fetchAllData}
          />
        </TabsContent>

        <TabsContent value="individual">
          <div className="space-y-4">
            {goals.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <Target className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2">Sem metas individuais</h3>
                  <p className="text-muted-foreground mb-4">
                    Defina metas individuais para os membros da equipe.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {goals.map((goal) => {
                  const userActuals = actuals[goal.user_id];
                  return (
                    <Card key={goal.id}>
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Users className="h-5 w-5 text-primary" />
                            <CardTitle className="text-lg">
                              {goal.user?.full_name || goal.user?.email}
                            </CardTitle>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditDialog(goal)}
                          >
                            <Edit className="h-4 w-4 mr-2" />
                            Editar
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent>
                        {userActuals && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <GoalProgressCard
                              title="Receita"
                              icon={DollarSign}
                              monthlyActual={userActuals.monthlyRevenue}
                              monthlyTarget={goal.monthly_revenue_target}
                              weeklyActual={userActuals.weeklyRevenue}
                              weeklyTarget={goal.weekly_revenue_target}
                              dailyActual={userActuals.dailyRevenue}
                              dailyTarget={goal.daily_revenue_target}
                              isCurrency
                              currency={client.currency || 'BRL'}
                            />
                            <GoalProgressCard
                              title="Reuniões Marcadas"
                              icon={Users}
                              monthlyActual={userActuals.monthlyMeetings}
                              monthlyTarget={goal.monthly_meetings_target}
                              weeklyActual={userActuals.weeklyMeetings}
                              weeklyTarget={goal.weekly_meetings_target}
                              dailyActual={userActuals.dailyMeetings}
                              dailyTarget={goal.daily_meetings_target}
                            />
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    );
  };

  if (clientsData.length === 0 && !isLoading) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
          <h2 className="text-xl font-semibold mb-2">Sem Clientes</h2>
          <p className="text-muted-foreground max-w-md">
            {effectiveIsManager || effectiveIsOwner
              ? 'Crie um cliente para começar a definir metas.'
              : 'Você ainda não está atribuído a nenhum cliente. Entre em contato com seu gestor.'}
          </p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 animate-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
                <Target className="h-8 w-8 text-primary" />
                Minhas Metas
              </h1>
            </div>
            <p className="text-muted-foreground mt-1">
              {format(new Date(), 'MMMM yyyy', { locale: ptBR })} • {clientsData.length} cliente{clientsData.length !== 1 ? 's' : ''}
            </p>
          </div>

          {(effectiveIsManager || effectiveIsOwner) && (
            <Dialog open={isDialogOpen} onOpenChange={(open) => {
              setIsDialogOpen(open);
              if (!open) {
                setEditingGoal(null);
                resetForm();
              }
            }}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4 mr-2" />
                  Definir Metas
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingGoal ? 'Editar Metas' : 'Definir Metas'}</DialogTitle>
                  <DialogDescription>
                    Defina metas mensais, semanais e diárias para o membro da equipe.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-6 py-4">
                  {/* Client Selection */}
                  {!editingGoal && (
                    <div className="space-y-2">
                      <Label>Cliente</Label>
                      <Select value={selectedClientForGoal} onValueChange={setSelectedClientForGoal}>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione um cliente" />
                        </SelectTrigger>
                        <SelectContent>
                          {clientsData.map((cd) => (
                            <SelectItem key={cd.client.id} value={cd.client.id}>
                              {cd.client.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {/* User Selection */}
                  {!editingGoal && selectedClientForGoal && (
                    <div className="space-y-2">
                      <Label>Membro da Equipe</Label>
                      <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione um membro" />
                        </SelectTrigger>
                        <SelectContent>
                          {[...(clientsData.find(cd => cd.client.id === selectedClientForGoal)?.teamMembers || [])].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((member) => (
                            <SelectItem key={member.id} value={member.id}>
                              {member.full_name || member.email}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {/* Auto-calculate toggle */}
                  <div className="flex items-center space-x-2 p-3 bg-muted/50 rounded-lg">
                    <Checkbox
                      id="auto-calculate"
                      checked={autoCalculate}
                      onCheckedChange={(checked) => setAutoCalculate(checked === true)}
                    />
                    <label htmlFor="auto-calculate" className="text-sm font-medium leading-none">
                      Calcular semanal e diário automaticamente a partir do mensal
                    </label>
                  </div>

                  {/* Goal inputs */}
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label>Meta de Receita (Mensal)</Label>
                      <Input
                        type="number"
                        value={formData.monthly_revenue_target}
                        onChange={(e) => handleMonthlyChange('revenue', Number(e.target.value))}
                      />
                      {autoCalculate && formData.monthly_revenue_target > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Semanal: {formatCurrency(formData.weekly_revenue_target)} | Diário: {formatCurrency(formData.daily_revenue_target)}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label>Meta de Reuniões Marcadas (Mensal)</Label>
                      <Input
                        type="number"
                        value={formData.monthly_meetings_target}
                        onChange={(e) => handleMonthlyChange('meetings', Number(e.target.value))}
                      />
                      {autoCalculate && formData.monthly_meetings_target > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Semanal: {formData.weekly_meetings_target} | Diário: {formData.daily_meetings_target}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                    Cancelar
                  </Button>
                  <Button onClick={handleSaveGoal}>
                    {editingGoal ? 'Atualizar' : 'Salvar'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>

        {user && (
          <WeeklyOverviewSection
            currentUserId={effectiveUserId || user.id}
          />
        )}

        {canToggleClientDetails && (
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleHideClientDetails}
            className="gap-1.5 text-muted-foreground hover:text-foreground"
          >
            {hideClientDetails ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            {hideClientDetails ? 'Mostrar' : 'Ocultar'}
          </Button>
        )}

        {!hideClientDetails && (isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-full" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-64 rounded-xl" />
              ))}
            </div>
          </div>
        ) : (
          <Tabs value={selectedClientTab} onValueChange={setSelectedClientTab} className="space-y-4">
            <TabsList className="flex-wrap h-auto gap-1">
              <TabsTrigger value="all" className="gap-2">
                <Building2 className="h-4 w-4" />
                Todos os Clientes
              </TabsTrigger>
              {clientsData.map((cd) => (
                <TabsTrigger key={cd.client.id} value={cd.client.id}>
                  {cd.client.name}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="all" className="space-y-6">
              {clientsData.map((cd) => (
                <Card key={cd.client.id}>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-primary" />
                      <CardTitle>{cd.client.name}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderGoalsForClient(cd)}
                  </CardContent>
                </Card>
              ))}
            </TabsContent>

            {clientsData.map((cd) => (
              <TabsContent key={cd.client.id} value={cd.client.id} className="space-y-6">
                {cd.planning?.executive_summary && (
                  <ExecutiveSummaryCard summary={cd.planning.executive_summary} />
                )}
                {renderGoalsForClient(cd)}
              </TabsContent>
            ))}
          </Tabs>
        ))}
      </div>
    </AppLayout>
  );
}
