import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  fetchPipedriveLabelOptions,
  mapActivityToRow,
  mapDealToRow,
  mapFileToRow,
  mapLeadToRow,
  mapNoteToRow,
  mapOrganizationToRow,
  mapPersonToRow,
  mapProductToRow,
  mapUserToRow,
  syncPipedriveFields,
  upsertLabelDictionary,
  isRecord,
  type PipedriveDealPayload,
  type PipedriveEntityPayload,
  type PipedriveSupabaseClient,
} from '../_shared/pipedrive.ts';

// Supabase Edge Runtime global: runs a promise to completion AFTER the HTTP
// response is sent, so a worker invocation can return immediately and keep
// syncing in the background. Declared here so the type-checker knows about it.
declare const EdgeRuntime:
  | { waitUntil: (promise: Promise<unknown>) => void }
  | undefined;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Payloads das entidades de apoio variam por conta (campos customizados etc.);
// os mappers em _shared/pipedrive.ts fazem a normalizacao defensiva.
type PipedriveRecord = PipedriveEntityPayload;

interface PipedriveApiResponse {
  success?: boolean;
  data?: unknown;
  error?: string;
  additional_data?: {
    pagination?: {
      more_items_in_collection?: boolean;
    };
  };
}

interface PipedriveStage {
  id: number;
  name: string;
  pipeline_id: number;
  order_nr: number;
  active_flag: boolean;
}

interface PipedrivePipeline {
  id: number;
  name: string;
  active: boolean;
}

const BATCH_SIZE = 500;
// Pipedrive's max page size is 500. Paginating sequentially at 500/page keeps a
// full account (thousands of deals) gentle on the API. The previous version fired
// 5 pages in parallel AND ran deals/activities/orgs concurrently (~15 simultaneous
// requests), which got throttled after ~1500 deals and left the mirror incomplete.
const PAGE_LIMIT = 500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// pipedriveGet: persistent GET for the FULL sync.
//
// Unlike the shared fetchWithRetry (used by the LIGHT incremental, which is meant
// to bail on rate limit and let the next scheduled run finish), this NEVER gives
// up on a transient condition. It waits and retries — indefinitely, with no attempt
// cap and no time cap — on:
//   - HTTP 429 (rate limit), honoring the Retry-After header when present;
//   - HTTP 5xx (Pipedrive server hiccup);
//   - network/transport errors.
// It only throws on a PERMANENT HTTP 4xx (e.g. 401 bad API key, 403, 400), which no
// amount of waiting would fix. The goal is a complete mirror: the full sync either
// fetches 100% of the data or fails loudly — it never returns a partial page set.
// Ultimo saldo do orcamento diario de tokens visto nos headers do Pipedrive.
// Observabilidade apenas (gravado no sync_log ao final do run): por worker,
// pode misturar contas se syncs concorrentes dividirem o worker — bom o
// suficiente para enxergar a curva de consumo da cota ao longo dos dias.
const lastBudget: { remaining: number | null; limit: number | null } = {
  remaining: null,
  limit: null,
};

