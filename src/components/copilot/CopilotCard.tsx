import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { CopilotQueueItem } from '@/hooks/useCopilotQueue';
import { useCopilotDealContext, CopilotCadenceStep } from '@/hooks/useCopilotDealContext';
import { CopilotCopyHistory } from '@/components/copilot/CopilotCopyHistory';
import {
  resolveSuggestion, approveLearnedRule, CopilotSuggestion,
  COPILOT_INTENTS, CopilotIntent, intentLabel,
} from '@/hooks/useCopilotSuggest';
import { GenState } from '@/hooks/useCopilotGenerations';
import { CopilotCommitDialog } from '@/components/copilot/CopilotCommitDialog';
import { ActivityCopyBlock } from '@/components/pipeline/ActivityCopyBlock';
import { DealDetailSheet } from '@/components/pipeline/DealDetailSheet';
import { Deal } from '@/types/pipeline';
import { useClient } from '@/contexts/ClientContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Target,
  History,
  ArrowRight,
  Copy,
  User,
  Building2,
  CheckCircle2,
  Circle,
  CalendarPlus,
  CalendarClock,
  Sparkles,
  Loader2,
  ExternalLink,
  MessageSquareWarning,
  GraduationCap,
  DollarSign,
  X,
} from 'lucide-react';
import { PIPEDRIVE_ACTIVITY_TYPES, activityTypeLabel } from '@/hooks/useActivitiesStatus';
import { formatCopilotDate } from '@/lib/copilotDates';

interface CopilotCardProps {
  item: CopilotQueueItem;
  clientId: string;
  // Fluxo de captura: sugestão já gerada pelo copilot-ingest
  initialSuggestion?: CopilotSuggestion | null;
  // Geração assíncrona controlada pela página (useCopilotGenerations)
  genState?: GenState;
  onGenerate: (opts?: { feedbackText?: string; previousMessage?: string; intent?: CopilotIntent }) => void;
  onMessageChange: (message: string) => void;
  // Descartar o card sem marcar a atividade como feita (já foi resolvido fora
  // da ferramenta, ex.: registrado direto no Pipedrive).
  onDismiss?: () => void;
}

function nextCadenceSteps(
  steps: CopilotCadenceStep[],
  currentStepId: string | null | undefined,
): CopilotCadenceStep[] {
  if (steps.length === 0) return [];
  if (!currentStepId) return steps.slice(0, 2);
  const idx = steps.findIndex(s => s.id === currentStepId);
  if (idx === -1) return steps.slice(0, 2);
  return steps.slice(idx + 1, idx + 3);
}

