import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Pencil, Plus, Users, DollarSign, TrendingUp, ChevronLeft, ChevronRight, Calendar, PieChart } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { format, subMonths, addMonths, startOfMonth, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { PersonnelCostDialog } from './PersonnelCostDialog';
import { PersonnelAllocationDialog } from './PersonnelAllocationDialog';
import { getErrorMessage, type FinancialDatabase } from './financialDatabase';

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
}

interface PersonnelCost {
  id: string;
  user_id: string;
  fixed_salary: number;
  benefits: number;
  other_fixed_costs: number;
  notes: string | null;
  effective_from: string;
  profile?: Profile;
}

interface CommissionData {
  user_id: string;
  total: number;
}

interface ClientRef {
  id: string;
  name: string;
}

interface PersonnelAllocationRow {
  user_id: string;
  client_id: string;
  allocation_percent: number;
  effective_from: string;
}

const db = supabase as unknown as FinancialDatabase;

export function PersonnelCostsTab() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [personnelCosts, setPersonnelCosts] = useState<PersonnelCost[]>([]);
  const [commissions, setCommissions] = useState<CommissionData[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedCost, setSelectedCost] = useState<PersonnelCost | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [clients, setClients] = useState<ClientRef[]>([]);
  const [allocByUser, setAllocByUser] = useState<Record<string, number>>({});
  const [allocDialogOpen, setAllocDialogOpen] = useState(false);
  const [allocProfile, setAllocProfile] = useState<Profile | null>(null);

  const monthStart = startOfMonth(selectedDate);
  const monthEnd = endOfMonth(selectedDate);

  useEffect(() => {
    fetchData();
  }, [selectedDate]);

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch all active profiles
      const { data: profilesData, error: profilesError } = await db
        .from<Profile>('profiles')
        .select('id, email, full_name')
        .eq('is_approved', true)
        .order('full_name');

      if (profilesError) throw profilesError;
      setProfiles(profilesData || []);

      // Fetch personnel costs
      const { data: costsData, error: costsError } = await supabase
        .from('personnel_costs')
        .select('*')
        .order('effective_from', { ascending: false });

      if (costsError) throw costsError;
      setPersonnelCosts(costsData || []);

      // Fetch active clients (para o editor de alocação).
      const { data: clientsData } = await db
        .from<ClientRef>('clients')
        .select('id, name')
        .eq('is_active', true)
        .order('name');
      setClients(clientsData || []);

      // Fetch allocations vigentes (maior effective_from <= fim do mês) por usuário.
      const monthEndStr = format(monthEnd, 'yyyy-MM-dd');
      const { data: allocData } = await db
        .from<PersonnelAllocationRow>('personnel_client_allocations')
        .select('user_id, client_id, allocation_percent, effective_from')
        .lte('effective_from', monthEndStr)
        .order('effective_from', { ascending: false });
      const latestByUserClient: Record<string, number> = {};
      const seen = new Set<string>();
      (allocData || []).forEach((row) => {
        const key = `${row.user_id}|${row.client_id}`;
        if (seen.has(key)) return;
        seen.add(key);
        latestByUserClient[row.user_id] = (latestByUserClient[row.user_id] || 0) + (Number(row.allocation_percent) || 0);
      });
      setAllocByUser(latestByUserClient);

      // Fetch commissions from meetings for current month (sales commissions)
      const { data: meetingsData, error: meetingsError } = await supabase
        .from('meetings')
        .select('scheduled_by_user_id, closing_sales_rep_id, sale_commission_amount')
        .gte('scheduled_at', monthStart.toISOString())
        .lte('scheduled_at', monthEnd.toISOString())
        .not('sale_commission_amount', 'is', null);

      if (meetingsError) throw meetingsError;

      // Calculate commissions per user
      const commissionMap: Record<string, number> = {};
      
      // Sale commissions → attributed to closing_sales_rep_id (fallback: scheduled_by_user_id)
      meetingsData?.forEach((meeting) => {
        const closingRep = meeting.closing_sales_rep_id || meeting.scheduled_by_user_id;
        if (closingRep) {
          commissionMap[closingRep] = (commissionMap[closingRep] || 0) + 
            (Number(meeting.sale_commission_amount) || 0);
        }
      });

      // Fetch booking commissions (R$ 5 per completed meeting) → attributed to performer_user_id
      const { data: allMeetings, error: allMeetingsError } = await supabase
        .from('meetings')
        .select('performer_user_id')
        .gte('scheduled_at', monthStart.toISOString())
        .lte('scheduled_at', monthEnd.toISOString())
        .eq('status', 'completed');

      if (!allMeetingsError && allMeetings) {
        allMeetings.forEach((meeting) => {
          if (meeting.performer_user_id) {
            commissionMap[meeting.performer_user_id] = (commissionMap[meeting.performer_user_id] || 0) + 5;
          }
        });
      }

      setCommissions(
        Object.entries(commissionMap).map(([user_id, total]) => ({ user_id, total }))
      );

    } catch (error: unknown) {
      toast({
        title: 'Erro ao carregar dados',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const getLatestCostForUser = (userId: string): PersonnelCost | undefined => {
    // Get the cost that was effective for the selected month
    const userCosts = personnelCosts
      .filter((cost) => cost.user_id === userId)
      .filter((cost) => new Date(cost.effective_from) <= monthEnd)
      .sort((a, b) => new Date(b.effective_from).getTime() - new Date(a.effective_from).getTime());
    
    return userCosts[0];
  };

  const getCommissionForUser = (userId: string): number => {
    return commissions.find((c) => c.user_id === userId)?.total || 0;
  };

  const handlePreviousMonth = () => {
    setSelectedDate(subMonths(selectedDate, 1));
  };

  const handleNextMonth = () => {
    const nextMonth = addMonths(selectedDate, 1);
    if (nextMonth <= new Date()) {
      setSelectedDate(nextMonth);
    }
  };

  const isCurrentMonth = () => {
    const now = new Date();
    return selectedDate.getMonth() === now.getMonth() && 
           selectedDate.getFullYear() === now.getFullYear();
  };

  const handleEdit = (profile: Profile) => {
    const cost = getLatestCostForUser(profile.id);
    setSelectedProfile(profile);
    setSelectedCost(cost || null);
    setDialogOpen(true);
  };

  const handleAllocate = (profile: Profile) => {
    setAllocProfile(profile);
    setAllocDialogOpen(true);
  };

  const handleSave = async (data: {
    fixed_salary: number;
    benefits: number;
    other_fixed_costs: number;
    notes: string;
  }) => {
    if (!selectedProfile || !user) return;

    try {
      const existingCost = getLatestCostForUser(selectedProfile.id);

      if (existingCost) {
        // Update existing
        const { error } = await supabase
          .from('personnel_costs')
          .update({
            fixed_salary: data.fixed_salary,
            benefits: data.benefits,
            other_fixed_costs: data.other_fixed_costs,
            notes: data.notes || null,
          })
          .eq('id', existingCost.id);

        if (error) throw error;
      } else {
        // Create new
        const { error } = await supabase
          .from('personnel_costs')
          .insert({
            user_id: selectedProfile.id,
            fixed_salary: data.fixed_salary,
            benefits: data.benefits,
            other_fixed_costs: data.other_fixed_costs,
            notes: data.notes || null,
            created_by: user.id,
          });

        if (error) throw error;
      }

      toast({
        title: 'Sucesso',
        description: 'Custos atualizados com sucesso.',
      });

      setDialogOpen(false);
      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao salvar',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  // Calculate totals
  const totalFixed = profiles.reduce((sum, profile) => {
    const cost = getLatestCostForUser(profile.id);
    return sum + (cost ? cost.fixed_salary + cost.benefits + cost.other_fixed_costs : 0);
  }, 0);

  const totalVariable = commissions.reduce((sum, c) => sum + c.total, 0);
  const totalGeneral = totalFixed + totalVariable;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Month Selector */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-background/60 backdrop-blur border">
          <Calendar className="h-5 w-5 text-foreground" />
          <span className="text-lg font-semibold text-foreground dark:!text-white !opacity-100">
            {format(selectedDate, 'MMMM yyyy', { locale: ptBR })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={handlePreviousMonth}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button 
            variant="outline" 
            size="icon" 
            onClick={handleNextMonth}
            disabled={isCurrentMonth()}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Custos Fixos</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalFixed)}</div>
            <p className="text-xs text-muted-foreground">
              Salários + Benefícios + Outros
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Custos Variáveis</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalVariable)}</div>
            <p className="text-xs text-muted-foreground">
              Comissões de {format(selectedDate, 'MMMM', { locale: ptBR })}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Geral</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{formatCurrency(totalGeneral)}</div>
            <p className="text-xs text-muted-foreground">
              Fixo + Variável
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Personnel Table */}
      <Card>
        <CardHeader>
          <CardTitle>Custos por Funcionário</CardTitle>
          <CardDescription>
            Gerencie os custos fixos e visualize as comissões de {format(selectedDate, 'MMMM yyyy', { locale: ptBR })}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Funcionário</TableHead>
                <TableHead className="text-right">Salário Fixo</TableHead>
                <TableHead className="text-right">Benefícios</TableHead>
                <TableHead className="text-right">Outros Fixos</TableHead>
                <TableHead className="text-right">Comissão (Mês)</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-center">Alocação</TableHead>
                <TableHead className="text-center">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((profile) => {
                const cost = getLatestCostForUser(profile.id);
                const commission = getCommissionForUser(profile.id);
                const fixedTotal = cost
                  ? cost.fixed_salary + cost.benefits + cost.other_fixed_costs
                  : 0;
                const total = fixedTotal + commission;

                return (
                  <TableRow key={profile.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium">{profile.full_name || 'Sem nome'}</p>
                        <p className="text-xs text-muted-foreground">{profile.email}</p>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      {cost ? formatCurrency(cost.fixed_salary) : '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      {cost ? formatCurrency(cost.benefits) : '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      {cost ? formatCurrency(cost.other_fixed_costs) : '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      {commission > 0 ? (
                        <Badge variant="outline" className="border-primary/30 text-primary">
                          {formatCurrency(commission)}
                        </Badge>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatCurrency(total)}
                    </TableCell>
                    <TableCell className="text-center">
                      {(() => {
                        const alloc = allocByUser[profile.id] || 0;
                        return (
                          <Badge
                            variant="outline"
                            className={alloc > 100
                              ? 'border-destructive/40 text-destructive'
                              : alloc > 0
                                ? 'border-primary/30 text-primary'
                                : 'text-muted-foreground'}
                          >
                            {alloc.toFixed(0)}%
                          </Badge>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Editar custo"
                          onClick={() => handleEdit(profile)}
                        >
                          {cost ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Alocar por cliente"
                          onClick={() => handleAllocate(profile)}
                        >
                          <PieChart className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
              {profiles.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    Nenhum funcionário encontrado
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Dialog */}
      <PersonnelCostDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        profile={selectedProfile}
        cost={selectedCost}
        onSave={handleSave}
      />

      {/* Allocation Dialog */}
      <PersonnelAllocationDialog
        open={allocDialogOpen}
        onOpenChange={setAllocDialogOpen}
        profile={allocProfile}
        clients={clients}
        referenceDate={selectedDate}
        onSaved={fetchData}
      />
    </div>
  );
}
