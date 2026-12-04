import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  TrendingUp, TrendingDown, Minus, BarChart3, Users, Calendar,
  ChevronLeft, ChevronRight, RefreshCw, Target, CheckCircle2, XCircle, Download,
  HelpCircle, Sun, Moon, Lightbulb, ListChecks, ArrowUp
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { format, startOfMonth, endOfMonth, subMonths, addMonths, eachDayOfInterval, isWeekend, parseISO, addDays, isBefore, isAfter } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Legend, ResponsiveContainer } from "recharts";
import { useAuth } from "@/contexts/AuthContext";
import { useRoleSimulationInject } from "@/hooks/useRoleSimulationInject";
import {
  CHECKIN_ROLE_LABELS, CHECKIN_TEAM_ROLES, fetchCheckinTeamRoles,
} from "@/lib/checkinTeam";
import { parseJsonField } from "@/lib/parseJsonField";
import { isDevTaskEntry } from "@/lib/devSubtasks";
import { parseCheckinJsonRecords } from "./checkinJson";

const CHECKIN_ELIGIBLE_ROLES = CHECKIN_TEAM_ROLES as unknown as string[];

interface ResolvedSuggestion {
  resolved_by: string | null;
  resolved_at: string | null;
}

// A check-in log is a developer log when its checkout goals carry a task
// completion `status` (e.g. 'done'). Sales logs instead store numeric custom
// goals ({ daily_target, achieved }) and use checkout_revenue_achieved.
const isDeveloperLog = (log: CheckinLog): boolean => {
  const goals = parseCheckinJsonRecords(log.checkout_custom_goals_achieved);
  return goals.some((goal) => 'status' in goal);
};

// Sums numeric custom goals (e.g. "Mensagens enviadas", "Reuniões Feitas").
// Developer task entries carry a `status` key and are skipped here. Negative
// values are clamped to 0 to absorb bad data.
const sumCustomGoals = (raw: unknown, field: 'daily_target' | 'achieved'): number =>
  parseCheckinJsonRecords(raw).reduce((sum, goal) => {
    if ('status' in goal) return sum;
    return sum + Math.max(0, Number(goal[field]) || 0);
  }, 0);

// Activities for a single log: developers count completed tasks (achieved =
// tasks done, target = total tasks); sales reps combine the built-in
// activities field with their numeric custom goals (target from check-in,
// achieved from check-out). Resolved suggestions are added separately.
const getLogActivities = (log: CheckinLog): { target: number; achieved: number } => {
  if (isDeveloperLog(log)) {
    // O array do dev carrega tarefas E métricas customizadas; só as tarefas
    // entram na conta, senão a métrica vira uma "tarefa" que nunca fecha e
    // derruba o percentual da pessoa.
    const tasks = parseCheckinJsonRecords(log.checkout_custom_goals_achieved)
      .filter((task) => isDevTaskEntry(task));
    return {
      target: tasks.length,
      achieved: tasks.filter((task) => task.status === 'done').length,
    };
  }
  return {
    target: Math.max(0, log.daily_revenue_target || 0) + sumCustomGoals(log.custom_goals_targets, 'daily_target'),
    achieved: Math.max(0, log.checkout_revenue_achieved || 0) + sumCustomGoals(log.checkout_custom_goals_achieved, 'achieved'),
  };
};

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
}

interface CheckinLog {
  id: string;
  user_id: string;
  client_id: string;
  log_date: string;
  checkin_at: string | null;
  checkout_at: string | null;
  daily_meetings_target: number;
  daily_revenue_target: number;
  checkout_meetings_achieved: number | null;
  checkout_revenue_achieved: number | null;
  activities_scheduled_for_day: number | null;
  activities_done: number | null;
  expected_daily_revenue: number | null;
  custom_goals_targets: unknown[] | null;
  checkout_custom_goals_achieved: unknown[] | null;
}

// A custom goal entry as stored in custom_goals_targets / checkout_custom_goals_achieved.
// Developer task entries instead carry a `status` field.
interface CustomGoalEntry {
  goal_name?: string;
  daily_target?: number;
  achieved?: number;
  status?: string;
}

// One contributing source to a metric total (e.g. "Atividades (check-out)",
// a named custom goal, developer tasks, resolved suggestions).
interface BreakdownSource {
  label: string;
  target: number;
  achieved: number;
}

// A single check-in day's contribution to the selected metric.
interface BreakdownDay {
  date: string;
  clients: string[];
  checkinAt: string | null;
  checkoutAt: string | null;
  target: number;
  achieved: number;
}

interface UserPerformance {
  user: Profile;
  totalDays: number;
  checkinDays: number;
  checkoutDays: number;
  checkinRate: number;
  checkoutRate: number;
  meetingsTarget: number;
  meetingsAchieved: number;
  meetingsRate: number;
  activitiesTarget: number;
  activitiesAchieved: number;
  activitiesRate: number;
  revenueExpected: number;
  trend: 'up' | 'down' | 'stable';
  hasActivity: boolean;
}

// Encontra o primeiro dia útil (seg-sex) do mês
const getFirstBusinessDayOfMonth = (monthDate: Date): Date => {
  let current = startOfMonth(monthDate);
  while (current.getDay() === 0 || current.getDay() === 6) {
    current = addDays(current, 1);
  }
  return current;
};

