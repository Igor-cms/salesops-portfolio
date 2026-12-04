import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useActivityMutations } from '@/hooks/useActivityMutations';
import { useDealMutations } from '@/hooks/useDealMutations';
import { resolveSuggestion, CopilotSuggestion } from '@/hooks/useCopilotSuggest';
import { CopilotQueueItem } from '@/hooks/useCopilotQueue';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { format, addDays, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Loader2, CheckCircle2, Calendar as CalendarIcon } from 'lucide-react';
import { PIPEDRIVE_ACTIVITY_TYPES } from '@/hooks/useActivitiesStatus';

// Commit do Copiloto (Fluxo 1): marca a atividade atual como feita, cria a
// próxima atividade e registra a mensagem enviada como nota no deal — tudo
// pelas edge functions dual-write existentes (pipedrive-activity/notes).
// 1 confirmação, caminho feliz de 1 clique.

interface CopilotCommitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  item: CopilotQueueItem;
  suggestion: CopilotSuggestion | null;
  draftMessage: string;
  onCommitted: () => void;
}

export function CopilotCommitDialog({
  open,
  onOpenChange,
  clientId,
  item,
  suggestion,
  draftMessage,
  onCommitted,
}: CopilotCommitDialogProps) {
  const qc = useQueryClient();
  const { markAsDone, createActivity } = useActivityMutations(clientId);
  const { updateDealFields } = useDealMutations(clientId);
  const [submitting, setSubmitting] = useState(false);

  const [nextType, setNextType] = useState('task');
  const [nextSubject, setNextSubject] = useState('');
  const [nextDueDate, setNextDueDate] = useState('');
  const [nextNote, setNextNote] = useState('');
  const [message, setMessage] = useState('');
  const [registerNote, setRegisterNote] = useState(true);
  const [moveStage, setMoveStage] = useState(false);
  const [stageName, setStageName] = useState<string | null>(null);
  // Marcar a atividade atual como concluída (opção explícita). Ligado por padrão
  // quando o card veio de uma atividade; desligue se ela ainda não está feita.
  const [markCurrentDone, setMarkCurrentDone] = useState(true);

  useEffect(() => {
    if (!open) return;
    const sug = suggestion?.next_activity;
    setNextType(sug?.type && PIPEDRIVE_ACTIVITY_TYPES.some(t => t.value === sug.type) ? sug.type : 'task');
    setNextSubject(sug?.subject || 'Follow-up');
    setNextDueDate(format(addDays(new Date(), Math.max(1, sug?.days_from_now ?? 2)), 'yyyy-MM-dd'));
    setNextNote(sug?.note || '');
    setMessage(draftMessage);
    setRegisterNote(!!draftMessage);
    setMoveStage(!!suggestion?.suggested_stage_id);
    setMarkCurrentDone(!!item.activity);
  }, [open, suggestion, draftMessage, item.activity]);

  // Nome da etapa sugerida (a sugestão vinda do banco só tem o id)
  useEffect(() => {
    if (!open || !suggestion?.suggested_stage_id) {
      setStageName(suggestion?.suggested_stage_name ?? null);
      return;
    }
    if (suggestion.suggested_stage_name) {
      setStageName(suggestion.suggested_stage_name);
      return;
    }
    (supabase as any)
      .from('pipedrive_stages')
      .select('name')
      .eq('client_id', clientId)
      .eq('pipedrive_id', suggestion.suggested_stage_id)
      .maybeSingle()
      .then(({ data }: { data: { name: string } | null }) => setStageName(data?.name ?? null));
  }, [open, suggestion?.suggested_stage_id, suggestion?.suggested_stage_name, clientId]);

  const dealId = item.deal?.pipedrive_id;

  const handleConfirm = async () => {
    if (!dealId) return;
    if (!nextSubject.trim()) {
      toast.error('A próxima atividade precisa de um assunto');
      return;
    }
    setSubmitting(true);
    try {
      // 1) Concluir a atividade atual (opção do usuário; ligada por padrão)
      if (item.activity && markCurrentDone) {
        const ok = await markAsDone(item.activity.id, true);
        if (!ok) throw new Error('Falha ao concluir a atividade atual');
      }

      // 2) Criar a próxima atividade
      const created = await createActivity(dealId, {
        subject: nextSubject.trim(),
        type: nextType,
        due_date: nextDueDate || undefined,
        note: nextNote.trim() || undefined,
      });
      if (!created) throw new Error('Falha ao criar a próxima atividade');

      // 3) Registrar a mensagem enviada como nota no deal (CRM = fonte da verdade)
      if (registerNote && message.trim()) {
        const { data, error } = await supabase.functions.invoke('pipedrive-notes', {
          body: {
            action: 'create',
            client_id: clientId,
            deal_pipedrive_id: dealId,
            // Nota no CRM em inglês: o CRM é lido pelo cliente e pelo time da
            // conta, que trabalham em inglês (mesma língua da copy gerada).
            content: `[Copilot] Message sent:\n\n${message.trim()}`,
          },
        });
        if (error || data?.error) {
          // Não desfaz o que já foi feito — só avisa.
          console.error('Erro ao registrar nota:', error || data?.error);
          toast.warning('Atividades atualizadas, mas a nota não foi registrada');
        }
      }

      // 3.5) Mover o deal de etapa (RF10 — só com o aceite explícito do checkbox)
      if (moveStage && suggestion?.suggested_stage_id && item.deal?.id) {
        const result = await updateDealFields(item.deal.id, { stage_id: suggestion.suggested_stage_id });
        if (!result.success) {
          toast.warning('Atividades atualizadas, mas a mudança de etapa falhou');
        }
      }

      // 4) Desfecho da sugestão (métrica de eficácia)
      if (suggestion) {
        await resolveSuggestion(
          suggestion.id,
          message === suggestion.suggested_message ? 'accepted' : 'edited_accepted',
          message || undefined,
        );
      }

      toast.success('Pipedrive atualizado — próxima atividade agendada!');
      qc.invalidateQueries({ queryKey: ['copilot-queue'] });
      qc.invalidateQueries({ queryKey: ['copilot-deal-context'] });
      onOpenChange(false);
      onCommitted();
    } catch (error) {
      console.error('Commit error:', error);
      toast.error(error instanceof Error ? error.message : 'Erro ao atualizar o Pipedrive');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" />
            Confirmar e atualizar o Pipedrive
          </DialogTitle>
          <DialogDescription>
            {item.activity
              ? `Conclui "${item.activity.subject || 'a atividade atual'}" e agenda a próxima.`
              : 'Agenda a próxima atividade deste deal.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {item.activity && (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/20 p-2.5">
              <Checkbox
                id="mark-current-done"
                checked={markCurrentDone}
                onCheckedChange={v => setMarkCurrentDone(v === true)}
              />
              <label htmlFor="mark-current-done" className="text-sm">
                Marcar <span className="font-medium">"{item.activity.subject || 'a atividade atual'}"</span> como concluída
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-1.5 block">Tipo</label>
              <Select value={nextType} onValueChange={setNextType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PIPEDRIVE_ACTIVITY_TYPES.map(t => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-1.5 block">Data</label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !nextDueDate && 'text-muted-foreground',
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {nextDueDate
                      ? format(parseISO(nextDueDate), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })
                      : 'Escolher data'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={nextDueDate ? parseISO(nextDueDate) : undefined}
                    onSelect={d => setNextDueDate(d ? format(d, 'yyyy-MM-dd') : '')}
                    initialFocus
                    locale={ptBR}
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-muted-foreground mb-1.5 block">
              Assunto da próxima atividade
            </label>
            <Input value={nextSubject} onChange={e => setNextSubject(e.target.value)} />
          </div>
          <div>
            <label className="text-sm font-medium text-muted-foreground mb-1.5 block">
              Nota da atividade (o que fazer)
            </label>
            <Textarea value={nextNote} onChange={e => setNextNote(e.target.value)} rows={2} />
          </div>

          {suggestion?.suggested_stage_id && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="move-stage"
                checked={moveStage}
                onCheckedChange={v => setMoveStage(v === true)}
              />
              <label htmlFor="move-stage" className="text-sm">
                Mover o deal para <span className="font-medium">{stageName || 'a etapa sugerida'}</span>
              </label>
            </div>
          )}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="register-note"
                checked={registerNote}
                onCheckedChange={v => setRegisterNote(v === true)}
              />
              <label htmlFor="register-note" className="text-sm">
                Registrar a mensagem enviada como nota no deal
              </label>
            </div>
            {registerNote && (
              <Textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="Cole/ajuste aqui a mensagem que você enviou..."
                rows={4}
              />
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
            {item.activity && markCurrentDone ? 'Concluir e agendar' : 'Agendar atividade'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
