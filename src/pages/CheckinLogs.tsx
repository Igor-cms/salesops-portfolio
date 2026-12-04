import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useClient, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import AppLayout from '@/components/layout/AppLayout';
import { CheckinLogsView } from '@/components/checkin/CheckinLogsView';
import { TeamCheckinOverview } from '@/components/checkin/TeamCheckinOverview';
import { TeamCheckinSettingsV2 } from '@/components/checkin/TeamCheckinSettingsV2';
import { PerformanceDashboard } from '@/components/checkin/PerformanceDashboard';
import { CheckinAuditLog } from '@/components/checkin/CheckinAuditLog';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Settings, ClipboardCheck, Users, BarChart3, LogIn, History, UserCheck } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { CheckinPauseDates } from '@/components/checkin/CheckinPauseDates';
import { useRoleSimulationInject } from '@/hooks/useRoleSimulationInject';
import { useManualCheckin } from '@/hooks/useManualCheckin';

// Quem pode TER check-in configurado nesta aba. Manager e owner entram para
// conseguirem habilitar o próprio check-in e editar as próprias metas diárias,
// mas isso não vira obrigação: o popup automático (UnifiedCheckinManager)
// continua restrito a sales_rep e developer, e para eles o registro é manual.
//
// Esta lista é de propósito mais larga que a dos painéis (src/lib/checkinTeam.ts):
// aqui é preciso enxergar quem ainda NÃO tem check-in, que é o que se habilita.
type CheckinEligibleRole = 'sales_rep' | 'developer' | 'manager' | 'owner';
const CHECKIN_ELIGIBLE_ROLES: CheckinEligibleRole[] = ['sales_rep', 'developer', 'manager', 'owner'];

interface Profile {
  id: string;
  full_name: string;
  email: string;
}

interface Client {
  id: string;
  name: string;
}

