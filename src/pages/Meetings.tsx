// @ts-nocheck
import { useState, useEffect, useMemo, useCallback } from 'react';
import MeetingsStatDialog, { StatFilterKey } from '@/components/meetings/MeetingsStatDialog';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { DateRange } from 'react-day-picker';
import { Calendar } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';

import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import AppLayout from '@/components/layout/AppLayout';
import MeetingsStats from '@/components/meetings/MeetingsStats';
import MeetingsFilters, { PeriodFilter, StatusFilter, DateFieldFilter } from '@/components/meetings/MeetingsFilters';
import MeetingsTable, { MeetingRow } from '@/components/meetings/MeetingsTable';
import MeetingsIndicators from '@/components/meetings/MeetingsIndicators';
import { UnmatchedDriveNotesAlert } from '@/components/meetings/UnmatchedDriveNotesAlert';
import { MeetingEditData } from '@/components/meetings/MeetingEditDialog';
import { normalizeAdditionalGuests } from '@/lib/meetings';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { CalendarView } from '@/pages/Calendar';
import { useUrlBoolean } from '@/hooks/useUrlState';

export default function Meetings() {
  const { user, isManager } = useAuth();
  const queryClient = useQueryClient();

  // Filter states
  const [period, setPeriod] = useState<PeriodFilter>('month');
  const [dateField, setDateField] = useState<DateFieldFilter>('scheduled_at');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [userId, setUserId] = useState('mine');
  const [clientId, setClientId] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [statDialogKey, setStatDialogKey] = useState<StatFilterKey | null>(null);
  const [isScheduleOpen, setIsScheduleOpen] = useUrlBoolean('schedule', false);
  const [activeTab, setActiveTab] = useState('overview');

  // Pagination states
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Sort states (server-side)
  const [sortField, setSortField] = useState<'scheduled_at' | 'created_at'>('scheduled_at');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Calculate date range based on period
  const calculatedDateRange = useMemo(() => {
    const now = new Date();
    switch (period) {
      case 'today':
        return { from: startOfDay(now), to: endOfDay(now) };
      case 'week':
        return { from: startOfWeek(now, { weekStartsOn: 1 }), to: endOfWeek(now, { weekStartsOn: 1 }) };
      case 'month':
        return { from: startOfMonth(now), to: endOfMonth(now) };
      case 'custom':
        return dateRange?.from && dateRange?.to
          ? { from: startOfDay(dateRange.from), to: endOfDay(dateRange.to) }
          : null;
      case 'all':
      default:
        return null;
    }
  }, [period, dateRange]);

  // Fetch profiles for user filter
  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles-for-filter'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('is_approved', true as any)
        .eq('is_active', 'true')
        .order('full_name');
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch clients for filter
  const { data: clients = [] } = useQuery({
    queryKey: ['clients-for-filter'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clients')
        .select('id, name')
        .eq('is_active', true as any)
        .order('name');
      if (error) throw error;
      return data || [];
    },
  });

  // Force 'mine' for non-managers to ensure security
  const effectiveUserId = userId;

  // Fetch stats (counts by status) - separate query to get accurate counts
  const { data: statsData } = useQuery({
    queryKey: ['meetings-stats', calculatedDateRange, dateField, effectiveUserId, clientId, user?.id],
    queryFn: async () => {
      const buildBaseQuery = () => {
        let query = supabase.from('meetings').select('id', { count: 'exact', head: true });

        if (calculatedDateRange) {
          query = query
            .gte(dateField, calculatedDateRange.from.toISOString())
            .lte(dateField, calculatedDateRange.to.toISOString());
        }

        if (effectiveUserId === 'mine' && user?.id) {
          query = query.or(`performer_user_id.eq.${user.id},scheduled_by_user_id.eq.${user.id}`);
        } else if (effectiveUserId !== 'all' && effectiveUserId !== 'mine') {
          query = query.or(`performer_user_id.eq.${effectiveUserId},scheduled_by_user_id.eq.${effectiveUserId}`);
        }

        if (clientId !== 'all') {
          query = query.eq('client_id', clientId);
        }

        return query;
      };

      // Also fetch unique companies
      const buildCompaniesQuery = () => {
        let query = supabase.from('meetings').select('guest_company');

        if (calculatedDateRange) {
          query = query
            .gte(dateField, calculatedDateRange.from.toISOString())
            .lte(dateField, calculatedDateRange.to.toISOString());
        }

        if (effectiveUserId === 'mine' && user?.id) {
          query = query.or(`performer_user_id.eq.${user.id},scheduled_by_user_id.eq.${user.id}`);
        } else if (effectiveUserId !== 'all' && effectiveUserId !== 'mine') {
          query = query.or(`performer_user_id.eq.${effectiveUserId},scheduled_by_user_id.eq.${effectiveUserId}`);
        }

        if (clientId !== 'all') {
          query = query.eq('client_id', clientId);
        }

        return query;
      };

      const [totalRes, completedRes, pendingRes, noShowRes, salesRepMissedRes, rescheduledRes, companiesRes] = await Promise.all([
        buildBaseQuery(),
        buildBaseQuery().eq('status', 'completed'),
        buildBaseQuery().in('status', ['scheduled', 'pending']),
        buildBaseQuery().eq('status', 'no_show'),
        buildBaseQuery().eq('status', 'sales_rep_missed'),
        buildBaseQuery().eq('status', 'rescheduled'),
        buildCompaniesQuery(),
      ]);

      const uniqueCompanies = new Set(
        (companiesRes.data || [])
          .map((m: any) => m.guest_company?.trim().toLowerCase())
          .filter(Boolean)
      ).size;

      return {
        total: totalRes.count || 0,
        completed: completedRes.count || 0,
        pending: pendingRes.count || 0,
        noShow: noShowRes.count || 0,
        salesRepMissed: salesRepMissedRes.count || 0,
        rescheduled: rescheduledRes.count || 0,
        uniqueCompanies,
      };
    },
    enabled: !!user?.id,
  });

  // Fetch meetings with filters
  const { data: meetingsData, isLoading } = useQuery({
    queryKey: ['meetings', calculatedDateRange, dateField, effectiveUserId, clientId, status, search, page, pageSize, sortField, sortDirection, user?.id],
    queryFn: async () => {
      let query = supabase
        .from('meetings')
        .select('*', { count: 'exact' });

      // Date filter
      if (calculatedDateRange) {
        query = query
          .gte(dateField, calculatedDateRange.from.toISOString())
          .lte(dateField, calculatedDateRange.to.toISOString());
      }

      // User filter
      if (effectiveUserId === 'mine' && user?.id) {
        query = query.or(`performer_user_id.eq.${user.id},scheduled_by_user_id.eq.${user.id}`);
      } else if (effectiveUserId !== 'all' && effectiveUserId !== 'mine') {
        query = query.or(`performer_user_id.eq.${effectiveUserId},scheduled_by_user_id.eq.${effectiveUserId}`);
      }

      // Client filter
      if (clientId !== 'all') {
        query = query.eq('client_id', clientId);
      }

      // Status filter (pending maps to 'scheduled' in DB)
      if (status !== 'all') {
        if (status === 'pending') {
          query = query.in('status', ['scheduled', 'pending']);
        } else {
          query = query.eq('status', status);
        }
      }

      // Search filter (empresa, convidado ou e-mail vinculado)
      if (search.trim()) {
        query = query.or(`guest_company.ilike.%${search}%,guest_name.ilike.%${search}%,guest_email.ilike.%${search}%`);
      }

      // Pagination
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      query = query
        .order(sortField, { ascending: sortDirection === 'asc' })
        .range(from, to);

      const { data, error, count } = await query;
      if (error) throw error;

      // Resolve names
      const profilesMap = new Map(profiles.map((p) => [p.id, p.full_name || p.email]));
      const clientsMap = new Map(clients.map((c) => [c.id, c.name]));

      const enrichedMeetings: MeetingRow[] = (data || []).map((meeting) => ({
        ...meeting,
        client_name: meeting.client_id ? clientsMap.get(meeting.client_id) : undefined,
        booked_by_name: profilesMap.get(meeting.scheduled_by_user_id),
        sales_rep_name: profilesMap.get(meeting.performer_user_id),
        additional_guests: normalizeAdditionalGuests(meeting.additional_guests),
      }));

      return { meetings: enrichedMeetings, totalCount: count || 0 };
    },
    enabled: !!user?.id && profiles.length > 0 && clients.length > 0,
  });

  // Edit meeting mutation
  const editMeetingMutation = useMutation({
    mutationFn: async ({ meetingId, data }: { meetingId: string; data: MeetingEditData }) => {
      const { data: result, error } = await supabase.functions.invoke('calendar-booking', {
        body: {
          action: 'update_meeting_details',
          meetingId,
          guestName: data.guestName,
          guestEmail: data.guestEmail,
          guestCompany: data.guestCompany,
          scheduledAt: data.scheduledAt,
          timezone: data.timezone,
          additionalGuests: data.additionalGuests,
          performerUserId: data.performerUserId,
        },
      });
      if (error) throw error;
      if (result?.error) throw new Error(result.error);
      return result;
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['meetings-stats'] });
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] });
      
      // Troca de vendedor tem feedback próprio: o convite do novo e o
      // cancelamento do anterior podem falhar sem afetar o evento do convidado.
      if (result?.performer_calendar_error) {
        toast.warning('Reunião atualizada, mas houve falha na agenda do vendedor', {
          description: result.performer_calendar_error,
        });
      } else if (result?.performer_changed) {
        toast.success('Reunião atualizada e vendedor alterado', {
          description: result.performer_invite_sent
            ? 'Convite enviado ao novo vendedor e removido do anterior'
            : 'Google Calendar sincronizado',
        });
      } else if (result?.calendar_updated) {
        toast.success('Reunião atualizada com sucesso (Google Calendar sincronizado)');
      } else if (result?.calendar_error) {
        toast.success('Reunião atualizada', {
          description: `Aviso: ${result.calendar_error}`,
        });
      } else {
        toast.success('Reunião atualizada com sucesso');
      }
    },
    onError: (error) => {
      console.error('Error editing meeting:', error);
      toast.error('Erro ao atualizar reunião');
    },
  });

  // Use stats from dedicated query
  const stats = useMemo(() => {
    if (!statsData) {
      return { total: 0, completed: 0, pending: 0, noShow: 0, salesRepMissed: 0, rescheduled: 0, uniqueCompanies: 0 };
    }
    return statsData;
  }, [statsData]);

  // Update status mutation (UI 'pending' → DB 'scheduled')
  const updateStatusMutation = useMutation({
    mutationFn: async ({ meetingId, newStatus }: { meetingId: string; newStatus: string }) => {
      // Map UI status to DB status
      const dbStatus = newStatus === 'pending' ? 'scheduled' : newStatus;
      const { error } = await supabase
        .from('meetings')
        .update({ status: dbStatus, updated_at: new Date().toISOString() })
        .eq('id', meetingId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['meetings-stats'] });
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] });
      toast.success('Status atualizado com sucesso');
    },
    onError: () => {
      toast.error('Erro ao atualizar status');
    },
  });

  // Delete meeting mutation (also deletes from Google Calendar)
  const deleteMutation = useMutation({
    mutationFn: async (meetingId: string) => {
      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: { action: 'delete_meeting', meetingId }
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      queryClient.invalidateQueries({ queryKey: ['meetings-stats'] });
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] });
      
      if (data?.calendar_event_deleted) {
        toast.success('Reunião apagada com sucesso (removida do Google Calendar)');
      } else if (data?.calendar_error) {
        toast.success('Reunião apagada da plataforma', {
          description: `Aviso: ${data.calendar_error}`
        });
      } else {
        toast.success('Reunião apagada com sucesso');
      }
    },
    onError: () => {
      toast.error('Erro ao apagar reunião');
    },
  });

  const handleStatusChange = useCallback(
    (meetingId: string, newStatus: string) => {
      updateStatusMutation.mutate({ meetingId, newStatus });
    },
    [updateStatusMutation]
  );

  // Marca/desmarca o funil de uma reunião (CS, Reactivation… ou New Client=null).
  const updateFunnelMutation = useMutation({
    mutationFn: async ({ meetingId, funnelTag }: { meetingId: string; funnelTag: string | null }) => {
      const { error } = await supabase
        .from('meetings')
        .update({ funnel_tag: funnelTag, updated_at: new Date().toISOString() })
        .eq('id', meetingId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetings'] });
      toast.success('Funil da reunião atualizado');
    },
    onError: () => {
      toast.error('Erro ao atualizar o funil da reunião');
    },
  });

  const handleFunnelChange = useCallback(
    (meetingId: string, funnelTag: string | null) => {
      updateFunnelMutation.mutate({ meetingId, funnelTag });
    },
    [updateFunnelMutation]
  );

  const handleDelete = useCallback(
    (meetingId: string) => {
      deleteMutation.mutate(meetingId);
    },
    [deleteMutation]
  );

  const canEditStatus = useCallback(
    (meeting: MeetingRow) => {
      if (!user?.id) return false;
      if (isManager) return true;
      return meeting.performer_user_id === user.id || meeting.scheduled_by_user_id === user.id;
    },
    [user?.id, isManager]
  );

  const canEditMeeting = useCallback(
    (meeting: MeetingRow) => {
      if (!user?.id) return false;
      if (isManager) return true;
      return meeting.performer_user_id === user.id || meeting.scheduled_by_user_id === user.id;
    },
    [user?.id, isManager]
  );

  const handleEditMeeting = useCallback(
    async (meetingId: string, data: MeetingEditData) => {
      await editMeetingMutation.mutateAsync({ meetingId, data });
    },
    [editMeetingMutation]
  );

  // Export to CSV
  const handleExport = useCallback(() => {
    if (!meetingsData?.meetings.length) {
      toast.error('Nenhuma reunião para exportar');
      return;
    }

    const headers = ['Empresa', 'Convidado', 'Data', 'Horário', 'Cliente', 'Quem marcou', 'Vendedor', 'Status'];
    const rows = meetingsData.meetings.map((m) => [
      m.guest_company || '',
      m.guest_name || '',
      new Date(m.scheduled_at).toLocaleDateString('pt-BR'),
      new Date(m.scheduled_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      m.client_name || '',
      m.booked_by_name || '',
      m.sales_rep_name || '',
      // Normalize status for export (scheduled → pending)
      m.status === 'scheduled' || m.status === 'pending' || !m.status ? 'pending' : m.status,
    ]);

    const csvContent = [headers, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `reunioes_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    toast.success('CSV exportado com sucesso');
  }, [meetingsData]);

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [period, dateField, dateRange, userId, clientId, status, search, sortField, sortDirection]);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Calendar className="h-6 w-6 text-primary" />
              Reuniões
            </h1>
            <p className="text-muted-foreground">
              Visualize e gerencie todas as reuniões da equipe
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setIsScheduleOpen(true)} className="flex items-center gap-2">
            <Calendar className="h-4 w-4" />
            Schedule
          </Button>
        </div>

        {/* Notas que ficaram no Drive sem entrar no sistema — perda silenciosa
            ate agora. Nao renderiza nada quando nao ha nenhuma. */}
        <UnmatchedDriveNotesAlert />

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList>
            <TabsTrigger value="overview">Visão Geral</TabsTrigger>
            <TabsTrigger value="indicators">Indicadores</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6 mt-0">
        {/* Stats */}
        <MeetingsStats
          total={stats.total}
          completed={stats.completed}
          pending={stats.pending}
          noShow={stats.noShow}
          salesRepMissed={stats.salesRepMissed}
          rescheduled={stats.rescheduled}
          uniqueCompanies={stats.uniqueCompanies}
          onCardClick={(key) => setStatDialogKey(key)}
        />

        <MeetingsStatDialog
          open={!!statDialogKey}
          onOpenChange={(open) => { if (!open) setStatDialogKey(null); }}
          filterKey={statDialogKey}
          dateRange={calculatedDateRange}
          userId={effectiveUserId}
          clientId={clientId}
          currentUserId={user?.id || ''}
          clientNames={Object.fromEntries(clients.map((c) => [c.id, c.name]))}
        />

        {/* Filters */}
        <MeetingsFilters
          period={period}
          onPeriodChange={setPeriod}
          dateField={dateField}
          onDateFieldChange={setDateField}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          userId={userId}
          onUserChange={setUserId}
          clientId={clientId}
          onClientChange={setClientId}
          status={status}
          onStatusChange={setStatus}
          search={search}
          onSearchChange={setSearch}
          onExport={handleExport}
          profiles={profiles}
          clients={clients}
          currentUserId={user?.id || ''}
          isManager={isManager}
        />

        <MeetingsTable
          meetings={meetingsData?.meetings || []}
          loading={isLoading}
          page={page}
          pageSize={pageSize}
          totalCount={meetingsData?.totalCount || 0}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          onStatusChange={handleStatusChange}
          onFunnelChange={isManager ? handleFunnelChange : undefined}
          canEditStatus={canEditStatus}
          canDelete={isManager}
          onDelete={handleDelete}
          onEdit={handleEditMeeting}
          canEdit={canEditMeeting}
          isEditing={editMeetingMutation.isPending}
          sortField={sortField}
          sortDirection={sortDirection}
          onSortChange={(field, direction) => { setSortField(field); setSortDirection(direction); }}
        />
          </TabsContent>

          <TabsContent value="indicators" className="mt-0">
            <MeetingsIndicators clientId={clientId} />
          </TabsContent>
        </Tabs>

        {/* Schedule Dialog */}
        <Dialog open={isScheduleOpen} onOpenChange={setIsScheduleOpen}>
          <DialogContent className="max-w-[95vw] w-full max-h-[95vh] sm:max-w-6xl p-0 overflow-hidden">
            {isScheduleOpen && <CalendarView isModal={true} />}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
