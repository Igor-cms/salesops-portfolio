import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import AppLayout from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useClient, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Link } from 'react-router-dom';
import { BarChart3, FlaskConical, Loader2, FileCode2 } from 'lucide-react';

// Painel de qualidade do Copiloto (docs/copiloto-qualidade.md, Etapa 2).
// Manager/owner: como as respostas da IA estão se saindo — e o drill-down
// que transforma casos ruins em casos de teste (Etapa 3).

interface QualitySuggestion {
  id: string;
  user_id: string;
  deal_pipedrive_id: string | null;
  situation_summary: string | null;
  suggested_message: string | null;
  final_message: string | null;
  feedback_text: string | null;
  replaces_suggestion_id: string | null;
  status: string;
  created_at: string;
}

interface QualityTrace {
  id: string;
  suggestion_id: string | null;
  system_prompt: string | null;
  user_prompt: string | null;
  response_text: string | null;
  estimated_cost_usd: number | null;
  latency_ms: number | null;
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Sem desfecho',
  accepted: 'Aceita direto',
  edited_accepted: 'Editada e usada',
  dismissed: 'Descartada',
};

const STATUS_VARIANT: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  draft: 'outline',
  accepted: 'default',
  edited_accepted: 'secondary',
  dismissed: 'destructive',
};

function useQualityData(clientId: string | null) {
  return useQuery({
    queryKey: ['copilot-quality', clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const [sugRes, traceRes] = await Promise.all([
        (supabase as any)
          .from('copilot_suggestions')
          .select('id, user_id, deal_pipedrive_id, situation_summary, suggested_message, final_message, status, created_at, feedback_text, replaces_suggestion_id')
          .eq('client_id', clientId)
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(300),
        (supabase as any)
          .from('copilot_llm_traces')
          .select('id, suggestion_id, system_prompt, user_prompt, response_text, estimated_cost_usd, latency_ms')
          .eq('client_id', clientId)
          .eq('fn', 'copilot-suggest')
          .gte('created_at', since)
          .limit(300),
      ]);
      if (sugRes.error) throw sugRes.error;
      // Traces podem não existir (feature nova) — não é erro fatal
      const traces: QualityTrace[] = traceRes.data || [];
      const suggestions: QualitySuggestion[] = sugRes.data || [];

      const userIds = [...new Set(suggestions.map(s => s.user_id))];
      const nameById = new Map<string, string>();
      if (userIds.length > 0) {
        const { data: profiles } = await (supabase as any)
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds);
        for (const p of profiles || []) nameById.set(p.id, p.full_name || p.email);
      }

      return {
        suggestions,
        traceBySuggestion: new Map(traces.filter(t => t.suggestion_id).map(t => [t.suggestion_id!, t])),
        nameById,
      };
    },
  });
}

