import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { scopeDealsToPipeline } from '@/lib/pipedriveScope';
import { format } from 'date-fns';
import type { Database } from '@/integrations/supabase/types';

// Fila priorizada do Copiloto: atividades abertas do usuário + deals abertos
// SEM próxima atividade agendada ("é onde mais se perde deal").
// Prioridade: vencidas → hoje → sem atividade (mais paradas primeiro) → futuras.

export type CopilotBucket = 'overdue' | 'today' | 'no_activity' | 'upcoming';

export interface CopilotDeal {
  id: string; // uuid local
  pipedrive_id: string;
  title: string | null;
  stage_id: string | null;
  person_pipedrive_id: string | null;
  org_pipedrive_id: string | null;
  next_activity_date: string | null;
  pipedrive_update_time: string | null;
  amount: number | null;
  currency: string | null;
  expected_close_date: string | null;
  owner_name: string | null;
}

export interface CopilotActivity {
  id: string; // uuid local
  pipedrive_id: string;
  type: string | null;
  subject: string | null;
  due_date: string | null;
  due_time: string | null;
  note: string | null;
  deal_pipedrive_id: string | null;
  person_pipedrive_id: string | null;
}

export interface CopilotQueueItem {
  key: string;
  bucket: CopilotBucket;
  activity: CopilotActivity | null; // null => item "agendar próxima ação"
  deal: CopilotDeal | null;
  personName: string | null;
  orgName: string | null;
  stageName: string | null;
  pipelineId: string | null;
  pipelineName: string | null;
}

export interface QueuePipeline {
  id: string;
  name: string;
}

export interface QueueStage {
  id: string;
  name: string;
  pipelineId: string | null;
}

interface QueueData {
  items: CopilotQueueItem[];
  pipelines: QueuePipeline[];
  stages: QueueStage[];
}

type QueueDealRow = Pick<
  Database['public']['Tables']['pipedrive_deals']['Row'],
  | 'id'
  | 'pipedrive_id'
  | 'title'
  | 'stage_id'
  | 'person_pipedrive_id'
  | 'org_pipedrive_id'
  | 'next_activity_date'
  | 'pipedrive_update_time'
  | 'amount'
  | 'currency'
  | 'expected_close_date'
  | 'owner_name'
>;
type QueueActivityRow = Pick<
  Database['public']['Tables']['pipedrive_activities']['Row'],
  | 'id'
  | 'pipedrive_id'
  | 'type'
  | 'subject'
  | 'due_date'
  | 'due_time'
  | 'note'
  | 'deal_pipedrive_id'
  | 'person_pipedrive_id'
  | 'active_flag'
>;

const BUCKET_ORDER: Record<CopilotBucket, number> = {
  overdue: 0,
  today: 1,
  no_activity: 2,
  upcoming: 3,
};

export const BUCKET_LABELS: Record<CopilotBucket, string> = {
  overdue: 'Vencidas',
  today: 'Hoje',
  no_activity: 'Sem próxima atividade',
  upcoming: 'Próximas',
};

// Resolve o usuário do Pipedrive dono das atividades/deals deste usuário da
// plataforma neste cliente: vínculo explícito (pipedrive_user_links) →
// match por e-mail em pipedrive_users → null (aí o filtro cai p/ owner_email).
async function resolvePipedriveUserId(
  clientId: string,
  userId: string | null | undefined,
  userEmail: string,
): Promise<string | null> {
  if (userId) {
    const { data: link } = await supabase
      .from('pipedrive_user_links')
      .select('pipedrive_user_id')
      .eq('client_id', clientId)
      .eq('user_id', userId)
      .maybeSingle();
    if (link?.pipedrive_user_id) return link.pipedrive_user_id;
  }
  const { data: pdUser } = await supabase
    .from('pipedrive_users')
    .select('pipedrive_id')
    .eq('client_id', clientId)
    .ilike('email', userEmail)
    .maybeSingle();
  return pdUser?.pipedrive_id ?? null;
}

/** Filtros de funil/etapa — vão para a QUERY, não para o array já cortado. */
export interface CopilotQueueFilters {
  pipelines: string[]; // pipedrive_id dos funis
  stages: string[]; // pipedrive_id das etapas
  /**
   * Lista explícita de deals (foco do dia com contas escolhidas a dedo).
   * Quando vem preenchida MANDA sobre funil/etapa: a fila passa a ser
   * exatamente essas contas, na ordem de prioridade de sempre.
   */
  dealIds?: string[];
}

