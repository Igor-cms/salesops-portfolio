import { useMemo, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { useClient, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import { useCopilotPrompts, CopilotPrompt } from '@/hooks/useCopilotPrompts';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { FileCode2, Pencil, History, Loader2, RotateCcw, Trash2, FlaskConical, Sparkles } from 'lucide-react';

// Editor de prompts do Copiloto (/copiloto/prompts) — manager/owner.
// Cada chave é um prompt em produção; editar cria versão nova (histórico com
// restauração). Escopo global ou override da conta selecionada. O agente
// futuro ("Converse com o CRM") registra novas chaves aqui e ganha o editor
// de graça.

const PROMPT_DEFS: {
  key: string;
  label: string;
  description: string;
  placeholders: { token: string; meaning: string }[];
}[] = [
  {
    key: 'copilot-suggest.system',
    label: 'Sugestão de mensagem (Copiloto)',
    description: 'Persona e regras de como a IA escreve a mensagem, propõe a próxima atividade e sugere mudança de etapa.',
    // Esta lista é a trava: o que não estiver aqui pode sumir de uma versão
    // editada à mão e o bloco correspondente nunca chega ao modelo. Foi o que
    // aconteceu com a assinatura (mensagens saíam assinadas com o nome de
    // outra pessoa da equipe). Placeholder novo no código entra aqui junto.
    placeholders: [
      { token: '{{language}}', meaning: 'idioma da conta (brand voice)' },
      { token: '{{client_name}}', meaning: 'nome da conta' },
      { token: '{{brand_voice_block}}', meaning: 'tom/voz/regras/exemplos do brand voice' },
      { token: '{{learned_rules_block}}', meaning: 'regras aprendidas com feedback' },
      { token: '{{lead_name_block}}', meaning: 'como tratar o lead (ou não ter nome confiável)' },
      { token: '{{sender_block}}', meaning: 'quem está escrevendo — nome de quem assina' },
      { token: '{{signature_block}}', meaning: 'assinatura de e-mail do vendedor na conta' },
      { token: '{{offer_block}}', meaning: 'ofertas vigentes, MOQ e frete da conta' },
      { token: '{{kb_block}}', meaning: 'trechos da base de conhecimento da conta' },
      { token: '{{intent_block}}', meaning: 'objetivo da mensagem (escolha do AE) + trava de oferta' },
    ],
  },
  {
    key: 'copilot-ingest.extract',
    label: 'Extração de conversa (captura)',
    description: 'Como a IA lê o texto/print colado: identificar interlocutor, transcrever e resumir.',
    placeholders: [],
  },
  {
    key: 'meeting-summarize.system',
    label: 'Resumo de reunião',
    description: 'Como a IA resume reuniões e extrai action items (Resumos Reuniões).',
    placeholders: [
      { token: '{{source_label}}', meaning: 'origem do texto (transcrição, ligação...)' },
      { token: '{{client_clause}}', meaning: 'trecho " referente ao cliente X" quando houver' },
    ],
  },
];

interface EditorState {
  def: (typeof PROMPT_DEFS)[number];
  scopeClientId: string | null; // null = global
  initialContent: string;
}

export default function CopilotPrompts() {
  const { effectiveIsManager } = useAuth();
  const { selectedClient } = useClient();
  const clientId = selectedClient?.id === ALL_CLIENTS_ID ? null : selectedClient?.id ?? null;

  const { prompts, isLoading, save, removeOverride } = useCopilotPrompts(clientId);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [content, setContent] = useState('');
  const [notes, setNotes] = useState('');
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  // Ajuste por IA: direção do gestor → prompt reescrito
  const [aiOpen, setAiOpen] = useState(false);
  const [direction, setDirection] = useState('');
  const [aiPending, setAiPending] = useState(false);

  const askAiToEdit = async () => {
    if (!editor || !direction.trim()) return;
    setAiPending(true);
    try {
      const { data, error } = await supabase.functions.invoke('copilot-edit-prompt', {
        body: {
          currentPrompt: content,
          direction,
          requiredPlaceholders: editor.def.placeholders.map(p => p.token),
        },
      });
      if (error) {
        let message = error.message;
        try {
          const context = 'context' in error ? error.context : null;
          if (context instanceof Response) {
            const body: unknown = await context.json();
            if (
              typeof body === 'object'
              && body !== null
              && 'error' in body
              && typeof body.error === 'string'
            ) {
              message = body.error;
            }
          }
        } catch { /* mantém padrão */ }
        throw new Error(message);
      }
      if (data?.error) throw new Error(data.error);
      setContent(data.revisedPrompt);
      setNotes(prev => prev || `IA: ${data.summary || direction.slice(0, 80)}`);
      setDirection('');
      setAiOpen(false);
      toast.success('Prompt reescrito pela IA — revise e publique.', {
        description: data.summary || undefined,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao pedir ajuste à IA');
    } finally {
      setAiPending(false);
    }
  };

  const byKey = useMemo(() => {
    const map = new Map<string, { global: CopilotPrompt | null; override: CopilotPrompt | null; history: CopilotPrompt[] }>();
    for (const def of PROMPT_DEFS) {
      const rows = prompts.filter(p => p.prompt_key === def.key);
      map.set(def.key, {
        global: rows.find(p => p.client_id === null && p.is_active) ?? null,
        override: rows.find(p => p.client_id !== null && p.is_active) ?? null,
        history: rows,
      });
    }
    return map;
  }, [prompts]);

  const openEditor = (def: (typeof PROMPT_DEFS)[number], scopeClientId: string | null) => {
    const entry = byKey.get(def.key);
    const base = scopeClientId
      ? entry?.override?.content ?? entry?.global?.content ?? ''
      : entry?.global?.content ?? '';
    setEditor({ def, scopeClientId, initialContent: base });
    setContent(base);
    setNotes('');
    setAiOpen(false);
    setDirection('');
  };

  const handleSave = async () => {
    if (!editor) return;
    if (!content.trim()) {
      toast.error('O prompt não pode ficar vazio');
      return;
    }
    const missing = editor.def.placeholders.filter(p => !content.includes(p.token));
    if (missing.length > 0) {
      toast.error(`Faltam placeholders obrigatórios: ${missing.map(m => m.token).join(', ')}`);
      return;
    }
    try {
      await save.mutateAsync({
        promptKey: editor.def.key,
        scopeClientId: editor.scopeClientId,
        content,
        notes,
      });
      toast.success('Nova versão publicada.', {
        description: 'Rode os evals (scripts/copilot_eval.cjs) para confirmar que nada quebrou.',
        duration: 8000,
      });
      setEditor(null);
    } catch (error) {
      toast.error('Erro ao salvar o prompt');
    }
  };

  const handleRestore = async (row: CopilotPrompt) => {
    const def = PROMPT_DEFS.find(d => d.key === row.prompt_key);
    if (!def) return;
    try {
      await save.mutateAsync({
        promptKey: row.prompt_key,
        scopeClientId: row.client_id,
        content: row.content,
        notes: `Restaurada da v${row.version}`,
      });
      toast.success(`v${row.version} restaurada como nova versão ativa.`);
    } catch {
      toast.error('Erro ao restaurar');
    }
  };

  if (!effectiveIsManager) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Página disponível apenas para managers.</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <FileCode2 className="h-7 w-7" />
            Copiloto · Prompts
          </h1>
          <p className="text-muted-foreground mt-1">
            O "como se comportar" de cada IA, versionado. Editar publica na hora —{' '}
            <span className="text-foreground font-medium">rode os evals antes de mexer e depois de publicar</span>.
          </p>
        </div>

        {isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          PROMPT_DEFS.map(def => {
            const entry = byKey.get(def.key)!;
            const active = entry.override ?? entry.global;
            return (
              <Card key={def.key}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        {def.label}
                        {entry.override && clientId && (
                          <Badge variant="secondary" className="text-[10px]">
                            override: {selectedClient?.name}
                          </Badge>
                        )}
                        {active && (
                          <Badge variant="outline" className="text-[10px]">v{active.version}</Badge>
                        )}
                      </CardTitle>
                      <CardDescription className="mt-1">{def.description}</CardDescription>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button variant="outline" size="sm" onClick={() => openEditor(def, null)}>
                        <Pencil className="h-3.5 w-3.5 mr-1.5" />
                        Editar padrão
                      </Button>
                      {clientId && (
                        entry.override ? (
                          <>
                            <Button variant="outline" size="sm" onClick={() => openEditor(def, clientId)}>
                              <Pencil className="h-3.5 w-3.5 mr-1.5" />
                              Editar override
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={async () => {
                                await removeOverride.mutateAsync({ promptKey: def.key, scopeClientId: clientId });
                                toast.success('Override removido — volta a valer o padrão global.');
                              }}
                              title="Remover override (volta ao global)"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => openEditor(def, clientId)}>
                            Override p/ {selectedClient?.name}
                          </Button>
                        )
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setHistoryKey(historyKey === def.key ? null : def.key)}>
                        <History className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 space-y-2">
                  <pre className="whitespace-pre-wrap rounded-md border border-border p-3 text-[11px] max-h-40 overflow-y-auto text-muted-foreground">
                    {active?.content || 'Sem versão na tabela — a function usa o fallback do código.'}
                  </pre>
                  {historyKey === def.key && (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-muted-foreground">Histórico</p>
                      {entry.history.map(row => (
                        <div key={row.id} className="flex items-center justify-between text-xs rounded-md border border-border px-2.5 py-1.5">
                          <span className="truncate">
                            v{row.version} {row.client_id ? '(override)' : '(global)'}
                            {row.is_active && <Badge variant="default" className="ml-2 text-[10px]">ativa</Badge>}
                            {row.notes ? ` — ${row.notes}` : ''}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-muted-foreground">{row.created_at.slice(0, 10)}</span>
                            {!row.is_active && (
                              <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => handleRestore(row)}>
                                <RotateCcw className="h-3 w-3 mr-1" />
                                restaurar
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {editor && (
        <Dialog open onOpenChange={open => !open && setEditor(null)}>
          <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editor.def.label} —{' '}
                {editor.scopeClientId ? `override de ${selectedClient?.name}` : 'padrão global (todas as contas)'}
              </DialogTitle>
              <DialogDescription>
                Salvar publica uma versão nova imediatamente (a anterior fica no histórico).
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {editor.def.placeholders.length > 0 && (
                <div className="rounded-md border border-border p-2.5 text-xs space-y-1">
                  <p className="font-medium">Placeholders obrigatórios (o código preenche com os dados):</p>
                  {editor.def.placeholders.map(p => {
                    const ausente = !content.includes(p.token);
                    return (
                      <p key={p.token} className={ausente ? 'text-destructive' : 'text-muted-foreground'}>
                        <code className={ausente ? 'text-destructive' : 'text-foreground'}>{p.token}</code> — {p.meaning}
                        {ausente && ' (faltando neste texto)'}
                      </p>
                    );
                  })}
                </div>
              )}
              {/* Prompt salvo antes de um placeholder novo existir: o runtime
                  anexa o bloco ao fim, mas o texto fica sem posicionamento. */}
              {editor.def.placeholders.some(p => !content.includes(p.token)) && (
                <div className="rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-xs">
                  Faltam placeholders neste prompt. Enquanto não forem incluídos, o Copiloto
                  anexa esses blocos no fim da mensagem de sistema (funciona, mas sem o
                  posicionamento que você escolheu). Adicione-os no ponto certo do texto
                  para poder salvar.
                </div>
              )}
              {/* Ajuste por IA: manda a direção, a IA reescreve; você revisa */}
              <div className="rounded-md border border-primary/40 bg-primary/5 p-2.5 space-y-2">
                {!aiOpen ? (
                  <Button variant="secondary" size="sm" onClick={() => setAiOpen(true)}>
                    <Sparkles className="h-3.5 w-3.5 mr-2" />
                    Pedir ajuste à IA
                  </Button>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Descreva o que quer mudar; a IA reescreve o prompt preservando os
                      placeholders. Você revisa e publica.
                    </p>
                    <Textarea
                      value={direction}
                      onChange={e => setDirection(e.target.value)}
                      placeholder="Ex.: deixe o tom mais consultivo e menos vendedor; sempre citar a origem do café; não usar emoji em e-mail..."
                      rows={2}
                      className="text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <Button size="sm" onClick={askAiToEdit} disabled={aiPending || !direction.trim()}>
                        {aiPending ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 mr-2" />}
                        Reescrever com IA
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { setAiOpen(false); setDirection(''); }}>
                        Cancelar
                      </Button>
                    </div>
                  </>
                )}
              </div>
              <Textarea
                value={content}
                onChange={e => setContent(e.target.value)}
                rows={18}
                className="text-xs font-mono"
              />
              <Input
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="O que mudou nesta versão? (ex.: 'reforçado tom consultivo nos e-mails')"
              />
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <FlaskConical className="h-3.5 w-3.5" />
                Depois de publicar: <code>ANTHROPIC_API_KEY=... node scripts/copilot_eval.cjs</code>
              </p>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditor(null)}>Cancelar</Button>
              <Button onClick={handleSave} disabled={save.isPending || content === editor.initialContent}>
                {save.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Pencil className="h-4 w-4 mr-2" />}
                Publicar nova versão
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </AppLayout>
  );
}
