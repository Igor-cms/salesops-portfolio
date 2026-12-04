import { useState, useEffect, useMemo, lazy, Suspense, useCallback, useRef } from "react";
import { useUrlTab } from "@/hooks/useUrlState";
import { format, addDays, addWeeks, startOfWeek, endOfWeek } from "date-fns";
import { toZonedTime, fromZonedTime } from "date-fns-tz";
import { ptBR } from "date-fns/locale";
import { Calendar as CalendarIcon, Clock, User, Building, Mail, AlertTriangle, Check, Loader2, CircleCheck, CircleAlert, Briefcase, Ban, Globe } from "lucide-react";
import { TimezoneSelect } from "@/components/calendar/TimezoneSelect";
import { useAuth } from "@/contexts/AuthContext";
import { useClient, ALL_CLIENTS_ID } from "@/contexts/ClientContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import AppLayout from "@/components/layout/AppLayout";
import { WeekScheduleView, PendingMeeting, CalendarEvent } from "@/components/calendar/WeekScheduleView";
import { WeekScheduleSkeleton } from "@/components/calendar/WeekScheduleSkeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EventEditDialog } from "@/components/calendar/EventEditDialog";
import { DealLinkDialog } from "@/components/calendar/DealLinkDialog";
import { GuestInfoForm, GuestInfo } from "@/components/calendar/GuestInfoForm";
import { useCalendarData } from "@/hooks/useCalendarData";
import { useBookableUsers } from "@/hooks/useBookableUsers";
import { useClientCalendars } from "@/hooks/useClientCalendars";
import { useSchedulingClient } from "@/hooks/useSchedulingClient";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// Lazy load TimezoneComparer since it's rarely used
const TimezoneComparer = lazy(() => import("@/components/calendar/TimezoneComparer").then(m => ({ default: m.TimezoneComparer })));

interface SalesRep {
  id: string;
  full_name: string;
  email: string;
  is_calendar_connected?: boolean;
  roles?: string[];
}

interface PriorMeeting {
  id: string;
  guest_name: string;
  guest_email: string;
  guest_company: string;
  scheduled_at: string;
  status: string;
}

// CalendarEvent is imported from WeekScheduleView

interface CompanyConflict {
  hasConflict: boolean;
  existingClient?: string;
  existingClientId?: string;
  companyName?: string;
  companyEmail?: string;
  matchType?: 'email' | 'company';
  firstMeetingDate?: string;
  salesRepName?: string;
}

import { TIMEZONES, TIMEZONE_REGIONS } from "@/lib/timezones";
import { notifyOrgEmailStatus } from "@/lib/orgEmailToast";

interface Client {
  id: string;
  name: string;
  google_calendar_email?: string | null;
  isConnected: boolean;
  isExpired: boolean;
  needsReconnect: boolean;
}

