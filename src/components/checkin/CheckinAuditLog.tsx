import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { History, CalendarIcon, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { format, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";

interface AuditEntry {
  id: string;
  table_name: string;
  record_id: string;
  action: string;
  old_data: unknown;
  new_data: unknown;
  performed_by: string;
  performed_at: string;
  client_id: string | null;
  user_id: string | null;
  performer_name?: string;
  client_name?: string;
  affected_user_name?: string;
}

export function CheckinAuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<Date>(subDays(new Date(), 30));
  const [dateTo, setDateTo] = useState<Date>(new Date());

  useEffect(() => {
    fetchAuditLogs();
  }, [actionFilter, dateFrom, dateTo]);

  const fetchAuditLogs = async () => {
    setIsLoading(true);
    try {
      let query = supabase
        .from('checkin_audit_log')
        .select('*')
        .gte('performed_at', dateFrom.toISOString())
        .lte('performed_at', dateTo.toISOString())
        .order('performed_at', { ascending: false })
        .limit(200);

      if (actionFilter !== "all") {
        query = query.eq('action', actionFilter);
      }

      const { data, error } = await query;
      if (error) throw error;

      // Enrich with names
      const performerIds = [...new Set((data || []).map(d => d.performed_by).filter(Boolean))];
      const affectedUserIds = [...new Set((data || []).map(d => d.user_id).filter(Boolean))];
      const clientIds = [...new Set((data || []).map(d => d.client_id).filter(Boolean))];

      const allUserIds = [...new Set([...performerIds, ...affectedUserIds])];

      const profilesMap: Record<string, string> = {};
      const clientsMap: Record<string, string> = {};

      if (allUserIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', allUserIds);
        (profiles || []).forEach(p => { profilesMap[p.id] = p.full_name || p.email; });
      }

      if (clientIds.length > 0) {
        const { data: clients } = await supabase
          .from('clients')
          .select('id, name')
          .in('id', clientIds as string[]);
        (clients || []).forEach(c => { clientsMap[c.id] = c.name; });
      }

      setEntries((data || []).map(d => ({
        ...d,
        performer_name: profilesMap[d.performed_by] || d.performed_by,
        client_name: d.client_id ? clientsMap[d.client_id] || '-' : '-',
        affected_user_name: d.user_id ? profilesMap[d.user_id] || '-' : '-',
      })));
    } catch (error) {
      console.error('Error fetching audit logs:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'delete': return <Badge variant="destructive">Exclusão</Badge>;
      case 'update': return <Badge variant="secondary">Edição</Badge>;
      case 'create': return <Badge className="bg-green-500/10 text-green-700 border-green-200">Criação</Badge>;
      default: return <Badge variant="outline">{action}</Badge>;
    }
  };

  const getDescription = (entry: AuditEntry) => {
    const oldData = isRecord(entry.old_data) ? entry.old_data : {};
    const newData = isRecord(entry.new_data) ? entry.new_data : {};
    const oldGoalName = typeof oldData.goal_name === "string" ? oldData.goal_name : "Meta sem nome";
    const newGoalName = typeof newData.goal_name === "string" ? newData.goal_name : oldGoalName;
    if (entry.table_name === 'daily_checkin_goals' && entry.action === 'delete') {
      return `Meta "${oldGoalName}" removida`;
    }
    if (entry.table_name === 'daily_checkin_goals' && entry.action === 'update') {
      return `Meta "${newGoalName}" editada`;
    }
    return `${entry.table_name} — ${entry.action}`;
  };

  const exportCSV = () => {
    const headers = ['Data', 'Ação', 'Descrição', 'Responsável', 'Colaborador', 'Cliente'];
    const rows = entries.map(e => [
      format(new Date(e.performed_at), 'dd/MM/yyyy HH:mm'),
      e.action,
      getDescription(e),
      e.performer_name || '',
      e.affected_user_name || '',
      e.client_name || '',
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-log-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-4">
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Histórico de Alterações
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={actionFilter} onValueChange={setActionFilter}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder="Tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value="delete">Exclusões</SelectItem>
                <SelectItem value="update">Edições</SelectItem>
                <SelectItem value="create">Criações</SelectItem>
              </SelectContent>
            </Select>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1">
                  <CalendarIcon className="h-3 w-3" />
                  {format(dateFrom, 'dd/MM')} - {format(dateTo, 'dd/MM')}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="range"
                  selected={{ from: dateFrom, to: dateTo }}
                  onSelect={(range) => {
                    if (range?.from) setDateFrom(range.from);
                    if (range?.to) setDateTo(range.to);
                  }}
                  className={cn("p-3 pointer-events-auto")}
                  locale={ptBR}
                />
              </PopoverContent>
            </Popover>

            <Button variant="outline" size="sm" onClick={exportCSV} className="gap-1">
              <Download className="h-3 w-3" />
              CSV
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="py-8 text-center text-muted-foreground">Carregando...</div>
        ) : entries.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">
            Nenhuma alteração registrada no período selecionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Ação</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Responsável</TableHead>
                  <TableHead>Colaborador</TableHead>
                  <TableHead>Cliente</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map(entry => (
                  <TableRow key={entry.id}>
                    <TableCell className="text-sm whitespace-nowrap">
                      {format(new Date(entry.performed_at), 'dd/MM/yyyy HH:mm')}
                    </TableCell>
                    <TableCell>{getActionBadge(entry.action)}</TableCell>
                    <TableCell className="text-sm max-w-[300px] truncate">
                      {getDescription(entry)}
                    </TableCell>
                    <TableCell className="text-sm">{entry.performer_name}</TableCell>
                    <TableCell className="text-sm">{entry.affected_user_name}</TableCell>
                    <TableCell className="text-sm">{entry.client_name}</TableCell>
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
