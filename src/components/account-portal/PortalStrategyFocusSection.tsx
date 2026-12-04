// Bloco "Focus" do Account Portal: o gargalo da conta com esperado x realizado
// e as opções em discussão. Fica logo abaixo do cabeçalho porque enquadra a
// leitura do resto da página. A equipe edita inline; o cliente só lê.
import { useEffect, useState } from 'react';
import { Loader2, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useStrategyFocus, type StrategyFocusMetric } from '@/hooks/useAccountPortal';

interface Props {
  clientId: string;
  isStaff: boolean;
}

// Markdown-lite do corpo: "## título", "### subtítulo", "- item" (dois espaços
// de indentação por nível) e linhas soltas viram parágrafo.
function BodyText({ body }: { body: string }) {
  const lines = body.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={i} className="h-1.5" />;
        if (line.startsWith('### ')) {
          return (
            <p key={i} className="pt-2 text-sm font-semibold text-foreground">
              {line.slice(4)}
            </p>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <p key={i} className="pt-3 text-base font-semibold text-foreground">
              {line.slice(3)}
            </p>
          );
        }
        const bullet = line.match(/^(\s*)-\s+(.*)$/);
        if (bullet) {
          const depth = Math.floor(bullet[1].length / 2);
          return (
            <p
              key={i}
              className="flex gap-2 text-sm text-muted-foreground"
              style={{ paddingLeft: `${depth * 16}px` }}
            >
              <span className="text-muted-foreground/60">•</span>
              <span>{bullet[2]}</span>
            </p>
          );
        }
        return (
          <p key={i} className="text-sm text-muted-foreground">
            {line}
          </p>
        );
      })}
    </div>
  );
}

export default function PortalStrategyFocusSection({ clientId, isStaff }: Props) {
  const { focus, isLoading, save } = useStrategyFocus(clientId);
  const [editing, setEditing] = useState(false);
  const [headline, setHeadline] = useState('');
  const [summary, setSummary] = useState('');
  const [metrics, setMetrics] = useState<StrategyFocusMetric[]>([]);
  const [body, setBody] = useState('');

  useEffect(() => {
    setHeadline(focus?.headline ?? '');
    setSummary(focus?.summary ?? '');
    setMetrics(focus?.metrics ?? []);
    setBody(focus?.body ?? '');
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

  // Sem conteúdo: some para o cliente; a equipe vê o convite para preencher.
  const isEmpty = !focus?.headline && !focus?.summary && !focus?.body && !(focus?.metrics.length);
  if (isEmpty && !isStaff) return null;

  const handleSave = async () => {
    await save.mutateAsync({
      headline: headline.trim() || null,
      summary: summary.trim() || null,
      metrics: metrics.filter((m) => m.label.trim()),
      body: body.trim() || null,
    });
    setEditing(false);
  };

  return (
    <Card className="border-primary/30">
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-4 w-4 text-primary" />
            {focus?.headline || 'Focus'}
          </CardTitle>
          {focus?.summary && !editing && (
            <p className="mt-1 text-sm text-muted-foreground">{focus.summary}</p>
          )}
        </div>
        {isStaff && !editing && (
          <Button variant="outline" size="sm" className="shrink-0 gap-1" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {editing ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>Headline</Label>
              <Input value={headline} onChange={(e) => setHeadline(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Summary</Label>
              <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} />
            </div>

            <div className="space-y-2">
              <Label>Expected vs. actual</Label>
              {metrics.map((m, i) => (
                <div key={i} className="grid grid-cols-[2fr_1fr_1fr_auto] items-center gap-2">
                  <Input
                    value={m.label}
                    placeholder="Metric"
                    onChange={(e) =>
                      setMetrics((prev) => prev.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                    }
                  />
                  <Input
                    value={m.expected}
                    placeholder="Expected"
                    onChange={(e) =>
                      setMetrics((prev) => prev.map((x, j) => (j === i ? { ...x, expected: e.target.value } : x)))
                    }
                  />
                  <Input
                    value={m.actual}
                    placeholder="Actual"
                    onChange={(e) =>
                      setMetrics((prev) => prev.map((x, j) => (j === i ? { ...x, actual: e.target.value } : x)))
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    onClick={() => setMetrics((prev) => prev.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="gap-1"
                onClick={() => setMetrics((prev) => [...prev, { label: '', expected: '', actual: '' }])}
              >
                <Plus className="h-3.5 w-3.5" /> Add metric
              </Button>
            </div>

            <div className="space-y-1">
              <Label>Options</Label>
              <p className="text-xs text-muted-foreground">
                Use <code>## Title</code>, <code>### Subtitle</code> and <code>- item</code> (two spaces to
                indent a sub-item).
              </p>
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={16}
                className="font-mono text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditing(false)} disabled={save.isPending}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={save.isPending} className="gap-2">
                {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Save
              </Button>
            </div>
          </div>
        ) : (
          <>
            {isEmpty && (
              <p className="text-sm text-muted-foreground">
                No focus set for this account yet — click Edit to add the bottleneck and the options.
              </p>
            )}

            {focus && focus.metrics.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {focus.metrics.map((m, i) => (
                  <div key={i} className="rounded-lg border p-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">{m.label}</p>
                    <div className="mt-1.5 flex items-baseline gap-3">
                      <span className="text-2xl font-bold text-amber-500">{m.actual}</span>
                      <span className="text-sm text-muted-foreground">
                        vs. <span className="font-semibold text-foreground">{m.expected}</span> expected
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {focus?.body && <BodyText body={focus.body} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}