export default function CheckinLogs() {
  const { 
    user, 
    effectiveUserId,
    effectiveIsManager, 
    effectiveCanManageCheckins 
  } = useAuth();
  const { selectedClient, isAllClientsView } = useClient();
  const [rawTeamMembers, setTeamMembers] = useState<Profile[]>([]);
  const [allClients, setAllClients] = useState<Client[]>([]);
  

  // Inject simulated user into team members list
  const teamMembers = useRoleSimulationInject(rawTeamMembers, CHECKIN_ELIGIBLE_ROLES);

  const canViewAllSettings = effectiveCanManageCheckins || effectiveIsManager;
  const currentUserId = effectiveUserId || user?.id;

  // O fluxo de registro (check-in, escolha entre check-in/check-out, e o
  // check-out com metas semeadas) mora no hook: o atalho do topo abre
  // exatamente o mesmo, e duplicar aqui faria as duas portas divergirem na
  // primeira mudança de regra.
  const registro = useManualCheckin(currentUserId);

  useEffect(() => {
    if (canViewAllSettings) {
      fetchTeamMembers();
      fetchAllClients();
    }
  }, [canViewAllSettings]);

  const fetchTeamMembers = async () => {
    const { data: eligibleRoles } = await supabase
      .from('user_roles')
      .select('user_id')
      .in('role', CHECKIN_ELIGIBLE_ROLES);
    
    const eligibleIds = [...new Set((eligibleRoles || []).map(r => r.user_id))];
    
    if (eligibleIds.length === 0) {
      setTeamMembers([]);
      return;
    }
    
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, email')
      .eq('is_approved', true as any)
      .eq('is_active', 'true')
      .in('id', eligibleIds);

    setTeamMembers(data || []);
  };

  const fetchAllClients = async () => {
    const { data } = await supabase
      .from('clients')
      .select('id, name')
      .eq('is_active', true as any)
      .order('name');
    setAllClients(data || []);
  };

  const checkinButton = currentUserId && (
    registro.escolheRegistro ? (
      registro.configurado && (
        <Button onClick={registro.abrir} className="gap-2">
          <ClipboardCheck className="h-4 w-4" />
          Registrar check-in ou check-out
        </Button>
      )
    ) : (
      registro.precisaCheckin && (
        <Button onClick={registro.abrir} className="gap-2">
          <LogIn className="h-4 w-4" />
          Fazer check-in
        </Button>
      )
    )
  );

  const checkinDialog = registro.dialogos;

  // "All Clients" view for managers
  if (isAllClientsView && canViewAllSettings) {
    return (
      <AppLayout>
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold flex items-center gap-2 text-foreground">
                  <ClipboardCheck className="h-6 w-6 text-primary" />
                  Check-ins Diários
                </h1>
              </div>
              <p className="text-muted-foreground">
                Visão consolidada de check-ins de todos os clientes
              </p>
            </div>
            {checkinButton}
          </div>
          
          <Tabs defaultValue="performance" className="space-y-4">
            <TabsList>
              <TabsTrigger value="performance" className="gap-2">
                <BarChart3 className="h-4 w-4" />
                Performance
              </TabsTrigger>
              <TabsTrigger value="overview" className="gap-2">
                <Users className="h-4 w-4" />
                Visão Geral
              </TabsTrigger>
              <TabsTrigger value="audit" className="gap-2">
                <History className="h-4 w-4" />
                Alterações
              </TabsTrigger>
              {registro.configurado && (
                <TabsTrigger value="mine" className="gap-2">
                  <UserCheck className="h-4 w-4" />
                  Meus check-ins
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="performance">
              <PerformanceDashboard />
            </TabsContent>

            <TabsContent value="overview">
              <TeamCheckinOverview />
            </TabsContent>

            <TabsContent value="audit">
              <CheckinAuditLog />
            </TabsContent>

            {registro.configurado && currentUserId && (
              <TabsContent value="mine">
                <CheckinLogsView userId={currentUserId} />
              </TabsContent>
            )}
          </Tabs>
        </div>
        {checkinDialog}
      </AppLayout>
    );
  }

  if (!selectedClient) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Selecione um cliente para ver os check-ins</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold flex items-center gap-2 text-foreground">
                <ClipboardCheck className="h-6 w-6 text-primary" />
                Check-ins Diários
              </h1>
              
            </div>
            <p className="text-muted-foreground">
              Histórico de check-ins e check-outs da equipe
            </p>
          </div>
          {checkinButton}
        </div>

        {canViewAllSettings ? (
          <Tabs defaultValue="performance" className="space-y-4">
            <TabsList>
              <TabsTrigger value="performance" className="gap-2">
                <BarChart3 className="h-4 w-4" />
                Performance
              </TabsTrigger>
              <TabsTrigger value="overview" className="gap-2">
                <Users className="h-4 w-4" />
                Visão Geral
              </TabsTrigger>
              <TabsTrigger value="settings" className="gap-2">
                <Settings className="h-4 w-4" />
                Configurações
              </TabsTrigger>
              <TabsTrigger value="audit" className="gap-2">
                <History className="h-4 w-4" />
                Alterações
              </TabsTrigger>
              {registro.configurado && (
                <TabsTrigger value="mine" className="gap-2">
                  <UserCheck className="h-4 w-4" />
                  Meus check-ins
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="performance">
              <PerformanceDashboard clientId={selectedClient.id} />
            </TabsContent>

            <TabsContent value="overview">
              <TeamCheckinOverview clientId={selectedClient.id} />
            </TabsContent>

            <TabsContent value="settings" className="space-y-6">
              <TeamCheckinSettingsV2 
                teamMembers={teamMembers}
                allClients={allClients}
              />
              <CheckinPauseDates />
            </TabsContent>

            <TabsContent value="audit">
              <CheckinAuditLog />
            </TabsContent>

            {registro.configurado && currentUserId && (
              <TabsContent value="mine">
                <CheckinLogsView userId={currentUserId} />
              </TabsContent>
            )}
          </Tabs>
        ) : (
          <CheckinLogsView 
            userId={effectiveUserId || undefined} 
          />
        )}
      </div>
      {checkinDialog}
      
    </AppLayout>
  );
}
