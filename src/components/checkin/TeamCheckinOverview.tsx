// @ts-nocheck
import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
// Aliasado: "Calendar" ja e o icone do lucide-react neste arquivo.
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { exportCheckinsToExcel, type CheckinExportScope } from "@/lib/exportCheckinsToExcel";
import { toast } from "sonner";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import {
  Users, Sun, Moon, Check, X, HelpCircle, ChevronLeft, ChevronRight,
  Calendar, Activity, Clock, AlertCircle, RefreshCw, Filter, ChevronsUpDown,
  Download
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { format, startOfMonth, endOfMonth, subMonths, addMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useAuth } from "@/contexts/AuthContext";
import { useRoleSimulationInject } from "@/hooks/useRoleSimulationInject";
import { CheckinLogsView } from "./CheckinLogsView";
import {
  CHECKIN_CORE_ROLES, CHECKIN_ROLE_LABELS, CHECKIN_TEAM_ROLES, fetchCheckinTeamRoles,
} from "@/lib/checkinTeam";

const CHECKIN_ELIGIBLE_ROLES = CHECKIN_TEAM_ROLES as unknown as string[];

const ROLE_LABELS = CHECKIN_ROLE_LABELS;

interface Profile {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
}

interface TodayCheckin {
  user_id: string;
  client_id: string;
  client_name?: string;
  checkin_at: string | null;
  checkout_at: string | null;
  checkin_can_achieve: boolean | null;
  daily_meetings_target: number;
  daily_revenue_target: number;
  daily_orders_target: number | null;
  checkout_meetings_achieved: number | null;
  checkout_revenue_achieved: number | null;
  checkout_orders_achieved: number | null;
}

interface PeriodLog {
  id: string;
  log_date: string;
  user_id: string;
  client_id: string;
  client_name?: string;
  checkin_at: string | null;
  checkout_at: string | null;
  checkin_can_achieve: boolean | null;
  daily_meetings_target: number;
  daily_revenue_target: number;
  checkout_meetings_achieved: number | null;
  checkout_revenue_achieved: number | null;
  // Colunas legadas reaproveitadas pelo produto:
  //   orders  -> "Leads Validados"
  //   revenue -> "Atividades"  (ver CheckinLogsView: daily_revenue_target e
  //              rotulado "Meta Atividades"). As colunas activities_* existem
  //              no schema mas estao mortas: zero linhas preenchidas.
  daily_orders_target: number | null;
  checkout_orders_achieved: number | null;
}

interface TeamCheckinOverviewProps {
  clientId?: string; // Now optional - if not provided, shows all clients
}

// Colunas de atividade sao TEXT no banco (guardam numero) e as demais podem
// vir null — normaliza tudo para numero.
function toNum(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}

// Indicador de meta x alcancado do resumo do periodo.
function PeriodGoalStat({ label, achieved, target }: { label: string; achieved: number; target: number }) {
  const pct = target > 0 ? Math.round((achieved / target) * 100) : null;
  const hitGoal = target > 0 && achieved >= target;
  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold leading-tight">
        {achieved}
        <span className="text-sm font-normal text-muted-foreground"> / {target} meta</span>
      </p>
      <p className={cn('text-xs', hitGoal ? 'text-success' : 'text-muted-foreground')}>
        {pct === null ? 'sem meta definida' : `${pct}% da meta`}
      </p>
    </div>
  );
}

// Indicador de horario medio (check-in / check-out) do periodo.
function PeriodTimeStat({ label, value, sample }: { label: string; value: string; sample: number }) {
  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold leading-tight">{value}</p>
      <p className="text-xs text-muted-foreground">
        {sample === 0 ? 'sem registros' : `média de ${sample} ${sample === 1 ? 'registro' : 'registros'}`}
      </p>
    </div>
  );
}

