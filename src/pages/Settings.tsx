import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { User, Save, Loader2, Calendar, CheckCircle, XCircle, Mail, Clock, Video } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';

interface CalendarStatus {
  is_connected: boolean;
  calendar_id: string | null;
  is_expired: boolean;
  last_updated: string | null;
  calendar_email: string | null;
}

type MeetingSlotKey = 'checkin' | 'checkout' | 'checkout_friday';
interface MeetingSlot {
  label: string;
  link: string;
  startHour: number;
  startMinute: number;
  days: number[]; // 0=Sun..6=Sat
}
type MeetingLinksConfig = Record<MeetingSlotKey, MeetingSlot>;

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    typeof error === 'object'
    && error !== null
    && 'message' in error
    && typeof error.message === 'string'
    && error.message
  ) {
    return error.message;
  }
  return fallback;
}

const DEFAULT_MEETING_LINKS: MeetingLinksConfig = {
  checkin: { label: 'Check-in', link: 'https://meet.google.com/cxg-csqf-oaa', startHour: 7, startMinute: 15, days: [1, 2, 3, 4, 5] },
  checkout: { label: 'Check-out', link: 'https://meet.google.com/ten-asaq-swx', startHour: 12, startMinute: 45, days: [1, 2, 3, 4] },
  checkout_friday: { label: 'Check-out (Sexta)', link: 'https://meet.google.com/pao-ugbm-hrb', startHour: 12, startMinute: 15, days: [5] },
};

const WEEKDAYS: { value: number; short: string; full: string }[] = [
  { value: 1, short: 'Seg', full: 'Segunda' },
  { value: 2, short: 'Ter', full: 'Terça' },
  { value: 3, short: 'Qua', full: 'Quarta' },
  { value: 4, short: 'Qui', full: 'Quinta' },
  { value: 5, short: 'Sex', full: 'Sexta' },
  { value: 6, short: 'Sáb', full: 'Sábado' },
  { value: 0, short: 'Dom', full: 'Domingo' },
];

const SLOT_ORDER: MeetingSlotKey[] = ['checkin', 'checkout', 'checkout_friday'];

const pad2 = (n: number) => String(n).padStart(2, '0');
const slotToTime = (s: MeetingSlot) => `${pad2(s.startHour)}:${pad2(s.startMinute)}`;
const parseTime = (v: string): { startHour: number; startMinute: number } | null => {
  const m = /^([0-2]?\d):([0-5]\d)$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const mn = Number(m[2]);
  if (h < 0 || h > 23) return null;
  return { startHour: h, startMinute: mn };
};

