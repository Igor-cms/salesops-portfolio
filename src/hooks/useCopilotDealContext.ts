import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CopilotDeal } from '@/hooks/useCopilotQueue';

// Contexto completo de um deal para o cartão do Copiloto: objetivo da etapa,
// cadência (steps + progresso), pessoa, organização e histórico recente.
// Mesmo caminho de resolução do DealDetailSheet (stage → pipeline → canvas).

export interface CopilotStageConfig {
  id: string;
  stage_name: string | null;
  objective: string | null;
  exit_validation: string | null;
  stagnation_days: number | null;
}

export interface CopilotCadenceStep {
  id: string;
  day_number: number;
  channel: string;
  action_type: string;
  subject: string | null;
  copy_template: string | null;
  call_script: string | null;
  notes: string | null;
  cadence_flow_id: string;
}

export interface CopilotCadenceProgress {
  id: string;
  deal_id: string;
  cadence_flow_id: string;
  current_step_id: string | null;
  is_active: boolean;
}

export interface CopilotPerson {
  name: string | null;
  primary_email: string | null;
  primary_phone: string | null;
}

export interface CopilotHistoryEntry {
  kind: 'activity' | 'note';
  date: string | null;
  label: string;
  detail: string | null;
  done?: boolean;
}

export interface CopilotDealContext {
  stageConfig: CopilotStageConfig | null;
  stageName: string | null;
  cadenceSteps: CopilotCadenceStep[];
  cadenceProgress: CopilotCadenceProgress | null;
  person: CopilotPerson | null;
  orgName: string | null;
  history: CopilotHistoryEntry[];
}

const stripHtml = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export function useCopilotDealContext(
  clientId: string | null | undefined,
  deal: CopilotDeal | null,
) {
  const query = useQuery({
    queryKey: ['copilot-deal-context', clientId, deal?.id],
    enabled: !!clientId && !!deal,
    queryFn: async (): Promise<CopilotDealContext> => {
      const d = deal!;
      const empty: CopilotDealContext = {
        stageConfig: null,
        stageName: null,
        cadenceSteps: [],
        cadenceProgress: null,
        person: null,
        orgName: null,
        history: [],
      };
      const ctx = { ...empty };

      // Pessoa, organização e histórico não dependem do canvas
      const [personRes, orgRes, historyActsRes, notesRes, stageRes] = await Promise.all([
        d.person_pipedrive_id
          ? (supabase as any)
              .from('pipedrive_persons')
              .select('name, primary_email, primary_phone')
              .eq('client_id', clientId)
              .eq('pipedrive_id', d.person_pipedrive_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        d.org_pipedrive_id
          ? (supabase as any)
              .from('pipedrive_organizations')
              .select('name')
              .eq('client_id', clientId)
              .eq('pipedrive_id', d.org_pipedrive_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        (supabase as any)
          .from('pipedrive_activities')
          .select('subject, type, due_date, done, note')
          .eq('client_id', clientId)
          .eq('deal_pipedrive_id', d.pipedrive_id)
          .order('due_date', { ascending: false })
          .limit(6),
        (supabase as any)
          .from('pipedrive_notes')
          .select('content, user_name, pipedrive_add_time')
          .eq('client_id', clientId)
          .eq('deal_pipedrive_id', d.pipedrive_id)
          .order('pipedrive_add_time', { ascending: false })
          .limit(3),
        d.stage_id
          ? (supabase as any)
              .from('pipedrive_stages')
              .select('name, pipeline_id')
              .eq('client_id', clientId)
              .eq('pipedrive_id', d.stage_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      ctx.person = personRes.data ?? null;
      ctx.orgName = orgRes.data?.name ?? null;
      ctx.stageName = stageRes.data?.name ?? null;

      const activityHistory: CopilotHistoryEntry[] = (historyActsRes.data || []).map(
        (a: { subject: string | null; type: string | null; due_date: string | null; done: boolean | null; note: string | null }) => ({
          kind: 'activity' as const,
          date: a.due_date,
          label: a.subject || a.type || 'Atividade',
          detail: a.note ? stripHtml(a.note) : null,
          done: a.done === true,
        }),
      );
      const noteHistory: CopilotHistoryEntry[] = (notesRes.data || []).map(
        (n: { content: string | null; user_name: string | null; pipedrive_add_time: string | null }) => ({
          kind: 'note' as const,
          date: n.pipedrive_add_time ? n.pipedrive_add_time.slice(0, 10) : null,
          label: n.user_name ? `Nota de ${n.user_name}` : 'Nota',
          detail: n.content ? stripHtml(n.content) : null,
        }),
      );
      ctx.history = [...activityHistory, ...noteHistory]
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
        .slice(0, 6);

      // Canvas da etapa (objetivo + cadência)
      const pipelineId = stageRes.data?.pipeline_id;
      if (!pipelineId) return ctx;

      const { data: canvas } = await (supabase as any)
        .from('sales_model_canvas')
        .select('id')
        .eq('client_id', clientId)
        .eq('pipeline_id', pipelineId)
        .eq('is_active', true)
        .maybeSingle();
      if (!canvas) return ctx;

      const [configRes, flowsRes] = await Promise.all([
        (supabase as any)
          .from('canvas_stage_config')
          .select('id, stage_name, objective, exit_validation, stagnation_days')
          .eq('canvas_id', canvas.id)
          .eq('pipedrive_stage_id', d.stage_id)
          .maybeSingle(),
        (supabase as any)
          .from('canvas_cadence_flows')
          .select('id')
          .eq('canvas_id', canvas.id)
          .eq('is_active', true),
      ]);

      ctx.stageConfig = configRes.data ?? null;

      const flowIds = (flowsRes.data || []).map((f: { id: string }) => f.id);
      if (flowIds.length === 0) return ctx;

      const [stepsRes, progressRes] = await Promise.all([
        (supabase as any)
          .from('canvas_cadence_steps')
          .select('id, day_number, channel, action_type, subject, copy_template, call_script, notes, cadence_flow_id')
          .in('cadence_flow_id', flowIds)
          .order('day_number', { ascending: true }),
        (supabase as any)
          .from('deal_cadence_progress')
          .select('id, deal_id, cadence_flow_id, current_step_id, is_active')
          .eq('deal_id', d.id)
          .in('cadence_flow_id', flowIds)
          .maybeSingle(),
      ]);

      ctx.cadenceSteps = stepsRes.data || [];
      ctx.cadenceProgress = progressRes.data ?? null;
      return ctx;
    },
  });

  return {
    context: query.data ?? null,
    isLoading: query.isLoading,
  };
}
