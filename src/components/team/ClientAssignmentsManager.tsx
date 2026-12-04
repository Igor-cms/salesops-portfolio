import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, User, CalendarCheck } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';

interface Client {
  id: string;
  name: string;
}

interface TeamMember {
  id: string;
  email: string;
  full_name: string | null;
  roles: string[];
}

interface Assignment {
  user_id: string;
  client_id: string;
}

interface ClientAssignmentsManagerProps {
  clients: Client[];
  teamMembers: TeamMember[];
}

function errorMessage(error: unknown): string | undefined {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return undefined;
}

export function ClientAssignmentsManager({ clients, teamMembers }: ClientAssignmentsManagerProps) {
  const { toast } = useToast();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [schedulingAssignments, setSchedulingAssignments] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [updatingCell, setUpdatingCell] = useState<string | null>(null);
  const [updatingScheduling, setUpdatingScheduling] = useState<string | null>(null);

  // Show ALL team members, not just sales reps
  const allMembers = teamMembers;

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    
    const [assignmentsRes, profilesRes] = await Promise.all([
      supabase.from('client_user_assignments').select('user_id, client_id'),
      supabase.from('profiles').select('id, scheduling_client_id')
    ]);
    
    setAssignments(assignmentsRes.data || []);
    
    const schedMap: Record<string, string> = {};
    (profilesRes.data || []).forEach(p => {
      if (p.scheduling_client_id) {
        schedMap[p.id] = p.scheduling_client_id;
      }
    });
    setSchedulingAssignments(schedMap);
    
    setIsLoading(false);
  };

  const isAssigned = (userId: string, clientId: string) => {
    return assignments.some(a => a.user_id === userId && a.client_id === clientId);
  };

  const handleToggle = async (userId: string, clientId: string) => {
    const cellKey = `${userId}-${clientId}`;
    setUpdatingCell(cellKey);

    const currentlyAssigned = isAssigned(userId, clientId);

    try {
      if (currentlyAssigned) {
        const { error } = await supabase
          .from('client_user_assignments')
          .delete()
          .eq('user_id', userId)
          .eq('client_id', clientId);

        if (error) throw error;

        setAssignments(prev => prev.filter(a => !(a.user_id === userId && a.client_id === clientId)));
        
        // If this was the scheduling client, clear it
        if (schedulingAssignments[userId] === clientId) {
          await supabase.from('profiles').update({ scheduling_client_id: null }).eq('id', userId);
          setSchedulingAssignments(prev => {
            const next = { ...prev };
            delete next[userId];
            return next;
          });
        }
        
        toast({ title: 'Atribuição removida' });
      } else {
        const { error } = await supabase
          .from('client_user_assignments')
          .insert({ user_id: userId, client_id: clientId });

        if (error) throw error;

        setAssignments(prev => [...prev, { user_id: userId, client_id: clientId }]);
        toast({ title: 'Atribuição adicionada' });
      }
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: errorMessage(error) || 'Falha ao atualizar atribuição',
        variant: 'destructive',
      });
    } finally {
      setUpdatingCell(null);
    }
  };

  const handleSchedulingChange = async (userId: string, clientId: string | null) => {
    setUpdatingScheduling(userId);
    
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ scheduling_client_id: clientId })
        .eq('id', userId);

      if (error) throw error;

      setSchedulingAssignments(prev => {
        const next = { ...prev };
        if (clientId) {
          next[userId] = clientId;
        } else {
          delete next[userId];
        }
        return next;
      });
      
      toast({ title: clientId ? 'Conta de agendamento definida' : 'Conta de agendamento removida' });
    } catch (error: unknown) {
      toast({
        title: 'Erro',
        description: errorMessage(error) || 'Falha ao atualizar conta de agendamento',
        variant: 'destructive',
      });
    } finally {
      setUpdatingScheduling(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (allMembers.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          Nenhum membro encontrado. Convide membros primeiro.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Marque os clientes aos quais cada usuário deve ter acesso. A coluna <strong>Agendar</strong> define a única conta disponível na página Schedule.
      </p>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Atribuições de Clientes</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-3 px-2 font-medium text-sm text-muted-foreground">
                    Usuário
                  </th>
                  {clients.map(client => (
                    <th 
                      key={client.id} 
                      className="text-center py-3 px-3 font-medium text-sm text-muted-foreground min-w-[100px]"
                    >
                      {client.name}
                    </th>
                  ))}
                  <th className="text-center py-3 px-3 font-medium text-sm text-muted-foreground min-w-[160px] border-l">
                    <div className="flex items-center justify-center gap-1">
                      <CalendarCheck className="h-3.5 w-3.5" />
                      Agendar
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {allMembers.map(member => {
                  const memberAssignedClients = clients.filter(c => isAssigned(member.id, c.id));
                  const currentSchedulingId = schedulingAssignments[member.id] || '';
                  
                  return (
                    <tr key={member.id} className="border-b last:border-0 hover:bg-muted/50">
                      <td className="py-3 px-2">
                        <div className="flex items-center gap-2">
                          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                            <User className="h-4 w-4 text-primary" />
                          </div>
                          <div>
                            <div className="font-medium text-sm">
                              {member.full_name || member.email}
                            </div>
                            {member.full_name && (
                              <div className="text-xs text-muted-foreground">
                                {member.email}
                              </div>
                            )}
                          </div>
                          {member.roles.includes('manager') && (
                            <Badge variant="secondary" className="text-[10px] px-1 py-0">Mgr</Badge>
                          )}
                          {member.roles.includes('owner') && (
                            <Badge variant="secondary" className="text-[10px] px-1 py-0">Owner</Badge>
                          )}
                          {member.roles.includes('developer') && (
                            <Badge variant="secondary" className="text-[10px] px-1 py-0">Dev</Badge>
                          )}
                        </div>
                      </td>
                      {clients.map(client => {
                        const cellKey = `${member.id}-${client.id}`;
                        const isUpdating = updatingCell === cellKey;
                        
                        return (
                          <td key={client.id} className="text-center py-3 px-3">
                            {isUpdating ? (
                              <Loader2 className="h-4 w-4 animate-spin mx-auto text-primary" />
                            ) : (
                              <Checkbox
                                checked={isAssigned(member.id, client.id)}
                                onCheckedChange={() => handleToggle(member.id, client.id)}
                                className="mx-auto"
                              />
                            )}
                          </td>
                        );
                      })}
                      <td className="text-center py-3 px-3 border-l">
                        {updatingScheduling === member.id ? (
                          <Loader2 className="h-4 w-4 animate-spin mx-auto text-primary" />
                        ) : (
                          <Select
                            value={currentSchedulingId || '__none__'}
                            onValueChange={(val) => handleSchedulingChange(member.id, val === '__none__' ? null : val)}
                          >
                            <SelectTrigger className="h-8 text-xs w-[140px] mx-auto">
                              <SelectValue placeholder="Nenhum" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">Nenhum</SelectItem>
                              {clients.map(c => (
                                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
