import { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useClient, ALL_CLIENTS_ID } from "@/contexts/ClientContext";
import { supabase } from "@/integrations/supabase/client";
import { DailyCheckinDialog } from "./DailyCheckinDialog";
import { DailyCheckoutDialog } from "./DailyCheckoutDialog";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { useAutoCalculatedGoals } from "@/hooks/useAutoCalculatedGoals";

interface CheckinSettings {
  checkin_time: string;
  checkout_time: string;
  timezone: string;
  manager_direction?: string;
  manager_question?: string;
  updated_at?: string;
}

interface CheckinLog {
  id: string;
  checkin_at: string | null;
  checkout_at: string | null;
  daily_revenue_target: number;
  daily_meetings_target: number;
  custom_goals_targets?: Array<{
    id: string;
    goal_name: string;
    goal_type: string;
    daily_target: number;
  }>;
  selected_funnel_stages?: string[];
}

interface Task {
  id: string;
  title: string;
  priority: string;
}

interface CustomGoal {
  id: string;
  goal_name: string;
  goal_type: string;
  daily_target: number;
  monthly_target: number;
}

export function CheckinCheckoutManager() {
  const { user } = useAuth();
  const { selectedClient } = useClient();
  const [showCheckin, setShowCheckin] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [settings, setSettings] = useState<{
    checkin_time: string;
    checkout_time: string;
    timezone: string;
    manager_direction?: string;
    manager_question?: string;
    use_auto_calculated_meetings?: boolean;
    use_auto_calculated_revenue?: boolean;
    override_daily_meetings?: number;
    override_daily_revenue?: number;
    updated_at?: string;
  } | null>(null);
  const [todayLog, setTodayLog] = useState<CheckinLog | null>(null);
  const [priorities, setPriorities] = useState<Task[]>([]);
  const [actuals, setActuals] = useState({ meetings_scheduled: 0, prospections: 0, activities: 0 });
  const [hasChecked, setHasChecked] = useState(false);
  const [customGoals, setCustomGoals] = useState<CustomGoal[]>([]);
  const [isDataLoaded, setIsDataLoaded] = useState(false);

  // Use auto-calculated goals hook
  const { calculatedGoals, isLoading: isLoadingGoals } = useAutoCalculatedGoals(
    user?.id || '', 
    selectedClient?.id || ''
  );

  // Compute effective goals based on settings and auto-calculated values
  // Uses fallback to override when auto-calculated is enabled but returns 0 (no monthly goals configured)
  const goals = useMemo(() => {
    if (!settings) return null;
    
    // CRITICAL: Check if settings has the required fields from DB (not just defaults)
    const hasOverrideFields =
      settings.override_daily_meetings !== undefined ||
      settings.override_daily_revenue !== undefined;

    const hasAutoCalculatedEnabled =
      settings.use_auto_calculated_meetings ||
      settings.use_auto_calculated_revenue;

    const hasAutoCalculatedValues =
      (settings.use_auto_calculated_meetings && calculatedGoals?.daily_meetings_target) ||
      (settings.use_auto_calculated_revenue && calculatedGoals?.daily_revenue_target);
    
    // If no configured goals at all, return null to prevent zero targets
    if (!hasOverrideFields && !hasAutoCalculatedEnabled && customGoals.length === 0) {
      console.warn('CheckinCheckoutManager: No goals configured - settings may not be fully loaded from DB');
      return null;
    }
    
    // Helper: use auto-calculated if enabled AND has value, otherwise fallback to override
    const getMeetings = () => {
      if (settings.use_auto_calculated_meetings && calculatedGoals?.daily_meetings_target) {
        return calculatedGoals.daily_meetings_target;
      }
      return settings.override_daily_meetings ?? 0;
    };

    const getRevenue = () => {
      if (settings.use_auto_calculated_revenue && calculatedGoals?.daily_revenue_target) {
        return Math.round(calculatedGoals.daily_revenue_target);
      }
      return Math.round(settings.override_daily_revenue ?? 0);
    };

    const computedGoals = {
      daily_meetings_scheduled: getMeetings(),
      daily_activities: getRevenue(),
      custom_goals: customGoals
    };
    
    console.log('CheckinCheckoutManager: Computed goals:', computedGoals);
    
    return computedGoals;
  }, [settings, calculatedGoals, customGoals]);

  const fetchData = useCallback(async () => {
    if (!user?.id || !selectedClient?.id) return;
    
    setIsDataLoaded(false);

    const today = format(new Date(), 'yyyy-MM-dd');

    // Fetch settings, today's log, tasks, and custom goals in parallel
    const [settingsRes, logRes, tasksRes, customGoalsRes] = await Promise.all([
      supabase
        .from('daily_checkin_settings')
        .select('*')
        .eq('user_id', user.id)
        .eq('client_id', selectedClient.id)
        .maybeSingle(),
      supabase
        .from('daily_checkin_logs')
        .select('*')
        .eq('user_id', user.id)
        .eq('client_id', selectedClient.id)
        .eq('log_date', today)
        .maybeSingle(),
      supabase
        .from('tasks')
        .select('id, title, priority')
        .eq('assigned_to', user.id)
        .eq('client_id', selectedClient.id)
        .eq('status', 'pending')
        .order('priority', { ascending: true })
        .limit(10),
      supabase
        .from('daily_checkin_goals')
        .select('*')
        .eq('user_id', user.id)
        .eq('client_id', selectedClient.id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
    ]);

    // Always set settings (for timing) - use data or defaults
    if (settingsRes.data) {
      setSettings({
        checkin_time: settingsRes.data.checkin_time,
        checkout_time: settingsRes.data.checkout_time,
        timezone: settingsRes.data.timezone,
        manager_direction: settingsRes.data.manager_direction ?? undefined,
        manager_question: settingsRes.data.manager_question ?? undefined,
        use_auto_calculated_meetings: Boolean(settingsRes.data.use_auto_calculated_meetings),
        use_auto_calculated_revenue: Boolean(settingsRes.data.use_auto_calculated_revenue),
        override_daily_meetings: settingsRes.data.override_daily_meetings == null
          ? undefined
          : Number(settingsRes.data.override_daily_meetings),
        override_daily_revenue: settingsRes.data.override_daily_revenue == null
          ? undefined
          : Number(settingsRes.data.override_daily_revenue),
        updated_at: settingsRes.data.updated_at ?? undefined,
      });
    } else {
      // Default settings - allows checkout even without explicit settings
      setSettings({
        checkin_time: '06:30:00',
        checkout_time: '12:45:00',
        timezone: 'America/Sao_Paulo'
      });
    }

    if (logRes.data) {
      setTodayLog(logRes.data as unknown as CheckinLog);
    } else {
      setTodayLog(null);
    }

    if (tasksRes.data) {
      setPriorities(tasksRes.data);
    }

    if (customGoalsRes.data) {
      setCustomGoals(customGoalsRes.data as unknown as CustomGoal[]);
    }

    // Fetch actuals for the new metrics
    await fetchActuals();
    
    setIsDataLoaded(true);
  }, [user?.id, selectedClient?.id]);

  const fetchActuals = async () => {
    if (!user?.id || !selectedClient?.id) return;

    const today = format(new Date(), 'yyyy-MM-dd');
    const now = new Date();
    const monthStart = startOfMonth(now);

    // Fetch today's meetings booked by this user
    const { data: meetingsData } = await supabase
      .from('meetings')
      .select('id')
      .eq('performer_user_id', user.id)
      .eq('client_id', selectedClient.id)
      .gte('created_at', `${today}T00:00:00`)
      .lte('created_at', `${today}T23:59:59`);

    // Fetch prospections - deals that entered "Initial Outreach" stage today
    // First get the Initial Outreach stage ID for this client
    const { data: stagesData } = await supabase
      .from('pipedrive_stages')
      .select('pipedrive_id')
      .eq('client_id', selectedClient.id)
      .ilike('name', '%initial outreach%');

    let prospectionsCount = 0;
    if (stagesData && stagesData.length > 0) {
      const initialOutreachStageIds = stagesData.map(s => s.pipedrive_id);
      
      // Count deals that ENTERED the stage today using pipedrive_stage_change_time
      // Falls back to pipedrive_add_time if stage_change_time is not available
      const { data: dealsData } = await supabase
        .from('pipedrive_deals')
        .select('id, pipedrive_stage_change_time, pipedrive_add_time')
        .eq('client_id', selectedClient.id)
        .in('stage_id', initialOutreachStageIds);
      
      // Filter deals that entered the stage today
      const todayStart = new Date(`${today}T00:00:00`);
      const todayEnd = new Date(`${today}T23:59:59`);
      
      prospectionsCount = (dealsData || []).filter(deal => {
        const stageChangeTime = deal.pipedrive_stage_change_time ? new Date(deal.pipedrive_stage_change_time) : null;
        const addTime = deal.pipedrive_add_time ? new Date(deal.pipedrive_add_time) : null;
        const relevantTime = stageChangeTime || addTime;
        
        if (!relevantTime) return false;
        return relevantTime >= todayStart && relevantTime <= todayEnd;
      }).length;
    }

    // Fetch activities done today (from pipedrive_activities)
    const { data: activitiesData } = await supabase
      .from('pipedrive_activities')
      .select('id')
      .eq('client_id', selectedClient.id)
      .eq('done', true)
      .eq('due_date', today);

    const meetings_scheduled = meetingsData?.length || 0;
    const activities = activitiesData?.length || 0;

    setActuals({ meetings_scheduled, prospections: prospectionsCount, activities });
    // Goals are computed via useMemo and include customGoals automatically
  };

  const checkTime = useCallback(() => {
    // CRITICAL: Only check time when data is fully loaded to prevent race conditions
    if (!settings || hasChecked || !user?.id || !isDataLoaded || isLoadingGoals) return;

    const now = new Date();
    
    // Convert to timezone
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: settings.timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    
    const timeStr = formatter.format(now);
    const [hours, minutes] = timeStr.split(':').map(Number);
    const currentMinutes = hours * 60 + minutes;

    const [checkinHours, checkinMins] = settings.checkin_time.split(':').map(Number);
    const checkinMinutes = checkinHours * 60 + checkinMins;

    const [checkoutHours, checkoutMins] = settings.checkout_time.split(':').map(Number);
    const checkoutMinutes = checkoutHours * 60 + checkoutMins;

    // Check if settings were updated after checkin was done - if so, show checkin again
    const settingsUpdatedAfterCheckin = todayLog?.checkin_at && settings.updated_at && 
      new Date(settings.updated_at) > new Date(todayLog.checkin_at);

    // Check if we need to show checkin (after checkin time, before checkout time, and not done yet OR settings changed)
    // Note: This requires checkin_enabled to be true (controlled by fetchData settings)
    if (currentMinutes >= checkinMinutes && currentMinutes < checkoutMinutes) {
      if (!todayLog?.checkin_at || settingsUpdatedAfterCheckin) {
        setShowCheckin(true);
        setHasChecked(true);
      }
    }

    // Check if we need to show checkout (after checkout time and not done yet)
    // IMPORTANT: This works INDEPENDENT of checkin_enabled - if user has checkin, they can checkout
    if (currentMinutes >= checkoutMinutes) {
      if (todayLog?.checkin_at && !todayLog?.checkout_at) {
        setShowCheckout(true);
        setHasChecked(true);
      }
    }
  }, [settings, todayLog, hasChecked, user?.id, isDataLoaded, isLoadingGoals]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    // Check time on mount and every minute
    checkTime();
    const interval = setInterval(checkTime, 60000);
    return () => clearInterval(interval);
  }, [checkTime]);

  const handleCheckinComplete = () => {
    fetchData();
  };

  const handleCheckoutComplete = () => {
    fetchData();
  };

  // Don't render check-in/checkout for "All Clients" view - requires specific client
  if (!user?.id || !selectedClient?.id || selectedClient.id === ALL_CLIENTS_ID) return null;

  return (
    <>
      <DailyCheckinDialog
        open={showCheckin && isDataLoaded && !isLoadingGoals}
        onOpenChange={setShowCheckin}
        userId={user.id}
        clientId={selectedClient.id}
        clientName={selectedClient.name}
        settings={settings}
        goals={goals}
        priorities={priorities}
        onComplete={handleCheckinComplete}
        isLoading={!isDataLoaded || isLoadingGoals}
      />
      <DailyCheckoutDialog
        open={showCheckout}
        onOpenChange={setShowCheckout}
        userId={user.id}
        clientId={selectedClient.id}
        checkinLog={todayLog}
        actuals={actuals}
        onComplete={handleCheckoutComplete}
      />
    </>
  );
}