function AiSuggestionPanel({
  clientId,
  dealPipedriveId,
  genState,
  initialSuggestion,
  onGenerate,
  onMessageChange,
}: {
  clientId: string;
  dealPipedriveId?: string | null;
  genState?: GenState;
  initialSuggestion?: CopilotSuggestion | null;
  onGenerate: (opts?: { feedbackText?: string; previousMessage?: string; intent?: CopilotIntent }) => void;
  onMessageChange: (message: string) => void;
}) {
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [ruleResolvedFor, setRuleResolvedFor] = useState<string | null>(null);
  // Objetivo da mensagem: 'auto' deixa o copiloto derivar do objetivo da etapa.
  // Trocar aqui não regera sozinho — a geração é explícita, no botão.
  const [intentSel, setIntentSel] = useState<CopilotIntent | 'auto'>('auto');

  const generating = genState?.status === 'generating';
  const suggestion = genState?.suggestion ?? initialSuggestion ?? null;
  const message = genState?.message ?? suggestion?.suggested_message ?? '';

  // Regra aprendida a aprovar: veio da última regeneração com feedback
  const pendingRule =
    suggestion?.learned_rule && suggestion.id !== ruleResolvedFor
      ? { rule: suggestion.learned_rule, suggestionId: suggestion.id }
      : null;

  const intentEscolhido = intentSel === 'auto' ? undefined : intentSel;

  // Objetivo escolhido difere do que gerou a mensagem na tela: o botão de gerar
  // vira a ação principal, para ficar claro que a troca só vale na próxima.
  const intentPendente = !!suggestion && intentSel !== 'auto' && intentSel !== suggestion.intent;

  const doGenerate = (feedback?: string) => {
    onGenerate({
      intent: intentEscolhido,
      // A troca de objetivo É o feedback: o vendedor leu a mensagem, viu que o
      // copiloto mirou no alvo errado e corrigiu o alvo. Segue o mesmo caminho
      // do feedback escrito (vira regra aprendida, com aprovação do gestor),
      // só que sem ele precisar digitar nada.
      ...(intentPendente && !feedback ? { intentChanged: true, previousMessage: message } : {}),
      ...(feedback ? { feedbackText: feedback, previousMessage: message } : {}),
    });
    setFeedbackOpen(false);
    setFeedbackText('');
  };

  const seletorObjetivo = (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs text-muted-foreground shrink-0">Objetivo:</span>
      <Select value={intentSel} onValueChange={v => setIntentSel(v as CopilotIntent | 'auto')}>
        <SelectTrigger className="h-8 w-[210px] text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="auto" className="text-xs">
            Automático (objetivo da etapa)
          </SelectItem>
          {COPILOT_INTENTS.map(i => (
            <SelectItem key={i.value} value={i.value} className="text-xs">
              {i.label} — {i.hint}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {suggestion && intentSel === 'auto' && suggestion.intent_auto && (
        <span className="text-xs text-muted-foreground">
          usou: {intentLabel(suggestion.intent)}
        </span>
      )}
      {intentPendente && (
        <span className="text-xs text-muted-foreground">
          vale na próxima geração
        </span>
      )}
    </div>
  );

  const handleApproveRule = async () => {
    if (!pendingRule) return;
    try {
      await approveLearnedRule(clientId, pendingRule.rule, pendingRule.suggestionId);
      toast.success('Regra aprovada — vale para todas as próximas sugestões desta conta.');
      setRuleResolvedFor(pendingRule.suggestionId);
    } catch (error) {
      toast.error('Erro ao salvar a regra');
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(message);
    toast.success('Mensagem copiada!');
    if (suggestion) {
      resolveSuggestion(
        suggestion.id,
        message === suggestion.suggested_message ? 'accepted' : 'edited_accepted',
        message,
      );
    }
  };

  // Ainda sem sugestão: botão de gerar (ou spinner enquanto roda em background)
  if (!suggestion) {
    return (
      <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
        {seletorObjetivo}
        <Button size="sm" variant="secondary" onClick={() => doGenerate()} disabled={generating}>
          {generating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
          {generating ? 'Escrevendo no brand voice...' : 'Gerar mensagem com IA'}
        </Button>
        {generating && (
          <p className="text-xs text-muted-foreground">
            Pode abrir outra atividade — esta continua gerando e avisa na fila quando ficar pronta.
          </p>
        )}
        {genState?.status === 'error' && (
          <p className="text-xs text-destructive">{genState.error}</p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 pt-3 border-t border-border/50 space-y-3">
      <div className="flex items-center gap-2">
        <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs font-medium text-muted-foreground">Sugestão da IA</span>
        {suggestion.message_channel !== 'other' && (
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
            {suggestion.message_channel}
          </Badge>
        )}
        {generating && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
      </div>
      {suggestion.situation_summary && (
        <p className="text-xs text-muted-foreground">{suggestion.situation_summary}</p>
      )}

      {/* O que já foi dito a este contato — compacto, abre no clique. Ajuda a
          aprovar a mensagem nova sem reabrir o Pipedrive. */}
      <CopilotCopyHistory clientId={clientId} dealPipedriveId={dealPipedriveId} />

      {/* v3 — avaliação crítica da atividade em fila, com racional do histórico
          da conta. Só recomenda: quem decide é o vendedor, no commit. */}
      {suggestion.activity_assessment && (
        suggestion.activity_assessment.verdict === 'replace' ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-sm flex items-start gap-2">
            <MessageSquareWarning className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
            <div>
              <span className="font-medium">Esta atividade pode não ser a melhor jogada. </span>
              <span className="text-muted-foreground">{suggestion.activity_assessment.rationale}</span>
              <p className="text-xs text-muted-foreground mt-1">
                A "Próxima atividade sugerida" abaixo já é a substituta — você decide
                no "Concluir e agendar próxima".
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-md border border-border p-2.5 text-sm flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
            <div>
              <span className="font-medium">Atividade validada pelo histórico da conta. </span>
              <span className="text-muted-foreground">{suggestion.activity_assessment.rationale}</span>
            </div>
          </div>
        )
      )}

      <Textarea
        value={message}
        onChange={e => onMessageChange(e.target.value)}
        rows={7}
        className="text-sm"
      />

      {/* WhatsApp/Instagram: linha em branco separa BALÕES — preview ao vivo
          com copiar por balão (o vendedor envia um por vez, conversa fluida). */}
      {(suggestion.message_channel === 'whatsapp' || suggestion.message_channel === 'instagram') && (() => {
        const bubbles = message.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
        if (bubbles.length < 2) return null;
        return (
          <div className="rounded-md border border-border bg-muted/20 p-2.5 space-y-1.5">
            <p className="text-[11px] text-muted-foreground">
              {bubbles.length} balões — envie um por vez:
            </p>
            {bubbles.map((b, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <div className="flex-1 rounded-lg rounded-tl-sm border border-border bg-background px-2.5 py-1.5 text-sm whitespace-pre-wrap">
                  {b}
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 shrink-0"
                  onClick={() => {
                    navigator.clipboard.writeText(b);
                    toast.success(`Balão ${i + 1} copiado`);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        );
      })()}

      {seletorObjetivo}

      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" onClick={handleCopy}>
          <Copy className="h-3.5 w-3.5 mr-2" />
          Copiar mensagem
        </Button>
        <Button
          size="sm"
          variant={intentPendente ? 'secondary' : 'ghost'}
          onClick={() => doGenerate()}
          disabled={generating}
        >
          {generating ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 mr-2" />}
          {intentPendente ? 'Gerar com esse objetivo' : 'Gerar outra'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setFeedbackOpen(v => !v)}>
          <MessageSquareWarning className="h-3.5 w-3.5 mr-2" />
          Dar feedback
        </Button>
      </div>

      {/* Loop de feedback: corrige a mensagem E pode virar regra permanente */}
      {feedbackOpen && (
        <div className="rounded-md border border-border p-2.5 space-y-2">
          <p className="text-xs text-muted-foreground">
            O que está errado nessa mensagem? A IA reescreve e, se o feedback
            valer como regra geral, você aprova pra valer sempre.
          </p>
          <Textarea
            value={feedbackText}
            onChange={e => setFeedbackText(e.target.value)}
            placeholder="Ex.: nunca oferecer desconto sem o cliente pedir; não usar emoji em e-mail..."
            rows={2}
            className="text-sm"
          />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => doGenerate(feedbackText)}
            disabled={generating || !feedbackText.trim()}
          >
            {generating ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 mr-2" />}
            Corrigir com esse feedback
          </Button>
        </div>
      )}

      {pendingRule && (
        <div className="rounded-md border border-primary/40 bg-primary/5 p-2.5 space-y-2">
          <div className="flex items-start gap-2 text-sm">
            <GraduationCap className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <span className="font-medium">Regra aprendida: </span>
              <span className="text-muted-foreground">{pendingRule.rule}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleApproveRule}>
              Aprovar — valer sempre nesta conta
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRuleResolvedFor(pendingRule.suggestionId)}>
              Só desta vez
            </Button>
          </div>
        </div>
      )}
      {suggestion.next_activity && (
        <div className="rounded-md border border-border p-2.5 text-sm flex items-start gap-2">
          <CalendarPlus className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
          <div>
            <span className="font-medium">Próxima atividade sugerida: </span>
            <span className="text-muted-foreground">
              [{activityTypeLabel(suggestion.next_activity.type)}] {suggestion.next_activity.subject}
              {' — '}em {suggestion.next_activity.days_from_now} dia(s)
            </span>
            {suggestion.next_activity.note && (
              <p className="text-xs text-muted-foreground mt-1">{suggestion.next_activity.note}</p>
            )}
          </div>
        </div>
      )}
      {suggestion.suggested_stage_name && (
        <div className="rounded-md border border-border p-2.5 text-sm flex items-start gap-2">
          <ArrowRight className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
          <div>
            <span className="font-medium">Sugestão de etapa: </span>
            <span className="text-muted-foreground">
              mover para <Badge variant="outline" className="mx-1">{suggestion.suggested_stage_name}</Badge>
              {suggestion.stage_change_reason ? ` — ${suggestion.stage_change_reason}` : ''}
            </span>
            <p className="text-xs text-muted-foreground mt-1">
              Você confirma (ou não) no "Concluir e agendar próxima".
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function CopilotCard({ item, clientId, initialSuggestion, genState, onGenerate, onMessageChange, onDismiss }: CopilotCardProps) {
  const { context, isLoading } = useCopilotDealContext(clientId, item.deal);
  const { selectedClient } = useClient();
  const [commitOpen, setCommitOpen] = useState(false);
  const [crmDeal, setCrmDeal] = useState<Deal | null>(null);
  const [crmOpen, setCrmOpen] = useState(false);
  const [crmLoading, setCrmLoading] = useState(false);

  // Sugestão/rascunho vêm do gerenciador de gerações (async, sobrevive à
  // navegação); captura usa a sugestão já gerada como fallback.
  const aiSuggestion = genState?.suggestion ?? initialSuggestion ?? null;
  const aiDraft = genState?.message ?? aiSuggestion?.suggested_message ?? '';

  // "Abrir no CRM": monta o Deal completo e abre a MESMA sheet do Pipeline
  const openInCrm = async () => {
    if (!item.deal) return;
    setCrmLoading(true);
    try {
      const { data } = await (supabase as any)
        .from('pipedrive_deals')
        .select('id, pipedrive_id, title, amount, status, stage_id, pipeline_id, expected_close_date, owner_email')
        .eq('id', item.deal.id)
        .maybeSingle();
      if (!data) throw new Error('Deal não encontrado');
      setCrmDeal({
        ...data,
        organization_name: context?.orgName ?? null,
        person_name: context?.person?.name ?? null,
        person_email: context?.person?.primary_email ?? null,
        person_phone: context?.person?.primary_phone ?? null,
      });
      setCrmOpen(true);
    } catch (error) {
      toast.error('Erro ao abrir o deal no CRM');
    } finally {
      setCrmLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const deal = item.deal;
  const activity = item.activity;
  const nextSteps = nextCadenceSteps(
    context?.cadenceSteps || [],
    context?.cadenceProgress?.current_step_id,
  );

  const copyNextStepTemplate = (step: CopilotCadenceStep) => {
    const body = step.channel === 'call' ? step.call_script : step.copy_template;
    if (!body) return;
    navigator.clipboard.writeText(body);
    toast.success('Copy copiada!');
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho: o que fazer agora */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 mb-1">
                {activity ? (
                  <Badge variant="secondary">{activityTypeLabel(activity.type)}</Badge>
                ) : (
                  <Badge variant="destructive" className="gap-1">
                    <CalendarPlus className="h-3 w-3" />
                    Agendar próxima ação
                  </Badge>
                )}
                {activity?.due_date && (
                  <span className="text-xs text-muted-foreground">
                    {formatCopilotDate(activity.due_date)}
                    {activity.due_time ? ` · ${activity.due_time.slice(0, 5)}` : ''}
                  </span>
                )}
              </div>
              <CardTitle className="text-lg">
                {activity?.subject || deal?.title || 'Atividade'}
              </CardTitle>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm text-muted-foreground">
                {deal?.title && activity && <span>{deal.title}</span>}
                {(item.personName || context?.person?.name) && (
                  <span className="flex items-center gap-1">
                    <User className="h-3.5 w-3.5" />
                    {item.personName || context?.person?.name}
                  </span>
                )}
                {context?.orgName && (
                  <span className="flex items-center gap-1">
                    <Building2 className="h-3.5 w-3.5" />
                    {context.orgName}
                  </span>
                )}
                {context?.stageName && <Badge variant="outline">{context.stageName}</Badge>}
              </div>
              {/* Linha CRM: os dados do deal que o vendedor veria no Pipeline */}
              {deal && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-muted-foreground">
                  {deal.amount != null && deal.amount > 0 && (
                    <span className="flex items-center gap-1">
                      <DollarSign className="h-3 w-3" />
                      {Number(deal.amount).toLocaleString()} {deal.currency || selectedClient?.currency || ''}
                    </span>
                  )}
                  {deal.expected_close_date && (
                    <span className="flex items-center gap-1">
                      <CalendarClock className="h-3 w-3" />
                      previsão: {formatCopilotDate(deal.expected_close_date)}
                    </span>
                  )}
                  {deal.next_activity_date && (
                    <span className="flex items-center gap-1">
                      <CalendarPlus className="h-3 w-3" />
                      próx. atividade registrada: {formatCopilotDate(deal.next_activity_date)}
                    </span>
                  )}
                  {deal.owner_name && (
                    <span className="flex items-center gap-1">
                      <User className="h-3 w-3" />
                      dono: {deal.owner_name}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-col items-end gap-1.5 shrink-0">
              {deal && (
                <Button variant="outline" size="sm" onClick={openInCrm} disabled={crmLoading}>
                  {crmLoading ? <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" /> : <ExternalLink className="h-3.5 w-3.5 mr-2" />}
                  Abrir no CRM
                </Button>
              )}
              {onDismiss && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onDismiss}
                  className="text-muted-foreground hover:text-foreground"
                  title="Já resolvido fora da ferramenta — some com este card sem mexer no Pipedrive"
                >
                  <X className="h-3.5 w-3.5 mr-2" />
                  Descartar card
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        {(context?.stageConfig?.objective || context?.stageConfig?.exit_validation) && (
          <CardContent className="pt-0 space-y-2">
            {context.stageConfig.objective && (
              <div className="flex items-start gap-2 text-sm">
                <Target className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                <div>
                  <span className="font-medium">Objetivo da etapa: </span>
                  <span className="text-muted-foreground">{context.stageConfig.objective}</span>
                </div>
              </div>
            )}
            {context.stageConfig.exit_validation && (
              <div className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                <div>
                  <span className="font-medium">Para avançar: </span>
                  <span className="text-muted-foreground">
                    {context.stageConfig.exit_validation}
                  </span>
                </div>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Copy recomendada */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Mensagem</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {activity && deal ? (
            <ActivityCopyBlock
              dealId={deal.id}
              activityId={activity.id}
              activityType={activity.type || 'task'}
              activitySubject={activity.subject}
              cadenceProgress={context?.cadenceProgress ?? null}
              cadenceSteps={context?.cadenceSteps ?? []}
              clientId={clientId}
              stageConfigId={context?.stageConfig?.id ?? null}
            />
          ) : nextSteps.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                Este deal está sem próxima atividade. Sugestão da cadência:
              </p>
              {(() => {
                const step = nextSteps[0];
                const body = step.channel === 'call' ? step.call_script : step.copy_template;
                return (
                  <div className="rounded-md border border-border p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">Dia {step.day_number}</Badge>
                        <Badge variant="outline">{step.channel}</Badge>
                        {step.subject && <span className="text-sm">{step.subject}</span>}
                      </div>
                      {body && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => copyNextStepTemplate(step)}
                          title="Copiar"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                    {body && (
                      <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                        {body}
                      </p>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {deal
                ? 'Sem cadência configurada para este pipeline no Canvas de Vendas.'
                : 'Atividade sem deal vinculado no Pipedrive — sem contexto para sugerir mensagem.'}
            </p>
          )}
          {deal && (
            <AiSuggestionPanel
              clientId={clientId}
              dealPipedriveId={item.deal?.pipedrive_id}
              genState={genState}
              initialSuggestion={initialSuggestion}
              onGenerate={onGenerate}
              onMessageChange={onMessageChange}
            />
          )}
        </CardContent>
      </Card>

      {/* Commit: concluir atual + agendar próxima (1 confirmação) */}
      {deal && (
        <>
          <div className="flex justify-end">
            <Button onClick={() => setCommitOpen(true)}>
              <CheckCircle2 className="h-4 w-4 mr-2" />
              {activity ? 'Concluir e agendar próxima' : 'Agendar próxima atividade'}
            </Button>
          </div>
          <CopilotCommitDialog
            open={commitOpen}
            onOpenChange={setCommitOpen}
            clientId={clientId}
            item={item}
            suggestion={aiSuggestion}
            draftMessage={aiDraft}
            onCommitted={() => { /* fila invalida e avança sozinha */ }}
          />
          <DealDetailSheet
            deal={crmDeal}
            open={crmOpen}
            onOpenChange={setCrmOpen}
            clientId={clientId}
            pipelineId={crmDeal?.pipeline_id ?? null}
            currency={crmDeal ? (item.deal?.currency || selectedClient?.currency || 'EUR') : 'EUR'}
            stageName={context?.stageName || ''}
          />
        </>
      )}

      {/* Próximos passos */}
      {nextSteps.length > 0 && activity && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ArrowRight className="h-4 w-4" />
              Próximos passos da cadência
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-2">
            {nextSteps.map(step => (
              <div key={step.id} className="flex items-center gap-2 text-sm">
                <Circle className="h-2 w-2 shrink-0 fill-muted-foreground text-muted-foreground" />
                <Badge variant="secondary" className="shrink-0">
                  Dia {step.day_number}
                </Badge>
                <Badge variant="outline" className="shrink-0">
                  {step.channel}
                </Badge>
                <span className="text-muted-foreground truncate">
                  {step.subject || step.action_type}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Histórico recente */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-4 w-4" />
            Histórico recente
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {(context?.history || []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem histórico registrado para este deal.</p>
          ) : (
            <div className="space-y-3">
              {context!.history.map((entry, i) => (
                <div key={i} className="flex items-start gap-2 text-sm">
                  {entry.kind === 'activity' ? (
                    entry.done ? (
                      <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-green-500" />
                    ) : (
                      <Circle className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                    )
                  ) : (
                    <History className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium truncate">{entry.label}</span>
                      {entry.date && (
                        <span className="text-xs text-muted-foreground shrink-0">{formatCopilotDate(entry.date)}</span>
                      )}
                    </div>
                    {entry.detail && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{entry.detail}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
