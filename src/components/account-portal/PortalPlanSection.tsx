// "O plano do próximo mês": cartões de ação, cada um dizendo o que resolve e
// qual o efeito esperado. Escrito pela equipe em markdown-lite (ver
// parsePlanCards): "## Título", "why: ...", "- item", "impact: ...".
import { useEffect, useState } from 'react';
import { Loader2, Pencil } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useStrategyFocus } from '@/hooks/useAccountPortal';
import { parsePlanCards } from '@/lib/portalNarrative';

interface Props {
  clientId: string;
  isStaff: boolean;
}

export default function PortalPlanSection({ clientId, isStaff }: Props) {
  const { focus, isLoading, save } = useStrategyFocus(clientId);
  const [editing, setEditing] = useState(false);
  const [plan, setPlan] = useState('');

  useEffect(() => setPlan(focus?.plan ?? ''), [focus]);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </CardContent>
      </Card>
    );
  }

  const cards = parsePlanCards(focus?.plan);
  if (cards.length === 0 && !isStaff) return null;

  const handleSave = async () => {
    await save.mutateAsync({ plan: plan.trim() || null });
    setEditing(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">The plan for next month</h2>
        {isStaff && !editing && (
          <Button variant="outline" size="sm" className="gap-1" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </div>

      {editing ? (
        <Card>
          <CardContent className="space-y-3 pt-5">
            <p className="text-xs text-muted-foreground">
              One card per <code>## Title</code>. Inside it: <code>why:</code> what it fixes, <code>- </code>
              action items, <code>impact:</code> expected effect.
            </p>
            <Textarea
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              rows={18}
              className="font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(false)} disabled={save.isPending}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={save.isPending} className="gap-2">
                {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : cards.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            No plan written yet — click Edit to add the actions for next month.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {cards.map((c, i) => (
            <Card key={i}>
              <CardContent className="pt-5">
                <h3 className="text-[15px] font-semibold">{c.title}</h3>
                {c.why && <p className="mt-0.5 text-xs text-muted-foreground">Fixes: {c.why}</p>}
                <ul className="mt-3 space-y-1.5">
                  {c.items.map((it, j) => (
                    <li key={j} className="flex gap-2 text-sm text-muted-foreground">
                      <span className="text-muted-foreground/60">•</span>
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
                {c.impact && (
                  <p className="mt-3 border-t pt-2.5 text-xs text-muted-foreground">
                    Expected effect: <span className="font-semibold text-foreground">{c.impact}</span>
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
