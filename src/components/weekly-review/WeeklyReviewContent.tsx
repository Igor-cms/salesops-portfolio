// Conteúdo do Check-out Semanal (revisão de sexta-feira), embutível.
// Vive dentro da Reunião Diária (aba "Semanal") desde a simplificação da
// navegação (docs/simplificacao-navegacao.md). Pauta: compromissos da semana
// anterior → visão executiva → detalhe das contas/SDRs em atenção → registro
// de novos compromissos.

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useWeeklyReview, type AccountVM, type SdrVM } from '@/hooks/useWeeklyReview';
import { ExecutiveView } from '@/components/weekly-review/ExecutiveView';
import { AccountDetailView } from '@/components/weekly-review/AccountDetailView';
import { SdrDetailView } from '@/components/weekly-review/SdrDetailView';
import { CommitmentsView } from '@/components/weekly-review/CommitmentsView';

type View =
  | { kind: 'executive' }
  | { kind: 'account'; account: AccountVM }
  | { kind: 'sdr'; sdr: SdrVM }
  | { kind: 'commitments' };

export function WeeklyReviewContent() {
  const { user } = useAuth();
  const [view, setView] = useState<View>({ kind: 'executive' });
  const { data, isLoading, refetch } = useWeeklyReview();

  const toggleCommitment = useCallback(
    async (id: string, done: boolean) => {
      const { error } = await supabase
        .from('weekly_commitments')
        .update({ status: done ? 'done' : 'open', done_at: done ? new Date().toISOString() : null })
        .eq('id', id);
      if (error) toast.error(error.message);
      else refetch();
    },
    [refetch],
  );

  const addCommitment = useCallback(
    async (input: {
      description: string;
      ownerName: string;
      dueDate: string | null;
      clientId: string | null;
      sdrUserId: string | null;
      pipelineId: string | null;
    }) => {
      if (!data) return;
      const { error } = await supabase.from('weekly_commitments').insert({
        description: input.description,
        owner_name: input.ownerName,
        due_date: input.dueDate,
        week_end_date: data.reviewWeekEnd,
        client_id: input.clientId,
        sdr_user_id: input.sdrUserId,
        pipeline_id: input.pipelineId,
        created_by: user?.id ?? null,
      });
      if (error) toast.error(error.message);
      else {
        toast.success('Compromisso registrado');
        refetch();
      }
    },
    [data, user?.id, refetch],
  );

  const addPlanItem = useCallback(
    async (input: {
      clientId: string | null;
      sdrUserId: string | null;
      description: string;
      estimatedValue: number;
      pipelineId: string | null;
      helpNeeded: string | null;
    }) => {
      if (!data) return;
      const { error } = await supabase.from('recovery_plan_items').insert({
        week_end_date: data.reviewWeekEnd,
        client_id: input.clientId,
        sdr_user_id: input.sdrUserId,
        description: input.description,
        estimated_value: input.estimatedValue,
        pipeline_id: input.pipelineId,
        help_needed: input.helpNeeded,
        created_by: user?.id ?? null,
      });
      if (error) toast.error(error.message);
      else {
        toast.success('Item adicionado ao plano');
        refetch();
      }
    },
    [data, user?.id, refetch],
  );

  const addNote = useCallback(
    async (input: {
      userId: string;
      clientId: string;
      categoryId: string | null;
      description: string;
      isImpediment: boolean;
      ownerName: string | null;
      dueDate: string | null;
    }) => {
      if (!data) return;
      const { error } = await supabase.from('structured_notes').insert({
        user_id: input.userId,
        client_id: input.clientId,
        week_end_date: data.reviewWeekEnd,
        category_id: input.categoryId,
        description: input.description,
        is_impediment: input.isImpediment,
        owner_name: input.ownerName,
        due_date: input.dueDate,
        created_by: user?.id ?? null,
      });
      if (error) toast.error(error.message);
      else {
        toast.success('Nota registrada');
        refetch();
      }
    },
    [data, user?.id, refetch],
  );

  if (isLoading || !data) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        Fechando a semana com os dados do sistema…
      </div>
    );
  }

  return view.kind === 'executive' ? (
    <ExecutiveView
      data={data}
      onOpenAccount={(account) => setView({ kind: 'account', account })}
      onOpenSdr={(sdr) => setView({ kind: 'sdr', sdr })}
      onToggleCommitment={toggleCommitment}
      onGoToCommitments={() => setView({ kind: 'commitments' })}
    />
  ) : view.kind === 'account' ? (
    <AccountDetailView
      data={data}
      account={data.accounts.find((a) => a.clientId === view.account.clientId) ?? view.account}
      onBack={() => setView({ kind: 'executive' })}
      onAddPlanItem={addPlanItem}
    />
  ) : view.kind === 'sdr' ? (
    <SdrDetailView
      data={data}
      sdr={
        data.sdrs.find((s) => s.userId === view.sdr.userId && s.clientId === view.sdr.clientId) ??
        view.sdr
      }
      onBack={() => setView({ kind: 'executive' })}
      onAddNote={addNote}
    />
  ) : (
    <CommitmentsView
      data={data}
      onBack={() => setView({ kind: 'executive' })}
      onAddCommitment={addCommitment}
      onToggleCommitment={toggleCommitment}
    />
  );
}
