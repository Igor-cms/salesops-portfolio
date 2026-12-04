import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Loader2, History, ArrowRight } from "lucide-react";

interface StatusLog {
  id: string;
  meeting_id: string;
  previous_status: string | null;
  new_status: string;
  changed_by_user_id: string | null;
  reason: string | null;
  created_at: string;
  meeting?: {
    guest_company: string;
    guest_name: string;
  };
  changed_by?: {
    full_name: string;
  };
}

interface MeetingStatusLogsViewProps {
  limit?: number;
}

const STATUS_LABELS: Record<string, string> = {
  scheduled: "Agendada",
  completed: "Realizada",
  no_show: "No Show",
  sales_rep_missed: "Vendedor faltou",
  cancelled: "Cancelada",
  rescheduled: "Remarcada",
};

const STATUS_VARIANTS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  scheduled: "secondary",
  completed: "default",
  no_show: "destructive",
  sales_rep_missed: "destructive",
  cancelled: "outline",
  rescheduled: "secondary",
};

export function MeetingStatusLogsView({ limit = 50 }: MeetingStatusLogsViewProps) {
  const [logs, setLogs] = useState<StatusLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchLogs();
  }, []);

  const fetchLogs = async () => {
    setIsLoading(true);
    try {
      // Fetch logs with meeting and user info
      const { data: logsData, error } = await supabase
        .from('meeting_status_logs')
        .select(`
          id,
          meeting_id,
          previous_status,
          new_status,
          changed_by_user_id,
          reason,
          created_at
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;

      // Fetch meeting details for each log
      const logsWithDetails: StatusLog[] = [];
      for (const log of logsData || []) {
        const { data: meetingData } = await supabase
          .from('meetings')
          .select('guest_company, guest_name')
          .eq('id', log.meeting_id)
          .single();

        let changedBy = null;
        if (log.changed_by_user_id) {
          const { data: profileData } = await supabase
            .from('profiles')
            .select('full_name')
            .eq('id', log.changed_by_user_id)
            .single();
          changedBy = profileData;
        }

        logsWithDetails.push({
          ...log,
          meeting: meetingData || undefined,
          changed_by: changedBy || undefined,
        });
      }

      setLogs(logsWithDetails);
    } catch (error) {
      console.error('Error fetching status logs:', error);
    } finally {
      setIsLoading(false);
    }
  };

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
          <History className="h-5 w-5" />
          Histórico de Mudanças de Status
        </CardTitle>
        <CardDescription>
          Registro de todas as alterações de status das reuniões
        </CardDescription>
      </CardHeader>
      <CardContent>
        {logs.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <History className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p>Nenhuma alteração de status registrada</p>
          </div>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data/Hora</TableHead>
                  <TableHead>Reunião</TableHead>
                  <TableHead>Mudança de Status</TableHead>
                  <TableHead>Alterado por</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map(log => (
                  <TableRow key={log.id}>
                    <TableCell className="text-sm">
                      {format(new Date(log.created_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">{log.meeting?.guest_company || 'N/A'}</p>
                        <p className="text-xs text-muted-foreground">{log.meeting?.guest_name || 'N/A'}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {log.previous_status && (
                          <>
                            <Badge variant={STATUS_VARIANTS[log.previous_status] || 'outline'}>
                              {STATUS_LABELS[log.previous_status] || log.previous_status}
                            </Badge>
                            <ArrowRight className="h-3 w-3 text-muted-foreground" />
                          </>
                        )}
                        <Badge variant={STATUS_VARIANTS[log.new_status] || 'default'}>
                          {STATUS_LABELS[log.new_status] || log.new_status}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {log.changed_by?.full_name || 'Sistema'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {log.reason || '-'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