export default function CopilotQuality() {
  const { effectiveIsManager } = useAuth();
  const { selectedClient } = useClient();
  const qc = useQueryClient();
  const clientId = selectedClient?.id === ALL_CLIENTS_ID ? null : selectedClient?.id ?? null;

  const { data, isLoading } = useQualityData(clientId);
  const [openSuggestion, setOpenSuggestion] = useState<QualitySuggestion | null>(null);
  const [criteria, setCriteria] = useState('');
  const [savingCase, setSavingCase] = useState(false);

  const stats = useMemo(() => {
    const s = data?.suggestions ?? [];
    const total = s.length;
    const accepted = s.filter(x => x.status === 'accepted').length;
    const edited = s.filter(x => x.status === 'edited_accepted').length;
    const dismissed = s.filter(x => x.status === 'dismissed').length;
    const totalCost = [...(data?.traceBySuggestion.values() ?? [])]
      .reduce((acc, t) => acc + Number(t.estimated_cost_usd || 0), 0);
    const latencies = [...(data?.traceBySuggestion.values() ?? [])]
      .map(t => t.latency_ms || 0).filter(Boolean).sort((a, b) => a - b);
    const medianLatency = latencies.length ? latencies[Math.floor(latencies.length / 2)] : 0;

    // Série semanal (4 semanas)
    const weekly: { week: string; usadas: number; descartadas: number; geradas: number }[] = [];
    for (let w = 3; w >= 0; w--) {
      const start = new Date(Date.now() - (w + 1) * 7 * 24 * 3600 * 1000);
      const end = new Date(Date.now() - w * 7 * 24 * 3600 * 1000);
      const inWeek = s.filter(x => {
        const d = new Date(x.created_at);
        return d >= start && d < end;
      });
      weekly.push({
        week: format(end, 'dd/MM'),
        geradas: inWeek.length,
        usadas: inWeek.filter(x => x.status === 'accepted' || x.status === 'edited_accepted').length,
        descartadas: inWeek.filter(x => x.status === 'dismissed').length,
      });
    }
    return { total, accepted, edited, dismissed, totalCost, medianLatency, weekly };
  }, [data]);

  const openTrace = openSuggestion ? data?.traceBySuggestion.get(openSuggestion.id) : null;
  // Vizinhas na corrente do feedback: a que esta refez, e a que refez esta.
  const anterior = openSuggestion?.replaces_suggestion_id
    ? data?.suggestions.find(x => x.id === openSuggestion.replaces_suggestion_id) ?? null
    : null;
  const refeita = openSuggestion
    ? data?.suggestions.find(x => x.replaces_suggestion_id === openSuggestion.id) ?? null
    : null;

  const promoteToEvalCase = async () => {
    if (!openSuggestion || !openTrace || !clientId) return;
    if (!criteria.trim()) {
      toast.error('Descreva os critérios que a resposta certa deve cumprir');
      return;
    }
    setSavingCase(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await (supabase as any).from('copilot_eval_cases').insert({
        client_id: clientId,
        title: (openSuggestion.situation_summary || 'Caso do painel').slice(0, 120),
        system_prompt: openTrace.system_prompt || '',
        user_prompt: openTrace.user_prompt || '',
        criteria: criteria.trim(),
        source_trace_id: openTrace.id,
        source_suggestion_id: openSuggestion.id,
        created_by: auth.user?.id ?? null,
      });
      if (error) throw error;
      toast.success('Caso de teste criado — entra na próxima rodada de evals.');
      setCriteria('');
      setOpenSuggestion(null);
      qc.invalidateQueries({ queryKey: ['copilot-eval-cases', clientId] });
    } catch (error) {
      toast.error('Erro ao criar caso de teste');
    } finally {
      setSavingCase(false);
    }
  };

  if (!effectiveIsManager) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Painel disponível apenas para managers.</p>
        </div>
      </AppLayout>
    );
  }
  if (!clientId) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Selecione um cliente.</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
              <BarChart3 className="h-7 w-7" />
              Copiloto · Qualidade
            </h1>
            <p className="text-muted-foreground mt-1">
              Como as respostas da IA estão se saindo em {selectedClient?.name} (30 dias)
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/copiloto/prompts">
              <FileCode2 className="h-4 w-4 mr-2" />
              Editar prompts
            </Link>
          </Button>
        </div>

        {isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <>
            {/* KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              {[
                { label: 'Geradas', value: stats.total },
                { label: 'Taxa de uso', value: stats.total ? `${Math.round(((stats.accepted + stats.edited) / stats.total) * 100)}%` : '—' },
                { label: 'Aceitas direto', value: stats.accepted },
                { label: 'Editadas', value: stats.edited },
                { label: 'Descartadas', value: stats.dismissed },
                { label: 'Custo · latência', value: `$${stats.totalCost.toFixed(2)} · ${(stats.medianLatency / 1000).toFixed(1)}s` },
              ].map(kpi => (
                <Card key={kpi.label}>
                  <CardContent className="pt-4 pb-3">
                    <p className="text-xs text-muted-foreground">{kpi.label}</p>
                    <p className="text-xl font-semibold">{kpi.value}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Série semanal */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Por semana</CardTitle>
              </CardHeader>
              <CardContent className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.weekly}>
                    <XAxis dataKey="week" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} width={28} />
                    <Tooltip />
                    <Bar dataKey="usadas" stackId="a" fill="hsl(var(--primary))" name="Usadas" />
                    <Bar dataKey="descartadas" stackId="a" fill="hsl(var(--destructive))" name="Descartadas" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Drill-down */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Sugestões</CardTitle>
                <CardDescription>
                  Clique para ver prompt, resposta e o que o vendedor mudou. Casos
                  ruins viram casos de teste (evals).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {stats.total === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma sugestão nos últimos 30 dias.</p>
                ) : (
                  data!.suggestions.map(s => (
                    <button
                      key={s.id}
                      onClick={() => { setOpenSuggestion(s); setCriteria(''); }}
                      className="w-full text-left rounded-md border border-border px-3 py-2 hover:bg-accent/50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm truncate">
                          {s.situation_summary || s.suggested_message?.slice(0, 80) || s.id}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-muted-foreground">
                            {data!.nameById.get(s.user_id) || ''} · {s.created_at.slice(0, 10)}
                          </span>
                          <Badge variant={STATUS_VARIANT[s.status] || 'outline'} className="text-[10px]">
                            {STATUS_LABEL[s.status] || s.status}
                          </Badge>
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Drill-down dialog */}
      {openSuggestion && (
        <Dialog open onOpenChange={open => !open && setOpenSuggestion(null)}>
          <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{STATUS_LABEL[openSuggestion.status] || openSuggestion.status}</DialogTitle>
              <DialogDescription>{openSuggestion.situation_summary}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              {/* Corrente do feedback: o que o vendedor pediu, o que a IA
                  entregou depois e se dessa vez foi aceita. Antes o texto do
                  pedido só ia para o prompt e sumia. */}
              {openSuggestion.feedback_text && (
                <div className="rounded-md border border-amber-400/50 bg-amber-500/5 p-2.5">
                  <p className="mb-1 text-xs font-medium text-amber-600">
                    Refeita a pedido do vendedor
                  </p>
                  <p className="whitespace-pre-wrap text-xs">{openSuggestion.feedback_text}</p>
                  {anterior && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-muted-foreground">
                        Ver a versão que ele recusou
                      </summary>
                      <p className="mt-1.5 whitespace-pre-wrap rounded border border-border p-2 text-xs text-muted-foreground">
                        {anterior.suggested_message || '—'}
                      </p>
                    </details>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    Desfecho depois do pedido:{' '}
                    <span className="font-medium text-foreground">
                      {STATUS_LABEL[openSuggestion.status] || openSuggestion.status}
                    </span>
                  </p>
                </div>
              )}
              {refeita && (
                <div className="rounded-md border border-border bg-muted/30 p-2.5">
                  <p className="text-xs text-muted-foreground">
                    Esta versão foi recusada e refeita. Pedido:{' '}
                    <span className="font-medium text-foreground">{refeita.feedback_text}</span>
                  </p>
                  <button
                    className="mt-1 text-xs font-medium underline-offset-2 hover:underline"
                    onClick={() => setOpenSuggestion(refeita)}
                  >
                    Ver a versão que substituiu esta
                  </button>
                </div>
              )}
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">Mensagem sugerida pela IA</p>
                <p className="whitespace-pre-wrap rounded-md border border-border p-2.5 text-xs">
                  {openSuggestion.suggested_message || '—'}
                </p>
              </div>
              {openSuggestion.final_message && openSuggestion.final_message !== openSuggestion.suggested_message && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-1">Como o vendedor enviou</p>
                  <p className="whitespace-pre-wrap rounded-md border border-primary/40 p-2.5 text-xs">
                    {openSuggestion.final_message}
                  </p>
                </div>
              )}
              {openTrace ? (
                <details>
                  <summary className="text-xs font-medium text-muted-foreground cursor-pointer">
                    Prompt completo (contexto que a IA recebeu)
                    {openTrace.estimated_cost_usd != null &&
                      ` — $${Number(openTrace.estimated_cost_usd).toFixed(3)} · ${((openTrace.latency_ms || 0) / 1000).toFixed(1)}s`}
                  </summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded-md border border-border p-2.5 text-[11px] max-h-64 overflow-y-auto">
                    {openTrace.user_prompt || '—'}
                  </pre>
                </details>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Sem trace desta sugestão (anterior à ativação do rastreamento).
                </p>
              )}

              {openTrace && (
                <div className="rounded-md border border-border p-2.5 space-y-2">
                  <p className="text-xs font-medium flex items-center gap-1.5">
                    <FlaskConical className="h-3.5 w-3.5" />
                    Virar caso de teste (eval)
                  </p>
                  <Textarea
                    value={criteria}
                    onChange={e => setCriteria(e.target.value)}
                    placeholder="O que a resposta CERTA deve cumprir aqui? Ex.: responder à pergunta sobre entrega; não oferecer desconto; máx. 3 frases..."
                    rows={2}
                    className="text-xs"
                  />
                  <Button size="sm" variant="secondary" onClick={promoteToEvalCase} disabled={savingCase}>
                    {savingCase ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5 mr-2" />}
                    Salvar caso de teste
                  </Button>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </AppLayout>
  );
}
