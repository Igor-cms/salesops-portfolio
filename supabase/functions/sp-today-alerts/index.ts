// sp-today-alerts: alertas operacionais priorizados para o cliente/pipeline
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

interface ReqBody {
  client_id: string;
  pipeline_id: string;
}

type Alert = {
  id: string;
  type: 'proposal_stalled' | 'meeting_today' | 'meeting_tomorrow' | 'response_no_followup' | 'deal_stagnant' | 'no_first_contact';
  priority: number; // higher = more urgent
  deal_pipedrive_id?: string;
  deal_title?: string;
  organization?: string;
  amount?: number;
  suggested_action: string;
  due_label: string;
  pipedrive_url?: string;
  meeting_id?: string;
};

const PIPEDRIVE_DEAL_URL = (id: string) => `https://app.pipedrive.com/deal/${id}`;

function getErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error && error.message != null) {
    return String(error.message);
  }
  return String(error);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as ReqBody;
    if (!body.client_id || !body.pipeline_id) {
      return new Response(
        JSON.stringify({ error: 'client_id and pipeline_id required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const now = Date.now();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const tomorrowEnd = new Date(today);
    tomorrowEnd.setDate(tomorrowEnd.getDate() + 2);

    // Stages do pipeline (para identificar topo, proposta etc)
    const { data: stages } = await supabase
      .from('pipedrive_stages')
      .select('pipedrive_id, name, stage_order')
      .eq('client_id', body.client_id)
      .eq('pipeline_id', body.pipeline_id)
      .order('stage_order', { ascending: true });

    const sortedStages = stages ?? [];
    const lastStageId = sortedStages.length > 0
      ? String(sortedStages[sortedStages.length - 1].pipedrive_id)
      : null;
    const proposalStage = sortedStages.find((s) =>
      /proposta|proposal|offer|quote/i.test(s.name ?? ''));
    const proposalStageId = proposalStage ? String(proposalStage.pipedrive_id) : lastStageId;

    // Open deals
    const { data: deals } = await supabase
      .from('pipedrive_deals')
      .select('pipedrive_id, title, organization_name, amount, stage_id, pipedrive_stage_change_time, pipedrive_add_time, status')
      .eq('client_id', body.client_id)
      .eq('pipeline_id', body.pipeline_id)
      .eq('status', 'open')
      .limit(2000);

    const alerts: Alert[] = [];

    for (const d of deals ?? []) {
      const stageChangeTs = d.pipedrive_stage_change_time
        ? new Date((d.pipedrive_stage_change_time as string).replace(' ', 'T') + 'Z').getTime()
        : null;
      const addTs = d.pipedrive_add_time
        ? new Date((d.pipedrive_add_time as string).replace(' ', 'T') + 'Z').getTime()
        : null;
      const stageId = d.stage_id ? String(d.stage_id) : null;

      // Proposta parada > 7 dias
      if (proposalStageId && stageId === proposalStageId && stageChangeTs) {
        const days = (now - stageChangeTs) / 86400000;
        if (days > 7) {
          alerts.push({
            id: `proposal_${d.pipedrive_id}`,
            type: 'proposal_stalled',
            priority: 90,
            deal_pipedrive_id: String(d.pipedrive_id),
            deal_title: d.title ?? 'Sem título',
            organization: d.organization_name ?? undefined,
            amount: Number(d.amount ?? 0),
            suggested_action: 'Follow-up na proposta',
            due_label: `${Math.floor(days)}d sem mudança`,
            pipedrive_url: PIPEDRIVE_DEAL_URL(String(d.pipedrive_id)),
          });
        }
      }

      // Deal parado > 14 dias em qualquer estágio
      if (stageChangeTs) {
        const days = (now - stageChangeTs) / 86400000;
        if (days > 14 && (!proposalStageId || stageId !== proposalStageId)) {
          alerts.push({
            id: `stagnant_${d.pipedrive_id}`,
            type: 'deal_stagnant',
            priority: 50,
            deal_pipedrive_id: String(d.pipedrive_id),
            deal_title: d.title ?? 'Sem título',
            organization: d.organization_name ?? undefined,
            amount: Number(d.amount ?? 0),
            suggested_action: 'Decidir: retomar ou arquivar',
            due_label: `${Math.floor(days)}d parado`,
            pipedrive_url: PIPEDRIVE_DEAL_URL(String(d.pipedrive_id)),
          });
        }
      }

      // Sem primeiro contato: deal entrou há > 3 dias e ainda no primeiro estágio
      const firstStageId = sortedStages.length > 0 ? String(sortedStages[0].pipedrive_id) : null;
      if (firstStageId && stageId === firstStageId && addTs) {
        const days = (now - addTs) / 86400000;
        if (days > 3) {
          alerts.push({
            id: `no_contact_${d.pipedrive_id}`,
            type: 'no_first_contact',
            priority: 70,
            deal_pipedrive_id: String(d.pipedrive_id),
            deal_title: d.title ?? 'Sem título',
            organization: d.organization_name ?? undefined,
            amount: Number(d.amount ?? 0),
            suggested_action: 'Fazer primeiro contato',
            due_label: `${Math.floor(days)}d sem contato`,
            pipedrive_url: PIPEDRIVE_DEAL_URL(String(d.pipedrive_id)),
          });
        }
      }
    }

    // Reuniões hoje/amanhã
    const { data: meetings } = await supabase
      .from('meetings')
      .select('id, guest_name, guest_company, scheduled_at, status, pipedrive_deal_id')
      .eq('client_id', body.client_id)
      .gte('scheduled_at', today.toISOString())
      .lt('scheduled_at', tomorrowEnd.toISOString())
      .neq('status', 'cancelled')
      .limit(200);

    for (const m of meetings ?? []) {
      const ts = new Date(m.scheduled_at as string).getTime();
      const isTomorrow = ts >= today.getTime() + 86400000;
      alerts.push({
        id: `meeting_${m.id}`,
        type: isTomorrow ? 'meeting_tomorrow' : 'meeting_today',
        priority: isTomorrow ? 80 : 100,
        deal_title: m.guest_name ?? 'Reunião',
        organization: m.guest_company ?? undefined,
        suggested_action: isTomorrow ? 'Confirmar reunião amanhã' : 'Reunião hoje — preparar',
        due_label: new Date(m.scheduled_at as string).toLocaleString('pt-BR'),
        meeting_id: m.id,
        deal_pipedrive_id: m.pipedrive_deal_id ?? undefined,
        pipedrive_url: m.pipedrive_deal_id ? PIPEDRIVE_DEAL_URL(String(m.pipedrive_deal_id)) : undefined,
      });
    }

    // Ordena por prioridade desc
    alerts.sort((a, b) => b.priority - a.priority);

    // Gap diário: deals criados hoje vs benchmark (média últimos 14 dias úteis)
    const fourteenDaysAgo = new Date(now - 14 * 86400000).toISOString();
    const { data: recentDeals } = await supabase
      .from('pipedrive_deals')
      .select('pipedrive_add_time')
      .eq('client_id', body.client_id)
      .eq('pipeline_id', body.pipeline_id)
      .gte('created_at', fourteenDaysAgo)
      .limit(5000);

    const dealsByDay = new Map<string, number>();
    for (const d of recentDeals ?? []) {
      if (!d.pipedrive_add_time) continue;
      const day = (d.pipedrive_add_time as string).slice(0, 10);
      dealsByDay.set(day, (dealsByDay.get(day) ?? 0) + 1);
    }
    const todayKey = today.toISOString().slice(0, 10);
    const todayCount = dealsByDay.get(todayKey) ?? 0;
    const otherDays = Array.from(dealsByDay.entries()).filter(([k]) => k !== todayKey).map(([, v]) => v);
    const avgDaily = otherDays.length > 0 ? otherDays.reduce((a, b) => a + b, 0) / otherDays.length : 0;

    return new Response(
      JSON.stringify({
        alerts,
        gap: {
          new_deals_today: todayCount,
          avg_new_deals_per_day_last_14d: Math.round(avgDaily * 10) / 10,
          deficit: Math.max(0, Math.round(avgDaily) - todayCount),
        },
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('sp-today-alerts error', err);
    return new Response(
      JSON.stringify({ error: getErrorMessage(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
