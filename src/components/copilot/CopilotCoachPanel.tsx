import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Bot, History, Loader2, Plus, Send, Trash2, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useCoachThreads } from '@/hooks/useCoachThreads';
import { CoachProposalCard, type CoachProposal } from '@/components/copilot/CoachProposalCard';

// Coach do CRM ("Converse com o CRM"): chat escopado à conta selecionada.
// A IA consulta a réplica do Pipedrive com tools de LEITURA (métricas, deals,
// atividades, notas, funil) e responde como um coach de vendas — só leitura,
// nada é escrito no CRM. Histórico vive no front (stateless no servidor).

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  tools_used?: string[];
  proposals?: CoachProposal[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === 'string';
}

function isCoachProposal(value: unknown): value is CoachProposal {
  const proposal = asRecord(value);
  if (
    !proposal ||
    (proposal.kind !== 'propose_deal_update' &&
      proposal.kind !== 'propose_activity' &&
      proposal.kind !== 'propose_note') ||
    !asRecord(proposal.input) ||
    typeof proposal.deal_pipedrive_id !== 'string' ||
    (typeof proposal.deal_uuid !== 'string' && proposal.deal_uuid !== null) ||
    !isNullableString(proposal.deal_title) ||
    !isNullableString(proposal.org_name) ||
    !isNullableString(proposal.proposed_stage_name)
  ) {
    return false;
  }

  if (proposal.current === null) return true;
  const current = asRecord(proposal.current);
  return !!current &&
    isOptionalString(current.stage_id) &&
    isOptionalString(current.stage_name) &&
    isOptionalString(current.currency) &&
    isOptionalString(current.expected_close_date) &&
    isOptionalString(current.title) &&
    (current.amount === undefined || current.amount === null || typeof current.amount === 'number');
}

const TOOL_LABELS: Record<string, string> = {
  account_metrics: 'métricas da conta',
  list_deals: 'deals',
  deal_history: 'histórico de deal',
  recent_activities: 'atividades recentes',
  funnel_snapshot: 'funil',
  account_diagnosis: 'diagnóstico da conta',
  goal_review: 'revisão de metas',
  propose_deal_update: 'proposta de alteração',
  propose_activity: 'proposta de atividade',
  propose_note: 'proposta de nota',
};

const STARTERS = [
  'Faça um diagnóstico completo da conta — quais buracos não estamos vendo?',
  'As metas deste mês estão realistas? O que precisamos para bater?',
  'Qual é o AOV desta conta nos últimos 6 meses?',
  'Quais foram as últimas atividades?',
  'Como está o funil agora?',
  'Por que estamos perdendo deals?',
];