// Calcula o número da semana baseado no primeiro dia útil
const getWeekNumberFromFirstBusinessDay = (logDate: Date, monthDate: Date): number => {
  const firstBusinessDay = getFirstBusinessDayOfMonth(monthDate);
  
  // Se a data é anterior ao primeiro dia útil, pertence à semana 0 (ignorar)
  if (isBefore(logDate, firstBusinessDay)) {
    return 0;
  }
  
  // Encontrar o próximo domingo após o primeiro dia útil (fim da semana 1)
  let endOfWeek1 = new Date(firstBusinessDay);
  while (endOfWeek1.getDay() !== 0) { // 0 = Domingo
    endOfWeek1 = addDays(endOfWeek1, 1);
  }
  
  // Se a data está dentro da primeira semana (até o domingo)
  if (!isAfter(logDate, endOfWeek1)) {
    return 1;
  }
  
  // Calcular semanas subsequentes (cada uma de Segunda a Domingo)
  const daysAfterWeek1 = Math.floor((logDate.getTime() - endOfWeek1.getTime()) / (1000 * 60 * 60 * 24));
  const additionalWeeks = Math.ceil(daysAfterWeek1 / 7);
  
  return 1 + additionalWeeks;
};

interface PerformanceDashboardProps {
  clientId?: string;
}

