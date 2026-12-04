import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, addWeeks, startOfWeek } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { CalendarEvent } from "@/components/calendar/WeekScheduleView";

interface WeekEventsResult {
  events: CalendarEvent[];
  is_connected: boolean;
  warning?: string;
}

async function fetchWeekEvents(
  performerUserId: string,
  weekStartStr: string,
  timezone: string
): Promise<WeekEventsResult> {
  const { data, error } = await supabase.functions.invoke('calendar-booking', {
    body: {
      action: 'get_week_events',
      performerUserId,
      weekStart: weekStartStr,
      timezone
    }
  });

  if (error) throw error;

  return {
    events: data?.events || [],
    is_connected: data?.is_connected || false,
    warning: data?.warning || undefined
  };
}

interface UseCalendarDataProps {
  selectedPerformerId: string;
  selectedDate: Date;
  timezone: string;
}

export function useCalendarData({ selectedPerformerId, selectedDate, timezone }: UseCalendarDataProps) {
  const queryClient = useQueryClient();
  
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekStartStr = format(weekStart, 'yyyy-MM-dd');

  // Main query for current week
  const query = useQuery({
    queryKey: ['calendar-events', selectedPerformerId, weekStartStr],
    queryFn: () => fetchWeekEvents(selectedPerformerId, weekStartStr, timezone),
    staleTime: 2 * 60 * 1000, // 2 minutes before considered stale
    gcTime: 10 * 60 * 1000, // 10 minutes in cache (formerly cacheTime)
    enabled: !!selectedPerformerId,
    refetchOnWindowFocus: false
  });

  // Prefetch adjacent weeks
  const prefetchAdjacentWeeks = () => {
    if (!selectedPerformerId) return;
    
    const prevWeekStart = startOfWeek(addWeeks(selectedDate, -1), { weekStartsOn: 1 });
    const nextWeekStart = startOfWeek(addWeeks(selectedDate, 1), { weekStartsOn: 1 });
    const prevWeekStr = format(prevWeekStart, 'yyyy-MM-dd');
    const nextWeekStr = format(nextWeekStart, 'yyyy-MM-dd');

    // Prefetch previous week
    queryClient.prefetchQuery({
      queryKey: ['calendar-events', selectedPerformerId, prevWeekStr],
      queryFn: () => fetchWeekEvents(selectedPerformerId, prevWeekStr, timezone),
      staleTime: 2 * 60 * 1000
    });

    // Prefetch next week
    queryClient.prefetchQuery({
      queryKey: ['calendar-events', selectedPerformerId, nextWeekStr],
      queryFn: () => fetchWeekEvents(selectedPerformerId, nextWeekStr, timezone),
      staleTime: 2 * 60 * 1000
    });
  };

  // Invalidate current week (useful after booking a meeting)
  const invalidateCurrentWeek = () => {
    queryClient.invalidateQueries({ 
      queryKey: ['calendar-events', selectedPerformerId, weekStartStr] 
    });
  };

  // Invalidate all weeks for this rep
  const invalidateAllWeeks = () => {
    queryClient.invalidateQueries({ 
      queryKey: ['calendar-events', selectedPerformerId] 
    });
  };

  return {
    events: query.data?.events || [],
    isConnected: query.data?.is_connected || false,
    warning: query.data?.warning,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    prefetchAdjacentWeeks,
    invalidateCurrentWeek,
    invalidateAllWeeks
  };
}
