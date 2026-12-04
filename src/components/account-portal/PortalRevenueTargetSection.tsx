// Receita fechada no mês contra a meta: número grande, medidor de atingimento,
// gap e a leitura que importa — quantos pedidos faltam no ticket atual e no
// ticket-alvo. A meta é manual (a tabela de planejamento é negada ao cliente);
// a receita vem dos deals ganhos.
import { useEffect, useState } from 'react';
import { Loader2, Pencil } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { usePortalMonthOrders, useStrategyFocus } from '@/hooks/useAccountPortal';
import { formatMoneyShort } from '@/lib/portalNarrative';

interface Props {
  clientId: string;
  currency: string;
  isStaff: boolean;
}

export default function PortalRevenueTargetSection({ clientId, currency, isStaff }: Props) {
  const { focus, isLoading, save } = useStrategyFocus(clientId);
  const { data: orders = [], isLoading: loadingOrders } = usePortalMonthOrders(clientId);
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState('');
  const [aov, setAov] = useState('');
  const [period, setPeriod] = useState('');

  useEffect(() => {
    setTarget(focus?.revenueTarget != null ? String(focus.revenueTarget) : '');
    setAov(focus?.targetAov != null ? String(focus.targetAov) : '');
    setPeriod(focus?.periodLabel ?? '');
  }, [focus]);

  if (isLoading || loadingOrders) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </CardContent>
      </Card>
    );
  }

  const revenueTarget = focus?.revenueTarget ?? null;
  // Sem meta cadastrada não há o que comparar: some para o cliente.
  if (revenueTarget == null && !isStaff) return null;

  const money = (v: number) => formatMoneyShort(v, currency);
  const revenue = orders.reduce((s, o) => s + o.amount, 0);
  const count = orders.length;
  const currentAov = count > 0 ? revenue / count : 0;
  const attainment = revenueTarget && revenueTarget > 0 ? revenue / revenueTarget : null;
  const gap = revenueTarget != null ? Math.max(0, revenueTarget - revenue) : null;
  const targetAov = focus?.targetAov ?? null;
  const ordersAtCurrent = revenueTarget && currentAov > 0 ? Math.ceil(revenueTarget / currentAov) : null;
  const ordersAtTarget = revenueTarget && targetAov ? Math.ceil(revenueTarget / targetAov) : null;

  const handleSave = async () => {
    await save.mutateAsync({
      revenueTarget: target.trim() ? Number(target) : null,
      targetAov: aov.trim() ? Number(aov) : null,
      periodLabel: period.trim() || null,
    });
    setEditing(false);
  };

  return (
    <Card>
      <CardContent className="pt-6">
        {editing ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Monthly revenue target</Label>
                <Input type="number" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="5000" />
              </div>
              <div className="space-y-1">
                <Label>Target average order</Label>
                <Input type="number" value={aov} onChange={(e) => setAov(e.target.value)} placeholder="450" />
              </div>
              <div className="space-y-1">
                <Label>Period label</Label>
                <Input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="July 2026" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(false)} disabled={save.isPending}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={save.isPending} className="gap-2">
                {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-7 md:grid-cols-[minmax(200px,1fr)_1.6fr]">
            <div>
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  Revenue booked{focus?.periodLabel ? ` in ${focus.periodLabel}` : ' this month'}
                </p>
                {isStaff && (
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditing(true)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
              <p className="mt-1 text-5xl font-bold tracking-tight">{money(revenue)}</p>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {revenueTarget != null
                  ? `against a ${money(revenueTarget)} monthly target`
                  : 'no monthly target set'}
              </p>
            </div>

            {revenueTarget != null && (
              <div>
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted-foreground">Target attainment</span>
                  <span className="text-xl font-semibold">
                    {attainment != null ? `${Math.round(attainment * 100)}%` : '—'}
                  </span>
                </div>
                <div className="mt-2 h-4 overflow-hidden rounded-full bg-primary/15">
                  <div
                    className="h-full rounded-full bg-amber-500"
                    style={{ width: `${Math.min(100, Math.round((attainment ?? 0) * 100))}%` }}
                  />
                </div>
                <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                  <span>{money(0)}</span>
                  <span>Gap to target: {money(gap ?? 0)}</span>
                  <span>{money(revenueTarget)}</span>
                </div>
                {count > 0 && ordersAtCurrent != null && (
                  <p className="mt-3.5 text-sm text-muted-foreground">
                    {count} order{count !== 1 ? 's' : ''} at an average of {money(currentAov)}. Reaching{' '}
                    {money(revenueTarget)} at this average takes {ordersAtCurrent} orders a month
                    {ordersAtTarget != null && targetAov != null
                      ? `; at ${money(targetAov)} per order it takes ${ordersAtTarget}.`
                      : '.'}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