export function PerformanceDashboard({ clientId }: PerformanceDashboardProps) {
  const { effectiveIsManager, effectiveIsOwner, effectiveIsDeveloper } = useAuth();
  const [rawUsers, setUsers] = useState<Profile[]>([]);
  const [logs, setLogs] = useState<CheckinLog[]>([]);
  const [resolvedSuggestions, setResolvedSuggestions] = useState<ResolvedSuggestion[]>([]);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [isLoading, setIsLoading] = useState(true);
  const [selectedMetric, setSelectedMetric] = useState<'meetings' | 'activities'>('meetings');
  const [groupBy, setGroupBy] = useState<'week' | 'month'>('week');
  const [selectedUserId, setSelectedUserId] = useState<string>('all');
  const [selectedRole, setSelectedRole] = useState<string>('all');
  const [userRoles, setUserRoles] = useState<Record<string, string[]>>({});
  const [clientNames, setClientNames] = useState<Record<string, string>>({});
  const [detailPerf, setDetailPerf] = useState<UserPerformance | null>(null);

  // Use effective values from AuthContext instead of querying directly
  const isManagerOrDeveloper = effectiveIsManager || effectiveIsOwner || effectiveIsDeveloper;

  // Inject simulated user into users list
  const users = useRoleSimulationInject(rawUsers, CHECKIN_ELIGIBLE_ROLES);

  // Users after applying the role + collaborator filters. These drive the
  // cards, chart and ranking so all three stay consistent (items 7 & 8).
  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      if (selectedUserId !== 'all' && u.id !== selectedUserId) return false;
      if (selectedRole !== 'all' && !(userRoles[u.id] || []).includes(selectedRole)) return false;
      return true;
    });
  }, [users, selectedUserId, selectedRole, userRoles]);

  useEffect(() => {
    fetchData();
  }, [clientId, currentMonth, isManagerOrDeveloper, groupBy]);

  // Changing the role filter clears a now-incompatible collaborator selection.
  useEffect(() => {
    setSelectedUserId('all');
  }, [selectedRole]);

  const fetchData = async () => {
    setIsLoading(true);
    
    // Quem entra no painel: sales_rep e developer sempre, gestor e owner só com
    // check-in habilitado. Ver src/lib/checkinTeam.ts.
    const teamRoles = await fetchCheckinTeamRoles();
    const roleMap: Record<string, string[]> = {};
    for (const [userId, roles] of teamRoles) roleMap[userId] = roles;
    setUserRoles(roleMap);

    // Client id -> name, used to label days in the per-user breakdown dialog.
    const { data: clientData } = await supabase
      .from('clients')
      .select('id, name');
    const clientMap: Record<string, string> = {};
    (clientData || []).forEach(c => { clientMap[c.id] = c.name; });
    setClientNames(clientMap);

    const eligibleIds = [...teamRoles.keys()];
    const eligibleIdsSet = new Set(eligibleIds);
    
    // Fetch only eligible users (sales_rep + developer)
    let profileList: Profile[] = [];
    
    // Developers/Managers/Owners see all approved eligible profiles
    if (isManagerOrDeveloper || !clientId) {
      if (eligibleIds.length > 0) {
        const { data } = await supabase
          .from('profiles')
          .select('id, full_name, email, avatar_url')
          .eq('is_approved', true)
          .eq('is_active', 'true')
          .in('id', eligibleIds);
        profileList = data || [];
      }
    } else if (clientId) {
      // First, get user_ids assigned to this client
      const { data: assignments } = await supabase
        .from('client_user_assignments')
        .select('user_id')
        .eq('client_id', clientId);

      const userIds = (assignments?.map(a => a.user_id).filter(Boolean) || [])
        .filter(id => eligibleIdsSet.has(id));

      // Then, fetch profiles for those users
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, email, avatar_url')
          .eq('is_active', 'true')
          .in('id', userIds);
        
        profileList = profiles || [];
      }
    }
    
    setUsers(profileList); // Role simulation injection handled via useEffect below

    // Fetch logs for the period based on groupBy mode
    let start: string;
    let end: string;

    if (groupBy === 'month') {
      // Para visão mensal, buscar últimos 6 meses
      start = format(startOfMonth(subMonths(currentMonth, 5)), 'yyyy-MM-dd');
      end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
    } else {
      // Para visão semanal, buscar apenas o mês atual
      start = format(startOfMonth(currentMonth), 'yyyy-MM-dd');
      end = format(endOfMonth(currentMonth), 'yyyy-MM-dd');
    }

    const userIds = profileList.map(p => p.id);

    if (userIds.length > 0) {
      let query = supabase
        .from('daily_checkin_logs')
        .select('*')
        .in('user_id', userIds)
        .gte('log_date', start)
        .lte('log_date', end);

      // Managers/developers/owners veem todos os clientes
      if (clientId && !isManagerOrDeveloper) {
        query = query.eq('client_id', clientId);
      }

      const { data } = await query;
      setLogs((data || []) as unknown as CheckinLog[]);

      // Suggestions marked as done count +1 activity for whoever resolved them
      // (resolved_by), attributed to the period of resolved_at.
      const { data: suggestionData } = await supabase
        .from('suggestions')
        .select('resolved_by, resolved_at')
        .eq('status', 'done')
        .not('resolved_by', 'is', null)
        .in('resolved_by', userIds)
        .gte('resolved_at', start)
        .lte('resolved_at', `${end}T23:59:59`);

      setResolvedSuggestions((suggestionData || []) as ResolvedSuggestion[]);
    } else {
      setLogs([]);
      setResolvedSuggestions([]);
    }

    setIsLoading(false);
  };

  // Calculate working days (excluding weekends) over the SAME window the logs
  // are fetched for, so check-in rates aren't inflated. Weekly mode = current
  // month; monthly mode = the last 6 months. Capped at today (no future days).
  const workingDays = useMemo(() => {
    const monthEnd = endOfMonth(currentMonth);
    const end = new Date() < monthEnd ? new Date() : monthEnd;
    const start = groupBy === 'month'
      ? startOfMonth(subMonths(currentMonth, 5))
      : startOfMonth(currentMonth);

    if (isBefore(end, start)) return 0;

    const days = eachDayOfInterval({ start, end });
    return days.filter(d => !isWeekend(d)).length;
  }, [currentMonth, groupBy]);

  // Count resolved suggestions per user (each = +1 activity achieved)
  const suggestionCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    resolvedSuggestions.forEach(s => {
      if (!s.resolved_by) return;
      map.set(s.resolved_by, (map.get(s.resolved_by) || 0) + 1);
    });
    return map;
  }, [resolvedSuggestions]);

  // Calculate performance for each user
  const userPerformances: UserPerformance[] = useMemo(() => {
    return filteredUsers.map(user => {
      const userLogs = logs.filter(l => l.user_id === user.id);
      
      // Count unique dates with check-in (not total logs)
      const uniqueCheckinDates = new Set(
        userLogs.filter(l => l.checkin_at).map(l => l.log_date)
      );
      const checkinDays = uniqueCheckinDates.size;

      // Count unique dates with check-out (not total logs)
      const uniqueCheckoutDates = new Set(
        userLogs.filter(l => l.checkout_at).map(l => l.log_date)
      );
      const checkoutDays = uniqueCheckoutDates.size;
      
      const meetingsTarget = userLogs.reduce((sum, l) => sum + (l.daily_meetings_target || 0), 0);
      const meetingsAchieved = userLogs.reduce((sum, l) => sum + (l.checkout_meetings_achieved || 0), 0);

      // Activities: developer task completions + sales activities + resolved suggestions.
      // Each resolved suggestion counts as +1 on BOTH target and achieved, so it adds
      // real work without distorting the achieved/target ratio.
      const suggestionCount = suggestionCountByUser.get(user.id) || 0;
      const activitiesTarget =
        userLogs.reduce((sum, l) => sum + getLogActivities(l).target, 0) + suggestionCount;
      const activitiesAchieved =
        userLogs.reduce((sum, l) => sum + getLogActivities(l).achieved, 0) + suggestionCount;

      const revenueExpected = userLogs.reduce((sum, l) => sum + (l.expected_daily_revenue || 0), 0);

      // Calculate trend based on last 5 days vs previous 5 days, using the
      // currently selected metric (meetings or activities) so the arrow matches.
      const achievedFor = (l: CheckinLog) => selectedMetric === 'meetings'
        ? (l.checkout_meetings_achieved || 0)
        : getLogActivities(l).achieved;

      // Aggregate per calendar day first, so multi-client users (multiple logs
      // per day) get a true 5-days-vs-previous-5-days window, not 5 logs.
      const achievedByDate = new Map<string, number>();
      userLogs.forEach(l => achievedByDate.set(l.log_date, (achievedByDate.get(l.log_date) || 0) + achievedFor(l)));
      const dayValues = [...achievedByDate.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([, v]) => v);
      const recent = dayValues.slice(0, 5);
      const previous = dayValues.slice(5, 10);

      const recentAvg = recent.length > 0
        ? recent.reduce((sum, v) => sum + v, 0) / recent.length
        : 0;
      const previousAvg = previous.length > 0
        ? previous.reduce((sum, v) => sum + v, 0) / previous.length
        : 0;
      
      let trend: 'up' | 'down' | 'stable' = 'stable';
      if (recentAvg > previousAvg * 1.1) trend = 'up';
      else if (recentAvg < previousAvg * 0.9) trend = 'down';

      return {
        user,
        totalDays: workingDays,
        checkinDays,
        checkoutDays,
        checkinRate: workingDays > 0 ? (checkinDays / workingDays) * 100 : 0,
        checkoutRate: workingDays > 0 ? (checkoutDays / workingDays) * 100 : 0,
        meetingsTarget,
        meetingsAchieved,
        meetingsRate: meetingsTarget > 0 ? (meetingsAchieved / meetingsTarget) * 100 : 0,
        activitiesTarget,
        activitiesAchieved,
        activitiesRate: activitiesTarget > 0 ? (activitiesAchieved / activitiesTarget) * 100 : 0,
        revenueExpected,
        trend,
        hasActivity: userLogs.length > 0 || suggestionCount > 0,
      };
    }).sort((a, b) => {
      // Sort by selected metric rate, with deterministic tie-breaks so equal
      // rates (e.g. everyone at 0%) don't shuffle on each render.
      const aRate = selectedMetric === 'meetings' ? a.meetingsRate : a.activitiesRate;
      const bRate = selectedMetric === 'meetings' ? b.meetingsRate : b.activitiesRate;
      if (bRate !== aRate) return bRate - aRate;

      const aAch = selectedMetric === 'meetings' ? a.meetingsAchieved : a.activitiesAchieved;
      const bAch = selectedMetric === 'meetings' ? b.meetingsAchieved : b.activitiesAchieved;
      if (bAch !== aAch) return bAch - aAch;

      return (a.user.full_name || a.user.email).localeCompare(b.user.full_name || b.user.email);
    });
  }, [filteredUsers, logs, workingDays, selectedMetric, suggestionCountByUser]);

  // Team aggregates
  const teamStats = useMemo(() => {
    const totalCheckins = userPerformances.reduce((sum, p) => sum + p.checkinDays, 0);
    const totalCheckouts = userPerformances.reduce((sum, p) => sum + p.checkoutDays, 0);
    const totalPossible = userPerformances.length * workingDays;

    return {
      checkinRate: totalPossible > 0 ? (totalCheckins / totalPossible) * 100 : 0,
      checkoutRate: totalPossible > 0 ? (totalCheckouts / totalPossible) * 100 : 0,
      meetingsTarget: userPerformances.reduce((sum, p) => sum + p.meetingsTarget, 0),
      meetingsAchieved: userPerformances.reduce((sum, p) => sum + p.meetingsAchieved, 0),
      activitiesTarget: userPerformances.reduce((sum, p) => sum + p.activitiesTarget, 0),
      activitiesAchieved: userPerformances.reduce((sum, p) => sum + p.activitiesAchieved, 0),
    };
  }, [userPerformances, workingDays]);

  // Ranking list hides eligible users with no activity in the period (item 10).
  // They still count toward the team check-in rate above (they didn't check in).
  const rankedPerformances = useMemo(
    () => userPerformances.filter(p => p.hasActivity),
    [userPerformances]
  );

  // Decomposes the selected user's metric total into the sources that built it
  // (so "132/30" stops being a mystery) plus a per-day check-in list. The source
  // totals reconcile exactly with the ranking number for that metric.
  const breakdown = useMemo(() => {
    if (!detailPerf) return null;
    const userLogs = logs.filter(l => l.user_id === detailPerf.user.id);

    // Aggregate each check-in day's contribution to the selected metric.
    const dayMap = new Map<string, BreakdownDay>();
    const dayFor = (date: string) => {
      let d = dayMap.get(date);
      if (!d) {
        d = { date, clients: [], checkinAt: null, checkoutAt: null, target: 0, achieved: 0 };
        dayMap.set(date, d);
      }
      return d;
    };

    userLogs.forEach(l => {
      const d = dayFor(l.log_date);
      const name = clientNames[l.client_id];
      if (name && !d.clients.includes(name)) d.clients.push(name);
      // Earliest check-in / latest check-out across same-day multi-client logs.
      if (l.checkin_at && (!d.checkinAt || l.checkin_at < d.checkinAt)) d.checkinAt = l.checkin_at;
      if (l.checkout_at && (!d.checkoutAt || l.checkout_at > d.checkoutAt)) d.checkoutAt = l.checkout_at;
      if (selectedMetric === 'meetings') {
        d.target += l.daily_meetings_target || 0;
        d.achieved += l.checkout_meetings_achieved || 0;
      } else {
        const a = getLogActivities(l);
        d.target += a.target;
        d.achieved += a.achieved;
      }
    });

    const days = [...dayMap.values()].sort((a, b) => b.date.localeCompare(a.date));

    if (selectedMetric === 'meetings') {
      const target = userLogs.reduce((s, l) => s + (l.daily_meetings_target || 0), 0);
      const achieved = userLogs.reduce((s, l) => s + (l.checkout_meetings_achieved || 0), 0);
      return {
        sources: [{ label: 'Reuniões marcadas', target, achieved }] as BreakdownSource[],
        days,
        suggestionCount: 0,
      };
    }

    // Activities: base check-out field + named custom goals + developer tasks + suggestions.
    const sources: BreakdownSource[] = [];
    let baseTarget = 0, baseAchieved = 0;
    let taskTarget = 0, taskAchieved = 0;
    const goalMap = new Map<string, BreakdownSource>();
    const goalFor = (label: string) => {
      let g = goalMap.get(label);
      if (!g) { g = { label, target: 0, achieved: 0 }; goalMap.set(label, g); }
      return g;
    };

    userLogs.forEach(l => {
      if (isDeveloperLog(l)) {
        // Só tarefas: as métricas customizadas do dev convivem no mesmo array.
        const tasks = parseJsonField<CustomGoalEntry>(l.checkout_custom_goals_achieved)
          .filter(isDevTaskEntry);
        taskTarget += tasks.length;
        taskAchieved += tasks.filter(t => t?.status === 'done').length;
        return;
      }
      baseTarget += Math.max(0, l.daily_revenue_target || 0);
      baseAchieved += Math.max(0, l.checkout_revenue_achieved || 0);
      parseJsonField<CustomGoalEntry>(l.custom_goals_targets).forEach(g => {
        if (!g || typeof g !== 'object' || 'status' in g) return;
        goalFor(g.goal_name || 'Meta personalizada').target += Math.max(0, Number(g.daily_target) || 0);
      });
      parseJsonField<CustomGoalEntry>(l.checkout_custom_goals_achieved).forEach(g => {
        if (!g || typeof g !== 'object' || 'status' in g) return;
        goalFor(g.goal_name || 'Meta personalizada').achieved += Math.max(0, Number(g.achieved) || 0);
      });
    });

    if (baseTarget > 0 || baseAchieved > 0) {
      sources.push({ label: 'Atividades (check-out)', target: baseTarget, achieved: baseAchieved });
    }
    [...goalMap.values()].forEach(g => sources.push(g));
    if (taskTarget > 0 || taskAchieved > 0) {
      sources.push({ label: 'Tarefas concluídas', target: taskTarget, achieved: taskAchieved });
    }
    const suggestionCount = suggestionCountByUser.get(detailPerf.user.id) || 0;
    if (suggestionCount > 0) {
      sources.push({ label: 'Sugestões resolvidas', target: suggestionCount, achieved: suggestionCount });
    }

    return { sources, days, suggestionCount };
  }, [detailPerf, logs, selectedMetric, clientNames, suggestionCountByUser]);

  // Chart data grouped by week or month
  const chartData = useMemo(() => {
    // Restrict to the same population as the cards/ranking (role + collaborator)
    const allowedIds = new Set(filteredUsers.map(u => u.id));
    const filteredLogs = logs.filter(log => allowedIds.has(log.user_id));

    // Suggestions only contribute to the activities metric (+1 each, per resolver)
    const filteredSuggestions = selectedMetric !== 'activities'
      ? []
      : resolvedSuggestions.filter(s => s.resolved_by && allowedIds.has(s.resolved_by));

    if (filteredLogs.length === 0 && filteredSuggestions.length === 0) return [];

    if (groupBy === 'week') {
      // Group by week of the month
      const weeklyData: Record<number, { target: number; achieved: number }> = {};

      const bucket = (week: number) => {
        if (!weeklyData[week]) weeklyData[week] = { target: 0, achieved: 0 };
        return weeklyData[week];
      };

      filteredLogs.forEach(log => {
        const logDate = parseISO(log.log_date);
        // Calcula semana baseado no primeiro dia útil do mês
        // Semana 1: primeiro dia útil até domingo
        // Semanas seguintes: segunda a domingo
        const logMonth = new Date(logDate.getFullYear(), logDate.getMonth(), 1);
        const weekOfMonth = getWeekNumberFromFirstBusinessDay(logDate, logMonth);

        // Ignora semana 0 (dias antes do primeiro dia útil) e limita a 6 semanas
        if (weekOfMonth >= 1 && weekOfMonth <= 6) {
          if (selectedMetric === 'meetings') {
            bucket(weekOfMonth).target += log.daily_meetings_target || 0;
            bucket(weekOfMonth).achieved += log.checkout_meetings_achieved || 0;
          } else {
            const a = getLogActivities(log);
            bucket(weekOfMonth).target += a.target;
            bucket(weekOfMonth).achieved += a.achieved;
          }
        }
      });

      // Resolved suggestions add +1 to both target and achieved in their resolution week
      filteredSuggestions.forEach(s => {
        if (!s.resolved_at) return;
        const d = parseISO(s.resolved_at);
        const month = new Date(d.getFullYear(), d.getMonth(), 1);
        const weekOfMonth = getWeekNumberFromFirstBusinessDay(d, month);
        if (weekOfMonth >= 1 && weekOfMonth <= 6) {
          bucket(weekOfMonth).target += 1;
          bucket(weekOfMonth).achieved += 1;
        }
      });

      return Object.entries(weeklyData)
        .map(([week, data]) => ({
          period: `Sem ${week}`,
          target: data.target,
          achieved: data.achieved,
          rate: data.target > 0 ? Math.round((data.achieved / data.target) * 100) : 0,
        }))
        .sort((a, b) => parseInt(a.period.split(' ')[1]) - parseInt(b.period.split(' ')[1]));
    } else {
      // Group by last 6 months
      const monthlyData: { period: string; target: number; achieved: number; rate: number; date: Date }[] = [];

      for (let i = 5; i >= 0; i--) {
        const monthDate = subMonths(currentMonth, i);
        const monthStart = startOfMonth(monthDate);
        const monthEnd = endOfMonth(monthDate);

        const monthLogs = filteredLogs.filter(log => {
          const logDate = parseISO(log.log_date);
          return logDate >= monthStart && logDate <= monthEnd;
        });

        let target = 0;
        let achieved = 0;

        monthLogs.forEach(log => {
          if (selectedMetric === 'meetings') {
            target += log.daily_meetings_target || 0;
            achieved += log.checkout_meetings_achieved || 0;
          } else {
            const a = getLogActivities(log);
            target += a.target;
            achieved += a.achieved;
          }
        });

        // Resolved suggestions add +1 to both target and achieved in their resolution month
        const monthSuggestions = filteredSuggestions.filter(s => {
          if (!s.resolved_at) return false;
          const d = parseISO(s.resolved_at);
          return d >= monthStart && d <= monthEnd;
        }).length;
        target += monthSuggestions;
        achieved += monthSuggestions;

        monthlyData.push({
          period: format(monthDate, 'MMM', { locale: ptBR }),
          target,
          achieved,
          rate: target > 0 ? Math.round((achieved / target) * 100) : 0,
          date: monthDate,
        });
      }

      return monthlyData;
    }
  }, [logs, groupBy, selectedMetric, currentMonth, filteredUsers, resolvedSuggestions]);

  const chartConfig = {
    target: {
      label: "Meta",
      color: "hsl(var(--muted-foreground))",
    },
    achieved: {
      label: "Alcançado",
      color: "hsl(var(--primary))",
    },
    rate: {
      label: "Taxa %",
      color: "hsl(var(--chart-2))",
    },
  };

  const formatTime = (s: string | null) => (s ? format(new Date(s), 'HH:mm') : '--:--');

  const getInitials = (name: string | null, email: string) => {
    if (name) {
      return name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    }
    return email.substring(0, 2).toUpperCase();
  };

  const getTrendIcon = (trend: 'up' | 'down' | 'stable') => {
    if (trend === 'up') return <TrendingUp className="h-4 w-4 text-green-500" />;
    if (trend === 'down') return <TrendingDown className="h-4 w-4 text-red-500" />;
    return <Minus className="h-4 w-4 text-muted-foreground" />;
  };

  // Performance badge removed - keeping only progress bar colors

  const getProgressColor = (rate: number) => {
    if (rate >= 100) return 'bg-green-500';
    if (rate >= 80) return 'bg-blue-500';
    if (rate >= 60) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const exportCSV = () => {
    const headers = ['Colaborador', 'Check-ins', 'Dias Úteis', 'Taxa Check-in %', 'Reuniões Meta', 'Reuniões Alcançadas', 'Atividades Meta', 'Atividades Alcançadas', 'Tendência'];
    const rows = userPerformances.map(p => [
      p.user.full_name || p.user.email,
      p.checkinDays,
      p.totalDays,
      p.checkinRate.toFixed(0),
      p.meetingsTarget,
      p.meetingsAchieved,
      p.activitiesTarget,
      p.activitiesAchieved,
      p.trend === 'up' ? '↑' : p.trend === 'down' ? '↓' : '→',
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `performance-${format(currentMonth, 'yyyy-MM')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          Carregando...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Month Navigation */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2 text-foreground">
            <BarChart3 className="h-5 w-5 text-primary" />
            Dashboard de Performance
          </h2>
          <p className="text-sm text-muted-foreground">
            Baseado nos check-ins e check-outs do mês
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button 
            variant="ghost" 
            size="icon" 
            onClick={fetchData}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
          <Button variant="outline" size="sm" className="gap-1" onClick={exportCSV}>
            <Download className="h-3 w-3" />
            CSV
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

      {/* Team Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Taxa de Check-in</p>
                <p className="text-2xl font-bold">{teamStats.checkinRate.toFixed(0)}%</p>
              </div>
              <CheckCircle2 className="h-8 w-8 text-primary opacity-50" />
            </div>
            <Progress value={teamStats.checkinRate} className="mt-3 h-2" />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Reuniões Marcadas</p>
                <p className="text-2xl font-bold">
                  {teamStats.meetingsAchieved}/{teamStats.meetingsTarget}
                </p>
              </div>
              <Target className="h-8 w-8 text-blue-500 opacity-50" />
            </div>
            <Progress
              value={teamStats.meetingsTarget > 0 ? (teamStats.meetingsAchieved / teamStats.meetingsTarget) * 100 : 0}
              className="mt-3 h-2"
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  Atividades
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button type="button" className="text-muted-foreground/70 hover:text-foreground">
                        <HelpCircle className="h-3.5 w-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      <p className="font-medium mb-1">feito / meta no período</p>
                      <p className="text-xs">
                        Soma de: atividades do check-out + metas personalizadas
                        (ex. mensagens, reuniões feitas) + sugestões resolvidas.
                        Clique em um nome no ranking para ver a composição.
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </div>
                <p className="text-2xl font-bold">
                  {teamStats.activitiesAchieved}/{teamStats.activitiesTarget}
                </p>
              </div>
              <Calendar className="h-8 w-8 text-orange-500 opacity-50" />
            </div>
            <Progress
              value={teamStats.activitiesTarget > 0 ? (teamStats.activitiesAchieved / teamStats.activitiesTarget) * 100 : 0}
              className="mt-3 h-2"
            />
          </CardContent>
        </Card>
      </div>

      {/* Individual Performance Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Performance Individual
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" className="text-muted-foreground/70 hover:text-foreground">
                    <HelpCircle className="h-4 w-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  <p className="text-xs">
                    Cada linha mostra <strong>feito / meta</strong> da métrica selecionada no período.
                    Acima de 100% = superou a meta. Clique em um nome para ver de onde vêm os números.
                  </p>
                </TooltipContent>
              </Tooltip>
            </CardTitle>
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={selectedRole} onValueChange={setSelectedRole}>
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os papéis</SelectItem>
                  {CHECKIN_TEAM_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>{CHECKIN_ROLE_LABELS[r]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Colaborador" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {[...users]
                    .filter(u => selectedRole === 'all' || (userRoles[u.id] || []).includes(selectedRole))
                    .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map(user => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.full_name || user.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={selectedMetric} onValueChange={(value) => {
                if (value === 'meetings' || value === 'activities') setSelectedMetric(value);
              }}>
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="meetings">Reuniões Marcadas</SelectItem>
                  <SelectItem value="activities">Atividades</SelectItem>
                </SelectContent>
              </Select>
              <Select value={groupBy} onValueChange={(v) => setGroupBy(v as 'week' | 'month')}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="week">Semanal</SelectItem>
                  <SelectItem value="month">Mensal</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Performance Chart */}
          {chartData.length > 0 && (
            <div className="h-[300px] w-full">
              <ChartContainer config={chartConfig} className="h-full w-full">
                <ComposedChart 
                  data={chartData} 
                  margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                  barCategoryGap="20%"
                  barGap={-40}
                >
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis 
                    dataKey="period" 
                    tick={{ fill: 'hsl(var(--foreground))' }}
                    tickLine={{ stroke: 'hsl(var(--border))' }}
                  />
                  <YAxis 
                    yAxisId="left"
                    tick={{ fill: 'hsl(var(--foreground))' }}
                    tickLine={{ stroke: 'hsl(var(--border))' }}
                  />
                  <YAxis 
                    yAxisId="right" 
                    orientation="right"
                    tick={{ fill: 'hsl(var(--foreground))' }}
                    tickLine={{ stroke: 'hsl(var(--border))' }}
                    domain={[0, 100]}
                    tickFormatter={(value) => `${value}%`}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Legend 
                    formatter={(value) => {
                      if (value === 'target') return 'Meta';
                      if (value === 'achieved') return 'Alcançado';
                      if (value === 'rate') return 'Taxa %';
                      return value;
                    }}
                  />
                  <Bar 
                    yAxisId="left" 
                    dataKey="target" 
                    fill="hsl(var(--muted-foreground))" 
                    radius={[4, 4, 0, 0]}
                    name="target"
                    barSize={40}
                  />
                  <Bar 
                    yAxisId="left" 
                    dataKey="achieved" 
                    fill="hsl(var(--primary))" 
                    radius={[4, 4, 0, 0]}
                    name="achieved"
                    barSize={40}
                  />
                  <Line 
                    yAxisId="right" 
                    type="monotone" 
                    dataKey="rate" 
                    stroke="hsl(var(--chart-2))" 
                    strokeWidth={2}
                    dot={{ fill: 'hsl(var(--chart-2))', strokeWidth: 2 }}
                    name="rate"
                  />
                </ComposedChart>
              </ChartContainer>
            </div>
          )}
          {rankedPerformances.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Nenhum colaborador com atividade no período
            </div>
          ) : (
            <div className="space-y-4">
              {rankedPerformances.map((perf, index) => {
                const rate = selectedMetric === 'meetings' ? perf.meetingsRate : perf.activitiesRate;
                const target = selectedMetric === 'meetings' ? perf.meetingsTarget : perf.activitiesTarget;
                const achieved = selectedMetric === 'meetings' ? perf.meetingsAchieved : perf.activitiesAchieved;
                const hasTarget = target > 0;

                return (
                  <div
                    key={perf.user.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setDetailPerf(perf)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetailPerf(perf); } }}
                    title="Ver de onde vêm os números"
                    className="flex items-center gap-4 p-4 border rounded-lg hover:bg-muted/50 transition-colors cursor-pointer"
                  >
                    {/* Rank */}
                    <div className="text-lg font-bold text-muted-foreground w-8 text-center">
                      #{index + 1}
                    </div>

                    {/* Avatar */}
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={perf.user.avatar_url || undefined} />
                      <AvatarFallback>{getInitials(perf.user.full_name, perf.user.email)}</AvatarFallback>
                    </Avatar>

                    {/* Name */}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">
                        {perf.user.full_name || perf.user.email}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Check-ins: {perf.checkinDays} dias
                      </p>
                    </div>

                    {/* Trend */}
                    <div className="flex items-center gap-1">
                      {getTrendIcon(perf.trend)}
                    </div>

                    {/* Stats */}
                    <div className="text-right min-w-[100px]">
                      <p className="font-semibold">{hasTarget ? `${achieved}/${target}` : achieved}</p>
                      {hasTarget ? (
                        rate > 100 ? (
                          <p className="text-xs font-medium text-green-600 flex items-center justify-end gap-0.5">
                            <ArrowUp className="h-3 w-3" />
                            {rate.toFixed(0)}% · acima da meta
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground">{rate.toFixed(0)}%</p>
                        )
                      ) : (
                        <p className="text-xs text-muted-foreground">sem meta</p>
                      )}
                    </div>

                    {/* Progress */}
                    <div className="w-32">
                      <div className="h-2 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full ${hasTarget ? getProgressColor(rate) : 'bg-muted-foreground/30'} transition-all`}
                          style={{ width: `${hasTarget ? Math.min(rate, 100) : 0}%` }}
                        />
                      </div>
                    </div>

                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Per-user breakdown: explains where the ranking number comes from */}
      <Dialog open={!!detailPerf} onOpenChange={(open) => !open && setDetailPerf(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {detailPerf && breakdown && (() => {
            const metricLabel = selectedMetric === 'meetings' ? 'Reuniões Marcadas' : 'Atividades';
            const target = selectedMetric === 'meetings' ? detailPerf.meetingsTarget : detailPerf.activitiesTarget;
            const achieved = selectedMetric === 'meetings' ? detailPerf.meetingsAchieved : detailPerf.activitiesAchieved;
            const rate = selectedMetric === 'meetings' ? detailPerf.meetingsRate : detailPerf.activitiesRate;
            const hasTarget = target > 0;
            const periodLabel = groupBy === 'month'
              ? `${format(startOfMonth(subMonths(currentMonth, 5)), 'MMM', { locale: ptBR })}–${format(currentMonth, 'MMM yyyy', { locale: ptBR })}`
              : format(currentMonth, 'MMMM yyyy', { locale: ptBR });

            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={detailPerf.user.avatar_url || undefined} />
                      <AvatarFallback>{getInitials(detailPerf.user.full_name, detailPerf.user.email)}</AvatarFallback>
                    </Avatar>
                    <span>{detailPerf.user.full_name || detailPerf.user.email}</span>
                  </DialogTitle>
                  <DialogDescription>
                    {metricLabel} · {periodLabel}
                  </DialogDescription>
                </DialogHeader>

                {/* Headline total */}
                <div className="flex items-center justify-between rounded-lg border p-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Total no período</p>
                    <p className="text-2xl font-bold">{hasTarget ? `${achieved} / ${target}` : achieved}</p>
                  </div>
                  <div className="text-right">
                    {hasTarget ? (
                      rate > 100 ? (
                        <span className="inline-flex items-center gap-1 text-green-600 font-semibold">
                          <ArrowUp className="h-4 w-4" />
                          {rate.toFixed(0)}% · acima da meta
                        </span>
                      ) : (
                        <span className="font-semibold">{rate.toFixed(0)}%</span>
                      )
                    ) : (
                      <span className="text-muted-foreground">sem meta definida</span>
                    )}
                    <p className="text-xs text-muted-foreground mt-0.5">feito / meta</p>
                  </div>
                </div>

                {/* Composition by source */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold flex items-center gap-2">
                    <ListChecks className="h-4 w-4" />
                    De onde vêm os números
                  </h4>
                  {breakdown.sources.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Sem dados de {metricLabel.toLowerCase()} no período.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {breakdown.sources.map((s) => (
                        <div key={s.label} className="flex items-center justify-between text-sm border rounded-md px-3 py-2">
                          <span className="flex items-center gap-2">
                            {s.label === 'Sugestões resolvidas' && <Lightbulb className="h-3.5 w-3.5 text-amber-500" />}
                            {s.label}
                          </span>
                          <span className="font-medium tabular-nums">
                            {s.achieved} / {s.target}
                          </span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between text-sm font-semibold border-t pt-2 px-3">
                        <span>Total</span>
                        <span className="tabular-nums">{achieved} / {target}</span>
                      </div>
                    </div>
                  )}
                  {breakdown.suggestionCount > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Sugestões contam por data de resolução e somam +1 na meta e no feito (não distorcem a taxa).
                    </p>
                  )}
                </div>

                {/* Per-day check-in detail */}
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    Por dia de check-in
                  </h4>
                  {breakdown.days.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhum check-in registrado no período.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {breakdown.days.map((d) => (
                        <div key={d.date} className="flex items-center justify-between gap-3 text-sm border rounded-md px-3 py-2 flex-wrap">
                          <div className="min-w-0">
                            <p className="font-medium">
                              {format(new Date(d.date + 'T12:00:00'), "EEE, dd/MM", { locale: ptBR })}
                            </p>
                            {d.clients.length > 0 && (
                              <p className="text-xs text-muted-foreground truncate">{d.clients.join(', ')}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Sun className="h-3 w-3" /> {formatTime(d.checkinAt)}
                              <Moon className="h-3 w-3 ml-1" /> {formatTime(d.checkoutAt)}
                            </span>
                            <span className="font-medium tabular-nums min-w-[52px] text-right">
                              {d.achieved}/{d.target}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
