import { supabase } from '@/integrations/supabase/client';

// Quebra de prospects por origem, derivada do histórico da organização no
// pipeline "New clients":
//   - new:             org sem nenhum deal anterior ao deal prospectado
//   - reprospect_cold: org com deal anterior que nunca passou de outreach
//   - reprospect_hot:  org com deal anterior que chegou a "Lead Replied" ou além
// A classificação usa o estágio final dos deals anteriores como proxy de até
// onde chegaram (não há stage history completo no banco).

export type ProspectBreakdown = {
  counts: { new: number; reprospect_cold: number; reprospect_hot: number };
  // false quando não dá pra classificar com confiança (sem orgs suficientes
  // identificadas) — nesses casos a UI esconde a quebra.
  classifiable: boolean;
};

type DealLike = {
  pipedrive_id: string;
  organization_name: string | null;
  pipedrive_add_time: string | null;
  stage_id: string | null;
};

type StageLike = {
  pipedrive_id: string;
  name: string;
  stage_order: number | null;
};

const orgKey = (deal: DealLike) => deal.organization_name?.trim().toLowerCase() || null;

export function classifyProspects(
  prospectDeals: DealLike[],
  priorPoolDeals: DealLike[],
  newClientsStages: StageLike[],
): ProspectBreakdown {
  const counts = { new: 0, reprospect_cold: 0, reprospect_hot: 0 };
  if (prospectDeals.length === 0) return { counts, classifiable: false };

  const orderById = new Map(newClientsStages.map((stage) => [stage.pipedrive_id, stage.stage_order ?? 0]));
  const repliedStage = newClientsStages
    .filter((stage) => /replied/i.test(stage.name))
    .sort((a, b) => (a.stage_order ?? 0) - (b.stage_order ?? 0))[0];
  const repliedOrder = repliedStage?.stage_order ?? null;

  const dealsByOrg = new Map<string, DealLike[]>();
  for (const deal of priorPoolDeals) {
    const key = orgKey(deal);
    if (!key) continue;
    dealsByOrg.set(key, [...(dealsByOrg.get(key) || []), deal]);
  }

  let unknownOrg = 0;
  for (const deal of prospectDeals) {
    const key = orgKey(deal);
    if (!key) {
      unknownOrg += 1;
      counts.new += 1;
      continue;
    }
    const prior = (dealsByOrg.get(key) || []).filter(
      (candidate) =>
        candidate.pipedrive_id !== deal.pipedrive_id &&
        (candidate.pipedrive_add_time || '') < (deal.pipedrive_add_time || ''),
    );
    if (prior.length === 0) {
      counts.new += 1;
    } else if (
      repliedOrder != null &&
      prior.some((candidate) => (candidate.stage_id ? (orderById.get(candidate.stage_id) ?? 0) : 0) >= repliedOrder)
    ) {
      counts.reprospect_hot += 1;
    } else {
      counts.reprospect_cold += 1;
    }
  }

  // Se metade ou mais dos prospects não têm organização identificada, a quebra
  // não é confiável — a UI deve escondê-la.
  const classifiable = unknownOrg / prospectDeals.length < 0.5;
  return { counts, classifiable };
}

// Busca autônoma para telas fora do MeetingMetrics (check-in/check-out):
// classifica os prospects criados no intervalo [startISO, endISO] do cliente.
export async function fetchProspectBreakdownForRange(
  clientId: string,
  startISO: string,
  endISO: string,
): Promise<ProspectBreakdown> {
  const empty: ProspectBreakdown = { counts: { new: 0, reprospect_cold: 0, reprospect_hot: 0 }, classifiable: false };

  const { data: pipelines } = await supabase
    .from('pipedrive_pipelines')
    .select('pipedrive_id, name')
    .eq('client_id', clientId);
  const newClients = (pipelines || []).find((p) => p.name?.trim().toLowerCase() === 'new clients');
  if (!newClients) return empty;

  const { data: stages } = await supabase
    .from('pipedrive_stages')
    .select('pipedrive_id, name, stage_order')
    .eq('client_id', clientId)
    .eq('pipeline_id', newClients.pipedrive_id);

  const { data: rangeDeals } = await supabase
    .from('pipedrive_deals')
    .select('pipedrive_id, organization_name, pipedrive_add_time, stage_id, stage, label')
    .eq('client_id', clientId)
    .eq('pipeline_id', newClients.pipedrive_id)
    .gte('pipedrive_add_time', startISO)
    .lte('pipedrive_add_time', endISO)
    .limit(2000);

  const stageNameById = new Map((stages || []).map((s) => [s.pipedrive_id, s.name]));
  const prospects = (rangeDeals || []).filter((deal) => {
    const stageName = (deal.stage ?? (deal.stage_id ? stageNameById.get(deal.stage_id) : null) ?? '').trim().toLowerCase();
    if (stageName === 'base') return false;
    if ((deal.label ?? '').toLowerCase().includes('reactivation')) return false;
    return true;
  });
  if (prospects.length === 0) return empty;

  const orgs = Array.from(new Set(prospects.map((d) => d.organization_name).filter((v): v is string => !!v)));
  let priorPool: typeof prospects = [];
  if (orgs.length > 0) {
    const { data } = await supabase
      .from('pipedrive_deals')
      .select('pipedrive_id, organization_name, pipedrive_add_time, stage_id, stage, label')
      .eq('client_id', clientId)
      .eq('pipeline_id', newClients.pipedrive_id)
      .in('organization_name', orgs.slice(0, 400))
      .limit(4000);
    priorPool = data || [];
  }

  return classifyProspects(prospects, priorPool, stages || []);
}
