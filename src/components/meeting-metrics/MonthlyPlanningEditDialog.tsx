import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';

export interface PlanningInputFields {
  expected_prospects?: number | null;
  aov_target?: number | null;
  lag_time_days?: number | null;
  churn_risk?: string | null;
  competitive_signal?: string | null;
  expansion_opportunity?: string | null;
  customer_lifetime_months?: number | null;
  no_offer_reason?: string | null;
  offer_loss_reason?: string | null;
  task_delay_reason?: string | null;
  strategy_description?: string | null;
  playbook_changes?: string | null;
  what_didnt_work?: string | null;
  lessons_learned?: string | null;
  strategist_notes?: string | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  clientName: string;
  year: number;
  month: number;
  planningId?: string;
  currentData?: PlanningInputFields;
  onSaved: () => void;
}

export function MonthlyPlanningEditDialog({
  open,
  onOpenChange,
  clientId,
  clientName,
  year,
  month,
  planningId,
  currentData,
  onSaved,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<PlanningInputFields>({
    expected_prospects: currentData?.expected_prospects ?? null,
    aov_target: currentData?.aov_target ?? null,
    lag_time_days: currentData?.lag_time_days ?? null,
    churn_risk: currentData?.churn_risk ?? '',
    competitive_signal: currentData?.competitive_signal ?? '',
    expansion_opportunity: currentData?.expansion_opportunity ?? '',
    customer_lifetime_months: currentData?.customer_lifetime_months ?? null,
    no_offer_reason: currentData?.no_offer_reason ?? '',
    offer_loss_reason: currentData?.offer_loss_reason ?? '',
    task_delay_reason: currentData?.task_delay_reason ?? '',
    strategy_description: currentData?.strategy_description ?? '',
    playbook_changes: currentData?.playbook_changes ?? '',
    what_didnt_work: currentData?.what_didnt_work ?? '',
    lessons_learned: currentData?.lessons_learned ?? '',
    strategist_notes: currentData?.strategist_notes ?? '',
  });

  function setNum(key: keyof PlanningInputFields, value: string) {
    setForm((f) => ({ ...f, [key]: value ? Number(value) : null }));
  }

  function setStr(key: keyof PlanningInputFields, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = { client_id: clientId, year, month, ...form };
      const { error } = planningId
        ? await supabase.from('monthly_planning').update(payload).eq('id', planningId)
        : await supabase.from('monthly_planning').upsert(payload, { onConflict: 'client_id,year,month' });
      if (error) throw error;
      toast.success('Análise salva!');
      onSaved();
      onOpenChange(false);
    } catch (err) {
      console.error(err);
      toast.error('Erro ao salvar análise');
    } finally {
      setSaving(false);
    }
  };

  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(new Date(year, month - 1, 1));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Editar análise — {clientName} · <span className="capitalize">{monthName}</span> {year}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-6 py-2">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-foreground">Metas</p>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Meta de prospectos esperados</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.expected_prospects ?? ''}
                  onChange={(e) => setNum('expected_prospects', e.target.value)}
                  placeholder="Ex: 20"
                />
              </div>
              <div className="space-y-1">
                <Label>Vida média do cliente (meses)</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.customer_lifetime_months ?? ''}
                  onChange={(e) => setNum('customer_lifetime_months', e.target.value)}
                  placeholder="Ex: 12"
                />
              </div>
              <div className="space-y-1">
                <Label>AOV ideal por funil (R$)</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.aov_target ?? ''}
                  onChange={(e) => setNum('aov_target', e.target.value)}
                  placeholder="Ex: 5000"
                />
              </div>
              <div className="space-y-1">
                <Label>Lag time esperado dos plays (dias)</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.lag_time_days ?? ''}
                  onChange={(e) => setNum('lag_time_days', e.target.value)}
                  placeholder="Ex: 30"
                />
              </div>
            </div>
          </div>

          <Separator />

          <div className="space-y-3">
            <p className="text-sm font-semibold text-foreground">Estratégia e diagnóstico</p>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Ação corretiva em curso</Label>
                <Textarea
                  rows={2}
                  value={form.strategy_description ?? ''}
                  onChange={(e) => setStr('strategy_description', e.target.value)}
                  placeholder="Descreva a ação corretiva em execução..."
                />
              </div>
              <div className="space-y-1">
                <Label>Plays do mês</Label>
                <Textarea
                  rows={3}
                  value={form.playbook_changes ?? ''}
                  onChange={(e) => setStr('playbook_changes', e.target.value)}
                  placeholder="1. Play A | Métrica: ... | Lag: ...&#10;2. Play B | Métrica: ... | Lag: ..."
                />
              </div>
              <div className="space-y-1">
                <Label>O que não funcionou / causa raiz</Label>
                <Textarea
                  rows={2}
                  value={form.what_didnt_work ?? ''}
                  onChange={(e) => setStr('what_didnt_work', e.target.value)}
                  placeholder="Hipótese de causa raiz (5 Whys)..."
                />
              </div>
              <div className="space-y-1">
                <Label>Lições aprendidas</Label>
                <Textarea
                  rows={2}
                  value={form.lessons_learned ?? ''}
                  onChange={(e) => setStr('lessons_learned', e.target.value)}
                  placeholder="O que foi aprendido este mês..."
                />
              </div>
              <div className="space-y-1">
                <Label>Decisões para o squad</Label>
                <Textarea
                  rows={2}
                  value={form.strategist_notes ?? ''}
                  onChange={(e) => setStr('strategist_notes', e.target.value)}
                  placeholder="Pontos de atenção, decisões e responsáveis..."
                />
              </div>
            </div>
          </div>

          <Separator />

          <div className="space-y-3">
            <p className="text-sm font-semibold text-foreground">Riscos e oportunidades</p>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Risco de churn</Label>
                <Textarea
                  rows={2}
                  value={form.churn_risk ?? ''}
                  onChange={(e) => setStr('churn_risk', e.target.value)}
                  placeholder="Sinais de churn identificados este mês..."
                />
              </div>
              <div className="space-y-1">
                <Label>Sinal competitivo</Label>
                <Textarea
                  rows={2}
                  value={form.competitive_signal ?? ''}
                  onChange={(e) => setStr('competitive_signal', e.target.value)}
                  placeholder="Movimentos da concorrência observados..."
                />
              </div>
              <div className="space-y-1">
                <Label>Oportunidade de expansão de escopo</Label>
                <Textarea
                  rows={2}
                  value={form.expansion_opportunity ?? ''}
                  onChange={(e) => setStr('expansion_opportunity', e.target.value)}
                  placeholder="Oportunidades de upsell ou expansão identificadas..."
                />
              </div>
            </div>
          </div>

          <Separator />

          <div className="space-y-3">
            <p className="text-sm font-semibold text-foreground">Justificativas</p>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Motivo das reuniões que não viraram oferta</Label>
                <Textarea
                  rows={2}
                  value={form.no_offer_reason ?? ''}
                  onChange={(e) => setStr('no_offer_reason', e.target.value)}
                  placeholder="Principal padrão identificado nas reuniões sem oferta..."
                />
              </div>
              <div className="space-y-1">
                <Label>Motivo das ofertas recusadas</Label>
                <Textarea
                  rows={2}
                  value={form.offer_loss_reason ?? ''}
                  onChange={(e) => setStr('offer_loss_reason', e.target.value)}
                  placeholder="Padrão nas objeções que levaram à recusa..."
                />
              </div>
              <div className="space-y-1">
                <Label>Justificativa de atrasos de entregas</Label>
                <Textarea
                  rows={2}
                  value={form.task_delay_reason ?? ''}
                  onChange={(e) => setStr('task_delay_reason', e.target.value)}
                  placeholder="Principal causa dos atrasos nas entregas..."
                />
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar análise'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
