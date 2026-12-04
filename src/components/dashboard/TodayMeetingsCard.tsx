import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Users, Clock, Building2, DollarSign, Check } from 'lucide-react';
import { format } from 'date-fns';

export interface TodayMeeting {
  id: string;
  guest_name: string | null;
  guest_company: string | null;
  guest_email: string | null;
  scheduled_at: string;
  status: string | null;
  client_id: string;
  client_name?: string;
  resulted_in_sale?: boolean;
  closing_sales_rep_id?: string | null;
  sale_commission_amount?: number | null;
}

interface TodayMeetingsCardProps {
  meetings: TodayMeeting[];
  showClientColumn?: boolean;
  canRecordSales?: boolean;
  onRecordSale?: (meeting: TodayMeeting) => void;
  onStatusChange?: (meetingId: string, newStatus: string) => void;
}

const COMMISSION_PER_MEETING = 5.00;

export default function TodayMeetingsCard({ 
  meetings, 
  showClientColumn = false,
  canRecordSales = false,
  onRecordSale,
  onStatusChange,
}: TodayMeetingsCardProps) {
  // Calculate total commission including sales
  const calculateTotalCommission = () => {
    let total = 0;
    meetings.forEach(m => {
      if (m.status !== 'no_show' && m.status !== 'sales_rep_missed' && m.status !== 'cancelled') {
        total += COMMISSION_PER_MEETING; // Base booking commission
        if (m.resulted_in_sale && m.sale_commission_amount) {
          total += m.sale_commission_amount;
        }
      }
    });
    return total;
  };

  const totalCommission = calculateTotalCommission();

  const STATUS_OPTIONS = [
    { value: 'pending', label: 'Pendente', variant: 'outline' as const, className: '' },
    { value: 'completed', label: 'Realizada', variant: 'default' as const, className: 'bg-green-600 hover:bg-green-700 text-white border-green-600' },
    { value: 'no_show', label: 'No Show', variant: 'destructive' as const, className: '' },
    { value: 'sales_rep_missed', label: 'Vendedor faltou', variant: 'destructive' as const, className: '' },
    { value: 'rescheduled', label: 'Remarcada', variant: 'secondary' as const, className: '' },
  ];

  // Normalize DB status to UI status (scheduled → pending)
  const normalizeStatus = (status: string | null): string => {
    if (!status || status === 'scheduled' || status === 'pending') return 'pending';
    return status;
  };

  const getStatusLabel = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find(opt => opt.value === normalized);
    return option?.label || 'Pendente';
  };

  const getStatusVariant = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find(opt => opt.value === normalized);
    return option?.variant || 'outline';
  };

  const getStatusClassName = (status: string | null) => {
    const normalized = normalizeStatus(status);
    const option = STATUS_OPTIONS.find(opt => opt.value === normalized);
    return option?.className || '';
  };

  const getCommissionDisplay = (meeting: TodayMeeting) => {
    if (meeting.status === 'no_show' || meeting.status === 'sales_rep_missed' || meeting.status === 'cancelled') {
      return <span className="text-muted-foreground">—</span>;
    }
    
    if (meeting.resulted_in_sale && meeting.sale_commission_amount) {
      return (
        <div className="flex flex-col items-end">
          <span className="text-success font-medium">
            R$ {meeting.sale_commission_amount.toFixed(2)}
          </span>
          <span className="text-xs text-muted-foreground">+ R$ 5,00 booking</span>
        </div>
      );
    }
    
    return <span className="text-success font-medium">R$ 5,00</span>;
  };

  if (meetings.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-primary" />
              Reuniões de Hoje
            </CardTitle>
          </div>
          <CardDescription>
            Suas reuniões agendadas para hoje e comissão estimada
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-4">
            Nenhuma reunião para hoje
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Users className="h-5 w-5 text-primary" />
            Reuniões de Hoje
          </CardTitle>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <Clock className="h-3 w-3" />
              {meetings.length} {meetings.length === 1 ? 'reunião' : 'reuniões'}
            </Badge>
            <Badge className="gap-1 bg-success text-success-foreground hover:bg-success/90">
              <DollarSign className="h-3 w-3" />
              +R$ {totalCommission.toFixed(2)}
            </Badge>
          </div>
        </div>
        <CardDescription>
          Suas reuniões agendadas para hoje e comissão estimada
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Empresa</TableHead>
                <TableHead>Contato</TableHead>
                <TableHead>Horário</TableHead>
                {showClientColumn && <TableHead>Cliente</TableHead>}
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Comissão</TableHead>
                {canRecordSales && <TableHead>Ações</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {meetings.map((meeting) => (
                <TableRow key={meeting.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      {meeting.guest_company || '—'}
                    </div>
                  </TableCell>
                  <TableCell>{meeting.guest_name || '—'}</TableCell>
                  <TableCell>
                    {format(new Date(meeting.scheduled_at), 'HH:mm')}
                  </TableCell>
                  {showClientColumn && (
                    <TableCell>
                      <Badge variant="outline">{meeting.client_name}</Badge>
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Select
                        value={normalizeStatus(meeting.status)}
                        onValueChange={(value) => onStatusChange?.(meeting.id, value)}
                      >
                        <SelectTrigger className="w-[130px]">
                          <Badge variant={getStatusVariant(meeting.status)} className={getStatusClassName(meeting.status)}>
                            {getStatusLabel(meeting.status)}
                          </Badge>
                        </SelectTrigger>
                        <SelectContent>
                          {STATUS_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              <Badge variant={option.variant} className={option.className}>{option.label}</Badge>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {meeting.resulted_in_sale && (
                        <Badge className="bg-success text-success-foreground">Venda</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    {getCommissionDisplay(meeting)}
                  </TableCell>
                  {canRecordSales && (
                    <TableCell>
                      <Button
                        size="sm"
                        variant={meeting.resulted_in_sale ? 'secondary' : 'outline'}
                        onClick={() => onRecordSale?.(meeting)}
                      >
                        {meeting.resulted_in_sale ? (
                          <>
                            <Check className="h-3 w-3 mr-1" />
                            Editar
                          </>
                        ) : (
                          <>
                            <DollarSign className="h-3 w-3 mr-1" />
                            Registrar
                          </>
                        )}
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