export function CopilotCoachPanel({ clientId, clientName }: { clientId: string; clientName?: string }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const { threads, createThread, appendMessage, loadMessages, deleteThread } =
    useCoachThreads(clientId, user?.id);

  const openThread = async (id: string) => {
    try {
      const stored = await loadMessages(id);
      setMessages(stored.map(m => ({
        role: m.role,
        content: m.content,
        tools_used: Array.isArray(m.tools_used)
          ? m.tools_used.filter((tool): tool is string => typeof tool === 'string')
          : [],
        proposals: Array.isArray(m.proposals) ? m.proposals.filter(isCoachProposal) : [],
      })));
      setThreadId(id);
      setShowHistory(false);
    } catch {
      toast.error('Não consegui abrir esta conversa');
    }
  };

  const newThread = () => { setMessages([]); setThreadId(null); setShowHistory(false); };
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Trocou de conta → conversa nova (o contexto é por conta)
  useEffect(() => {
    setMessages([]);
    setInput('');
  }, [clientId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || sending) return;
    // Primeira pergunta abre a thread; as seguintes reaproveitam.
    let tid = threadId;
    if (!tid) {
      tid = await createThread(question);
      setThreadId(tid);
    }
    const history = [...messages, { role: 'user' as const, content: question }];
    setMessages(history);
    setInput('');
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke('copilot-crm-chat', {
        body: {
          clientId,
          messages: history.map(m => ({ role: m.role, content: m.content })),
        },
      });
      if (error) {
        let message = error.message;
        try {
          const context = (error as unknown as { context?: unknown }).context;
          if (context instanceof Response) {
            const body: unknown = await context.json();
            if (
              typeof body === 'object' &&
              body !== null &&
              'error' in body &&
              typeof body.error === 'string'
            ) {
              message = body.error;
            }
          }
        } catch { /* mantém padrão */ }
        throw new Error(message);
      }
      const response = asRecord(data);
      if (!response) throw new Error('Resposta inesperada do Coach');
      if (typeof response.error === 'string') throw new Error(response.error);
      const proposals: CoachProposal[] = Array.isArray(response.proposals)
        ? response.proposals.filter(isCoachProposal)
        : [];
      const toolsUsed = Array.isArray(response.tools_used)
        ? response.tools_used.filter((tool): tool is string => typeof tool === 'string')
        : [];
      const reply = String(response.reply || '');
      setMessages(prev => [...prev, { role: 'assistant', content: reply, tools_used: toolsUsed, proposals }]);
      if (tid) {
        await appendMessage(tid, { role: 'user', content: question, tools_used: [], proposals: [] });
        await appendMessage(tid, { role: 'assistant', content: reply, tools_used: toolsUsed, proposals });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao consultar o CRM');
      // Remove a pergunta órfã pra não poluir o histórico enviado depois
      setMessages(prev => prev.slice(0, -1));
      setInput(question);
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          <Bot className="h-4 w-4 mr-2" />
          Coach do CRM
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-3xl flex flex-col p-0">
        <SheetHeader className="px-4 pt-4 pb-2 border-b border-border">
          <SheetTitle className="flex items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2">
              <Bot className="h-4 w-4" />
              Coach do CRM{clientName ? ` — ${clientName}` : ''}
            </span>
            <span className="flex items-center gap-1">
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setShowHistory(v => !v)}>
                <History className="h-3.5 w-3.5" /> Histórico
              </Button>
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={newThread}>
                <Plus className="h-3.5 w-3.5" /> Nova
              </Button>
            </span>
          </SheetTitle>
          <SheetDescription className="text-xs">
            Pergunte sobre a conta — a IA consulta os dados reais do CRM antes de
            responder. Quando algo precisa mudar, ela propõe o rascunho e você
            confirma: nada vai para o Pipedrive sem o seu clique.
          </SheetDescription>
        </SheetHeader>

        {showHistory && (
          <div className="max-h-56 overflow-y-auto border-b bg-muted/20 px-4 py-2">
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Conversas anteriores</p>
            {threads.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma conversa ainda.</p>}
            {threads.map(t => (
              <div key={t.id} className="flex items-center gap-2 border-b py-1.5 last:border-b-0">
                <button
                  onClick={() => openThread(t.id)}
                  className="min-w-0 flex-1 truncate text-left text-xs hover:underline"
                  title={t.title ?? ''}
                >
                  {t.title || 'Conversa sem título'}
                </button>
                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                  {t.updated_at.slice(8, 10)}/{t.updated_at.slice(5, 7)}
                </span>
                <Button
                  variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-destructive"
                  onClick={() => deleteThread(t.id)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Comece por uma destas:</p>
              {STARTERS.map(q => (
                <button
                  key={q}
                  onClick={() => send(q)}
                  disabled={sending}
                  className="block w-full text-left text-sm rounded-md border border-border px-3 py-2 hover:bg-muted/50 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div
                className={
                  m.role === 'user'
                    ? 'max-w-[85%] rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm whitespace-pre-wrap'
                    : 'max-w-[90%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap'
                }
              >
                {m.content}
                {m.role === 'assistant' && (m.tools_used?.length ?? 0) > 0 && (
                  <div className="mt-2 pt-1.5 border-t border-border/50 flex items-center gap-1 flex-wrap">
                    <Wrench className="h-3 w-3 text-muted-foreground" />
                    {m.tools_used!.map(t => (
                      <Badge key={t} variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                        {TOOL_LABELS[t] || t}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {/* Rascunhos propostos na conversa — editáveis, aplicados a um clique. */}
          {messages.flatMap((m, mi) =>
            (m.proposals ?? []).map((p, pi) => (
              <CoachProposalCard
                key={`${mi}-${pi}`}
                proposal={p}
                clientId={clientId}
                onApplied={() => { /* o card já marca aplicado */ }}
              />
            )),
          )}
          {sending && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Consultando o CRM…
            </div>
          )}
        </div>

        <div className="border-t border-border p-3 flex items-end gap-2">
          <Textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Pergunte sobre a conta… (Enter envia)"
            rows={2}
            className="text-sm resize-none"
            disabled={sending}
          />
          <Button size="icon" onClick={() => send(input)} disabled={sending || !input.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
