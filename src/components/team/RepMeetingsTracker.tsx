import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { 
  Loader2, Calendar, User, CheckCircle2, XCircle, 
  Clock, RotateCcw, Ban, MoreHorizontal
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface Meeting {
  id: string;
  guest_name: string;
  guest_email: string;
  guest_company: string;
  scheduled_at: string;
  status: string;
  scheduled_by_user_id: string;
  performer_user_id: string;
  client_id: string | null;
  duration_minutes: number;
}

interface SalesRep {
  id: string;
  full_name: string;
}

interface Client {
  id: string;
  name: string;
}

interface RepMeetingsTrackerProps {
  salesReps: SalesRep[];
  clients: Client[];
}

const STATUS_CONFIG: Record<string, { label: string; icon: React.ReactNode; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  scheduled: { label: "Agendada", icon: <Clock className="h-3 w-3" />, variant: "secondary" },
  completed: { label: "Realizada", icon: <CheckCircle2 className="h-3 w-3" />, variant: "default" },
  no_show: { label: "Não compareceu", icon: <XCircle className="h-3 w-3" />, variant: "destructive" },
  sales_rep_missed: { label: "Vendedor faltou", icon: <XCircle className="h-3 w-3" />, variant: "destructive" },
  cancelled: { label: "Cancelada", icon: <Ban className="h-3 w-3" />, variant: "outline" },
  rescheduled: { label: "Remarcada", icon: <RotateCcw className="h-3 w-3" />, variant: "secondary" },
};

export function RepMeetingsTracker({ salesReps, clients }: RepMeetingsTrackerProps) {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedRep, setSelectedRep] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  useEffect(() => {
    fetchMeetings();
  }, []);

  const fetchMeetings = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('meetings')
        .select('*')
        .order('scheduled_at', { ascending: false });

      if (error) throw error;
      setMeetings(data || []);
    } catch (error) {
      console.error('Error fetching meetings:', error);
      toast.error("Erro ao carregar reuniões");
    } finally {
      setIsLoading(false);
    }
  };

  const updateMeetingStatus = async (meetingId: string, newStatus: string, previousStatus?: string) => {
    try {
      // Get current meeting status if not provided
      let prevStatus = previousStatus;
      if (!prevStatus) {
        const meeting = meetings.find(m => m.id === meetingId);
        prevStatus = meeting?.status;
      }

      // Update meeting status
      const { error } = await supabase
        .from('meetings')
        .update({ status: newStatus })
        .eq('id', meetingId);

      if (error) throw error;

      // Get current user for logging
      const { data: { user } } = await supabase.auth.getUser();

      // Create status log
      await supabase
        .from('meeting_status_logs')
        .insert({
          meeting_id: meetingId,
          previous_status: prevStatus || null,
          new_status: newStatus,
          changed_by_user_id: user?.id || null,
          reason: newStatus === 'no_show' ? 'Prospect não compareceu' : null,
        });

      toast.success("Status atualizado");
      fetchMeetings();
    } catch (error) {
      console.error('Error updating meeting status:', error);
      toast.error("Erro ao atualizar status");
    }
  };

  // Stats per rep
  const repStats = useMemo(() => {
    const stats: Record<string, { booked: number; attended: number; completed: number }> = {};
    
    salesReps.forEach(rep => {
      stats[rep.id] = { booked: 0, attended: 0, completed: 0 };
    });

    meetings.forEach(meeting => {
      if (stats[meeting.performer_user_id]) {
        stats[meeting.performer_user_id].booked++;
      }
      if (stats[meeting.scheduled_by_user_id]) {
        stats[meeting.scheduled_by_user_id].attended++;
        if (meeting.status === 'completed') {
          stats[meeting.scheduled_by_user_id].completed++;
        }
      }
    });

    return stats;
  }, [meetings, salesReps]);

  // Filtered meetings
  const filteredMeetings = useMemo(() => {
    return meetings.filter(meeting => {
      if (selectedRep !== "all") {
        if (meeting.scheduled_by_user_id !== selectedRep && meeting.performer_user_id !== selectedRep) {
          return false;
        }
      }
      if (statusFilter !== "all" && meeting.status !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [meetings, selectedRep, statusFilter]);

  const getRepName = (id: string) => salesReps.find(r => r.id === id)?.full_name || "Desconhecido";
  const getClientName = (id: string | null) => id ? clients.find(c => c.id === id)?.name || "N/A" : "N/A";

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Reuniões por Representante
        </CardTitle>
        <CardDescription>
          Acompanhe as reuniões marcadas e realizadas por cada rep
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Rep Stats Summary */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {salesReps.slice(0, 4).map(rep => {
            const stats = repStats[rep.id] || { booked: 0, attended: 0, completed: 0 };
            return (
              <div 
                key={rep.id} 
                className={`rounded-lg border p-3 cursor-pointer transition-colors ${
                  selectedRep === rep.id ? 'border-primary bg-primary/5' : 'hover:border-muted-foreground/30'
                }`}
                onClick={() => setSelectedRep(selectedRep === rep.id ? "all" : rep.id)}
              >
                <div className="flex items-center gap-2 mb-1">
                  <User className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium text-sm truncate">{rep.full_name}</span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-xs">
                  <div>
                    <span className="text-muted-foreground">Quem marcou</span>
                    <p className="font-bold">{stats.booked}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Vendedor</span>
                    <p className="font-bold">{stats.attended}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Realizadas</span>
                    <p className="font-bold text-green-600">{stats.completed}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Filters */}
        <div className="flex gap-3 mb-4">
          <Select value={selectedRep} onValueChange={setSelectedRep}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Filtrar por rep" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os reps</SelectItem>
              {salesReps.map(rep => (
                <SelectItem key={rep.id} value={rep.id}>{rep.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Filtrar por status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              {Object.entries(STATUS_CONFIG).map(([key, config]) => (
                <SelectItem key={key} value={key}>
                  <span className="flex items-center gap-2">
                    {config.icon}
                    {config.label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Meetings Table */}
        {filteredMeetings.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            Nenhuma reunião encontrada com os filtros aplicados.
          </div>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Coffee Shop</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>Quem marcou</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredMeetings.slice(0, 50).map(meeting => {
                  const statusConfig = STATUS_CONFIG[meeting.status] || STATUS_CONFIG.scheduled;
                  const bookedBySameRep = meeting.performer_user_id === meeting.scheduled_by_user_id;
                  
                  return (
                    <TableRow key={meeting.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium">{meeting.guest_company}</p>
                          <p className="text-xs text-muted-foreground">{meeting.guest_name}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {getClientName(meeting.client_id)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          {format(new Date(meeting.scheduled_at), "dd/MM/yy", { locale: ptBR })}
                          <span className="text-muted-foreground ml-1">
                            {format(new Date(meeting.scheduled_at), "HH:mm")}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm">{getRepName(meeting.scheduled_by_user_id)}</span>
                      </TableCell>
                      <TableCell>
                        {bookedBySameRep ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <span className="text-sm text-primary">{getRepName(meeting.performer_user_id)}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusConfig.variant} className="gap-1">
                          {statusConfig.icon}
                          {statusConfig.label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {Object.entries(STATUS_CONFIG).map(([key, config]) => (
                              <DropdownMenuItem
                                key={key}
                                onClick={() => updateMeetingStatus(meeting.id, key, meeting.status)}
                                disabled={meeting.status === key}
                              >
                                <span className="flex items-center gap-2">
                                  {config.icon}
                                  Marcar como {config.label}
                                </span>
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <p className="text-xs text-muted-foreground mt-4">
          Mostrando {Math.min(filteredMeetings.length, 50)} de {filteredMeetings.length} reuniões
        </p>
      </CardContent>
    </Card>
  );
}