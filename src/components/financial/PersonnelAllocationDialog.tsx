import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import { format, endOfMonth, startOfMonth } from 'date-fns';
import { getErrorMessage, type FinancialDatabase } from './financialDatabase';

interface ClientRef { id: string; name: string; }
interface ProfileRef { id: string; full_name: string | null; email: string; }

interface PersonnelAllocationRow {
  user_id: string;
  client_id: string;
  allocation_percent: number;
  effective_from: string;
}

const db = supabase as unknown as FinancialDatabase;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: ProfileRef | null;
  clients: ClientRef[];
  /** Mês de referência — a alocação passa a valer a partir do 1º dia deste mês. */
  referenceDate: Date;
  onSaved: () => void;
}

export function PersonnelAllocationDialog({
  open, onOpenChange, profile, clients, referenceDate, onSaved,
}: Props) {
  const { user } = useAuth();
  const [percents, setPercents] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const effectiveFrom = format(startOfMonth(referenceDate), 'yyyy-MM-dd');
  const monthEnd = format(endOfMonth(referenceDate), 'yyyy-MM-dd');

  useEffect(() => {
    if (!open || !profile) return;
    setLoading(true);
    (async () => {
      // Pega a alocação vigente (maior effective_from <= fim do mês) por cliente.
      const { data } = await db
        .from<PersonnelAllocationRow>('personnel_client_allocations')
        .select('client_id, allocation_percent, effective_from')
        .eq('user_id', profile.id)
        .lte('effective_from', monthEnd)
        .order('effective_from', { ascending: false });
      const latest: Record<string, string> = {};
      (data || []).forEach((row) => {
        if (latest[row.client_id] === undefined) {
          latest[row.client_id] = String(Number(row.allocation_percent) || 0);
        }
      });
      setPercents(latest);
      setLoading(false);
    })();
  }, [open, profile, monthEnd]);

  const totalAllocated = Object.values(percents).reduce((s, v) => s + (parseFloat(v) || 0), 0);
  const overhead = Math.max(0, 100 - totalAllocated);
  const over = totalAllocated > 100;

  const handleSave = async () => {
    if (!profile || !user) return;
    setSaving(true);
    try {
      // Upsert das alocações > 0; remove as zeradas para não deixar lixo.
      const toUpsert = Object.entries(percents)
        .map(([client_id, v]) => ({ client_id, pct: parseFloat(v) || 0 }))
        .filter((r) => r.pct > 0)
        .map((r) => ({
          user_id: profile.id,
          client_id: r.client_id,
          allocation_percent: r.pct,
          effective_from: effectiveFrom,
          created_by: user.id,
        }));

      if (toUpsert.length > 0) {
        const { error } = await db
          .from<PersonnelAllocationRow>('personnel_client_allocations')
          .upsert(toUpsert, { onConflict: 'user_id,client_id,effective_from' });
        if (error) throw error;
      }

      const zeroClientIds = Object.entries(percents)
        .filter(([, v]) => (parseFloat(v) || 0) <= 0)
        .map(([client_id]) => client_id);
      if (zeroClientIds.length > 0) {
        await db
          .from<PersonnelAllocationRow>('personnel_client_allocations')
          .delete()
          .eq('user_id', profile.id)
          .eq('effective_from', effectiveFrom)
          .in('client_id', zeroClientIds);
      }

      toast({ title: 'Alocação salva', description: `Vigente a partir de ${effectiveFrom}.` });
      onOpenChange(false);
      onSaved();
    } catch (error: unknown) {
      toast({ title: 'Erro ao salvar alocação', description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Alocação por cliente</DialogTitle>
          <DialogDescription>
            {profile?.full_name || profile?.email} · quanto do custo desta pessoa vai para cada cliente. O que não somar 100% vira estrutura/overhead.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
          </div>
        ) : (
          <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-1">
            {clients.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum cliente ativo cadastrado.</p>
            )}
            {clients.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3">
                <Label htmlFor={`alloc-${c.id}`} className="flex-1">{c.name}</Label>
                <div className="flex items-center gap-1">
                  <Input
                    id={`alloc-${c.id}`}
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    className="w-24 text-right"
                    value={percents[c.id] ?? ''}
                    placeholder="0"
                    onChange={(e) => setPercents((p) => ({ ...p, [c.id]: e.target.value }))}
                  />
                  <span className="text-muted-foreground text-sm w-4">%</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-between text-sm border-t pt-3">
          <span className={over ? 'text-destructive font-medium' : 'text-muted-foreground'}>
            Alocado: {totalAllocated.toFixed(0)}%
          </span>
          <span className="text-muted-foreground">Overhead: {overhead.toFixed(0)}%</span>
        </div>
        {over && <p className="text-xs text-destructive">A soma passou de 100%. Ajuste antes de salvar.</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving || over || loading}>
            {saving ? 'Salvando...' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