async function pipedriveGet(url: string, label: string): Promise<PipedriveApiResponse> {
  const BASE_MS = 2000;
  const MAX_BACKOFF_MS = 60000;
  let attempt = 0;
  while (true) {
    attempt++;
    const backoff = Math.min(MAX_BACKOFF_MS, BASE_MS * 2 ** Math.min(attempt, 6));

    let response: Response;
    try {
      response = await fetch(url);
    } catch (err) {
      console.warn(`[pipedrive-sync] ${label}: network error (attempt ${attempt}); waiting ${backoff}ms`, err);
      await sleep(backoff);
      continue;
    }

    const remainingHdr = response.headers.get('x-daily-ratelimit-token-remaining');
    const limitHdr = response.headers.get('x-daily-ratelimit-token-limit');
    if (remainingHdr != null) lastBudget.remaining = parseInt(remainingHdr, 10);
    if (limitHdr != null) lastBudget.limit = parseInt(limitHdr, 10);

    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const wait = retryAfter ? Math.max(1000, parseInt(retryAfter) * 1000) : backoff;
      // Retry-After em HORAS = orçamento DIÁRIO de tokens esgotado (não é o
      // rate limit por segundo). Esperar não resolve dentro da vida da
      // function: lança BUDGET_EXHAUSTED para o caller gravar o checkpoint e
      // retomar na cota do dia seguinte.
      if (wait > 600_000) {
        const err = new Error(
          `Pipedrive daily token budget exhausted on ${label} (Retry-After=${retryAfter}s)`,
        );
        (err as { code?: string }).code = 'BUDGET_EXHAUSTED';
        throw err;
      }
      console.log(`[pipedrive-sync] ${label}: rate limited (429); waiting ${wait}ms then retrying (attempt ${attempt})`);
      await sleep(wait);
      continue;
    }

    if (response.status >= 500) {
      console.warn(`[pipedrive-sync] ${label}: server error ${response.status}; waiting ${backoff}ms (attempt ${attempt})`);
      await sleep(backoff);
      continue;
    }

    if (!response.ok) {
      // Permanent client error (401/403/400…) — retrying will not help.
      throw new Error(`Pipedrive API error on ${label}: ${response.status} ${response.statusText}`);
    }

    const parsed: unknown = await response.json();
    if (!isRecord(parsed)) {
      throw new Error(`Pipedrive returned an invalid response on ${label}`);
    }
    const data = parsed as PipedriveApiResponse;
    // A body-level success=false on HTTP 200 is an application error (bad params,
    // revoked token surfaced as 200, etc.). Treat as permanent so we don't loop
    // forever — fail loudly instead of leaving a partial mirror.
    if (data && data.success === false) {
      throw new Error(`Pipedrive returned success=false on ${label}: ${data.error ?? 'unknown error'}`);
    }
    return data;
  }
}

// Generic sequential paginator. Pulls every page (limit=500) of an entity, waiting
// out rate limits via pipedriveGet, until Pipedrive reports no more items. Returns
// the full collection or throws on a permanent error — never a partial set.
async function fetchAllPages<T>(baseUrl: string, label: string): Promise<T[]> {
  const all: T[] = [];
  let start = 0;
  // Backstop only against a genuine runaway (pagination that never reports "done").
  // Set far above any real account so it never truncates legitimate data.
  const MAX_START = 1_000_000;
  while (start < MAX_START) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    const url = `${baseUrl}${sep}start=${start}&limit=${PAGE_LIMIT}`;
    const data = await pipedriveGet(url, `${label}@${start}`);
    if (Array.isArray(data.data)) {
      all.push(...(data.data as T[]));
    }
    if (!data.additional_data?.pagination?.more_items_in_collection) break;
    start += PAGE_LIMIT;
  }
  if (start >= MAX_START) {
    throw new Error(`${label} pagination exceeded backstop (${MAX_START}); aborting to avoid a partial mirror`);
  }
  console.log(`Fetched ${all.length} ${label} from Pipedrive`);
  return all;
}

async function fetchPipedrivePipelines(apiKey: string): Promise<PipedrivePipeline[]> {
  console.log('Fetching pipelines from Pipedrive');
  const data = await pipedriveGet(`https://api.pipedrive.com/v1/pipelines?api_token=${apiKey}`, 'pipelines');
  const pipelines = Array.isArray(data.data) ? data.data as PipedrivePipeline[] : [];
  console.log(`Fetched ${pipelines.length} pipelines from Pipedrive`);
  return pipelines;
}

