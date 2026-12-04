// @ts-nocheck
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Calendar, Users, Target, CheckCircle2, Activity } from 'lucide-react';
import ProgressBar from '@/components/dashboard/ProgressBar';
import { supabase } from '@/integrations/supabase/client';
import { format, startOfWeek, endOfWeek } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
}

interface WeeklyGoalsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string;
}

interface WeeklyMetrics {
  meetingsActual: number;
  meetingsTarget: number | null;
  activitiesActual: number;
  activitiesTarget: number | null;
}

export function WeeklyGoalsDialog({ open, onOpenChange, currentUserId }: WeeklyGoalsDialogProps) {
  const [selectedUserId, setSelectedUserId] = useState(currentUserId);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [metrics, setMetrics] = useState<WeeklyMetrics>({
    meetingsActual: 0, meetingsTarget: null,
    activitiesActual: 0, activitiesTarget: null,
  });
  const [isLoading, setIsLoading] = useState(false);

  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const weekEnd = endOfWeek(now, { weekStartsOn: 1 });

  useEffect(() => {
    if (!open) return;
    setSelectedUserId(currentUserId);

    const fetchProfiles = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('is_active', true as any)
        .eq('is_approved', true as any)
        .order('full_name');
      setProfiles(data || []);
    };
    fetchProfiles();
  }, [open, currentUserId]);

  useEffect(() => {
    if (!open || !selectedUserId) return;

    const fetchWeekData = async () => {
      setIsLoading(true);

      const weekStartStr = format(weekStart, 'yyyy-MM-dd');
      const weekEndStr = format(weekEnd, 'yyyy-MM-dd');

      const [meetingsRes, settingsRes, logsRes] = await Promise.all([
        supabase
          .from('meetings')
          .select('id', { count: 'exact', head: true })
          .eq('performer_user_id', selectedUserId)
          .gte('scheduled_at', weekStartStr)
          .lte('scheduled_at', weekEndStr + 'T23:59:59'),
        supabase
          .from('daily_checkin_settings')
          .select('override_daily_meetings, override_daily_revenue')
          .eq('user_id', selectedUserId)
          .eq('checkin_enabled', true as any),
        supabase
          .from('daily_checkin_logs')
          .select('checkout_revenue_achieved')
          .eq('user_id', selectedUserId)
          .gte('log_date', weekStartStr)
          .lte('log_date', weekEndStr),
      ]);

      const dailyMeetings = (settingsRes.data || []).reduce(
        (sum, s) => sum + (s.override_daily_meetings || 0), 0
      );
      const dailyRevenue = (settingsRes.data || []).reduce(
        (sum, s) => sum + (s.override_daily_revenue || 0), 0
      );

      const activitiesActual = (logsRes.data || []).reduce(
        (sum, l) => sum + (l.checkout_revenue_achieved || 0), 0
      );

      setMetrics({
        meetingsActual: meetingsRes.count ?? 0,
        meetingsTarget: dailyMeetings > 0 ? dailyMeetings * 5 : null,
        activitiesActual,
        activitiesTarget: dailyRevenue > 0 ? dailyRevenue * 5 : null,
      });
      setIsLoading(false);
    };
    fetchWeekData();
  }, [open, selectedUserId]);

  const renderCard = (
    icon: React.ReactNode,
    label: string,
    actual: number,
    target: number | null
  ) => (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <p className="text-xs text-muted-foreground font-medium flex items-center gap-1">
        {icon} {label}
      </p>
      <span className="text-2xl font-bold text-foreground">
        {actual}/{target !== null && target > 0 ? target : '—'}
      </span>
      {target !== null && target > 0 && (
        <ProgressBar value={actual} max={target} variant="default" size="md" />
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            Visão Semanal
          </DialogTitle>
          <DialogDescription>
            {format(weekStart, "dd 'de' MMM", { locale: ptBR })} – {format(weekEnd, "dd 'de' MMM", { locale: ptBR })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5 text-muted-foreground text-xs">
              <Users className="h-3.5 w-3.5" />
              Funcionário
            </Label>
            <Select value={selectedUserId} onValueChange={setSelectedUserId}>
              <SelectTrigger>
                <SelectValue placeholder="Selecionar funcionário" />
              </SelectTrigger>
              <SelectContent>
                {profiles.map(p => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : (
            <div className="space-y-3">
              {renderCard(
                <Target className="h-3 w-3" />,
                'Reuniões Marcadas',
                metrics.meetingsActual,
                metrics.meetingsTarget
              )}
              {renderCard(
                <Activity className="h-3 w-3" />,
                'Atividades',
                metrics.activitiesActual,
                metrics.activitiesTarget
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
