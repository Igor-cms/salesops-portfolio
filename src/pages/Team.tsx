import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useClient } from '@/contexts/ClientContext';
import { useViewAs } from '@/contexts/ViewAsContext';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import {
  UserPlus,
  User,
  Send,
  Loader2,
  Crown,
  Calendar,
  Shield,
  Info,
  Copy,
  Check,
  Key,
  Trash2,
  Unlink,
} from 'lucide-react';
import { TeamStatsHeader, TeamView } from '@/components/team/TeamStatsHeader';
import { TeamMembersList } from '@/components/team/TeamMembersList';
import { ClientTeamView } from '@/components/team/ClientTeamView';
import { PendingApprovalsList } from '@/components/team/PendingApprovalsList';
import { AggregatedCompanyView } from '@/components/team/AggregatedCompanyView';
import { RepMeetingsTracker } from '@/components/team/RepMeetingsTracker';
import { ClientAssignmentsManager } from '@/components/team/ClientAssignmentsManager';
import { MeetingStatusLogsView } from '@/components/team/MeetingStatusLogsView';

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

interface TeamMember {
  id: string;
  email: string;
  full_name: string | null;
  birthday?: string | null;
  roles: string[];
  is_calendar_connected?: boolean;
  is_active?: boolean;
}

interface PendingInvite {
  id: string;
  email: string;
  full_name: string | null;
  intended_role: string;
  invite_link: string | null;
  created_at: string;
}

interface Expectation {
  id: string;
  message: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  to_user: {
    full_name: string | null;
    email: string;
  };
}