// Replica completa: SEM filtro de pipeline. O pipedrive_pipeline_id do cliente
// passa a ser apenas preferencia de visualizacao no frontend; o espelho guarda
// a conta inteira (todos os pipelines), senao nao da para sair do Pipedrive.
async function fetchPipedriveStages(apiKey: string): Promise<PipedriveStage[]> {
  const url = `https://api.pipedrive.com/v1/stages?api_token=${apiKey}`;
  console.log('Fetching stages from Pipedrive');
  const data = await pipedriveGet(url, 'stages');
  const stages = Array.isArray(data.data) ? data.data as PipedriveStage[] : [];
  console.log(`Fetched ${stages.length} stages from Pipedrive`);
  return stages;
}

// Fetch ALL deals. Retries transient failures indefinitely (see pipedriveGet) so it
// resumes from the same page until it succeeds, then advances — guaranteeing the
// complete deal set. `complete` is always true here: a permanent error throws
// instead of returning a partial result. The flag is kept so the reconciliation
// site stays self-documenting about the invariant it relies on.
async function fetchPipedriveDeals(
  apiKey: string,
): Promise<{ deals: PipedriveDealPayload[]; complete: boolean }> {
  const baseUrl = `https://api.pipedrive.com/v1/deals?api_token=${apiKey}`;
  const deals = await fetchAllPages<PipedriveDealPayload>(baseUrl, 'deals');
  return { deals, complete: true };
}

// As entidades de apoio (organizations, persons, notes, activities, users,
// leads, files, products) sao sincronizadas por syncSupportEntity dentro de
// syncClientData: upsert por pagina + checkpoint retomavel multi-dia.

// Batch upsert helper.
//
// Upserts in batches, retrying each batch a few times, and THROWS if a batch
// still fails. The old version swallowed errors and let the sync report success
// while deals silently went missing — which is exactly how Supabase drifted out
// of sync with Pipedrive. A throw here aborts this client's sync (recorded as a
// failure in the results) instead of leaving a partial, corrupt mirror behind,
// and guarantees the destructive reconciliation step never runs on bad data.
async function batchUpsert(
  supabase: PipedriveSupabaseClient,
  table: string,
  records: Record<string, unknown>[],
  conflictColumns: string,
): Promise<number> {
  let upserted = 0;
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batch = records.slice(i, i + BATCH_SIZE);
    let lastErrorMessage: string | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const { error } = await supabase
        .from(table)
        .upsert(batch, { onConflict: conflictColumns, ignoreDuplicates: false });
      if (!error) {
        lastErrorMessage = null;
        break;
      }
      lastErrorMessage = error.message;
      console.error(`Upsert to ${table} batch@${i} attempt ${attempt} failed:`, error.message);
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
    if (lastErrorMessage) {
      throw new Error(`Failed to upsert ${batch.length} rows into ${table}: ${lastErrorMessage}`);
    }
    upserted += batch.length;
  }
  return upserted;
}