export default function Settings() {
  const { profile, user, isOwner, isManager, isDeveloper } = useAuth();
  const canEditMeetingLinks = isOwner || isManager || isDeveloper;
  const { toast } = useToast();
  const [meetingLinks, setMeetingLinks] = useState<MeetingLinksConfig>(DEFAULT_MEETING_LINKS);
  const [savedMeetingLinks, setSavedMeetingLinks] = useState<MeetingLinksConfig>(DEFAULT_MEETING_LINKS);
  const [meetingTimeInputs, setMeetingTimeInputs] = useState<Record<MeetingSlotKey, string>>({
    checkin: slotToTime(DEFAULT_MEETING_LINKS.checkin),
    checkout: slotToTime(DEFAULT_MEETING_LINKS.checkout),
    checkout_friday: slotToTime(DEFAULT_MEETING_LINKS.checkout_friday),
  });
  const [isLoadingMeetingLinks, setIsLoadingMeetingLinks] = useState(true);
  const [isSavingMeetingLinks, setIsSavingMeetingLinks] = useState(false);
  const [searchParams] = useSearchParams();
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [isSaving, setIsSaving] = useState(false);
  const [calendarStatus, setCalendarStatus] = useState<CalendarStatus | null>(null);
  const [isLoadingCalendar, setIsLoadingCalendar] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [calendarEmail, setCalendarEmail] = useState('');
  const [isSavingCalendarEmail, setIsSavingCalendarEmail] = useState(false);

  // Check URL params for OAuth callback results
  useEffect(() => {
    const success = searchParams.get('success');
    const error = searchParams.get('error');

    if (success === 'calendar_connected') {
      toast({
        title: 'Calendar Connected',
        description: 'Your Google Calendar has been connected successfully.',
      });
      fetchCalendarStatus();
    } else if (error) {
      toast({
        title: 'Connection Failed',
        description: `Failed to connect calendar: ${error}`,
        variant: 'destructive',
      });
    }
  }, [searchParams, toast]);

  // Fetch calendar connection status
  const fetchCalendarStatus = async () => {
    if (!user) return;
    
    setIsLoadingCalendar(true);
    try {
      const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: { action: 'get_status', user_id: user.id }
      });

      if (error) throw error;
      setCalendarStatus(data);
      setCalendarEmail(data?.calendar_email || '');
    } catch (err) {
      console.error('Error fetching calendar status:', err);
    } finally {
      setIsLoadingCalendar(false);
    }
  };

  useEffect(() => {
    fetchCalendarStatus();
  }, [user]);

  // Load meeting_links config
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setIsLoadingMeetingLinks(true);
      try {
        const { data, error } = await supabase
          .from('app_settings')
          .select('value')
          .eq('key', 'meeting_links')
          .maybeSingle();
        if (error) throw error;
        const value = data?.value as Partial<MeetingLinksConfig> | null;
        const merged: MeetingLinksConfig = {
          checkin: { ...DEFAULT_MEETING_LINKS.checkin, ...(value?.checkin || {}) },
          checkout: { ...DEFAULT_MEETING_LINKS.checkout, ...(value?.checkout || {}) },
          checkout_friday: { ...DEFAULT_MEETING_LINKS.checkout_friday, ...(value?.checkout_friday || {}) },
        };
        // Ensure days arrays exist (legacy rows without `days`)
        for (const k of SLOT_ORDER) {
          if (!Array.isArray(merged[k].days)) merged[k].days = DEFAULT_MEETING_LINKS[k].days;
        }
        if (!cancelled) {
          setMeetingLinks(merged);
          setSavedMeetingLinks(merged);
          setMeetingTimeInputs({
            checkin: slotToTime(merged.checkin),
            checkout: slotToTime(merged.checkout),
            checkout_friday: slotToTime(merged.checkout_friday),
          });
        }
      } catch (err) {
        console.error('Error loading meeting_links:', err);
      } finally {
        if (!cancelled) setIsLoadingMeetingLinks(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const handleSaveMeetingLinks = async () => {
    const next: MeetingLinksConfig = { ...meetingLinks };
    for (const key of SLOT_ORDER) {
      const parsed = parseTime(meetingTimeInputs[key]);
      if (!parsed) {
        toast({
          title: 'Horário inválido',
          description: `Use o formato HH:MM (24h) para "${meetingLinks[key].label}".`,
          variant: 'destructive',
        });
        return;
      }
      next[key] = { ...meetingLinks[key], ...parsed };
      const days = (meetingLinks[key].days || []).filter(
        (d) => Number.isInteger(d) && d >= 0 && d <= 6,
      );
      next[key].days = Array.from(new Set(days)).sort((a, b) => a - b);
    }

    setIsSavingMeetingLinks(true);
    try {
      const { error } = await supabase
        .from('app_settings')
        .upsert({ key: 'meeting_links', value: next, updated_at: new Date().toISOString() }, { onConflict: 'key' });
      if (error) throw error;
      setMeetingLinks(next);
      setSavedMeetingLinks(next);
      toast({
        title: 'Horários atualizados',
        description: 'Os horários dos links de reunião foram salvos.',
      });
    } catch (err: unknown) {
      console.error('Error saving meeting_links:', err);
      toast({
        title: 'Erro',
        description: getErrorMessage(err, 'Falha ao salvar horários'),
        variant: 'destructive',
      });
    } finally {
      setIsSavingMeetingLinks(false);
    }
  };

  const handleResetMeetingLinks = () => {
    setMeetingLinks(savedMeetingLinks);
    setMeetingTimeInputs({
      checkin: slotToTime(savedMeetingLinks.checkin),
      checkout: slotToTime(savedMeetingLinks.checkout),
      checkout_friday: slotToTime(savedMeetingLinks.checkout_friday),
    });
  };

  const toggleMeetingDay = (key: MeetingSlotKey, day: number) => {
    setMeetingLinks((prev) => {
      const current = prev[key].days || [];
      const next = current.includes(day)
        ? current.filter((d) => d !== day)
        : [...current, day].sort((a, b) => a - b);
      return { ...prev, [key]: { ...prev[key], days: next } };
    });
  };

  const handleSave = async () => {
    if (!user) return;

    setIsSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: fullName.trim() || null })
        .eq('id', user.id);

      if (error) throw error;

      toast({
        title: 'Settings Saved',
        description: 'Your profile has been updated.',
      });
    } catch (error: unknown) {
      toast({
        title: 'Error',
        description: getErrorMessage(error, 'Failed to save settings'),
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConnectCalendar = async () => {
    if (!user) return;

    setIsConnecting(true);
    try {
      const redirectUrl = `${window.location.origin}/settings`;
      
      const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: { 
          action: 'initiate_auth', 
          user_id: user.id,
          redirect_url: redirectUrl
        }
      });

      if (error) throw error;

      // Redirect to Google OAuth
      window.location.href = data.auth_url;
    } catch (err: unknown) {
      console.error('Error initiating OAuth:', err);
      toast({
        title: 'Connection Failed',
        description: getErrorMessage(err, 'Failed to start Google authorization'),
        variant: 'destructive',
      });
      setIsConnecting(false);
    }
  };

  const handleDisconnectCalendar = async () => {
    if (!user) return;

    setIsDisconnecting(true);
    try {
      const { error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: { action: 'disconnect', user_id: user.id }
      });

      if (error) throw error;

      setCalendarStatus({ is_connected: false, calendar_id: null, is_expired: false, last_updated: null, calendar_email: null });
      setCalendarEmail('');
      toast({
        title: 'Calendar Disconnected',
        description: 'Your Google Calendar has been disconnected.',
      });
    } catch (err: unknown) {
      console.error('Error disconnecting calendar:', err);
      toast({
        title: 'Error',
        description: getErrorMessage(err, 'Failed to disconnect calendar'),
        variant: 'destructive',
      });
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleSaveCalendarEmail = async () => {
    if (!user) return;

    setIsSavingCalendarEmail(true);
    try {
      const { error } = await supabase
        .from('google_calendar_tokens')
        .update({ calendar_email: calendarEmail.trim() || null })
        .eq('user_id', user.id);

      if (error) throw error;

      toast({
        title: 'Email de Calendário Salvo',
        description: calendarEmail.trim() 
          ? `Os convites de reunião serão enviados para ${calendarEmail.trim()}`
          : 'Os convites serão enviados para seu email de login',
      });
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao salvar email de calendário'),
        variant: 'destructive',
      });
    } finally {
      setIsSavingCalendarEmail(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 animate-in max-w-2xl">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Settings</h1>
          <p className="text-muted-foreground mt-1">
            Manage your account preferences
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              Profile
            </CardTitle>
            <CardDescription>
              Update your personal information
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                <AvatarFallback className="text-xl">
                  {fullName?.charAt(0) || profile?.email?.charAt(0) || '?'}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="font-medium">{fullName || 'No name set'}</p>
                <p className="text-sm text-muted-foreground">{profile?.email}</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="fullName">Full Name</Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your name"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  value={profile?.email || ''}
                  disabled
                  className="bg-muted"
                />
                <p className="text-xs text-muted-foreground">
                  Email cannot be changed
                </p>
              </div>
            </div>

            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Save Changes
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Google Calendar Integration Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Google Calendar Integration
            </CardTitle>
            <CardDescription>
              Connect your Google Calendar to enable real-time availability checks and automatic event creation when meetings are booked with you.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoadingCalendar ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Checking connection status...
              </div>
            ) : calendarStatus?.is_connected ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <CheckCircle className="h-5 w-5 text-green-500" />
                  <div>
                    <p className="font-medium">Calendar Connected</p>
                    <p className="text-sm text-muted-foreground">
                      {calendarStatus.calendar_id}
                    </p>
                  </div>
                  <Badge variant="secondary" className="ml-auto bg-green-500/10 text-green-600">
                    Active
                  </Badge>
                </div>

                {calendarStatus.is_expired && (
                  <div className="flex items-center gap-2 text-amber-600 text-sm">
                    <XCircle className="h-4 w-4" />
                    Token expired - please reconnect
                  </div>
                )}

                {calendarStatus.last_updated && (
                  <p className="text-xs text-muted-foreground">
                    Last synced: {new Date(calendarStatus.last_updated).toLocaleString()}
                  </p>
                )}

                {/* Alternative Calendar Email Section */}
                <div className="border-t pt-4 mt-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <Label htmlFor="calendarEmail" className="font-medium">
                      Email para Convites de Calendário
                    </Label>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Configure um email alternativo para receber convites de reunião. 
                    Deixe em branco para usar seu email de login.
                  </p>
                  <div className="flex gap-2">
                    <Input
                      id="calendarEmail"
                      type="email"
                      value={calendarEmail}
                      onChange={(e) => setCalendarEmail(e.target.value)}
                      placeholder={profile?.email || 'email@exemplo.com'}
                      className="flex-1"
                    />
                    <Button 
                      onClick={handleSaveCalendarEmail}
                      disabled={isSavingCalendarEmail}
                      size="sm"
                    >
                      {isSavingCalendarEmail ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                  {calendarEmail && calendarEmail !== profile?.email && (
                    <p className="text-xs text-muted-foreground">
                      ✓ Convites serão enviados para: <span className="font-medium">{calendarEmail}</span>
                    </p>
                  )}
                </div>

                <Button 
                  variant="outline" 
                  onClick={handleDisconnectCalendar}
                  disabled={isDisconnecting}
                  className="text-destructive hover:text-destructive"
                >
                  {isDisconnecting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Disconnecting...
                    </>
                  ) : (
                    'Disconnect Calendar'
                  )}
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <XCircle className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="font-medium">Not Connected</p>
                    <p className="text-sm text-muted-foreground">
                      Connect your calendar to show real availability
                    </p>
                  </div>
                </div>

                <Button 
                  onClick={handleConnectCalendar}
                  disabled={isConnecting}
                >
                  {isConnecting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Connecting...
                    </>
                  ) : (
                    <>
                      <Calendar className="mr-2 h-4 w-4" />
                      Connect Google Calendar
                    </>
                  )}
                </Button>

                <p className="text-xs text-muted-foreground">
                  We'll request read access to check your availability and write access to create meeting events.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Meeting Links Schedule Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" />
              Horários dos Links de Reunião
            </CardTitle>
            <CardDescription>
              Ajuste o horário e os dias da semana em que cada link (Check-in, Check-out e
              Check-out de sexta) fica ativo no botão da barra superior. A janela de exibição
              (15 min antes/depois) é mantida automaticamente.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoadingMeetingLinks ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando horários...
              </div>
            ) : (
              <>
                <div className="space-y-5">
                  {SLOT_ORDER.map((key) => {
                    const days = meetingLinks[key].days || [];
                    return (
                      <div key={key} className="space-y-2 rounded-md border p-3">
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 sm:items-end">
                          <div className="space-y-1">
                            <Label htmlFor={`meeting-time-${key}`} className="flex items-center gap-2">
                              <Video className="h-4 w-4 text-muted-foreground" />
                              {meetingLinks[key].label}
                            </Label>
                            <p className="text-xs text-muted-foreground truncate">
                              {meetingLinks[key].link}
                            </p>
                          </div>
                          <Input
                            id={`meeting-time-${key}`}
                            type="time"
                            value={meetingTimeInputs[key]}
                            onChange={(e) =>
                              setMeetingTimeInputs((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            disabled={!canEditMeetingLinks}
                            className="sm:w-32"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Dias da semana</Label>
                          <div className="flex flex-wrap gap-1">
                            {WEEKDAYS.map((d) => {
                              const active = days.includes(d.value);
                              return (
                                <Button
                                  key={d.value}
                                  type="button"
                                  size="sm"
                                  variant={active ? 'default' : 'outline'}
                                  disabled={!canEditMeetingLinks}
                                  onClick={() => toggleMeetingDay(key, d.value)}
                                  className="h-7 px-2 text-xs"
                                  aria-label={d.full}
                                  aria-pressed={active}
                                >
                                  {d.short}
                                </Button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!canEditMeetingLinks ? (
                  <p className="text-xs text-muted-foreground">
                    Apenas owners, managers e developers podem alterar estes horários.
                  </p>
                ) : (
                  <div className="flex gap-2">
                    <Button onClick={handleSaveMeetingLinks} disabled={isSavingMeetingLinks}>
                      {isSavingMeetingLinks ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Salvando...
                        </>
                      ) : (
                        <>
                          <Save className="mr-2 h-4 w-4" />
                          Salvar Horários
                        </>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleResetMeetingLinks}
                      disabled={isSavingMeetingLinks}
                    >
                      Descartar
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