export const CalendarView = ({ isModal = false }: { isModal?: boolean }) => {
  const { user } = useAuth();
  const { selectedClient } = useClient();
  
  // Use cached hooks for bookable users and clients (instant load on return visits)
  const { bookableUsers, isLoading: isLoadingReps } = useBookableUsers();
  const { clients: allClients, refetch: refetchClients } = useClientCalendars();
  const { schedulingClientId, isLoading: isLoadingScheduling } = useSchedulingClient();
  
  // Filter clients: only show the scheduling-assigned client
  const clients = useMemo(() => {
    if (!schedulingClientId) return [];
    return allClients.filter(c => c.id === schedulingClientId);
  }, [allClients, schedulingClientId]);
  
  // Confirmation dialog state
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  
  const [selectedPerformerId, setSelectedPerformerId] = useState<string>("");
  const [selectedMeetingClient, setSelectedMeetingClient] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<Date>(addDays(new Date(), 1));
  const [hasUserSelectedDay, setHasUserSelectedDay] = useState<boolean>(false);
  const [selectedTime, setSelectedTime] = useState<string>("");
  const [timezone, setTimezone] = useState<string>("America/Sao_Paulo");
  const [slotGranularity, setSlotGranularity] = useState<15 | 30>(30);
  const [timeInputValue, setTimeInputValue] = useState<string>("");
  const [timeInputError, setTimeInputError] = useState<string>("");
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [priorMeetings, setPriorMeetings] = useState<PriorMeeting[]>([]);
  
  // Guest info is now managed by GuestInfoForm component with local state
  // These values are updated via debounced callback
  const [guestInfo, setGuestInfo] = useState<GuestInfo>({ name: '', email: '', company: '' });
  
  const [isCheckingPrior, setIsCheckingPrior] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const bookingLock = useRef(false);
  const [showPriorWarning, setShowPriorWarning] = useState(false);
  const [acknowledgedWarning, setAcknowledgedWarning] = useState(false);
  
  // Company conflict state
  const [companyConflict, setCompanyConflict] = useState<CompanyConflict | null>(null);
  const [isCheckingConflict, setIsCheckingConflict] = useState(false);
  const [conflictOverridden, setConflictOverridden] = useState(false);
  
  // Pending meetings state (for showing "sending invite" before calendar reloads)
  const [pendingMeetings, setPendingMeetings] = useState<PendingMeeting[]>([]);
  
  // Busy slot override state
  const [busySlotSelected, setBusySlotSelected] = useState(false);
  const [busySlotOverridden, setBusySlotOverridden] = useState(false);
  
  // Event editing state
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [isEventEditOpen, setIsEventEditOpen] = useState(false);
  
  // Deal link dialog state
  const [showDealLinkDialog, setShowDealLinkDialog] = useState(false);
  const [pendingMeetingForDeal, setPendingMeetingForDeal] = useState<{ meetingId: string; clientId: string } | null>(null);
  
  // Detect user's browser timezone
  const userTimezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

  // Tab state for schedule vs compare
  const [activeTab, setActiveTab] = useUrlTab("schedule", "calTab");

  const selectedPerformerData = bookableUsers.find(r => r.id === selectedPerformerId);

  // Use React Query for calendar data with caching and prefetch
  const {
    events: calendarEvents,
    isConnected: isRealAvailability,
    warning: availabilityWarning,
    isLoading: isLoadingEvents,
    isFetching,
    prefetchAdjacentWeeks,
    invalidateCurrentWeek
  } = useCalendarData({
    selectedPerformerId,
    selectedDate,
    timezone
  });

  // Sort bookable users: 1. Managers first, 2. Calendar connected, 3. Alphabetical
  const sortedBookableUsers = useMemo(() => {
    return [...bookableUsers].sort((a, b) => {
      // 1. Managers first
      const aIsManager = a.roles?.includes('manager') ? 1 : 0;
      const bIsManager = b.roles?.includes('manager') ? 1 : 0;
      if (bIsManager !== aIsManager) return bIsManager - aIsManager;
      
      // 2. Calendar connected second
      const aConnected = a.is_calendar_connected ? 1 : 0;
      const bConnected = b.is_calendar_connected ? 1 : 0;
      if (bConnected !== aConnected) return bConnected - aConnected;
      
      // 3. Alphabetical order by name
      return (a.full_name || '').localeCompare(b.full_name || '', 'pt-BR');
    });
  }, [bookableUsers]);



  // Memoized callback for GuestInfoForm to prevent re-renders
  const handleGuestInfoChange = useCallback((info: GuestInfo) => {
    setGuestInfo(info);
  }, []);

  // Memoized callbacks for WeekScheduleView to prevent re-renders
  const handleBusySlotSelected = useCallback((isBusy: boolean) => {
    setBusySlotSelected(isBusy);
    setBusySlotOverridden(false);
  }, []);

  const handleEventClick = useCallback((event: CalendarEvent) => {
    setSelectedEvent(event);
    setIsEventEditOpen(true);
  }, []);

  const handleWeekChange = useCallback((direction: 'prev' | 'next') => {
    setSelectedDate(prev => addWeeks(prev, direction === 'next' ? 1 : -1));
    setSelectedTime("");
    setBusySlotSelected(false);
    setBusySlotOverridden(false);
  }, []);

  // Keep the editable input in sync when the user clicks the grid
  useEffect(() => {
    setTimeInputValue(selectedTime);
    if (selectedTime) setTimeInputError("");
  }, [selectedTime]);

  const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

  // Recompute busy status when the manually-selected time changes
  useEffect(() => {
    if (!selectedTime || !HHMM_REGEX.test(selectedTime)) return;
    const [h, m] = selectedTime.split(':').map(Number);
    const slotStart = new Date(selectedDate);
    slotStart.setHours(h, m, 0, 0);
    const slotEnd = new Date(slotStart.getTime() + 30 * 60 * 1000);
    const isBusy = calendarEvents.some((event: any) => {
      if (event.allDay) return false;
      try {
        const es = toZonedTime(new Date(event.start), timezone);
        const ee = toZonedTime(new Date(event.end), timezone);
        return slotStart < ee && slotEnd > es;
      } catch {
        return false;
      }
    });
    setBusySlotSelected(isBusy);
    if (!isBusy) setBusySlotOverridden(false);
  }, [selectedTime, selectedDate, calendarEvents, timezone]);

  const handleTimeInputChange = (raw: string) => {
    // Auto-insert colon after two digits, keep only digits/colon
    let v = raw.replace(/[^\d:]/g, '');
    if (v.length === 2 && !v.includes(':') && raw.length > timeInputValue.length) {
      v = v + ':';
    }
    if (v.length > 5) v = v.slice(0, 5);
    setTimeInputValue(v);
    if (HHMM_REGEX.test(v)) {
      setTimeInputError("");
      setSelectedTime(v);
    } else if (v.length === 5) {
      setTimeInputError("Formato inválido (HH:MM)");
    } else {
      setTimeInputError("");
    }
  };

  // Track if meeting client has been initialized (to avoid overriding user selection)
  const hasInitializedMeetingClient = useRef(false);

  // Auto-select meeting client based on scheduling assignment
  useEffect(() => {
    if (hasInitializedMeetingClient.current || clients.length === 0) {
      return;
    }
    
    // With scheduling restriction, just select the first (and only) available client
    setSelectedMeetingClient(clients[0].id);
    hasInitializedMeetingClient.current = true;
  }, [clients]);

  // Prefetch adjacent weeks after data loads
  useEffect(() => {
    if (selectedPerformerId && !isLoadingEvents) {
      prefetchAdjacentWeeks();
    }
  }, [selectedPerformerId, selectedDate, isLoadingEvents]);

  // Check for prior meetings when guest info changes
  useEffect(() => {
    const timer = setTimeout(() => {
      if (selectedPerformerId && (guestInfo.email || guestInfo.company)) {
        checkPriorMeetings();
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [selectedPerformerId, guestInfo.email, guestInfo.company]);

  // Track previous conflict to know when to reset override
  const [previousConflictKey, setPreviousConflictKey] = useState<string>("");

  // Check for company conflict when rep, company, email, or client changes
  useEffect(() => {
    const timer = setTimeout(() => {
      if (selectedPerformerId && (guestInfo.company || guestInfo.email) && selectedMeetingClient) {
        checkCompanyConflict();
        // Don't reset override here - we'll do it when conflict data changes
      } else {
        setCompanyConflict(null);
        setConflictOverridden(false);
        setPreviousConflictKey("");
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [selectedPerformerId, guestInfo.company, guestInfo.email, selectedMeetingClient]);

  // Reset override only when conflict changes to a DIFFERENT conflict
  useEffect(() => {
    if (companyConflict?.hasConflict) {
      const newConflictKey = `${companyConflict.existingClientId}-${companyConflict.companyName}-${companyConflict.companyEmail}`;
      if (previousConflictKey && previousConflictKey !== newConflictKey) {
        // Different conflict detected, reset override
        setConflictOverridden(false);
      }
      setPreviousConflictKey(newConflictKey);
    }
  }, [companyConflict]);

  // fetchClients and fetchSalesReps are now handled by useSalesReps and useClientCalendars hooks

  const checkPriorMeetings = async () => {
    if (!selectedPerformerId || (!guestInfo.email && !guestInfo.company)) {
      setPriorMeetings([]);
      setShowPriorWarning(false);
      return;
    }

    try {
      setIsCheckingPrior(true);
      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: {
          action: 'check_prior_meetings',
          performerUserId: selectedPerformerId,
          guestEmail: guestInfo.email || '',
          guestCompany: guestInfo.company || ''
        }
      });

      if (error) throw error;
      
      const meetings = data.priorMeetings || [];
      setPriorMeetings(meetings);
      setShowPriorWarning(meetings.length > 0);
      setAcknowledgedWarning(false);
    } catch (error) {
      console.error('Error checking prior meetings:', error);
    } finally {
      setIsCheckingPrior(false);
    }
  };

  const checkCompanyConflict = async () => {
    if (!selectedPerformerId || (!guestInfo.company && !guestInfo.email) || !selectedMeetingClient) {
      setCompanyConflict(null);
      return;
    }

    try {
      setIsCheckingConflict(true);
      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: {
          action: 'check_company_conflict',
          performerUserId: selectedPerformerId,
          companyName: guestInfo.company || '',
          companyEmail: guestInfo.email || '',
          clientId: selectedMeetingClient
        }
      });

      if (error) throw error;
      setCompanyConflict(data);
    } catch (error) {
      console.error('Error checking company conflict:', error);
      setCompanyConflict(null);
    } finally {
      setIsCheckingConflict(false);
    }
  };

// Email validation helper
  const isValidEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email.trim());
  };

  const handleRequestBooking = () => {
    if (!selectedPerformerId || !selectedDate || !selectedTime || !guestInfo.name || !guestInfo.email || !guestInfo.company) {
      toast.error("Por favor, preencha todos os campos obrigatórios");
      return;
    }
    if (!isValidEmail(guestInfo.email)) {
      toast.error("Por favor, insira um email válido (ex: nome@empresa.com)");
      return;
    }
    if (companyConflict?.hasConflict && !conflictOverridden) {
      toast.error("Por favor, confirme o override do conflito de representação");
      return;
    }
    if (busySlotSelected && !busySlotOverridden) {
      toast.error("Por favor, confirme que deseja agendar em um horário já ocupado");
      return;
    }
    if (showPriorWarning && !acknowledgedWarning && !companyConflict?.hasConflict) {
      toast.error("Por favor, confirme que você está ciente das reuniões anteriores");
      return;
    }
    setShowConfirmDialog(true);
  };

  const handleBookMeeting = async () => {
    // Trava SÍNCRONA. isBooking é estado: entre dois cliques rápidos o React
    // ainda não re-renderizou, então checar isBooking aqui não pegaria nada.
    // Foi assim que uma reunião virou duas, com 143ms entre elas.
    if (bookingLock.current) return;
    bookingLock.current = true;

    setShowConfirmDialog(false);
    // All validations already done in handleRequestBooking

    // Create pending meeting entry to show while invite is being sent
    const pendingMeeting: PendingMeeting = {
      date: selectedDate,
      time: selectedTime,
      guestName: guestInfo.name,
      guestCompany: guestInfo.company
    };

    try {
      setIsBooking(true);
      
      // Add to pending meetings immediately for visual feedback
      setPendingMeetings(prev => [...prev, pendingMeeting]);
      
      // Use fromZonedTime to correctly interpret the time in the selected timezone
      const dateTimeString = `${format(selectedDate, 'yyyy-MM-dd')}T${selectedTime}:00`;
      const scheduledAt = fromZonedTime(dateTimeString, timezone).toISOString();

      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: {
          action: 'create_meeting',
          clientId: selectedMeetingClient || selectedClient?.id || null,
          performerUserId: selectedPerformerId,
          scheduledByUserId: user?.id,
          guestName: guestInfo.name,
          guestEmail: guestInfo.email,
          guestCompany: guestInfo.company,
          scheduledAt,
          durationMinutes: 30,
          timezone,
          addMeetLink: true
        }
      });

      if (error) throw error;

      // O backend barrou uma segunda requisição idêntica (clique duplo que
      // passou pela trava local). Nada foi criado em dobro: nem convite, nem
      // atividade. Só avisa e sai — seguir daqui abriria o diálogo de deal e
      // limparia o formulário como se fosse um agendamento novo.
      if (data?.duplicate) {
        toast.info("Essa reunião já tinha sido agendada", {
          description: "O clique duplo foi ignorado — nenhum convite extra foi enviado."
        });
        setPendingMeetings(prev => prev.filter(m =>
          !(m.date.getTime() === pendingMeeting.date.getTime() && m.time === pendingMeeting.time)
        ));
        invalidateCurrentWeek();
        return;
      }

      // Get selected client's calendar status
      const selectedClientData = clients.find(c => c.id === selectedMeetingClient);
      const clientHasCalendar = !!selectedClientData?.google_calendar_email;

      if (data.calendar_event_created) {
        toast.success("Reunião agendada e convites enviados pelo Google Calendar!");
      } else if (data.calendar_error) {
        // Client has calendar but event creation failed - critical error
        toast.warning("Reunião criada, mas FALHA ao enviar convite pelo calendário!");
        toast.error(`Erro: ${data.calendar_error}`);
        console.error('Calendar event creation failed:', data.calendar_error);
      } else if (clientHasCalendar) {
        // Client has calendar configured but event wasn't created - something went wrong
        toast.warning("Reunião criada, mas o convite de calendário não foi enviado. Verifique a conexão do calendário do cliente.");
      } else {
        // Client doesn't have calendar connected
        toast.success("Reunião agendada com sucesso!");
        toast.info("Conecte o calendário do cliente para enviar convites automáticos pelo Google Calendar.");
      }

      // Pipedrive feedback - only show if client has Pipedrive configured
      const clientPipedriveData = await supabase
        .from('clients')
        .select('pipedrive_api_key')
        .eq('id', selectedMeetingClient)
        .single();
      
      const clientHasPipedrive = !!clientPipedriveData.data?.pipedrive_api_key;

      if (data.pipedrive_activity_created) {
        if (data.pipedrive_deal_found) {
          toast.success("Atividade criada no Pipedrive", {
            description: "Vinculada ao deal aberto"
          });
          notifyOrgEmailStatus(data.org_email_status);
        } else {
          // Activity created but no deal found - open dialog automatically
          toast.info("Atividade criada no Pipedrive sem deal vinculado");
          setPendingMeetingForDeal({
            meetingId: data.meeting?.id,
            clientId: selectedMeetingClient
          });
          setShowDealLinkDialog(true);
        }
      } else if (clientHasPipedrive) {
        // Client has Pipedrive configured but activity wasn't created
        if (data.pipedrive_error) {
          toast.warning("Falha ao criar atividade no Pipedrive", {
            description: data.pipedrive_error
          });
        } else if (!data.pipedrive_org_found) {
          toast.info("Atividade do Pipedrive não criada", {
            description: "Organização não encontrada pelo email do convidado"
          });
        }
      }
      
      // Clear form fields by resetting guestInfo state
      setGuestInfo({ name: '', email: '', company: '' });
      setSelectedTime("");
      setPriorMeetings([]);
      setShowPriorWarning(false);
      setAcknowledgedWarning(false);
      setCompanyConflict(null);
      setConflictOverridden(false);
      setBusySlotSelected(false);
      setBusySlotOverridden(false);
      
      // Invalidate cache to reload calendar data and show the new event
      invalidateCurrentWeek();
      
      // Remove from pending meetings after reload (event should now be visible or we assume it's sent)
      setPendingMeetings(prev => prev.filter(m => 
        !(m.date.getTime() === pendingMeeting.date.getTime() && m.time === pendingMeeting.time)
      ));
      
    } catch (error) {
      console.error('Error booking meeting:', error);
      toast.error("Erro ao agendar reunião");
      // Remove from pending on error
      setPendingMeetings(prev => prev.filter(m => 
        !(m.date.getTime() === pendingMeeting.date.getTime() && m.time === pendingMeeting.time)
      ));
    } finally {
      setIsBooking(false);
      bookingLock.current = false;
    }
  };

  return (
      <Tabs value={activeTab} onValueChange={setActiveTab} className={cn("flex flex-col bg-background", isModal ? "max-h-[85vh] sm:h-[80vh]" : "h-[calc(100vh-4rem)]")}>
        <div className="px-4 pt-4 pb-2 flex-shrink-0">
          <TabsList>
            <TabsTrigger value="schedule" className="gap-2">
              <CalendarIcon className="h-4 w-4" />
              Agendar
            </TabsTrigger>
            <TabsTrigger value="compare" className="gap-2">
              <Globe className="h-4 w-4" />
              Comparar Fusos
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="schedule" className="flex-1 mt-0 overflow-hidden">
          <div className="h-full flex p-4 pt-0 gap-4">
        {/* Left Sidebar - All Controls */}
        <div className="w-72 flex-shrink-0 flex flex-col gap-3">
          <ScrollArea className="flex-1">
            <div className="space-y-3 pr-2">
              {/* Vendedor Selection */}
              <Card className="shadow-sm">
                <CardHeader className="pb-2 pt-3 px-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <User className="h-4 w-4" />
                    Vendedor
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <Select value={selectedPerformerId} onValueChange={setSelectedPerformerId} disabled={isLoadingReps}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder={isLoadingReps ? "Carregando..." : "Selecione..."} />
                    </SelectTrigger>
                    <SelectContent>
                      {sortedBookableUsers.map(rep => (
                        <SelectItem key={rep.id} value={rep.id}>
                          <div className="flex items-center gap-2">
                            {rep.is_calendar_connected ? (
                              <CircleCheck className="h-3 w-3 text-green-500" />
                            ) : (
                              <CircleAlert className="h-3 w-3 text-amber-500" />
                            )}
                            <span className="text-sm">{rep.full_name}</span>
                            {rep.roles?.includes('manager') && (
                              <Badge variant="secondary" className="bg-amber-500/10 text-amber-600 text-[10px] px-1 py-0">
                                Mgr
                              </Badge>
                            )}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {selectedPerformerData && (
                    <div className="mt-2">
                      {selectedPerformerData.is_calendar_connected ? (
                        <Badge variant="secondary" className="bg-green-500/10 text-green-600 text-[10px]">
                          <CircleCheck className="h-3 w-3 mr-1" />
                          Calendário conectado
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="bg-amber-500/10 text-amber-600 text-[10px]">
                          <CircleAlert className="h-3 w-3 mr-1" />
                          Calendário não conectado
                        </Badge>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Timezone */}
              <Card className="shadow-sm">
                <CardHeader className="pb-2 pt-3 px-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Clock className="h-4 w-4" />
                    Fuso Horário
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <TimezoneSelect value={timezone} onValueChange={setTimezone} />
                  
                  {/* Dual timezone display */}
                  {timezone !== "America/Sao_Paulo" && (
                    <div className="mt-2 p-2 bg-muted/50 rounded text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">BRT:</span>
                        <span className="font-mono">
                          {format(toZonedTime(new Date(), "America/Sao_Paulo"), 'HH:mm')}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">
                          {TIMEZONES.find(tz => tz.value === timezone)?.abbr || timezone.split('/').pop()}:
                        </span>
                        <span className="font-mono">
                          {format(toZonedTime(new Date(), timezone), 'HH:mm')}
                        </span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Client Selection */}
              <Card className="shadow-sm">
                <CardHeader className="pb-2 pt-3 px-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Briefcase className="h-4 w-4" />
                    Cliente
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-3 pb-3">
                  <Select value={selectedMeetingClient} onValueChange={setSelectedMeetingClient}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                    {clients.map(client => {
                        // New logic: only show red if needs manual reconnection
                        const hasCalendar = client.isConnected;
                        const needsManualAction = client.needsReconnect;
                        const canAutoRefresh = client.isConnected && client.isExpired && !client.needsReconnect;
                        
                        return (
                          <SelectItem key={client.id} value={client.id}>
                            <div className="flex items-center gap-2">
                              {hasCalendar ? (
                                needsManualAction ? (
                                  <CircleAlert className="h-3 w-3 text-destructive" />
                                ) : (
                                  <CircleCheck className="h-3 w-3 text-green-500" />
                                )
                              ) : (
                                <CircleAlert className="h-3 w-3 text-muted-foreground" />
                              )}
                              <span>{client.name}</span>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  
                  {/* Client calendar status indicator */}
                  {selectedMeetingClient && (() => {
                    const client = clients.find(c => c.id === selectedMeetingClient);
                    if (!client) return null;
                    
                    const hasCalendar = client.isConnected;
                    const needsReconnect = client.needsReconnect;
                    const canAutoRefresh = client.isConnected && client.isExpired && !client.needsReconnect;
                    
                    if (!hasCalendar) {
                      return (
                        <div className="mt-2">
                          <Badge variant="secondary" className="bg-muted text-muted-foreground text-[10px]">
                            <CircleAlert className="h-3 w-3 mr-1" />
                            Calendário não conectado
                          </Badge>
                          <p className="text-[10px] text-muted-foreground mt-1">
                            Conecte nas configurações do cliente
                          </p>
                        </div>
                      );
                    }
                    
                    if (needsReconnect) {
                      return (
                        <div className="mt-2">
                          <Badge variant="destructive" className="text-[10px]">
                            <AlertTriangle className="h-3 w-3 mr-1" />
                            Precisa reconectar
                          </Badge>
                          <p className="text-[10px] text-destructive mt-1">
                            Acesso revogado. Reconecte nas configurações
                          </p>
                        </div>
                      );
                    }
                    
                    // Connected and valid (or auto-refreshing in background)
                    return (
                      <div className="mt-2">
                        <Badge variant="secondary" className="bg-green-500/10 text-green-600 text-[10px]">
                          <CircleCheck className="h-3 w-3 mr-1" />
                          {client.google_calendar_email}
                        </Badge>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>

              {/* Horário da reunião */}
              <Card className="shadow-sm">
                <CardHeader className="pb-2 pt-3 px-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Clock className="h-4 w-4" />
                    Horário
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-3 pb-3 space-y-2">
                  {/* Granularity selector */}
                  <div className="flex items-center gap-1 rounded-md border p-0.5 bg-muted/30">
                    <button
                      type="button"
                      onClick={() => setSlotGranularity(30)}
                      className={cn(
                        "flex-1 h-7 text-xs rounded transition-colors",
                        slotGranularity === 30
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      30 min
                    </button>
                    <button
                      type="button"
                      onClick={() => setSlotGranularity(15)}
                      className={cn(
                        "flex-1 h-7 text-xs rounded transition-colors",
                        slotGranularity === 15
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      15 min
                    </button>
                  </div>

                  {/* Editable time input */}
                  <div className="flex gap-2 items-start">
                    <div className="flex-1">
                      <Label htmlFor="meeting-time" className="text-[10px] text-muted-foreground">
                        Horário (HH:MM)
                      </Label>
                      <Input
                        id="meeting-time"
                        placeholder="14:30"
                        value={timeInputValue}
                        onChange={(e) => handleTimeInputChange(e.target.value)}
                        maxLength={5}
                        inputMode="numeric"
                        className={cn("h-8 text-sm font-mono", timeInputError && "border-destructive")}
                      />
                    </div>
                    <div className="flex-1">
                      <Label className="text-[10px] text-muted-foreground">Data</Label>
                      <div className="h-8 px-2 rounded-md border bg-muted/30 text-xs flex items-center">
                        {format(selectedDate, "dd/MM/yyyy", { locale: ptBR })}
                      </div>
                    </div>
                  </div>
                  {timeInputError && (
                    <p className="text-[10px] text-destructive">{timeInputError}</p>
                  )}
                  <p className="text-[10px] text-muted-foreground">
                    Clique na grade ou digite qualquer horário manualmente.
                  </p>
                </CardContent>
              </Card>

              {/* Guest Info - Using isolated component with local state for instant typing */}
              <GuestInfoForm
                onGuestInfoChange={handleGuestInfoChange}
                initialValues={guestInfo}
                isCheckingPrior={isCheckingPrior}
              />

              {/* Company Conflict Warning - with override option */}
              {companyConflict?.hasConflict && (
                <Alert className={cn(
                  "py-2",
                  conflictOverridden 
                    ? "border-amber-500/50 bg-amber-500/10" 
                    : "border-destructive bg-destructive/10"
                )}>
                  <Ban className={cn("h-3 w-3", conflictOverridden ? "text-amber-600" : "text-destructive")} />
                  <AlertTitle className={cn("text-xs font-semibold", conflictOverridden ? "text-amber-600" : "text-destructive")}>
                    Conflito de Representação {conflictOverridden && "(Override)"}
                  </AlertTitle>
                  <AlertDescription className={cn("mt-1 text-[10px]", conflictOverridden ? "text-amber-700" : "text-destructive")}>
                    <p>
                      <strong>{selectedPerformerData?.full_name}</strong> já representa{" "}
                      {companyConflict.matchType === 'email' ? (
                        <>email <strong>{companyConflict.companyEmail}</strong> (empresa: {companyConflict.companyName})</>
                      ) : (
                        <>empresa <strong>{companyConflict.companyName}</strong></>
                      )}{" "}
                      para o cliente <strong>{companyConflict.existingClient}</strong>.
                    </p>
                    {!conflictOverridden ? (
                      <>
                        <p className="mt-1">
                          Se são empresas/pessoas diferentes com mesmo nome/email, você pode fazer override:
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setConflictOverridden(true)}
                          className="w-full h-6 text-[10px] mt-2 border-destructive/50 text-destructive hover:bg-destructive/10"
                        >
                          Confirmar Override - São empresas diferentes
                        </Button>
                      </>
                    ) : (
                      <p className="mt-1 font-medium">
                        Override confirmado. Você pode prosseguir com o agendamento.
                      </p>
                    )}
                  </AlertDescription>
                </Alert>
              )}

              {/* Checking conflict indicator */}
              {isCheckingConflict && (
                <p className="text-[10px] text-muted-foreground flex items-center gap-1 px-2">
                  <Loader2 className="h-2 w-2 animate-spin" />
                  Verificando conflitos...
                </p>
              )}

              {/* Prior Meetings Warning */}
              {showPriorWarning && priorMeetings.length > 0 && !companyConflict?.hasConflict && (
                <Alert variant="destructive" className="py-2">
                  <AlertTriangle className="h-3 w-3" />
                  <AlertTitle className="text-xs">Reuniões Anteriores</AlertTitle>
                  <AlertDescription className="mt-1 text-[10px]">
                    <p className="mb-1">
                      <strong>{selectedPerformerData?.full_name}</strong> já teve {priorMeetings.length} reunião(ões) com:
                    </p>
                    <ul className="space-y-1 mb-2">
                      {priorMeetings.slice(0, 3).map(meeting => (
                        <li key={meeting.id} className="flex flex-col gap-0.5 border-l-2 border-destructive/30 pl-2">
                          <div className="flex items-center gap-1 font-medium">
                            <Building className="h-2 w-2" />
                            {meeting.guest_company}
                          </div>
                          <div className="flex items-center gap-1 text-muted-foreground">
                            <Mail className="h-2 w-2" />
                            {meeting.guest_email}
                          </div>
                          <div className="flex items-center gap-1 text-muted-foreground">
                            <Clock className="h-2 w-2" />
                            {format(new Date(meeting.scheduled_at), "dd/MM/yy HH:mm")}
                          </div>
                        </li>
                      ))}
                    </ul>
                    <Button
                      variant={acknowledgedWarning ? "outline" : "secondary"}
                      size="sm"
                      onClick={() => setAcknowledgedWarning(true)}
                      className="w-full h-6 text-[10px]"
                    >
                      {acknowledgedWarning ? (
                        <>
                          <Check className="h-2 w-2 mr-1" />
                          Ciente
                        </>
                      ) : (
                        "Estou ciente e desejo prosseguir"
                      )}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {/* Busy Slot Warning */}
              {busySlotSelected && (
                <Alert className="py-2 border-amber-500 bg-amber-50 dark:bg-amber-950/30">
                  <AlertTriangle className="h-3 w-3 text-amber-600" />
                  <AlertTitle className="text-xs text-amber-800 dark:text-amber-200">Horário Ocupado</AlertTitle>
                  <AlertDescription className="mt-1 text-[10px] text-amber-700 dark:text-amber-300">
                    <p className="mb-1">
                      Este horário já tem um evento agendado. Deseja agendar mesmo assim?
                    </p>
                    <Button
                      variant={busySlotOverridden ? "outline" : "secondary"}
                      size="sm"
                      onClick={() => setBusySlotOverridden(true)}
                      className={cn(
                        "w-full h-6 text-[10px]",
                        !busySlotOverridden && "border-amber-500 bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-900 dark:text-amber-200 dark:hover:bg-amber-800"
                      )}
                    >
                      {busySlotOverridden ? (
                        <>
                          <Check className="h-2 w-2 mr-1" />
                          Override confirmado
                        </>
                      ) : (
                        "Confirmar agendamento em horário ocupado"
                      )}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {/* Selected Time Display */}
              {selectedTime && (
                <div className="p-2 bg-primary/10 rounded-lg border border-primary/20">
                  <p className="text-xs text-primary font-medium text-center">
                    {format(selectedDate, "dd/MM/yyyy", { locale: ptBR })} às {selectedTime}
                  </p>
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Book Button - Fixed at bottom */}
          {!schedulingClientId ? (
            <Alert className="py-2">
              <AlertTriangle className="h-3 w-3" />
              <AlertDescription className="text-xs">
                Nenhuma conta de agendamento atribuída. Peça ao administrador para configurar em Equipe → Atribuições.
              </AlertDescription>
            </Alert>
          ) : (
            <Button
              onClick={handleRequestBooking}
              disabled={
                isBooking ||
                !selectedPerformerId ||
                !selectedDate ||
                !selectedTime ||
                !guestInfo.name ||
                !guestInfo.email ||
                !guestInfo.company ||
                !selectedMeetingClient ||
                (companyConflict?.hasConflict && !conflictOverridden) ||
                (busySlotSelected && !busySlotOverridden) ||
                (showPriorWarning && !acknowledgedWarning && !companyConflict?.hasConflict)
              }
              className="w-full h-10"
            >
              {isBooking ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Agendando...
                </>
              ) : (
                <>
                  <CalendarIcon className="h-4 w-4 mr-2" />
                  Agendar (30min)
                </>
              )}
            </Button>
          )}

          {/* Booking Confirmation Dialog */}
          <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirmar Agendamento</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-3 mt-2">
                    <div className="rounded-lg border p-3 space-y-2">
                      <div className="flex items-center gap-2 text-sm">
                        <Briefcase className="h-4 w-4 text-primary" />
                        <span className="text-muted-foreground">Conta:</span>
                        <span className="font-medium text-foreground">
                          {clients.find(c => c.id === selectedMeetingClient)?.name || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <User className="h-4 w-4 text-primary" />
                        <span className="text-muted-foreground">Vendedor:</span>
                        <span className="font-medium text-foreground">
                          {selectedPerformerData?.full_name || '—'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <Building className="h-4 w-4 text-primary" />
                        <span className="text-muted-foreground">Convidado:</span>
                        <span className="font-medium text-foreground">
                          {guestInfo.name} ({guestInfo.company})
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <Mail className="h-4 w-4 text-primary" />
                        <span className="text-muted-foreground">Email:</span>
                        <span className="font-medium text-foreground">{guestInfo.email}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <CalendarIcon className="h-4 w-4 text-primary" />
                        <span className="text-muted-foreground">Data:</span>
                        <span className="font-medium text-foreground">
                          {format(selectedDate, "dd/MM/yyyy", { locale: ptBR })} às {selectedTime}
                        </span>
                      </div>
                    </div>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                {/* disabled é feedback visual; quem realmente segura o
                    segundo clique é o bookingLock, síncrono. O diálogo do
                    Radix leva ~200ms para sumir e o botão segue clicável
                    nesse intervalo. */}
                <AlertDialogAction onClick={handleBookMeeting} disabled={isBooking}>
                  {isBooking ? "Agendando..." : "Confirmar Agendamento"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        {/* Main Calendar View */}
        <div className="flex-1 min-w-0">
          {selectedPerformerId ? (
            <>
              {isLoadingEvents ? (
                <WeekScheduleSkeleton 
                  selectedDate={selectedDate}
                  onWeekChange={handleWeekChange}
                />
              ) : (
                <WeekScheduleView
                  key={`${selectedPerformerId}-${timezone}`}
                  events={calendarEvents}
                  selectedDate={selectedDate}
                  hasUserSelectedDay={hasUserSelectedDay}
                  selectedTime={selectedTime}
                  onSelectDate={(date) => {
                    setSelectedDate(date);
                    setHasUserSelectedDay(true);
                  }}
                  onSelectTime={setSelectedTime}
                  availableSlots={availableSlots}
                  isLoading={false}
                  timezone={timezone}
                  userTimezone={userTimezone}
                  pendingMeetings={pendingMeetings}
                  onBusySlotSelected={handleBusySlotSelected}
                  onEventClick={handleEventClick}
                  onWeekChange={handleWeekChange}
                  slotGranularity={slotGranularity}
                />
              )}
              
              <EventEditDialog
                event={selectedEvent}
                open={isEventEditOpen}
                onOpenChange={setIsEventEditOpen}
                timezone={timezone}
                userTimezone={userTimezone}
                onEventUpdated={invalidateCurrentWeek}
              />
              
              {pendingMeetingForDeal && (
                <DealLinkDialog
                  open={showDealLinkDialog}
                  onOpenChange={setShowDealLinkDialog}
                  meetingId={pendingMeetingForDeal.meetingId}
                  clientId={pendingMeetingForDeal.clientId}
                  onLinked={() => {
                    setPendingMeetingForDeal(null);
                    invalidateCurrentWeek();
                  }}
                />
              )}
            </>
          ) : (
            <div className="h-full flex items-center justify-center border rounded-lg bg-muted/30">
              <p className="text-muted-foreground">Selecione um vendedor para ver o calendário</p>
            </div>
          )}
        </div>
          </div>
        </TabsContent>

        <TabsContent value="compare" className="flex-1 mt-0 overflow-hidden p-4 pt-0">
          <Suspense fallback={
            <div className="h-96 w-full flex flex-col gap-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          }>
            <TimezoneComparer 
              onSelectTime={(time, tz, date) => {
                setTimezone(tz);
                setSelectedTime(time);
                setSelectedDate(date);
                setActiveTab("schedule");
                toast.success(`Horário ${time} (${TIMEZONES.find(t => t.value === tz)?.abbr || tz}) selecionado`);
              }}
            />
          </Suspense>
        </TabsContent>
      </Tabs>
  );
};

const CalendarPage = () => {
  return (
    <AppLayout>
      <CalendarView />
    </AppLayout>
  );
};

export default CalendarPage;