export default function Team() {
  const { isManager, isOwner, isDeveloper, user } = useAuth();
  const canApprove = isOwner || isDeveloper;
  const queryClient = useQueryClient();
  const { selectedClient, clients: contextClients } = useClient();
  const { startViewingAs } = useViewAs();
  const { toast } = useToast();
  
  const [activeView, setActiveView] = useState<TeamView>(canApprove ? 'pending' : 'all');
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [allTeamMembers, setAllTeamMembers] = useState<TeamMember[]>([]);
  const [expectations, setExpectations] = useState<Expectation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConnectingCalendar, setIsConnectingCalendar] = useState(false);
  const [companyViewKey, setCompanyViewKey] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);

  // Client view state
  const [viewClientId, setViewClientId] = useState<string | null>(selectedClient?.id || null);

  // Dialog states
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [isExpectationDialogOpen, setIsExpectationDialogOpen] = useState(false);
  const [isAddMemberDialogOpen, setIsAddMemberDialogOpen] = useState(false);
  const [isEditRoleDialogOpen, setIsEditRoleDialogOpen] = useState(false);

  // Current user's calendar status
  const [currentUserCalendarConnected, setCurrentUserCalendarConnected] = useState(false);

  // Form state
  const [selectedUserId, setSelectedUserId] = useState('');
  const [expectationMessage, setExpectationMessage] = useState('');
  const [expectationTo, setExpectationTo] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  // Add member form state
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<'manager' | 'sales_rep'>('sales_rep');
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  // Password link state
  const [isPasswordLinkDialogOpen, setIsPasswordLinkDialogOpen] = useState(false);
  const [passwordLink, setPasswordLink] = useState<string | null>(null);
  const [passwordLinkMember, setPasswordLinkMember] = useState<TeamMember | null>(null);
  const [isGeneratingPasswordLink, setIsGeneratingPasswordLink] = useState(false);
  const [passwordLinkCopied, setPasswordLinkCopied] = useState(false);

  // Edit member state
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [editingRole, setEditingRole] = useState<'manager' | 'sales_rep' | 'developer'>('sales_rep');
  const [editingName, setEditingName] = useState('');
  const [editingEmail, setEditingEmail] = useState('');
  const [editingBirthday, setEditingBirthday] = useState('');
  const [editingActive, setEditingActive] = useState(true);
  const [isDeleteMemberConfirmOpen, setIsDeleteMemberConfirmOpen] = useState(false);

  // All users for assignment
  const [allUsers, setAllUsers] = useState<TeamMember[]>([]);

  useEffect(() => {
    fetchData();
  }, [viewClientId]);

  useEffect(() => {
    if (selectedClient && !viewClientId) {
      setViewClientId(selectedClient.id);
    }
  }, [selectedClient]);

  const [companiesCount, setCompaniesCount] = useState(0);
  const [meetingsCount, setMeetingsCount] = useState(0);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      // Fetch pending count
      const { count: pendingUsersCount } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('is_approved', false);
      
      setPendingCount(pendingUsersCount || 0);

      // Fetch pending invites (for owner/developer to copy links)
      if (canApprove) {
        const { data: invitesData } = await supabase
          .from('pending_invites')
          .select('*')
          .is('accepted_at', null)
          .order('created_at', { ascending: false });
        
        setPendingInvites(invitesData || []);
      }

      // Fetch meetings count
      const { count: meetingsCountResult } = await supabase
        .from('meetings')
        .select('*', { count: 'exact', head: true });
      
      setMeetingsCount(meetingsCountResult || 0);

      // Fetch all profiles with their roles
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('id, email, full_name, birthday, is_active');

      const { data: rolesData } = await supabase
        .from('user_roles')
        .select('user_id, role');

      // Fetch calendar connection status
      const { data: calendarTokens } = await supabase
        .from('google_calendar_tokens')
        .select('user_id');

      const connectedUserIds = new Set(calendarTokens?.map(t => t.user_id) || []);

      const usersWithRoles = (profilesData || []).map(profile => ({
        ...profile,
        roles: (rolesData || [])
          .filter(r => r.user_id === profile.id)
          .map(r => r.role),
        is_calendar_connected: connectedUserIds.has(profile.id),
        is_active: profile.is_active !== 'false',
      }));

      setAllUsers(usersWithRoles);
      setAllTeamMembers(usersWithRoles.filter(u => u.roles.length > 0));

      // Check current user's calendar status
      const currentUserData = usersWithRoles.find(u => u.id === user?.id);
      setCurrentUserCalendarConnected(currentUserData?.is_calendar_connected || false);

      if (viewClientId) {
        // Fetch users assigned to this client
        const { data: assignmentsData } = await supabase
          .from('client_user_assignments')
          .select('user_id')
          .eq('client_id', viewClientId);

        const assignedUserIds = (assignmentsData || []).map(a => a.user_id);
        const assignedUsers = usersWithRoles.filter(u =>
          assignedUserIds.includes(u.id) || u.roles.includes('manager') || u.roles.includes('owner') || u.roles.includes('developer')
        );

        setTeamMembers(assignedUsers);

        // Fetch expectations for this client
        const { data: expectationsData } = await supabase
          .from('manager_expectations')
          .select(`
            id,
            message,
            period_start,
            period_end,
            created_at,
            to_user_id
          `)
          .eq('client_id', viewClientId)
          .eq('is_active', true)
          .order('created_at', { ascending: false });

        // Map expectations with user info
        const mappedExpectations = (expectationsData || []).map(exp => ({
          ...exp,
          to_user: usersWithRoles.find(u => u.id === exp.to_user_id) || { full_name: null, email: 'Unknown' },
        }));

        setExpectations(mappedExpectations);
      }
    } catch (error) {
      console.error('Error fetching team data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAssignUser = async () => {
    if (!selectedUserId || !viewClientId) return;

    setIsSubmitting(true);
    try {
      const { data: existing } = await supabase
        .from('client_user_assignments')
        .select('id')
        .eq('client_id', viewClientId)
        .eq('user_id', selectedUserId)
        .maybeSingle();

      if (existing) {
        toast({
          title: 'Já Atribuído',
          description: 'Este usuário já está atribuído a este cliente.',
          variant: 'destructive',
        });
        return;
      }

      const { error } = await supabase.from('client_user_assignments').insert({
        client_id: viewClientId,
        user_id: selectedUserId,
      });

      if (error) throw error;

      await supabase.from('user_roles').upsert({
        user_id: selectedUserId,
        role: 'sales_rep',
      }, { onConflict: 'user_id,role' });

      toast({
        title: 'Usuário Atribuído',
        description: 'Membro adicionado ao cliente.',
      });

      setSelectedUserId('');
      setIsAssignDialogOpen(false);
      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao atribuir usuário'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendExpectation = async () => {
    if (!expectationMessage.trim() || !expectationTo || !viewClientId) return;

    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('manager_expectations').insert({
        client_id: viewClientId,
        from_user_id: user!.id,
        to_user_id: expectationTo,
        message: expectationMessage.trim(),
        period_start: periodStart || null,
        period_end: periodEnd || null,
      });

      if (error) throw error;

      toast({
        title: 'Expectativa Enviada',
        description: 'Sua mensagem foi enviada ao membro.',
      });

      setExpectationMessage('');
      setExpectationTo('');
      setPeriodStart('');
      setPeriodEnd('');
      setIsExpectationDialogOpen(false);
      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao enviar expectativa'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnassignUser = async (userId: string) => {
    if (!viewClientId) return;

    try {
      const { error } = await supabase
        .from('client_user_assignments')
        .delete()
        .eq('client_id', viewClientId)
        .eq('user_id', userId);

      if (error) throw error;

      toast({
        title: 'Usuário Removido',
        description: 'Membro desatribuído do cliente.',
      });

      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao remover usuário'),
        variant: 'destructive',
      });
    }
  };

  const handleAddTeamMember = async () => {
    if (!newMemberEmail.trim() || !newMemberName.trim()) {
      toast({
        title: 'Informação Faltando',
        description: 'Por favor insira email e nome.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    setInviteLink(null);
    try {
      const { data, error } = await supabase.functions.invoke('invite-team-member', {
        body: {
          email: newMemberEmail.trim(),
          full_name: newMemberName.trim(),
          role: newMemberRole,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      // If we got an invite link, show it in the dialog
      if (data?.invite_link) {
        setInviteLink(data.invite_link);
        toast({
          title: 'Convite Criado',
          description: 'Copie o link abaixo e envie para o usuário.',
        });
      } else {
        toast({
          title: data?.existing ? 'Usuário Atualizado' : 'Convite Enviado',
          description: data?.message || `Convite enviado para ${newMemberEmail}.`,
        });
        setNewMemberEmail('');
        setNewMemberName('');
        setNewMemberRole('sales_rep');
        setIsAddMemberDialogOpen(false);
      }
      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao convidar membro'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setLinkCopied(true);
      toast({ title: 'Link copiado!' });
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      toast({ title: 'Erro ao copiar', variant: 'destructive' });
    }
  };

  const handleCloseInviteDialog = (open: boolean) => {
    if (!open) {
      setInviteLink(null);
      setNewMemberEmail('');
      setNewMemberName('');
      setNewMemberRole('sales_rep');
      setLinkCopied(false);
    }
    setIsAddMemberDialogOpen(open);
  };

  const handleSaveMember = async () => {
    if (!editingMember) return;

    if (!editingEmail.trim()) {
      toast({
        title: 'Informação Faltando',
        description: 'O e-mail não pode ficar vazio.',
        variant: 'destructive',
      });
      return;
    }

    const birthdayValue = editingBirthday.trim();
    if (birthdayValue && !isValidBirthday(birthdayValue)) {
      toast({
        title: 'Data inválida',
        description: 'Informe a data de aniversário no formato DD/MM.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Atualiza dados do perfil (nome, e-mail, aniversário, status ativo/inativo)
      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          full_name: editingName.trim() || null,
          email: editingEmail.trim(),
          birthday: birthdayValue || null,
          is_active: String(editingActive),
        })
        .eq('id', editingMember.id);

      if (profileError) throw profileError;

      // 2. Atualiza a role apenas quando ela realmente mudou (preserva owners
      // para não remover acidentalmente o papel).
      //
      // IMPORTANTE: insere a nova role ANTES de apagar as antigas. A ordem
      // inversa (delete → insert) derrubava a própria permissão quando a
      // pessoa editava o PRÓPRIO cadastro: o delete apagava as roles dela e o
      // WITH CHECK do insert reavaliava has_role() já sem nenhuma role —
      // o insert falhava por RLS e a pessoa ficava sem role nenhuma.
      if (!editingMember.roles.includes('owner') && editingRole !== primaryRoleOf(editingMember.roles)) {
        const { error: roleError } = await supabase.from('user_roles').upsert(
          { user_id: editingMember.id, role: editingRole },
          { onConflict: 'user_id,role', ignoreDuplicates: true },
        );
        if (roleError) throw roleError;

        const { error: cleanupError } = await supabase
          .from('user_roles')
          .delete()
          .eq('user_id', editingMember.id)
          .neq('role', editingRole);
        if (cleanupError) throw cleanupError;
      }

      toast({
        title: 'Usuário Atualizado',
        description: `${editingName.trim() || editingEmail.trim()} foi atualizado.`,
      });

      setEditingMember(null);
      setIsEditRoleDialogOpen(false);
      await fetchData();
      queryClient.invalidateQueries({ queryKey: ['sales-reps'] });
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao atualizar usuário'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!editingMember) return;

    setIsSubmitting(true);
    try {
      const { error } = await supabase.rpc('delete_team_member', {
        target_user_id: editingMember.id,
      });

      if (error) throw error;

      toast({
        title: 'Usuário Apagado',
        description: `${editingMember.full_name || editingMember.email} foi removido do sistema.`,
      });

      setIsDeleteMemberConfirmOpen(false);
      setEditingMember(null);
      setIsEditRoleDialogOpen(false);
      await fetchData();
      queryClient.invalidateQueries({ queryKey: ['sales-reps'] });
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao apagar usuário'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDisconnectCalendar = async (member: TeamMember) => {
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('google_calendar_tokens')
        .delete()
        .eq('user_id', member.id);

      if (error) throw error;

      toast({
        title: 'Calendário Desconectado',
        description: 'A conexão com o Google Calendar foi removida.',
      });

      if (member.id === user?.id) {
        setCurrentUserCalendarConnected(false);
      }
      setEditingMember((prev) =>
        prev ? { ...prev, is_calendar_connected: false } : prev
      );
      await fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao desconectar calendário'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Role "principal" exibida/editada no dialog, derivada da lista de roles.
  // Usada também no salvar, para detectar se a role de fato mudou.
  const primaryRoleOf = (roles: string[]) =>
    roles.includes('owner')
      ? 'owner'
      : roles.includes('developer')
        ? 'developer'
        : roles.includes('manager')
          ? 'manager'
          : 'sales_rep';

  const openEditRoleDialog = (member: TeamMember) => {
    setEditingMember(member);
    setEditingRole(primaryRoleOf(member.roles));
    setEditingName(member.full_name || '');
    setEditingEmail(member.email || '');
    setEditingBirthday(member.birthday || '');
    setEditingActive(member.is_active !== false);
    setIsEditRoleDialogOpen(true);
  };

  // Mascara a entrada da data de aniversário para o formato DD/MM (apenas dia e mês).
  const handleBirthdayChange = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 4);
    if (digits.length <= 2) {
      setEditingBirthday(digits);
    } else {
      setEditingBirthday(`${digits.slice(0, 2)}/${digits.slice(2)}`);
    }
  };

  // Valida DD/MM: dia 01-31 e mês 01-12.
  const isValidBirthday = (value: string) => {
    const match = value.match(/^(\d{2})\/(\d{2})$/);
    if (!match) return false;
    const day = Number(match[1]);
    const month = Number(match[2]);
    return day >= 1 && day <= 31 && month >= 1 && month <= 12;
  };

  const handleConnectCalendar = async () => {
    if (!user) return;

    setIsConnectingCalendar(true);
    try {
      const redirectUrl = `${window.location.origin}/settings?success=calendar_connected`;
      
      const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: { 
          action: 'initiate_auth', 
          user_id: user.id,
          redirect_url: redirectUrl
        }
      });

      if (error) throw error;
      window.location.href = data.auth_url;
    } catch (err: unknown) {
      console.error('Error initiating OAuth:', err);
      toast({
        title: 'Falha na Conexão',
        description: getErrorMessage(err, 'Falha ao iniciar autorização Google'),
        variant: 'destructive',
      });
      setIsConnectingCalendar(false);
    }
  };

  const handleViewChange = (view: TeamView) => {
    setActiveView(view);
    if (view === 'client' && !viewClientId && contextClients.length > 0) {
      setViewClientId(contextClients[0].id);
    }
  };

  const handleGeneratePasswordLink = async (member: TeamMember) => {
    setIsGeneratingPasswordLink(true);
    setPasswordLinkMember(member);
    setPasswordLink(null);
    setPasswordLinkCopied(false);
    
    try {
      const { data, error } = await supabase.functions.invoke('generate-password-link', {
        body: { email: member.email },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setPasswordLink(data.link);
      setIsPasswordLinkDialogOpen(true);
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao gerar link de senha'),
        variant: 'destructive',
      });
    } finally {
      setIsGeneratingPasswordLink(false);
    }
  };

  const handleCopyPasswordLink = async () => {
    if (!passwordLink) return;
    try {
      await navigator.clipboard.writeText(passwordLink);
      setPasswordLinkCopied(true);
      toast({ title: 'Link copiado!' });
      setTimeout(() => setPasswordLinkCopied(false), 2000);
    } catch {
      toast({ title: 'Erro ao copiar', variant: 'destructive' });
    }
  };

  const handleViewAs = (member: TeamMember) => {
    startViewingAs({
      id: member.id,
      email: member.email,
      full_name: member.full_name,
      roles: member.roles,
    });
  };

  const handleToggleActive = async (member: TeamMember, isActive: boolean) => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_active: String(isActive) })
        .eq('id', member.id);

      if (error) throw error;

      toast({
        title: isActive ? 'Usuário Reativado' : 'Usuário Desligado',
        description: `${member.full_name || member.email} foi marcado como ${isActive ? 'ativo' : 'desligado'}.`,
      });

      await fetchData();
      queryClient.invalidateQueries({ queryKey: ['sales-reps'] });
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: getErrorMessage(error, 'Falha ao alterar status'),
        variant: 'destructive',
      });
    }
  };

  const salesReps = teamMembers.filter(m => m.roles.includes('sales_rep') && !m.roles.includes('manager'));

  return (
    <AppLayout>
      <div className="space-y-6 animate-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Equipe</h1>
            <p className="text-muted-foreground mt-1">
              Gerencie membros e suas atribuições
            </p>
          </div>

          {isOwner && (
            <Dialog open={isAddMemberDialogOpen} onOpenChange={handleCloseInviteDialog}>
              <DialogTrigger asChild>
                <Button>
                  <UserPlus className="mr-2 h-4 w-4" />
                  Convidar Membro
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{inviteLink ? 'Convite Criado!' : 'Convidar Membro'}</DialogTitle>
                  <DialogDescription>
                    {inviteLink 
                      ? `Envie o link abaixo para ${newMemberName} (${newMemberEmail})`
                      : 'Envie um convite por email para um novo membro da equipe'
                    }
                  </DialogDescription>
                </DialogHeader>
                
                {inviteLink ? (
                  <div className="space-y-4 mt-4">
                    <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                      <Input
                        value={inviteLink}
                        readOnly
                        className="flex-1 text-xs bg-transparent border-0 focus-visible:ring-0"
                      />
                      <Button 
                        size="sm" 
                        variant="outline" 
                        onClick={handleCopyInviteLink}
                        className="shrink-0"
                      >
                        {linkCopied ? (
                          <Check className="h-4 w-4 text-green-500" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      O usuário poderá clicar no link para definir a senha e acessar o sistema pela primeira vez.
                    </p>
                    <Button 
                      onClick={() => handleCloseInviteDialog(false)} 
                      className="w-full"
                    >
                      Fechar
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4 mt-4">
                    <div className="space-y-2">
                      <Label>Nome Completo</Label>
                      <Input
                        value={newMemberName}
                        onChange={(e) => setNewMemberName(e.target.value)}
                        placeholder="João Silva"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Email</Label>
                      <Input
                        type="email"
                        value={newMemberEmail}
                        onChange={(e) => setNewMemberEmail(e.target.value)}
                        placeholder="joao@example.com"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Papel</Label>
                      <Select value={newMemberRole} onValueChange={(v: 'manager' | 'sales_rep') => setNewMemberRole(v)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sales_rep">
                            <div className="flex items-center gap-2">
                              <User className="h-4 w-4" />
                              Sales Rep
                            </div>
                          </SelectItem>
                          <SelectItem value="manager">
                            <div className="flex items-center gap-2">
                              <Crown className="h-4 w-4" />
                              Manager
                            </div>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button onClick={handleAddTeamMember} className="w-full" disabled={isSubmitting}>
                      {isSubmitting ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Criando Convite...
                        </>
                      ) : (
                        <>
                          <Send className="mr-2 h-4 w-4" />
                          Criar Convite
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </DialogContent>
            </Dialog>
          )}
        </div>

        {/* Calendar Integration Alert */}
        {!currentUserCalendarConnected && (
          <Alert className="border-primary/20 bg-primary/5">
            <Info className="h-4 w-4" />
            <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <span className="font-medium">Conecte seu Google Calendar</span>
                <span className="text-muted-foreground ml-1">
                  para mostrar disponibilidade real ao agendar reuniões.
                </span>
              </div>
              <Button 
                size="sm" 
                onClick={handleConnectCalendar}
                disabled={isConnectingCalendar}
              >
                {isConnectingCalendar ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Conectando...
                  </>
                ) : (
                  <>
                    <Calendar className="mr-2 h-4 w-4" />
                    Conectar Calendário
                  </>
                )}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* Stats Header */}
        <TeamStatsHeader
          pendingCount={pendingCount}
          membersCount={allTeamMembers.length}
          clientsCount={contextClients.length}
          companiesCount={companiesCount}
          meetingsCount={meetingsCount}
          activeView={activeView}
          onViewChange={handleViewChange}
          isOwner={canApprove}
        />

        {/* Content Area */}
        <div className="min-h-[400px]">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <>
              {/* Pending Approvals */}
              {activeView === 'pending' && canApprove && (
                <PendingApprovalsList onApprovalComplete={fetchData} />
              )}

              {/* All Members */}
              {activeView === 'all' && (
                <TeamMembersList
                  members={allTeamMembers}
                  pendingInvites={pendingInvites}
                  currentUserId={user?.id}
                  isManager={isManager}
                  isOwner={isOwner}
                  isConnectingCalendar={isConnectingCalendar}
                  onConnectCalendar={handleConnectCalendar}
                  onEditRole={openEditRoleDialog}
                  onGeneratePasswordLink={handleGeneratePasswordLink}
                  isGeneratingLink={isGeneratingPasswordLink}
                  onViewAs={handleViewAs}
                  onToggleActive={handleToggleActive}
                />
              )}

              {/* Client Team */}
              {activeView === 'client' && (
                <ClientTeamView
                  clients={contextClients.map(c => ({ id: c.id, name: c.name }))}
                  selectedClientId={viewClientId}
                  onClientChange={setViewClientId}
                  teamMembers={teamMembers}
                  expectations={expectations}
                  isManager={isManager}
                  onUnassignUser={handleUnassignUser}
                  onAssignClick={() => setIsAssignDialogOpen(true)}
                  onSendExpectationClick={() => setIsExpectationDialogOpen(true)}
                />
              )}

              {/* Company View */}
              {activeView === 'companies' && isManager && (
                <AggregatedCompanyView
                  key={companyViewKey}
                  clients={contextClients.map(c => ({ id: c.id, name: c.name }))}
                  salesReps={allTeamMembers.map(m => ({
                    id: m.id,
                    full_name: m.full_name || m.email,
                    email: m.email,
                    is_calendar_connected: m.is_calendar_connected || false
                  }))}
                  onDataChange={() => setCompanyViewKey(k => k + 1)}
                  onCompaniesLoad={(count) => setCompaniesCount(count)}
                />
              )}

              {/* Meetings View */}
              {activeView === 'meetings' && (
                <div className="space-y-6">
                  <RepMeetingsTracker
                    salesReps={allTeamMembers.map(m => ({
                      id: m.id,
                      full_name: m.full_name || m.email
                    }))}
                    clients={contextClients.map(c => ({ id: c.id, name: c.name }))}
                  />
                  
                  {/* Status Change Logs */}
                  {isManager && (
                    <MeetingStatusLogsView limit={30} />
                  )}
                </div>
              )}

              {/* Assignments View */}
              {activeView === 'assignments' && isManager && (
                <ClientAssignmentsManager
                  clients={contextClients.map(c => ({ id: c.id, name: c.name }))}
                  teamMembers={allTeamMembers}
                />
              )}
            </>
          )}
        </div>

        {/* Assign User Dialog */}
        <Dialog open={isAssignDialogOpen} onOpenChange={setIsAssignDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Atribuir Membro</DialogTitle>
              <DialogDescription>
                Adicione um usuário ao cliente
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div className="space-y-2">
                <Label>Selecionar Usuário</Label>
                <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha um usuário" />
                  </SelectTrigger>
                  <SelectContent>
                    {allUsers
                      .filter(u => !teamMembers.find(tm => tm.id === u.id))
                      .map(u => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.full_name || u.email}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <Button onClick={handleAssignUser} className="w-full" disabled={isSubmitting || !selectedUserId}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Atribuindo...
                  </>
                ) : (
                  'Atribuir ao Cliente'
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Send Expectation Dialog */}
        <Dialog open={isExpectationDialogOpen} onOpenChange={setIsExpectationDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Enviar Expectativa</DialogTitle>
              <DialogDescription>
                Defina expectativas para um membro
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div className="space-y-2">
                <Label>Para</Label>
                <Select value={expectationTo} onValueChange={setExpectationTo}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o membro" />
                  </SelectTrigger>
                  <SelectContent>
                    {salesReps.map(rep => (
                      <SelectItem key={rep.id} value={rep.id}>
                        {rep.full_name || rep.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Início do Período</Label>
                  <Input
                    type="date"
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Fim do Período</Label>
                  <Input
                    type="date"
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Mensagem</Label>
                <Textarea
                  placeholder="Esta semana espero que você foque em..."
                  value={expectationMessage}
                  onChange={(e) => setExpectationMessage(e.target.value)}
                  rows={4}
                />
              </div>
              <Button onClick={handleSendExpectation} className="w-full" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" />
                    Enviar Expectativa
                  </>
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Edit Member Dialog */}
        <Dialog open={isEditRoleDialogOpen} onOpenChange={setIsEditRoleDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Editar</DialogTitle>
              <DialogDescription>
                Edite as informações de {editingMember?.full_name || editingMember?.email}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div className="space-y-2">
                <Label>Nome</Label>
                <Input
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  placeholder="Nome completo"
                />
              </div>

              <div className="space-y-2">
                <Label>E-mail</Label>
                <Input
                  type="email"
                  value={editingEmail}
                  onChange={(e) => setEditingEmail(e.target.value)}
                  placeholder="usuario@email.com"
                />
              </div>

              <div className="space-y-2">
                <Label>Data de aniversário</Label>
                <Input
                  value={editingBirthday}
                  onChange={(e) => handleBirthdayChange(e.target.value)}
                  placeholder="DD/MM"
                  inputMode="numeric"
                  maxLength={5}
                />
                <p className="text-xs text-muted-foreground">
                  Apenas dia e mês, no formato DD/MM.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Role</Label>
                {editingMember?.roles.includes('owner') ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground border rounded-md px-3 py-2">
                    <Shield className="h-4 w-4 text-purple-600" />
                    Owner (não editável)
                  </div>
                ) : (
                  <Select
                    value={editingRole}
                    onValueChange={(v: 'manager' | 'sales_rep' | 'developer') => setEditingRole(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sales_rep">
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4" />
                          Sales Rep
                        </div>
                      </SelectItem>
                      <SelectItem value="manager">
                        <div className="flex items-center gap-2">
                          <Crown className="h-4 w-4" />
                          Manager
                        </div>
                      </SelectItem>
                      <SelectItem value="developer">
                        <div className="flex items-center gap-2">
                          <Shield className="h-4 w-4" />
                          Developer
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="flex items-center justify-between rounded-md border px-3 py-2">
                <div>
                  <Label>Status</Label>
                  <p className="text-xs text-muted-foreground">
                    {editingActive ? 'Usuário ativo' : 'Usuário desligado'}
                  </p>
                </div>
                <Switch
                  checked={editingActive}
                  onCheckedChange={setEditingActive}
                  disabled={editingMember?.id === user?.id || editingMember?.roles.includes('owner')}
                  className={editingActive ? 'data-[state=checked]:bg-green-500' : ''}
                />
              </div>

              <div className="flex items-center justify-between rounded-md border px-3 py-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <Label>Calendário</Label>
                    <p className="text-xs text-muted-foreground">
                      {editingMember?.is_calendar_connected ? 'Google Calendar conectado' : 'Não conectado'}
                    </p>
                  </div>
                </div>
                {editingMember?.is_calendar_connected ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-destructive border-destructive/30 hover:bg-destructive/10"
                    onClick={() => editingMember && handleDisconnectCalendar(editingMember)}
                    disabled={isSubmitting}
                  >
                    <Unlink className="mr-1 h-4 w-4" />
                    Desconectar
                  </Button>
                ) : editingMember?.id === user?.id ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleConnectCalendar}
                    disabled={isConnectingCalendar}
                  >
                    <Calendar className="mr-1 h-4 w-4" />
                    Conectar
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">Gerenciado pelo próprio usuário</span>
                )}
              </div>

              <Button onClick={handleSaveMember} className="w-full" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  'Salvar Alterações'
                )}
              </Button>

              {editingMember?.id !== user?.id && !editingMember?.roles.includes('owner') && (
                <Button
                  variant="outline"
                  className="w-full text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={() => setIsDeleteMemberConfirmOpen(true)}
                  disabled={isSubmitting}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Apagar Usuário
                </Button>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Delete Member Confirmation */}
        <AlertDialog open={isDeleteMemberConfirmOpen} onOpenChange={setIsDeleteMemberConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apagar usuário?</AlertDialogTitle>
              <AlertDialogDescription>
                Tem certeza que deseja apagar permanentemente "{editingMember?.full_name || editingMember?.email}"?
                Esta ação remove o usuário, suas roles e atribuições, e não pode ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isSubmitting}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => { e.preventDefault(); handleDeleteMember(); }}
                disabled={isSubmitting}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Apagando...
                  </>
                ) : (
                  'Apagar'
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Password Link Dialog */}
        <Dialog open={isPasswordLinkDialogOpen} onOpenChange={setIsPasswordLinkDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Key className="h-5 w-5" />
                Link de Acesso
              </DialogTitle>
              <DialogDescription>
                Envie este link para {passwordLinkMember?.full_name || passwordLinkMember?.email} definir/redefinir a senha
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              {passwordLink ? (
                <>
                  <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
                    <Input
                      value={passwordLink}
                      readOnly
                      className="flex-1 text-xs bg-transparent border-0 focus-visible:ring-0"
                    />
                    <Button 
                      size="sm" 
                      variant="outline" 
                      onClick={handleCopyPasswordLink}
                      className="shrink-0"
                    >
                      {passwordLinkCopied ? (
                        <Check className="h-4 w-4 text-green-500" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    ⓘ Este link expira em 24 horas
                  </p>
                </>
              ) : (
                <div className="flex items-center justify-center py-4">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              )}
              <Button 
                onClick={() => setIsPasswordLinkDialogOpen(false)} 
                className="w-full"
              >
                Fechar
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