async function syncClientData(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  apiKey: string,
  wonStageIds: string[] | null
) {
  console.log(`Starting sync for client: ${clientId}`);
  const startTime = Date.now();
  // Race guard for the deal reconciliation below. A deal written within ~60s before
  // this run started — e.g. by a concurrent pipedrive-deals-incremental cron tick
  // inserting a brand-new Pipedrive deal — is protected from deletion even if it is
  // not yet in this run's Pipedrive snapshot. Pushed back 60s to also absorb clock
  // skew between this runtime and the database.
  const cutoffMs = startTime - 60_000;
  const concurrentWriteCutoffIso = new Date(cutoffMs).toISOString();

  // Best-effort run log for observability. The full sync was previously invisible
  // (it never wrote to pipedrive_sync_log), which is part of why this drift went
  // unnoticed. A row left without finished_at/status is itself a useful signal that
  // a sync started and never completed.
  let logId: string | null = null;
  try {
    const { data: logRow } = await supabase
      .from('pipedrive_sync_log')
      .insert({
        client_id: clientId,
        function_name: 'pipedrive-sync',
        mode: 'full',
        started_at: new Date(startTime).toISOString(),
      })
      .select('id')
      .single();
    logId = logRow?.id ?? null;
  } catch (e) {
    console.error('Could not create sync log row (non-fatal):', e);
  }

  // Fetch and upsert pipelines (fast)
  const pipelines = await fetchPipedrivePipelines(apiKey);
  const pipelineData = pipelines.map(p => ({
    client_id: clientId,
    pipedrive_id: p.id.toString(),
    name: p.name,
    active_flag: p.active !== false,
  }));
  await batchUpsert(supabase, 'pipedrive_pipelines', pipelineData, 'client_id,pipedrive_id');

  // Mark pipelines no longer returned by Pipedrive API as inactive
  if (pipelines.length > 0) {
    const returnedIds = pipelines.map(p => p.id.toString());
    await supabase
      .from('pipedrive_pipelines')
      .update({ active_flag: false })
      .eq('client_id', clientId)
      .not('pipedrive_id', 'in', `(${returnedIds.join(',')})`)
      .eq('active_flag', true);
  }
  console.log(`Synced ${pipelines.length} pipelines`);

  // Fetch stages first (fast)
  const stages = await fetchPipedriveStages(apiKey);
  
  // Batch upsert stages
  const stageData = stages.map(stage => ({
    client_id: clientId,
    pipedrive_id: stage.id.toString(),
    pipeline_id: stage.pipeline_id?.toString() || null,
    name: stage.name,
    stage_order: stage.order_nr || 0,
    active_flag: stage.active_flag !== false,
  }));

  await batchUpsert(supabase, 'pipedrive_stages', stageData, 'client_id,pipedrive_id');
  console.log(`Synced ${stages.length} stages in ${Date.now() - startTime}ms`);

  // Mapa de etapas (stage_id -> nome) reaproveitando as stages ja buscadas
  // neste run (0 chamadas extras). E dicionario de labels via /v1/dealFields.
  const stageNameMap = new Map(stages.map((s) => [s.id.toString(), s.name]));
  const labelOptions = await fetchPipedriveLabelOptions(apiKey);
  const labelMap = new Map(labelOptions.map((o) => [o.id.toString(), o.label]));
  await upsertLabelDictionary(supabase, clientId, labelOptions);

  // Dicionario completo de definicoes de campos (deal/person/org/activity/
  // product, inclusive customizados) — permite interpretar custom_fields/raw
  // de qualquer cliente sem migration. Best-effort: nao bloqueia o espelho.
  try {
    const fieldsResult = await syncPipedriveFields(supabase, clientId, apiKey);
    console.log(`Synced ${fieldsResult.upserted} field definitions (${fieldsResult.calls} calls)`);
  } catch (e) {
    console.error('Field definitions sync failed (non-fatal):', e);
  }

  // Clean up stages that no longer exist in Pipedrive
  const validStageIds = stages.map(s => s.id.toString());
  if (validStageIds.length > 0) {
    const { error: deleteError } = await supabase
      .from('pipedrive_stages')
      .delete()
      .eq('client_id', clientId)
      .not('pipedrive_id', 'in', `(${validStageIds.join(',')})`);

    if (deleteError) {
      console.error('Error cleaning up orphan stages:', deleteError);
    } else {
      console.log('Full sync: Cleaned up orphan stages');
    }
  }

  // ── DEALS: the mirror. fetchPipedriveDeals retries transient failures (rate
  //    limit, 5xx, network) indefinitely via pipedriveGet, resuming from the same
  //    page until it succeeds, so `deals` is always the COMPLETE Pipedrive set.
  let dealsResult: { deals: PipedriveDealPayload[]; complete: boolean };
  try {
    dealsResult = await fetchPipedriveDeals(apiKey);
  } catch (e) {
    if ((e as { code?: string }).code === 'BUDGET_EXHAUSTED') {
      // Orcamento diario acabou antes do espelho de deals: nada de
      // reconciliacao parcial. O run de amanha refaz a partir da cota nova.
      console.warn(`[pipedrive-sync] client=${clientId}: budget esgotado durante deals; abortando run`);
      if (logId) {
        await supabase
          .from('pipedrive_sync_log')
          .update({
            finished_at: new Date().toISOString(),
            status: 'budget_exhausted',
            tokens_remaining: lastBudget.remaining,
            tokens_limit: lastBudget.limit,
            error_message: (e as Error).message,
          })
          .eq('id', logId);
      }
      return { pipelines: pipelines.length, stages: stages.length, deals: 0, orphans_removed: 0, support: {}, elapsed_ms: Date.now() - startTime, budget_exhausted: true };
    }
    throw e;
  }
  const deals = dealsResult.deals;

  // Mapper compartilhado (mesmo do incremental e do webhook): inclui raw,
  // custom_fields, lost_reason, owner_id etc. — um unico ponto de transformacao.
  const dealData = deals.map((deal) =>
    mapDealToRow(deal, clientId, wonStageIds, stageNameMap, labelMap),
  );

  // Upsert deals, then reconcile. This is the authoritative mirror step and runs
  // BEFORE the supporting org/activity sync below, so a hiccup there can never undo
  // or block it.
  await batchUpsert(supabase, 'pipedrive_deals', dealData, 'client_id,pipedrive_id');

  // Deal reconciliation — make Supabase mirror Pipedrive exactly.
  //
  // Pipedrive is the source of truth: the set of deal IDs it returned this run is
  // authoritative. Any deal still in Supabase but absent from that set is an orphan
  // (deleted/merged in Pipedrive, or a deletion the watermark-based incremental sync
  // never caught) and is removed.
  //
  // Why set-difference instead of the old "delete where updated_at < cutoff": the
  // old version deleted purely by timestamp, so a deal Pipedrive *did* return but
  // whose upsert silently failed (leaving a stale updated_at) could be wrongly
  // deleted. Keying the KEEP set off the IDs Pipedrive actually returned protects
  // every live deal regardless of upsert outcome. The cutoff is kept ONLY as a race
  // guard against a concurrent incremental tick (see concurrentWriteCutoffIso).
  //
  // The fetch above is guaranteed complete (it retries until 100% or throws), so
  // dealsResult.complete is always true here — reconciliation always runs on a full
  // snapshot. The remaining conditions are NOT throttles on mirroring; they only
  // prevent a catastrophic wipe from an anomalous read:
  //  - deals.length > 0: never delete the whole table from an (impossible for a real
  //    account) empty Pipedrive response;
  //  - existingReadOk: never delete if reading existing IDs back from Supabase fails;
  //  - never deletes a deal whose ID Pipedrive returned this run;
  //  - never deletes a deal written in the ~60s before this run (concurrent cron tick).
  // Scoped to the configured pipeline when the client has one, matching the fetch.
  let orphansRemoved = 0;
  if (dealsResult.complete && deals.length > 0) {
    const returnedIds = new Set(deals.map((d) => d.id.toString()));

    // Read every existing deal ID for this client (paginated past the 1000-row cap),
    // scoped to the same pipeline as the fetch.
    //
    // ORDER BY is mandatory here: range()/offset pagination without a stable, total
    // ordering can skip or duplicate rows between pages — especially right after the
    // 4800-row deal upsert churns the heap and with the incremental cron writing
    // concurrently. pipedrive_id is unique per client, so ordering by it gives a
    // deterministic total order and guarantees every orphan is seen exactly once.
    // (Without this, a handful of deleted-in-Pipedrive deals slipped through the
    // pagination cracks and were never reconciled.)
    const existing: { pipedrive_id: string; updated_at: string }[] = [];
    let existingReadOk = true;
    let from = 0;
    const PAGE = 1000;
    while (true) {
      // Sem escopo de pipeline: o fetch acima cobre a conta inteira, entao a
      // reconciliacao tambem compara contra a conta inteira.
      const q = supabase
        .from('pipedrive_deals')
        .select('pipedrive_id, updated_at')
        .eq('client_id', clientId)
        .order('pipedrive_id', { ascending: true })
        .range(from, from + PAGE - 1);
      const { data, error } = await q;
      if (error) {
        console.error('Error reading existing deal IDs for reconciliation:', error);
        existingReadOk = false;
        break;
      }
      if (!data || data.length === 0) break;
      existing.push(...data);
      if (data.length < PAGE) break;
      from += PAGE;
    }

    if (existingReadOk) {
      const orphanIds = existing
        .filter((row) =>
          !returnedIds.has(row.pipedrive_id) &&
          (!row.updated_at || new Date(row.updated_at).getTime() < cutoffMs)
        )
        .map((row) => row.pipedrive_id);

      for (let i = 0; i < orphanIds.length; i += BATCH_SIZE) {
        const chunk = orphanIds.slice(i, i + BATCH_SIZE);
        // Re-assert the race guard at delete time (Postgres compares timestamptz
        // correctly) so a deal touched between the read above and this delete by a
        // concurrent incremental tick is left alone.
        const { error, count } = await supabase
          .from('pipedrive_deals')
          .delete({ count: 'exact' })
          .eq('client_id', clientId)
          .in('pipedrive_id', chunk)
          .lt('updated_at', concurrentWriteCutoffIso);
        if (error) {
          console.error('Error deleting orphan deals:', error);
          break;
        }
        orphansRemoved += count || 0;
      }
      console.log(
        `Deal reconciliation: ${existing.length} in Supabase, ${returnedIds.size} in Pipedrive, ` +
          `${orphanIds.length} orphans targeted, ${orphansRemoved} removed`,
      );
    } else {
      console.log('Skipping deal reconciliation: could not read existing deal IDs');
    }
  } else {
    console.log(
      `Skipping deal reconciliation (complete=${dealsResult.complete}, fetched=${deals.length})`,
    );
  }

  // ── SUPPORTING DATA: todas as demais entidades da replica, com CHECKPOINT.
  //    Upsert por pagina + offset persistido em pipedrive_sync_checkpoints:
  //    quando o orcamento DIARIO de tokens do Pipedrive acaba (BUDGET_EXHAUSTED),
  //    o run grava onde parou e a varredura continua na cota do dia seguinte.
  //    Entidade ja completada hoje e pulada (re-invocacoes no mesmo dia nao
  //    gastam tokens a toa). Ordem = prioridade do que e mais valioso.
  const supportCounts: Record<string, number> = {};
  let budgetExhausted = false;

  const { data: checkpointRows } = await supabase
    .from('pipedrive_sync_checkpoints')
    .select('entity, next_start, completed_at')
    .eq('client_id', clientId);
  const checkpoints = new Map(
    ((checkpointRows ?? []) as { entity: string; next_start: number; completed_at: string | null }[]).map(
      (c) => [c.entity, c],
    ),
  );
  const todayUtc = new Date().toISOString().slice(0, 10);

  async function saveCheckpoint(entity: string, nextStart: number, completed: boolean) {
    await supabase.from('pipedrive_sync_checkpoints').upsert(
      {
        client_id: clientId,
        entity,
        next_start: completed ? 0 : nextStart,
        completed_at: completed ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'client_id,entity' },
    );
  }

  function completedToday(entity: string): boolean {
    const cp = checkpoints.get(entity);
    return cp?.completed_at != null && cp.completed_at.slice(0, 10) === todayUtc;
  }

  // Sincroniza uma entidade paginada com upsert por pagina e retomada por
  // offset. `paginated=false` para endpoints sem paginacao (users) e
  // `countPagination=true` para os que nao devolvem more_items (leads).
  async function syncSupportEntity(
    entity: string,
    table: string,
    baseUrl: string,
    mapper: (item: PipedriveRecord) => Record<string, unknown>,
    opts: { paginated?: boolean; countPagination?: boolean } = {},
  ): Promise<void> {
    if (budgetExhausted || completedToday(entity)) return;
    const paginated = opts.paginated !== false;
    let start = checkpoints.get(entity)?.next_start ?? 0;
    let upserted = 0;
    try {
      while (true) {
        const sep = baseUrl.includes('?') ? '&' : '?';
        const url = paginated ? `${baseUrl}${sep}start=${start}&limit=${PAGE_LIMIT}` : baseUrl;
        let data: { data?: PipedriveRecord[]; additional_data?: { pagination?: { more_items_in_collection?: boolean } } };
        try {
          data = await pipedriveGet(url, `${entity}@${start}`);
        } catch (e) {
          if ((e as { code?: string }).code === 'BUDGET_EXHAUSTED') {
            budgetExhausted = true;
            await saveCheckpoint(entity, start, false);
            console.warn(`[pipedrive-sync] ${entity}: budget esgotado em start=${start}; retoma amanha`);
            return;
          }
          throw e;
        }
        const items = (data.data ?? []).filter((i) => i?.id != null);
        if (items.length > 0) {
          await batchUpsert(supabase, table, items.map(mapper), 'client_id,pipedrive_id');
          upserted += items.length;
        }
        if (!paginated) break;
        const hasMore = opts.countPagination
          ? items.length >= PAGE_LIMIT
          : data.additional_data?.pagination?.more_items_in_collection === true;
        if (!hasMore) break;
        start += PAGE_LIMIT;
        await saveCheckpoint(entity, start, false);
      }
      await saveCheckpoint(entity, 0, true);
      supportCounts[entity] = upserted;
    } catch (e) {
      console.error(`${entity} sync failed (non-fatal — deal mirror already committed):`, e);
    }
  }

  const base = `https://api.pipedrive.com/v1`;
  await syncSupportEntity('organizations', 'pipedrive_organizations',
    `${base}/organizations?api_token=${apiKey}`, (o) => mapOrganizationToRow(o, clientId));
  await syncSupportEntity('persons', 'pipedrive_persons',
    `${base}/persons?api_token=${apiKey}`, (p) => mapPersonToRow(p, clientId));
  await syncSupportEntity('notes', 'pipedrive_notes',
    `${base}/notes?api_token=${apiKey}`, (n) => mapNoteToRow(n, clientId));
  await syncSupportEntity('activities', 'pipedrive_activities',
    `${base}/activities?api_token=${apiKey}&user_id=0`, (a) => mapActivityToRow(a, clientId));
  await syncSupportEntity('users', 'pipedrive_users',
    `${base}/users?api_token=${apiKey}`, (u) => mapUserToRow(u, clientId), { paginated: false });
  await syncSupportEntity('leads', 'pipedrive_leads',
    `${base}/leads?api_token=${apiKey}`, (l) => mapLeadToRow(l, clientId), { countPagination: true });
  await syncSupportEntity('files', 'pipedrive_files',
    `${base}/files?api_token=${apiKey}`, (f) => mapFileToRow(f, clientId));
  await syncSupportEntity('products', 'pipedrive_products',
    `${base}/products?api_token=${apiKey}`, (p) => mapProductToRow(p, clientId));

  const elapsed = Date.now() - startTime;
  console.log(
    `Sync completed for client ${clientId} in ${elapsed}ms: ${stages.length} stages, ` +
      `${deals.length} deals, ${orphansRemoved} orphan deals removed, support: ${JSON.stringify(supportCounts)}`,
  );

  if (logId) {
    try {
      await supabase
        .from('pipedrive_sync_log')
        .update({
          finished_at: new Date().toISOString(),
          // budget_exhausted = espelho de deals OK, mas alguma entidade de
          // apoio parou no checkpoint e retoma na cota de amanha.
          status: budgetExhausted ? 'budget_exhausted' : 'success',
          records_upserted: deals.length,
          records_deleted: orphansRemoved,
          tokens_remaining: lastBudget.remaining,
          tokens_limit: lastBudget.limit,
          error_message: budgetExhausted
            ? 'Orçamento diário do Pipedrive esgotou; entidades restantes retomam amanhã do checkpoint.'
            : null,
        })
        .eq('id', logId);
    } catch (e) {
      console.error('Could not finalize sync log row (non-fatal):', e);
    }
  }

  return {
    pipelines: pipelines.length,
    stages: stages.length,
    deals: deals.length,
    orphans_removed: orphansRemoved,
    support: supportCounts,
    elapsed_ms: elapsed,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    let clientIdFilter: string | null = null;
    try {
      const body = await req.json();
      clientIdFilter = body.clientId || body.client_id || null;
    } catch {
      // No body provided → DISPATCHER mode: sync ALL accounts.
    }

    // ── WORKER MODE (clientId present): sync ONE account. The full reconciliation
    //    runs in the BACKGROUND (EdgeRuntime.waitUntil) and the response returns
    //    immediately, so the dispatcher can fan out without blocking and every
    //    account gets its own per-invocation time budget. Reached both by direct
    //    calls and by the dispatcher's self-invocations below.
    if (clientIdFilter) {
      const { data: client, error: clientError } = await supabase
        .from('clients')
        .select('id, name, pipedrive_api_key, pipedrive_won_stage_ids')
        .eq('is_active', true)
        .not('pipedrive_api_key', 'is', null)
        .eq('id', clientIdFilter)
        .maybeSingle();

      if (clientError) throw clientError;
      if (!client) {
        return new Response(
          JSON.stringify({ success: false, error: 'Client not found, inactive, or has no Pipedrive API key' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const work = (async () => {
        try {
          await syncClientData(
            supabase,
            client.id,
            client.pipedrive_api_key,
            client.pipedrive_won_stage_ids,
          );
        } catch (e) {
          console.error(`Background sync failed for client ${client.id} (${client.name}):`, e);
        }
      })();

      if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) {
        EdgeRuntime.waitUntil(work);
        return new Response(
          JSON.stringify({ success: true, status: 'started', client_id: client.id, client_name: client.name }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      // Fallback (e.g. local dev with no waitUntil): run inline.
      await work;
      return new Response(
        JSON.stringify({ success: true, status: 'completed', client_id: client.id, client_name: client.name }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── DISPATCHER MODE (no clientId): sync EVERY active account that has an API
    //    key. Fires one worker self-invocation per account; each returns at once and
    //    runs in its own background task, so this returns right away with no risk of
    //    a combined timeout leaving accounts half-synced.
    const { data: clients, error: clientsError } = await supabase
      .from('clients')
      .select('id, name')
      .eq('is_active', true)
      .not('pipedrive_api_key', 'is', null);

    if (clientsError) {
      console.error('Error fetching clients:', clientsError);
      throw clientsError;
    }

    if (!clients || clients.length === 0) {
      console.log('No clients with Pipedrive API keys found');
      return new Response(
        JSON.stringify({ success: true, dispatched: 0, total: 0, message: 'No clients to sync', results: [] }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    console.log(`Dispatching full sync for ${clients.length} clients`);

    const functionUrl = `${supabaseUrl}/functions/v1/pipedrive-sync`;
    const results = await Promise.all(
      clients.map(async (client) => {
        try {
          const resp = await fetch(functionUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${supabaseServiceKey}`,
              apikey: supabaseServiceKey,
            },
            body: JSON.stringify({ clientId: client.id }),
          });
          return { client_id: client.id, client_name: client.name, started: resp.ok };
        } catch (error: unknown) {
          console.error(`Failed to dispatch sync for client ${client.id}:`, error);
          return {
            client_id: client.id,
            client_name: client.name,
            started: false,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );

    const dispatched = results.filter((r) => r.started).length;
    console.log(`Dispatched ${dispatched}/${clients.length} client syncs`, results);

    // Return only counts — not the per-account list — so the caller never receives
    // other accounts' names/ids (the button can be pressed by non-privileged users).
    return new Response(
      JSON.stringify({ success: true, dispatched, total: clients.length }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (error: unknown) {
    console.error('Pipedrive sync error:', error);
    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
