import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CalendarOff, Plus, Trash2, Loader2 } from 'lucide-react';
import { format, isPast, isToday, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';

interface PauseDate {
  id: string;
  pause_date: string;
  reason: string | null;
  created_at: string;
}

export function CheckinPauseDates() {
  const { user } = useAuth();
  const [dates, setDates] = useState<PauseDate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [newReason, setNewReason] = useState('');

  useEffect(() => {
    fetchDates();
  }, []);

  const fetchDates = async () => {
    setLoading(true);
    const startDate = format(startOfMonth(new Date()), 'yyyy-MM-dd');
    const { data, error } = await supabase
      .from('checkin_pause_dates')
      .select('*')
      .gte('pause_date', startDate)
      .order('pause_date', { ascending: true });

    if (!error) setDates(data || []);
    setLoading(false);
  };

  const handleAdd = async () => {
    if (!newDate || !user?.id) return;

    setSaving(true);
    const { error } = await supabase
      .from('checkin_pause_dates')
      .insert({ pause_date: newDate, reason: newReason || null, created_by: user.id });

    if (error) {
      if (error.code === '23505') {
        toast.error('Essa data já está cadastrada');
      } else {
        toast.error('Erro ao adicionar data de pausa');
      }
    } else {
      toast.success('Data de pausa adicionada');
      setNewDate('');
      setNewReason('');
      fetchDates();
    }
    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase
      .from('checkin_pause_dates')
      .delete()
      .eq('id', id);

    if (error) {
      toast.error('Erro ao remover data de pausa');
    } else {
      toast.success('Data de pausa removida');
      fetchDates();
    }
  };

  const getDateBadge = (dateStr: string) => {
    const date = new Date(dateStr + 'T12:00:00');
    if (isToday(date)) return <Badge variant="default">Hoje</Badge>;
    if (isPast(date)) return <Badge variant="secondary">Passada</Badge>;
    return <Badge variant="default">Futura</Badge>;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <CalendarOff className="h-5 w-5" />
          Datas de Pausa (Feriados)
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Nos dias cadastrados abaixo, o check-in automático não será exibido para nenhum colaborador.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Add form */}
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="sm:w-44"
          />
          <Input
            placeholder="Motivo (ex: Feriado - Natal)"
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            className="flex-1"
          />
          <Button onClick={handleAdd} disabled={!newDate || saving} size="sm">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span className="ml-1">Adicionar</span>
          </Button>
        </div>

        {/* List */}
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : dates.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            Nenhuma data de pausa cadastrada para este mês em diante.
          </p>
        ) : (
          <div className="space-y-2">
            {dates.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-lg border p-3"
              >
                <div className="flex items-center gap-3">
                  {getDateBadge(d.pause_date)}
                  <span className="font-medium text-sm">
                    {format(new Date(d.pause_date + 'T12:00:00'), "dd 'de' MMMM, yyyy", { locale: ptBR })}
                  </span>
                  {d.reason && (
                    <span className="text-sm text-muted-foreground">— {d.reason}</span>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDelete(d.id)}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
