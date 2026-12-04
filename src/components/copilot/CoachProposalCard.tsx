// Rascunho de mudança que o Coach propôs. Nada foi escrito no CRM ainda: os
// campos vêm preenchidos e editáveis, e só o botão aplica. A ideia é que o
// caminho normal seja ler e clicar — editar é a exceção.
import { useState } from 'react';
import { Check, Loader2, PencilLine } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { useDealMutations } from '@/hooks/useDealMutations';
import { useActivityMutations } from '@/hooks/useActivityMutations';
import { PIPEDRIVE_ACTIVITY_TYPES } from '@/hooks/useActivitiesStatus';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

export interface CoachProposal {
  kind: 'propose_deal_update' | 'propose_activity' | 'propose_note';
  input: Record<string, unknown>;
  deal_pipedrive_id: string;
  deal_uuid: string | null;
  deal_title: string | null;
  org_name: string | null;
  current: {
    stage_id?: string | null;
    stage_name?: string | null;
    amount?: number | null;
    currency?: string | null;
    expected_close_date?: string | null;
    title?: string | null;
  } | null;
  proposed_stage_name: string | null;
}

const KIND_LABEL: Record<CoachProposal['kind'], string> = {
  propose_deal_update: 'Atualizar deal',
  propose_activity: 'Agendar atividade',
  propose_note: 'Registrar nota',
};

export function CoachProposalCard({
  proposal,
  clientId,
  onApplied,
}: {
  proposal: CoachProposal;
  clientId: string;
  onApplied: () => void;
}) {
  const { updateDealFields } = useDealMutations(clientId);
  const { createActivity } = useActivityMutations(clientId);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);

  const i = proposal.input;
  // Estado editável — começa no que o Coach propôs.
  const [stageId, setStageId] = useState<string>(i.stage_id ? String(i.stage_id) : '');
  const [amount, setAmount] = useState<string>(i.amount != null ? String(i.amount) : '');
  const [closeDate, setCloseDate] = useState<string>(
    typeof i.expected_close_date === 'string' ? i.expected_close_date : '',
  );
  const [title, setTitle] = useState<string>(typeof i.title === 'string' ? i.title : '');
  const [subject, setSubject] = useState<string>(typeof i.subject === 'string' ? i.subject : '');
  const [type, setType] = useState<string>(typeof i.type === 'string' ? i.type : 'task');
  const [dueDate, setDueDate] = useState<string>(typeof i.due_date === 'string' ? i.due_date : '');
  const [note, setNote] = useState<string>(typeof i.note === 'string' ? i.note : '');
  const [content, setContent] = useState<string>(typeof i.content === 'string' ? i.content : '');

  const apply = async () => {
    setApplying(true);
    try {
      if (proposal.kind === 'propose_deal_update') {
        if (!proposal.deal_uuid) throw new Error('Deal não encontrado na réplica local');
        const fields: Record<string, unknown> = {};
        if (stageId && stageId !== proposal.current?.stage_id) fields.stage_id = stageId;
        if (amount.trim()) fields.amount = Number(amount);
        if (closeDate) fields.expected_close_date = closeDate;
        if (title.trim()) fields.title = title.trim();
        if (Object.keys(fields).length === 0) throw new Error('Nada para alterar');
        const res = await updateDealFields(proposal.deal_uuid, fields);
        if (!res?.success) throw new Error('O Pipedrive recusou a alteração');
      } else if (proposal.kind === 'propose_activity') {
        const created = await createActivity(proposal.deal_pipedrive_id, {
          subject: subject.trim(),
          type,
          due_date: dueDate || undefined,
          note: note.trim() || undefined,
        });
        if (!created) throw new Error('Falha ao criar a atividade');
      } else {
        const { data, error } = await supabase.functions.invoke('pipedrive-notes', {
          body: {
            action: 'create',
            client_id: clientId,
            deal_pipedrive_id: proposal.deal_pipedrive_id,
            content: content.trim(),
          },
        });
        if (error || data?.error) throw new Error(data?.error || error?.message || 'Falha ao registrar a nota');
      }
      setApplied(true);
      toast.success('Pipedrive atualizado');
      onApplied();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao aplicar');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className={`rounded-lg border p-3 ${applied ? 'border-emerald-300 bg-emerald-50/40' : 'border-primary/40 bg-primary/5'}`}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <PencilLine className="h-3.5 w-3.5" />
            {KIND_LABEL[proposal.kind]}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {[proposal.deal_title, proposal.org_name].filter(Boolean).join(' · ') || proposal.deal_pipedrive_id}
          </p>
        </div>
        {applied && <span className="shrink-0 text-[10px] font-medium text-emerald-700">aplicado</span>}
      </div>

      {i.reason && <p className="mb-2 text-xs text-muted-foreground">{String(i.reason)}</p>}

      {!applied && (
        <div className="space-y-2">
          {proposal.kind === 'propose_deal_update' && (
            <>
              {i.stage_id != null && (
                <div className="space-y-1">
                  <Label className="text-xs">
                    Etapa {proposal.current?.stage_name ? `(hoje: ${proposal.current.stage_name})` : ''}
                  </Label>
                  <Input value={stageId} onChange={e => setStageId(e.target.value)} className="h-8" />
                  {proposal.proposed_stage_name && (
                    <p className="text-[11px] text-muted-foreground">→ {proposal.proposed_stage_name}</p>
                  )}
                </div>
              )}
              {i.amount != null && (
                <div className="space-y-1">
                  <Label className="text-xs">
                    Valor {proposal.current?.amount != null ? `(hoje: ${proposal.current.amount})` : ''}
                  </Label>
                  <Input type="number" value={amount} onChange={e => setAmount(e.target.value)} className="h-8" />
                </div>
              )}
              {i.expected_close_date != null && (
                <div className="space-y-1">
                  <Label className="text-xs">Data prevista</Label>
                  <Input type="date" value={closeDate} onChange={e => setCloseDate(e.target.value)} className="h-8" />
                </div>
              )}
              {i.title != null && (
                <div className="space-y-1">
                  <Label className="text-xs">Título</Label>
                  <Input value={title} onChange={e => setTitle(e.target.value)} className="h-8" />
                </div>
              )}
            </>
          )}

          {proposal.kind === 'propose_activity' && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">Assunto</Label>
                <Input value={subject} onChange={e => setSubject(e.target.value)} className="h-8" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Tipo</Label>
                  <Select value={type} onValueChange={setType}>
                    <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {PIPEDRIVE_ACTIVITY_TYPES.map(t => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Quando</Label>
                  <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="h-8" />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nota (opcional)</Label>
                <Textarea value={note} onChange={e => setNote(e.target.value)} rows={2} className="text-xs" />
              </div>
            </>
          )}

          {proposal.kind === 'propose_note' && (
            <div className="space-y-1">
              <Label className="text-xs">Nota</Label>
              <Textarea value={content} onChange={e => setContent(e.target.value)} rows={4} className="text-xs" />
            </div>
          )}

          <Button size="sm" className="w-full gap-1.5" onClick={apply} disabled={applying}>
            {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Aplicar no Pipedrive
          </Button>
        </div>
      )}
    </div>
  );
}