export function TeamCheckinOverview({ clientId }: TeamCheckinOverviewProps) {
  const { effectiveIsOwner, effectiveIsManager } = useAuth();
  const canViewAllUsers = effectiveIsOwner || effectiveIsManager;
  const [rawUsers, setUsers] = useState<Profile[]>([]);
  const [todayCheckins, setTodayCheckins] = useState<Map<string, TodayCheckin[]>>(new Map());
  const [clients, setClients] = useState<Map<string, string>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<Profile | null>(null);
  const [showHistoryDialog, setShowHistoryDialog] = useState(false);

  // --- Filters (Visão Geral) ---
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  // Multi-seleção de membros — array vazio = todos os membros
  const [filterUserIds, setFilterUserIds] = useState<string[]>([]);
  const [userPickerOpen, setUserPickerOpen] = useState(false);
  const [filterRole, setFilterRole] = useState<string>("all");
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [userRoles, setUserRoles] = useState<Map<string, string[]>>(new Map());
  const [periodLogs, setPeriodLogs] = useState<PeriodLog[]>([]);
  const [isPeriodLoading, setIsPeriodLoading] = useState(false);
  // startDate/endDate seguem em 'yyyy-MM-dd' (formato que vai direto para a
  // query em log_date). A exibicao e sempre dd/MM/yyyy — o input nativo type=date
  // renderizava no locale do navegador (en-US mostrava MM/DD/AAAA).
  // Meio-dia evita o deslocamento de fuso ao converter para Date.
  const toDate = (s: string) => (s ? new Date(`${s}T12:00:00`) : undefined);
  const toDateStr = (d: Date) => format(d, 'yyyy-MM-dd');
  const formatBR = (s: string) =>
    s ? format(toDate(s)!, 'dd/MM/yyyy', { locale: ptBR }) : 'Selecione';

  // Resumo do periodo exibido abaixo do titulo do card "Check-ins do Periodo".
  // Metas e realizados sao somados sobre TODOS os check-ins que passaram nos
  // filtros; as medias de horario consideram apenas os logs que tem o
  // respectivo horario preenchido (quem nao fez check-out nao puxa a media).
  const periodSummary = useMemo(() => {
    const sum = (pick: (l: PeriodLog) => unknown) =>
      periodLogs.reduce((acc, l) => acc + toNum(pick(l)), 0);

    const avgTime = (pick: (l: PeriodLog) => string | null) => {
      const minutes = periodLogs
        .map(pick)
        .filter(Boolean)
        .map(ts => {
          const d = new Date(ts as string);
          return d.getHours() * 60 + d.getMinutes();
        });
      if (minutes.length === 0) return { value: '--:--', sample: 0 };
      const avg = Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length);
      const hh = String(Math.floor(avg / 60)).padStart(2, '0');
      const mm = String(avg % 60).padStart(2, '0');
      return { value: `${hh}:${mm}`, sample: minutes.length };
    };

    return {
      meetings: { target: sum(l => l.daily_meetings_target), achieved: sum(l => l.checkout_meetings_achieved) },
      leads: { target: sum(l => l.daily_orders_target), achieved: sum(l => l.checkout_orders_achieved) },
      // "Atividades" vive nas colunas legadas de revenue — foram reaproveitadas
      // no produto (ver CheckinLogsView, que rotula daily_revenue_target como
      // "Meta Atividades"). As colunas activities_* estao mortas: zero linhas
      // preenchidas em producao.
      activities: { target: sum(l => l.daily_revenue_target), achieved: sum(l => l.checkout_revenue_achieved) },
      checkin: avgTime(l => l.checkin_at),
      checkout: avgTime(l => l.checkout_at),
    };
  }, [periodLogs]);

  // Inject simulated user into users list
  const users = useRoleSimulationInject(rawUsers, CHECKIN_ELIGIBLE_ROLES);

  // Exporta os check-ins ja filtrados (mesmo conjunto exibido no card).
  const handleExport = (scope: CheckinExportScope) => {
    if (periodLogs.length === 0) {
      toast.error('Nenhum check-in no período para exportar');
      return;
    }
    try {
      exportCheckinsToExcel({
        logs: periodLogs,
        scope,
        startDate,
        endDate,
        resolveUserName: userId => {
          const member = users.find(u => u.id === userId);
          return member?.full_name || member?.email || 'Desconhecido';
        },
      });
      toast.success(
        scope === 'main'
          ? 'Planilha de metas principais gerada'
          : 'Planilha completa gerada',
      );
    } catch (error) {
      console.error('Erro ao exportar check-ins:', error);
      toast.error('Erro ao gerar a planilha');
    }
  };

  useEffect(() => {
    fetchClientsAndData();
  }, [clientId, canViewAllUsers]);

  const fetchClientsAndData = async () => {
    setIsLoading(true);
    
    // Fetch clients first
    const { data: clientsData } = await supabase
      .from('clients')
      .select('id, name')
      .eq('is_active', true as any);
    
    const clientMap = new Map<string, string>();
    if (clientsData) {
      clientsData.forEach(c => clientMap.set(c.id, c.name));
      setClients(clientMap);
    }

    // Pass clientMap directly to avoid race condition
    await fetchUsersAndCheckins(clientMap);
  };

  const fetchUsersAndCheckins = async (clientMap?: Map<string, string>) => {
    // Use passed clientMap or fallback to state
    const effectiveClients = clientMap || clients;
    
    // Quem entra no painel: sales_rep e developer sempre, gestor e owner só com
    // check-in habilitado. Ver src/lib/checkinTeam.ts.
    const rolesMap = await fetchCheckinTeamRoles();
    const eligibleIds = [...rolesMap.keys()];
    const eligibleIdsSet = new Set(eligibleIds);
    setUserRoles(rolesMap);
    
    // Fetch users
    let profileList: Profile[] = [];

    // Owners and managers can see all approved eligible users
    if (canViewAllUsers) {
      if (eligibleIds.length > 0) {
        const { data } = await supabase
          .from('profiles')
          .select('id, full_name, email, avatar_url')
          .eq('is_approved', true as any)
          .eq('is_active', 'true')
          .in('id', eligibleIds);
        profileList = data || [];
      }
    } else if (clientId) {
      const { data: assignmentData } = await supabase
        .from('client_user_assignments')
        .select('user_id')
        .eq('client_id', clientId);

      if (assignmentData) {
        const assignedIds = assignmentData.map(a => a.user_id).filter(id => eligibleIdsSet.has(id));
        if (assignedIds.length > 0) {
          const { data } = await supabase
            .from('profiles')
            .select('id, full_name, email, avatar_url')
            .eq('is_approved', true as any)
            .eq('is_active', 'true')
            .in('id', assignedIds);
          profileList = data || [];
        }
      }
    }

    setUsers(profileList);

    // Fetch today's check-ins for all users (regardless of client)
    const today = format(new Date(), 'yyyy-MM-dd');
    const userIds = profileList.map(p => p.id);

    if (userIds.length > 0) {
      let query = supabase
        .from('daily_checkin_logs')
        .select('*')
        .eq('log_date', today)
        .in('user_id', userIds);

      // Para managers/owners, mostrar todos os clientes
      // Apenas filtra por cliente se não for manager/owner
      if (clientId && !canViewAllUsers) {
        query = query.eq('client_id', clientId);
      }

      const { data: checkinData } = await query;

      // Group check-ins by user (a user can have multiple check-ins for different clients)
      const checkinMap = new Map<string, TodayCheckin[]>();
      checkinData?.forEach(log => {
        const checkin = log as TodayCheckin;
        // Use effectiveClients instead of state to avoid race condition
        checkin.client_name = effectiveClients.get(log.client_id) || 'Cliente';
        
        if (!checkinMap.has(log.user_id)) {
          checkinMap.set(log.user_id, []);
        }
        checkinMap.get(log.user_id)!.push(checkin);
      });
      setTodayCheckins(checkinMap);
    }

    setIsLoading(false);
  };

  // Fetch check-in logs for the selected period (Name + Role + custom date range)
  const fetchPeriodLogs = async () => {
    // Resolve which users are currently visible under the Name/Role filters
    const targetUsers = rawUsers.filter(u => {
      if (filterUserIds.length > 0 && !filterUserIds.includes(u.id)) return false;
      if (filterRole !== 'all') {
        const roles = userRoles.get(u.id) || [];
        if (!roles.includes(filterRole)) return false;
      }
      return true;
    });
    const targetIds = targetUsers.map(u => u.id);

    if (targetIds.length === 0 || !startDate || !endDate) {
      setPeriodLogs([]);
      return;
    }

    setIsPeriodLoading(true);

    let query = supabase
      .from('daily_checkin_logs')
      .select('*')
      .gte('log_date', startDate)
      .lte('log_date', endDate)
      .in('user_id', targetIds)
      .order('log_date', { ascending: false });

    // Same client visibility rule as today's query
    if (clientId && !canViewAllUsers) {
      query = query.eq('client_id', clientId);
    }

    const { data } = await query;

    const logs: PeriodLog[] = (data || []).map(log => ({
      ...(log as PeriodLog),
      client_name: clients.get(log.client_id) || 'Cliente',
    }));

    setPeriodLogs(logs);
    setIsPeriodLoading(false);
  };

  // Re-fetch the period list whenever a filter changes
  useEffect(() => {
    fetchPeriodLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, filterUserIds, filterRole, rawUsers, userRoles, clientId, canViewAllUsers]);

  const getInitials = (name: string | null, email: string) => {
    if (name) {
      return name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    }
    return email.substring(0, 2).toUpperCase();
  };

  const getUserCheckinStatus = (userCheckins: TodayCheckin[] | undefined) => {
    if (!userCheckins || userCheckins.length === 0) return 'pending';
    
    // Check if all check-ins are completed
    const allCompleted = userCheckins.every(c => c.checkout_at);
    if (allCompleted) return 'completed';
    
    // Check if at least one check-in exists
    const hasCheckin = userCheckins.some(c => c.checkin_at);
    if (hasCheckin) return 'checked-in';
    
    return 'pending';
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <Badge className="bg-green-500">Completo</Badge>;
      case 'checked-in':
        return <Badge className="bg-blue-500">Check-in feito</Badge>;
      default:
        return <Badge variant="secondary">Pendente</Badge>;
    }
  };

  const handleUserClick = (user: Profile) => {
    setSelectedUser(user);
    setShowHistoryDialog(true);
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  // Membros disponíveis no seletor de nomes (respeitando o filtro de cargo), ordenados
  const selectableUsers = [...users]
    .filter(u => filterRole === 'all' || (userRoles.get(u.id) || []).includes(filterRole))
    .sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email));

  // Alterna a seleção de um membro na multi-seleção
  const toggleUserFilter = (userId: string) => {
    setFilterUserIds(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  // Apply Name + Role filters to the displayed team (affects both today's cards and the period list)
  const visibleUsers = users.filter(u => {
    if (filterUserIds.length > 0 && !filterUserIds.includes(u.id)) return false;
    if (filterRole !== 'all') {
      const roles = userRoles.get(u.id) || [];
      if (!roles.includes(filterRole)) return false;
    }
    return true;
  });

  // Group users by status (respecting the active Name/Role filters)
  const completedUsers = visibleUsers.filter(u => getUserCheckinStatus(todayCheckins.get(u.id)) === 'completed');
  const checkedInUsers = visibleUsers.filter(u => getUserCheckinStatus(todayCheckins.get(u.id)) === 'checked-in');
  // "Sem check-in" é uma cobrança, e gestor e owner não são cobrados: o popup
  // automático não persegue eles e o registro é sempre manual. Listá-los aqui
  // todo dia seria um alerta permanente sobre uma obrigação que não existe, e
  // ainda inflaria o contador. Eles aparecem no painel quando registram algo.
  // Quem acumula uma role cobrada (gestor que também é sales_rep) segue sendo.
  const cobradoDeCheckin = (userId: string) => {
    const roles = userRoles.get(userId) || [];
    return roles.some(r => (CHECKIN_CORE_ROLES as readonly string[]).includes(r));
  };

  const pendingUsers = visibleUsers.filter(
    u => getUserCheckinStatus(todayCheckins.get(u.id)) === 'pending' && cobradoDeCheckin(u.id),
  );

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
    <>
      <div className="space-y-6">
        {/* Filters */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Filter className="h-4 w-4" />
              Filtros
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Filtro por Nome (multi-seleção) */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Nome (membro)</Label>
                <Popover open={userPickerOpen} onOpenChange={setUserPickerOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={userPickerOpen}
                      className="w-full justify-between font-normal"
                    >
                      <span className="truncate">
                        {filterUserIds.length === 0
                          ? "Todos os membros"
                          : filterUserIds.length === 1
                            ? (selectableUsers.find(u => u.id === filterUserIds[0])?.full_name
                                || selectableUsers.find(u => u.id === filterUserIds[0])?.email
                                || "1 membro selecionado")
                            : `${filterUserIds.length} membros selecionados`}
                      </span>
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Buscar membro..." />
                      <CommandList>
                        <CommandEmpty>Nenhum membro encontrado</CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            value="todos-os-membros"
                            onSelect={() => {
                              setFilterUserIds([]);
                              setUserPickerOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                filterUserIds.length === 0 ? "opacity-100" : "opacity-0"
                              )}
                            />
                            Todos os membros
                          </CommandItem>
                          {selectableUsers.map(u => {
                            const isSelected = filterUserIds.includes(u.id);
                            return (
                              <CommandItem
                                key={u.id}
                                value={`${u.full_name || ''} ${u.email}`}
                                onSelect={() => toggleUserFilter(u.id)}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    isSelected ? "opacity-100" : "opacity-0"
                                  )}
                                />
                                <span className="truncate">{u.full_name || u.email}</span>
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              {/* Filtro por Role */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Cargo (role)</Label>
                <Select value={filterRole} onValueChange={setFilterRole}>
                  <SelectTrigger>
                    <SelectValue placeholder="Todos os cargos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os cargos</SelectItem>
                    {CHECKIN_ELIGIBLE_ROLES.map(role => (
                      <SelectItem key={role} value={role}>
                        {ROLE_LABELS[role] || role}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Filtro por Período - início */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Data início</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      aria-label="Abrir calendário (data início)"
                      className={cn(
                        'w-full justify-between font-normal',
                        !startDate && 'text-muted-foreground'
                      )}
                    >
                      {formatBR(startDate)}
                      <Calendar className="h-4 w-4 opacity-70" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <CalendarPicker
                      mode="single"
                      locale={ptBR}
                      selected={toDate(startDate)}
                      defaultMonth={toDate(startDate)}
                      disabled={endDate ? { after: toDate(endDate)! } : undefined}
                      onSelect={d => d && setStartDate(toDateStr(d))}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Filtro por Período - fim */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Data fim</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      aria-label="Abrir calendário (data fim)"
                      className={cn(
                        'w-full justify-between font-normal',
                        !endDate && 'text-muted-foreground'
                      )}
                    >
                      {formatBR(endDate)}
                      <Calendar className="h-4 w-4 opacity-70" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <CalendarPicker
                      mode="single"
                      locale={ptBR}
                      selected={toDate(endDate)}
                      defaultMonth={toDate(endDate)}
                      disabled={startDate ? { before: toDate(startDate)! } : undefined}
                      onSelect={d => d && setEndDate(toDateStr(d))}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="bg-green-500/10 border-green-500/20">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-green-500/20 rounded-full">
                  <Check className="h-5 w-5 text-green-500" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{completedUsers.length}</p>
                  <p className="text-sm text-muted-foreground">Check-out completo</p>
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-blue-500/10 border-blue-500/20">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-500/20 rounded-full">
                  <Sun className="h-5 w-5 text-blue-500" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{checkedInUsers.length}</p>
                  <p className="text-sm text-muted-foreground">Aguardando check-out</p>
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-amber-500/10 border-amber-500/20">
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-500/20 rounded-full">
                  <AlertCircle className="h-5 w-5 text-amber-500" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{pendingUsers.length}</p>
                  <p className="text-sm text-muted-foreground">Sem check-in</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* All Team Members */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Equipe - {format(new Date(), "dd 'de' MMMM", { locale: ptBR })}
              </CardTitle>
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => fetchUsersAndCheckins()}
                disabled={isLoading}
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {/* Completed Section */}
              {completedUsers.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-green-600 mb-3 flex items-center gap-2">
                    <Check className="h-4 w-4" />
                    Check-out Completo ({completedUsers.length})
                  </h3>
                  <div className="grid gap-3">
                    {[...completedUsers].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((user) => {
                      const userCheckins = todayCheckins.get(user.id);
                      return (
                        <UserCheckinCard 
                          key={user.id}
                          user={user}
                          checkins={userCheckins}
                          onClick={() => handleUserClick(user)}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Checked-in Section */}
              {checkedInUsers.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-blue-600 mb-3 flex items-center gap-2">
                    <Sun className="h-4 w-4" />
                    Aguardando Check-out ({checkedInUsers.length})
                  </h3>
                  <div className="grid gap-3">
                    {[...checkedInUsers].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((user) => {
                      const userCheckins = todayCheckins.get(user.id);
                      return (
                        <UserCheckinCard 
                          key={user.id}
                          user={user}
                          checkins={userCheckins}
                          onClick={() => handleUserClick(user)}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pending Section */}
              {pendingUsers.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-amber-600 mb-3 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4" />
                    Sem Check-in ({pendingUsers.length})
                  </h3>
                  <div className="grid gap-3">
                    {[...pendingUsers].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map((user) => (
                      <UserCheckinCard 
                        key={user.id}
                        user={user}
                        checkins={undefined}
                        onClick={() => handleUserClick(user)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {visibleUsers.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  Nenhum membro da equipe encontrado
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Period list (filtered by Name + Role + custom date range) */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Check-ins do Período
                <span className="text-sm font-normal text-muted-foreground">
                  ({format(new Date(startDate + 'T12:00:00'), "dd/MM/yyyy", { locale: ptBR })}
                  {endDate !== startDate && ` – ${format(new Date(endDate + 'T12:00:00'), "dd/MM/yyyy", { locale: ptBR })}`})
                </span>
              </CardTitle>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0 gap-2"
                    disabled={isPeriodLoading || periodLogs.length === 0}
                  >
                    <Download className="h-4 w-4" />
                    Extrair planilha
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuItem onClick={() => handleExport('main')}>
                    <div>
                      <p className="text-sm">Extrair metas principais</p>
                      <p className="text-xs text-muted-foreground">
                        Reuniões, Leads Validados, Atividades e horários
                      </p>
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleExport('full')}>
                    <div>
                      <p className="text-sm">Extrair todas as metas</p>
                      <p className="text-xs text-muted-foreground">
                        Inclui submetas, metas personalizadas e tarefas
                      </p>
                    </div>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Resumo do periodo: metas x alcancado + horarios medios */}
            {!isPeriodLoading && periodLogs.length > 0 && (
              <div className="grid grid-cols-2 gap-3 pt-3 md:grid-cols-5">
                <PeriodTimeStat
                  label="Média check-in"
                  value={periodSummary.checkin.value}
                  sample={periodSummary.checkin.sample}
                />
                <PeriodTimeStat
                  label="Média check-out"
                  value={periodSummary.checkout.value}
                  sample={periodSummary.checkout.sample}
                />
                <PeriodGoalStat
                  label="Reuniões Marcadas"
                  achieved={periodSummary.meetings.achieved}
                  target={periodSummary.meetings.target}
                />
                <PeriodGoalStat
                  label="Leads Validados"
                  achieved={periodSummary.leads.achieved}
                  target={periodSummary.leads.target}
                />
                <PeriodGoalStat
                  label="Atividades"
                  achieved={periodSummary.activities.achieved}
                  target={periodSummary.activities.target}
                />
              </div>
            )}
          </CardHeader>
          <CardContent>
            {isPeriodLoading ? (
              <div className="text-center py-8 text-muted-foreground">Carregando...</div>
            ) : periodLogs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                Nenhum check-in encontrado para os filtros selecionados
              </div>
            ) : (
              <div className="space-y-4">
                {Object.entries(
                  periodLogs.reduce((acc, log) => {
                    (acc[log.log_date] ||= []).push(log);
                    return acc;
                  }, {} as Record<string, PeriodLog[]>)
                ).map(([date, dateLogs]) => (
                  <div key={date} className="space-y-2">
                    <h3 className="font-semibold text-sm text-muted-foreground border-b pb-1">
                      {format(new Date(date + 'T12:00:00'), "EEEE, dd 'de' MMMM", { locale: ptBR })}
                    </h3>
                    {dateLogs.map(log => {
                      const member = users.find(u => u.id === log.user_id);
                      const memberName = member?.full_name || member?.email || 'Desconhecido';
                      return (
                        <div key={log.id} className="border rounded-lg p-4 flex items-center justify-between gap-4 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="secondary" className="bg-primary/10 text-primary">
                              {memberName}
                            </Badge>
                            <Badge variant="outline" className="bg-muted">
                              {log.client_name}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-4 flex-wrap">
                            <div className="text-center min-w-[60px]">
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Sun className="h-3 w-3" />
                                Check-in
                              </div>
                              <p className="text-sm font-medium">
                                {log.checkin_at ? format(new Date(log.checkin_at), 'HH:mm') : '--:--'}
                              </p>
                            </div>
                            <div className="text-center min-w-[60px]">
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Moon className="h-3 w-3" />
                                Check-out
                              </div>
                              <p className="text-sm font-medium">
                                {log.checkout_at ? format(new Date(log.checkout_at), 'HH:mm') : '--:--'}
                              </p>
                            </div>
                            {log.checkout_at && (
                              // Mesma ordem e mesmas fontes dos cards de resumo
                              // do topo (Reuniões, Leads Validados, Atividades).
                              // grid-cols-3: os tres indicadores com largura e
                              // altura iguais, independente do rotulo.
                              <div className="grid grid-cols-3 gap-2 text-xs">
                                <div className="flex flex-col justify-center text-center px-2 py-1 bg-muted rounded">
                                  <div className="text-muted-foreground">Reuniões</div>
                                  <div className="font-semibold">
                                    {toNum(log.checkout_meetings_achieved)}/{toNum(log.daily_meetings_target)}
                                  </div>
                                </div>
                                <div className="flex flex-col justify-center text-center px-2 py-1 bg-muted rounded">
                                  <div className="text-muted-foreground">Leads Validados</div>
                                  <div className="font-semibold">
                                    {toNum(log.checkout_orders_achieved)}/{toNum(log.daily_orders_target)}
                                  </div>
                                </div>
                                <div className="flex flex-col justify-center text-center px-2 py-1 bg-muted rounded">
                                  <div className="text-muted-foreground">Atividades</div>
                                  <div className="font-semibold">
                                    {toNum(log.checkout_revenue_achieved)}/{toNum(log.daily_revenue_target)}
                                  </div>
                                </div>
                              </div>
                            )}
                            {!log.checkin_at && (
                              <Badge variant="secondary">Sem check-in</Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* History Dialog - Show all check-ins for the user, not filtered by client */}
      <Dialog open={showHistoryDialog} onOpenChange={setShowHistoryDialog}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <Avatar className="h-8 w-8">
                <AvatarImage src={selectedUser?.avatar_url || undefined} />
                <AvatarFallback>
                  {selectedUser ? getInitials(selectedUser.full_name, selectedUser.email) : '??'}
                </AvatarFallback>
              </Avatar>
              <span>Histórico - {selectedUser?.full_name || selectedUser?.email}</span>
            </DialogTitle>
          </DialogHeader>
          
          {selectedUser && (
            <CheckinLogsView 
              userId={selectedUser.id}
              // Don't pass clientId to show all client check-ins
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Sub-component for user card - updated to handle multiple check-ins
interface UserCheckinCardProps {
  user: Profile;
  checkins: TodayCheckin[] | undefined;
  onClick: () => void;
}

function UserCheckinCard({ user, checkins, onClick }: UserCheckinCardProps) {
  const getInitials = (name: string | null, email: string) => {
    if (name) {
      return name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
    }
    return email.substring(0, 2).toUpperCase();
  };

  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return '--:--';
    return format(new Date(dateStr), 'HH:mm');
  };

  // Get primary check-in (first one or completed one)
  const primaryCheckin = checkins?.[0];
  const hasMultipleClients = checkins && checkins.length > 1;

  return (
    <button
      onClick={onClick}
      className="w-full text-left border rounded-lg p-4 hover:bg-muted/50 transition-colors flex items-center justify-between gap-4"
    >
      <div className="flex items-center gap-3">
        <Avatar className="h-10 w-10">
          <AvatarImage src={user.avatar_url || undefined} />
          <AvatarFallback>{getInitials(user.full_name, user.email)}</AvatarFallback>
        </Avatar>
        <div>
          <p className="font-medium">{user.full_name || user.email}</p>
          <p className="text-xs text-muted-foreground">{user.email}</p>
          {/* Show client badges for multiple clients */}
          {hasMultipleClients && (
            <div className="flex gap-1 mt-1 flex-wrap">
              {checkins.map(c => (
                <Badge key={c.client_id} variant="outline" className="text-[10px] h-5">
                  {c.client_name}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4">
        {primaryCheckin ? (
          <>
            {/* Check-in time */}
            <div className="text-center min-w-[60px]">
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Sun className="h-3 w-3" />
                Check-in
              </div>
              <p className="text-sm font-medium">{formatTime(primaryCheckin.checkin_at)}</p>
            </div>

            {/* Check-out time */}
            <div className="text-center min-w-[60px]">
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Moon className="h-3 w-3" />
                Check-out
              </div>
              <p className="text-sm font-medium">{formatTime(primaryCheckin.checkout_at)}</p>
            </div>

            {/* Can achieve */}
            {primaryCheckin.checkin_can_achieve !== null && (
              <div className="min-w-[80px]">
                {primaryCheckin.checkin_can_achieve ? (
                  <Badge className="bg-green-500 gap-1">
                    <Check className="h-3 w-3" />
                    Confiante
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="gap-1">
                    <X className="h-3 w-3" />
                    Difícil
                  </Badge>
                )}
              </div>
            )}

            {/* Results summary - aggregate if multiple clients */}
            {/* grid-cols-3 mantem os tres indicadores com a mesma largura e
                altura, independente do tamanho de cada rotulo. */}
            {primaryCheckin.checkout_at && (
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="flex flex-col justify-center text-center px-2 py-1 bg-muted rounded">
                  <div className="text-muted-foreground">Reuniões Marcadas</div>
                  <div className="font-semibold">
                    {checkins?.reduce((sum, c) => sum + (c.checkout_meetings_achieved || 0), 0) || 0}/
                    {checkins?.reduce((sum, c) => sum + c.daily_meetings_target, 0) || 0}
                  </div>
                </div>
                <div className="flex flex-col justify-center text-center px-2 py-1 bg-muted rounded">
                  <div className="text-muted-foreground">Leads Validados</div>
                  <div className="font-semibold">
                    {checkins?.reduce((sum, c) => sum + toNum(c.checkout_orders_achieved), 0) || 0}/
                    {checkins?.reduce((sum, c) => sum + toNum(c.daily_orders_target), 0) || 0}
                  </div>
                </div>
                <div className="flex flex-col justify-center text-center px-2 py-1 bg-muted rounded">
                  <div className="text-muted-foreground">Atividades</div>
                  <div className="font-semibold">
                    {checkins?.reduce((sum, c) => sum + (c.checkout_revenue_achieved || 0), 0) || 0}/
                    {checkins?.reduce((sum, c) => sum + c.daily_revenue_target, 0) || 0}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <Badge variant="secondary">Sem check-in</Badge>
        )}

        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </div>
    </button>
  );
}
