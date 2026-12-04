// "O que funcionou / o que não funcionou" no período: duas colunas de leitura
// escrita pela equipe. Formato de cada linha: "Título | detalhe".
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Pencil } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useStrategyFocus } from '@/hooks/useAccountPortal';
import { parseNarrativeItems, type NarrativeItem } from '@/lib/portalNarrative';

interface Props {
  clientId: string;
  isStaff: boolean;
}

function Column({
  kind,
  title,
  items,
}: {
  kind: 'win' | 'gap';
  title: string;
  items: NarrativeItem[];
}) {
  const isWin = kind === 'win';
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="mb-1 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          <span className={`h-2 w-2 rounded-full ${isWin ? 'bg-emerald-500' : 'bg-red-500'}`} />
          {title}
        </p>
        <div className="divide-y">
          {items.map((it, i) => (
            <div key={i} className="flex gap-2.5 py-3">
              <span
                className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full text-white ${
                  isWin ? 'bg-emerald-500' : 'bg-red-500'
                }`}
              >
                {isWin ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
              </span>
              <p className="text-sm">
                <span className="font-semibold">{it.title}</span>
                {it.detail && <span className="text-muted-foreground"> {it.detail}</span>}
              </p>
            </div>
          ))}
          {items.length === 0 && <p className="py-3 text-sm text-muted-foreground">Nothing recorded yet.</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function PortalWinsGapsSection({ clientId, isStaff }: Props) {
  const { focus, isLoading, save } = useStrategyFocus(clientId);
  const [editing, setEditing] = useState(false);
  const [wins, setWins] = useState('');
  const [gaps, setGaps] = useState('');

  useEffect(() => {
    setWins(focus?.wins ?? '');
    setGaps(focus?.gaps ?? '');
  }, [focus]);

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </CardContent>
      </Card>
    );
  }

  const winItems = parseNarrativeItems(focus?.wins);
  const gapItems = parseNarrativeItems(focus?.gaps);
  if (winItems.length === 0 && gapItems.length === 0 && !isStaff) return null;

  const handleSave = async () => {
    await save.mutateAsync({ wins: wins.trim() || null, gaps: gaps.trim() || null });
    setEditing(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">What worked and what did not</h2>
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
              One item per line, in the format <code>Title | detail</code>.
            </p>
            <div className="space-y-1">
              <Label>What worked</Label>
              <Textarea value={wins} onChange={(e) => setWins(e.target.value)} rows={7} className="font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label>What did not work</Label>
              <Textarea value={gaps} onChange={(e) => setGaps(e.target.value)} rows={7} className="font-mono text-xs" />
            </div>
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
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Column kind="win" title="What worked" items={winItems} />
          <Column kind="gap" title="What did not work" items={gapItems} />
        </div>
      )}
    </div>
  );
}
