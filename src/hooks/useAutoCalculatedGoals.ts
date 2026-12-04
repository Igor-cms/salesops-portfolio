import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { startOfMonth, endOfMonth, differenceInBusinessDays, isWeekend, addDays } from "date-fns";
import { ALL_CLIENTS_ID } from "@/contexts/ClientContext";

interface UserGoals {
  monthly_revenue_target: number;
  monthly_meetings_target: number;
}

interface CustomGoal {
  id: string;
  goal_name: string;
  goal_type: string;
  monthly_target: number;
  is_auto_calculated: boolean;
  sort_order: number;
}

interface CalculatedGoals {
  daily_revenue_target: number;
  daily_meetings_target: number;
  custom_goals: Array<{
    id: string;
    goal_name: string;
    goal_type: string;
    daily_target: number;
    monthly_target: number;
  }>;
}

interface Actuals {
  revenue: number;
  meetings: number;
}

export function useAutoCalculatedGoals(
  userId: string | null,
  clientId: string | null
) {
  const [calculatedGoals, setCalculatedGoals] = useState<CalculatedGoals | null>(null);
  const [userGoals, setUserGoals] = useState<UserGoals | null>(null);
  const [customGoals, setCustomGoals] = useState<CustomGoal[]>([]);
  const [actuals, setActuals] = useState<Actuals>({ revenue: 0, meetings: 0 });
  const [isLoading, setIsLoading] = useState(true);

  const getRemainingBusinessDays = () => {
    const today = new Date();
    const monthEnd = endOfMonth(today);
    let businessDays = 0;
    let current = today;

    while (current <= monthEnd) {
      if (!isWeekend(current)) {
        businessDays++;
      }
      current = addDays(current, 1);
    }

    return Math.max(businessDays, 1); // At least 1 to avoid division by zero
  };

  const calculateDailyTargets = (
    monthlyTarget: number,
    achieved: number,
    remainingDays: number
  ): number => {
    const remaining = Math.max(monthlyTarget - achieved, 0);
    return remaining / remainingDays;
  };

  useEffect(() => {
    // Skip fetching for "All Clients" view - requires specific client
    if (!userId || !clientId || clientId === ALL_CLIENTS_ID) {
      setIsLoading(false);
      return;
    }

    const fetchData = async () => {
      setIsLoading(true);
      const now = new Date();
      const month = now.getMonth() + 1;
      const year = now.getFullYear();
      const monthStart = startOfMonth(now).toISOString().split('T')[0];
      const monthEnd = endOfMonth(now).toISOString().split('T')[0];

      // Fetch user goals for current month
      const { data: goalsData } = await supabase
        .from('user_goals')
        .select('*')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .eq('month', month)
        .eq('year', year)
        .maybeSingle();

      // Fetch custom goals
      const { data: customGoalsData } = await supabase
        .from('daily_checkin_goals')
        .select('*')
        .eq('user_id', userId)
        .eq('client_id', clientId)
        .eq('is_active', true as any)
        .is('deleted_at', null)
        .order('sort_order', { ascending: true });

      // Fetch actuals: deals won this month
      const { data: dealsData } = await supabase
        .from('pipedrive_deals')
        .select('amount')
        .eq('client_id', clientId)
        .eq('status', 'won')
        .gte('won_date', monthStart)
        .lte('won_date', monthEnd);

      // Fetch meetings completed this month
      const { data: meetingsData } = await supabase
        .from('meetings')
        .select('id')
        .eq('client_id', clientId)
        .eq('scheduled_by_user_id', userId)
        .eq('status', 'completed')
        .gte('scheduled_at', monthStart)
        .lte('scheduled_at', monthEnd);

      const monthlyRevenue = dealsData?.reduce((sum, d) => sum + (d.amount || 0), 0) || 0;
      const monthlyMeetings = meetingsData?.length || 0;

      setActuals({
        revenue: monthlyRevenue,
        meetings: monthlyMeetings
      });

      setUserGoals(goalsData ? {
        monthly_revenue_target: goalsData.monthly_revenue_target || 0,
        monthly_meetings_target: goalsData.monthly_meetings_target || 0
      } : null);

      setCustomGoals(customGoalsData || []);

      // Calculate daily targets
      const remainingDays = getRemainingBusinessDays();

      const dailyRevenue = goalsData
        ? calculateDailyTargets(goalsData.monthly_revenue_target || 0, monthlyRevenue, remainingDays)
        : 0;

      const dailyMeetings = goalsData
        ? calculateDailyTargets(goalsData.monthly_meetings_target || 0, monthlyMeetings, remainingDays)
        : 0;

      // Calculate custom goals daily targets
      const calculatedCustomGoals = (customGoalsData || []).map(goal => ({
        id: goal.id,
        goal_name: goal.goal_name,
        goal_type: goal.goal_type,
        monthly_target: goal.monthly_target,
        daily_target: goal.is_auto_calculated
          ? goal.monthly_target / remainingDays
          : goal.monthly_target / 22 // Default to 22 working days if not auto-calculated
      }));

      setCalculatedGoals({
        daily_revenue_target: Math.round(dailyRevenue * 100) / 100,
        daily_meetings_target: Math.ceil(dailyMeetings),
        custom_goals: calculatedCustomGoals
      });

      setIsLoading(false);
    };

    fetchData();
  }, [userId, clientId]);

  return {
    calculatedGoals,
    userGoals,
    customGoals,
    actuals,
    isLoading,
    hasUserGoals: !!userGoals, // Flag to indicate if monthly goals are configured
    refetch: () => {
      if (userId && clientId) {
        setIsLoading(true);
        // Trigger re-fetch by updating a dependency
      }
    }
  };
}