export function useCopilotQueue(
  clientId: string | null | undefined,
  userId: string | null | undefined,
  userEmail: string | null | undefined,
  pipelineId: string | null | undefined,
  // Owner/manager "operando como": id de usuário do Pipedrive escolhido no
  // seletor da página — pula a resolução e filtra direto por owner_id.
  ownerOverride?: string | null,
  filters?: CopilotQueueFilters,
) {
  const filterPipelines = filters?.pipelines ?? [];
  const filterStages = filters?.stages ?? [];
  const filterDealIds = filters?.dealIds ?? [];
  const query = useQuery({
    queryKey: [
      'copilot-queue', clientId, userId, userEmail, pipelineId, ownerOverride,
      filterPipelines.join(','), filterStages.join(','), filterDealIds.join(','),
    ],
    enabled: !!clientId && !!userEmail,
    queryFn: async (): Promise<QueueData> => {
      const today = format(new Date(), 'yyyy-MM-dd');

      const pipedriveUserId = ownerOverride || (await resolvePipedriveUserId(clientId!, userId, userEmail!));
      const byOwner = <T extends { eq: (column: 'owner_id' | 'owner_email', value: string) => T }>(query: T): T =>
        pipedriveUserId
          ? query.eq('owner_id', pipedriveUserId)
          : query.eq('owner_email', userEmail!);

      // Itens descartados por este usuário nesta conta (card fechado à mão) —
      // escondidos da fila mesmo com a atividade ainda aberta no Pipedrive.
      const dismissedRes = await supabase
        .from('copilot_dismissed_items')
        .select('item_kind, pipedrive_id')
        .eq('client_id', clientId)
        .eq('user_id', userId ?? '00000000-0000-0000-0000-000000000000');
      const dismissed = new Set<string>(
        (dismissedRes.data || []).map((r) => `${r.item_kind}:${r.pipedrive_id}`),
      );

      // Etapas e funis primeiro: são poucas linhas e definem o recorte das
      // consultas seguintes quando há filtro.
      const [stagesRes, pipelinesRes] = await Promise.all([
        supabase
          .from('pipedrive_stages')
          .select('pipedrive_id, name, pipeline_id, stage_order')
          .eq('client_id', clientId)
          .order('stage_order', { ascending: true }),
        supabase
          .from('pipedrive_pipelines')
          .select('pipedrive_id, name')
          .eq('client_id', clientId)
          .eq('active_flag', true),
      ]);

      const allStages = stagesRes.data || [];

      // Etapas-alvo do filtro: as escolhidas ou, se só houver funil, todas as
      // etapas dele. Vazio = sem filtro (fila padrão).
      const targetStageIds = filterStages.length
        ? filterStages
        : filterPipelines.length
          ? allStages.filter(s => s.pipeline_id && filterPipelines.includes(s.pipeline_id)).map(s => s.pipedrive_id)
          : [];
      // Lista explícita de deals manda sobre funil/etapa: o gestor escolheu
      // ESTAS contas, não um recorte que por acaso as contém.
      const porLista = filterDealIds.length > 0;
      const isFiltered = porLista || targetStageIds.length > 0;

      const DEAL_COLS =
        'id, pipedrive_id, title, stage_id, person_pipedrive_id, org_pipedrive_id, next_activity_date, pipedrive_update_time, amount, currency, expected_close_date, owner_name';

      // .in() com muitos ids estoura a URL — vai em blocos.
      const inChunks = async <T,>(
        ids: string[],
        run: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>,
      ): Promise<T[]> => {
        const out: T[] = [];
        for (let i = 0; i < ids.length; i += 150) {
          const { data, error } = await run(ids.slice(i, i + 150));
          if (error) throw error;
          out.push(...(data || []));
        }
        return out;
      };

      let activitiesRes: { data: QueueActivityRow[] | null; error: unknown };
      let dealsRes: { data: QueueDealRow[] | null; error: unknown };

      if (isFiltered) {
        // COM filtro: o recorte acontece DENTRO do filtro. Primeiro os deals das
        // etapas escolhidas, depois as atividades desses deals. (Antes o corte
        // vinha primeiro e o filtro rodava em cima da fatia — por isso uma etapa
        // legítima como "Waiting for 1st order" voltava vazia: os 300 deals
        // carregados eram os mais parados da conta, todos em Base/INACTIVE.)
        if (porLista) {
          // Sem byOwner: a lista do gestor vale mesmo que o deal esteja com
          // outro dono. Sem isso, metade da lista sumiria sem explicação.
          const linhas = await inChunks<QueueDealRow>(filterDealIds, chunk =>
            supabase
              .from('pipedrive_deals')
              .select(DEAL_COLS)
              .eq('client_id', clientId)
              .eq('status', 'open')
              .in('pipedrive_id', chunk),
          );
          dealsRes = { data: linhas, error: null };
        } else {
          dealsRes = await scopeDealsToPipeline(
            byOwner(
              supabase
                .from('pipedrive_deals')
                .select(DEAL_COLS)
                .eq('client_id', clientId)
                .eq('status', 'open')
                .in('stage_id', targetStageIds)
                .order('pipedrive_update_time', { ascending: true })
                .limit(400),
            ),
            pipelineId,
          );
        }
        if (dealsRes.error) throw dealsRes.error;

        const dealIds = (dealsRes.data || []).map((d) => d.pipedrive_id).filter(Boolean);
        const acts = dealIds.length
          ? await inChunks<QueueActivityRow>(dealIds, chunk =>
              byOwner(
                supabase
                  .from('pipedrive_activities')
                  .select('id, pipedrive_id, type, subject, due_date, due_time, note, deal_pipedrive_id, person_pipedrive_id, active_flag')
                  .eq('client_id', clientId)
                  .eq('done', false)
                  .in('deal_pipedrive_id', chunk),
              ),
            )
          : [];
        acts.sort((a, b) => String(a.due_date ?? '').localeCompare(String(b.due_date ?? '')));
        activitiesRes = { data: acts, error: null };
      } else {
        // SEM filtro: fila padrão — atividades mais vencidas primeiro e os deals
        // parados há mais tempo.
        [activitiesRes, dealsRes] = await Promise.all([
          byOwner(
            supabase
              .from('pipedrive_activities')
              .select('id, pipedrive_id, type, subject, due_date, due_time, note, deal_pipedrive_id, person_pipedrive_id, active_flag')
              .eq('client_id', clientId)
              .eq('done', false),
          )
            .order('due_date', { ascending: true })
            .limit(200),
          scopeDealsToPipeline(
            byOwner(
              supabase
                .from('pipedrive_deals')
                .select(DEAL_COLS)
                .eq('client_id', clientId)
                .eq('status', 'open')
                .order('pipedrive_update_time', { ascending: true })
                .limit(300),
            ),
            pipelineId,
          ),
        ]);
      }

      if (activitiesRes.error) throw activitiesRes.error;
      if (dealsRes.error) throw dealsRes.error;

      const stageById = new Map<string, { name: string; pipeline_id: string | null }>(
        (stagesRes.data || []).map((s) => [s.pipedrive_id, { name: s.name, pipeline_id: s.pipeline_id }]),
      );
      const pipelineNameById = new Map<string, string>(
        (pipelinesRes.data || []).map((p) => [p.pipedrive_id, p.name]),
      );

      const activities: CopilotActivity[] = (activitiesRes.data || []).filter(
        (a: { active_flag: boolean | null }) => a.active_flag !== false,
      );
      const ownDeals: CopilotDeal[] = dealsRes.data || [];
      const dealByPipedriveId = new Map(ownDeals.map(d => [d.pipedrive_id, d]));

      // Deals ABERTOS de atividades fora do conjunto do owner (ex.: deal de
      // outro dono, mas a atividade é minha). Só abertos: a fila puxa apenas
      // atividades de deals abertos.
      const missingDealIds = [
        ...new Set(
          activities
            .map(a => a.deal_pipedrive_id)
            .filter((id): id is string => !!id && !dealByPipedriveId.has(id)),
        ),
      ];
      if (missingDealIds.length > 0) {
        const { data: extraDeals, error } = await supabase
          .from('pipedrive_deals')
          .select('id, pipedrive_id, title, stage_id, person_pipedrive_id, org_pipedrive_id, next_activity_date, pipedrive_update_time, amount, currency, expected_close_date, owner_name')
          .eq('client_id', clientId)
          .eq('status', 'open')
          .in('pipedrive_id', missingDealIds);
        if (error) throw error;
        for (const d of extraDeals || []) dealByPipedriveId.set(d.pipedrive_id, d);
      }

      // A fila só considera atividades de um deal ABERTO — descarta atividades
      // sem deal e as de deals ganhos/perdidos (que não estão no mapa de abertos).
      // Também esconde as atividades que o usuário descartou manualmente.
      const openActivities = activities.filter(
        a => a.deal_pipedrive_id && dealByPipedriveId.has(a.deal_pipedrive_id)
          && !dismissed.has(`activity:${a.pipedrive_id}`),
      );

      // Nomes das pessoas (fila mostra com quem é a conversa)
      const personIds = [
        ...new Set(
          [
            ...openActivities.map(a => a.person_pipedrive_id),
            ...[...dealByPipedriveId.values()].map(d => d.person_pipedrive_id),
          ].filter((id): id is string => !!id),
        ),
      ];
      // Nomes de pessoa e empresa em paralelo (fila mostra com quem e onde)
      const orgIds = [
        ...new Set(
          [...dealByPipedriveId.values()]
            .map(d => d.org_pipedrive_id)
            .filter((id): id is string => !!id),
        ),
      ];
      const personNameById = new Map<string, string>();
      const orgNameById = new Map<string, string>();
      await Promise.all([
        personIds.length > 0
          ? supabase
              .from('pipedrive_persons')
              .select('pipedrive_id, name')
              .eq('client_id', clientId)
              .in('pipedrive_id', personIds)
              .then(({ data }) => {
                for (const p of data || []) personNameById.set(p.pipedrive_id, p.name);
              })
          : Promise.resolve(),
        orgIds.length > 0
          ? supabase
              .from('pipedrive_organizations')
              .select('pipedrive_id, name')
              .eq('client_id', clientId)
              .in('pipedrive_id', orgIds)
              .then(({ data }) => {
                for (const o of data || []) orgNameById.set(o.pipedrive_id, o.name);
              })
          : Promise.resolve(),
      ]);

      const personNameFor = (activity: CopilotActivity | null, deal: CopilotDeal | null) => {
        const personId = activity?.person_pipedrive_id || deal?.person_pipedrive_id;
        return (personId && personNameById.get(personId)) || null;
      };

      const enrich = (deal: CopilotDeal | null) => {
        const stage = deal?.stage_id ? stageById.get(deal.stage_id) : null;
        const pipelineId = stage?.pipeline_id ?? null;
        return {
          orgName: (deal?.org_pipedrive_id && orgNameById.get(deal.org_pipedrive_id)) || null,
          stageName: stage?.name ?? null,
          pipelineId,
          pipelineName: (pipelineId && pipelineNameById.get(pipelineId)) || null,
        };
      };

      const items: CopilotQueueItem[] = openActivities.map(activity => {
        // deal sempre presente e aberto (openActivities já garante)
        const deal = dealByPipedriveId.get(activity.deal_pipedrive_id!) || null;
        const bucket: CopilotBucket = !activity.due_date
          ? 'today'
          : activity.due_date < today
            ? 'overdue'
            : activity.due_date === today
              ? 'today'
              : 'upcoming';
        return {
          key: `activity-${activity.id}`,
          bucket,
          activity,
          deal,
          personName: personNameFor(activity, deal),
          ...enrich(deal),
        };
      });

      // Deals do usuário sem NENHUMA atividade aberta → "agendar próxima ação"
      // (cap de 50 pra fila não virar um inventário do funil inteiro)
      const dealsWithOpenActivity = new Set(
        openActivities.map(a => a.deal_pipedrive_id).filter(Boolean),
      );
      let noActivityCount = 0;
      for (const deal of ownDeals) {
        // Na lista do gestor, TODA conta escolhida tem que aparecer: nem o cap
        // de 50 nem "já tem atividade futura" podem sumir com item da lista.
        if (!porLista && noActivityCount >= 50) break;
        if (dealsWithOpenActivity.has(deal.pipedrive_id)) continue;
        if (!porLista && deal.next_activity_date && deal.next_activity_date >= today) continue;
        if (dismissed.has(`deal:${deal.pipedrive_id}`)) continue; // card descartado
        noActivityCount++;
        items.push({
          key: `deal-${deal.id}`,
          bucket: 'no_activity',
          activity: null,
          deal,
          personName: personNameFor(null, deal),
          ...enrich(deal),
        });
      }

      items.sort((a, b) => {
        const byBucket = BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket];
        if (byBucket !== 0) return byBucket;
        if (a.bucket === 'no_activity') {
          // Mais parado primeiro
          return (a.deal?.pipedrive_update_time || '').localeCompare(b.deal?.pipedrive_update_time || '');
        }
        const dateA = `${a.activity?.due_date || '9999'} ${a.activity?.due_time || '99:99'}`;
        const dateB = `${b.activity?.due_date || '9999'} ${b.activity?.due_time || '99:99'}`;
        return dateA.localeCompare(dateB);
      });

      return {
        items,
        pipelines: (pipelinesRes.data || []).map((p) => ({ id: p.pipedrive_id, name: p.name })),
        stages: (stagesRes.data || []).map((s) => ({
          id: s.pipedrive_id,
          name: s.name,
          pipelineId: s.pipeline_id ?? null,
        })),
      };
    },
  });

  return {
    queue: query.data?.items ?? [],
    pipelines: query.data?.pipelines ?? [],
    stages: query.data?.stages ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

// Descarta um item da fila (fecha o card) sem tocar no Pipedrive. O item volta
// a aparecer só se for "des-descartado" via SQL; na prática, quando o sync
// marcar a atividade como feita, ela sai naturalmente.
export async function dismissCopilotItem(
  clientId: string,
  userId: string,
  itemKind: 'activity' | 'deal',
  pipedriveId: string,
) {
  const { error } = await supabase
    .from('copilot_dismissed_items')
    .upsert(
      { client_id: clientId, user_id: userId, item_kind: itemKind, pipedrive_id: pipedriveId },
      { onConflict: 'client_id,user_id,item_kind,pipedrive_id' },
    );
  if (error) throw error;
}
