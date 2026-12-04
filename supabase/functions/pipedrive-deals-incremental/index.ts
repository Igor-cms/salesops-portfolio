// pipedrive-deals-incremental
//
// Sync incremental MULTI-ENTIDADE via /v1/recents do Pipedrive: deal, person,
// organization, note, activity, user, file e product num unico stream paginado
// (leads nao aparecem no /recents; ficam por conta do full sync + webhook).
// Detecta deletes (itens vem marcados com deleted=true / active_flag=false),
// captura update_time/add_time e grava em pipedrive_sync_log.
//
// Body:
//   { clientId: string (required), force_full?: boolean }
//
// Comportamento:
//   - Le clients.last_deals_sync (watermark unico para todas as entidades).
//     Se nulo ou force_full=true, sincroniza desde epoch.
//   - Aplica overlap de 5min sobre last_deals_sync para tolerar clock skew.
//   - Pagina /v1/recents com limit=500 ate esgotar more_items_in_collection.
//   - Atualiza last_deals_sync = startedAt (inicio do run, nao fim - garante que
//     mudancas durante o sync sejam pegas no proximo).
//   - Grava 1 linha em pipedrive_sync_log (function_name='pipedrive-deals-incremental',
//     mode='incremental' ou 'full').

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  buildLabelNameMapFromDb,
  buildStageNameMap,
  corsHeaders,
  isPipedriveEntityPayload,
  isRecord,
  fetchPipedriveLabelMap,
  fetchWithRetry,
  formatPipedriveTimestamp,
  mapActivityToRow,
  mapDealToRow,
  mapFileToRow,
  mapNoteToRow,
  mapOrganizationToRow,
  mapPersonToRow,
  mapProductToRow,
  mapUserToRow,
  type PipedriveDealPayload,
  type PipedriveEntityPayload,
  type PipedriveSupabaseClient,
  upsertLabelDictionary,
} from '../_shared/pipedrive.ts';

interface RecentsItem {
  item: string;
  data: unknown;
}

// item do /recents -> tabela-espelho + mapper. Deals tem tratamento proprio
// (stage/label/won) dentro do loop.
const RECENTS_ENTITIES: Record<
  string,
  { table: string; map: (item: PipedriveEntityPayload, clientId: string) => Record<string, unknown>; deletable: boolean }
> = {
  person: { table: 'pipedrive_persons', map: mapPersonToRow, deletable: true },
  organization: { table: 'pipedrive_organizations', map: mapOrganizationToRow, deletable: true },
  note: { table: 'pipedrive_notes', map: mapNoteToRow, deletable: true },
  activity: { table: 'pipedrive_activities', map: mapActivityToRow, deletable: true },
  user: { table: 'pipedrive_users', map: mapUserToRow, deletable: false },
  file: { table: 'pipedrive_files', map: mapFileToRow, deletable: true },
  product: { table: 'pipedrive_products', map: mapProductToRow, deletable: true },
};

const RECENTS_ITEMS_PARAM = ['deal', ...Object.keys(RECENTS_ENTITIES)].join(',');

const RECENTS_PAGE_LIMIT = 500;
const OVERLAP_MS = 5 * 60 * 1000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase: PipedriveSupabaseClient = createClient(supabaseUrl, supabaseServiceKey);

  let logId: string | null = null;
  let clientId: string | undefined;

  try {
    const body = await req.json().catch(() => ({}));
    clientId = body.clientId as string | undefined;
    const forceFull = body.force_full === true;

    if (!clientId) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing required parameter: clientId' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const { data: client, error: clientError } = await supabase
      .from('clients')
      .select('pipedrive_api_key, pipedrive_pipeline_id, pipedrive_won_stage_ids, last_deals_sync')
      .eq('id', clientId)
      .single();

    if (clientError || !client) {
      return new Response(
        JSON.stringify({ success: false, error: clientError?.message || 'client not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (!client.pipedrive_api_key) {
      return new Response(
        JSON.stringify({ success: true, status: 'skipped', reason: 'no_api_key' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const startedAt = new Date();
    const mode: 'incremental' | 'full' =
      forceFull || !client.last_deals_sync ? 'full' : 'incremental';

    const { data: logRow } = await supabase
      .from('pipedrive_sync_log')
      .insert({
        client_id: clientId,
        function_name: 'pipedrive-deals-incremental',
        mode,
        started_at: startedAt.toISOString(),
      })
      .select('id')
      .single();
    logId = logRow?.id ?? null;

    let sinceTimestamp: string;
    if (mode === 'full') {
      sinceTimestamp = '1970-01-01 00:00:00';
    } else {
      const sinceDate = new Date(new Date(client.last_deals_sync).getTime() - OVERLAP_MS);
      sinceTimestamp = formatPipedriveTimestamp(sinceDate);
    }

    console.log(
      `[deals-incremental] client=${clientId} mode=${mode} since=${sinceTimestamp}`,
    );

    const apiKey = client.pipedrive_api_key as string;
    const wonStageIds = (client.pipedrive_won_stage_ids as string[] | null) ?? null;

    const upserts: ReturnType<typeof mapDealToRow>[] = [];
    const deleteIds: string[] = [];
    // Demais entidades: acumuladores por tabela.
    const entityUpserts = new Map<string, Map<string, Record<string, unknown>>>();
    const entityDeletes = new Map<string, Set<string>>();
    let pipedriveCalls = 0;
    let start = 0;
    let hasMore = true;
    let pageNum = 0;
    // Saldo do orcamento diario de tokens do Pipedrive (headers da resposta).
    // Gravado no sync_log para dar visibilidade de QUEM esta consumindo a cota
    // da conta (inclusive integracoes de terceiros fora desta plataforma).
    let tokensRemaining: number | null = null;
    let tokensLimit: number | null = null;

    // Mapas de resolucao construidos 1x por run, ambos do DB (0 chamadas
    // Pipedrive): stages via pipedrive_stages e labels via o dicionario
    // pipedrive_deal_labels (quick-sync e full sync sao os donos do dicionario).
    // /v1/dealFields ao vivo fica apenas como fallback de conta recem-onboardada
    // com dicionario vazio — antes disso era 1 chamada de lista (20 tokens) a
    // cada tick de 15min, por cliente, o dia inteiro.
    const stageNameMap = await buildStageNameMap(supabase, clientId);
    let labelMap = await buildLabelNameMapFromDb(supabase, clientId);
    if (labelMap.size === 0) {
      labelMap = await fetchPipedriveLabelMap(apiKey);
      pipedriveCalls += 1;
      await upsertLabelDictionary(supabase, clientId, labelMap);
    }

    while (hasMore) {
      const url =
        `https://api.pipedrive.com/v1/recents` +
        `?since_timestamp=${encodeURIComponent(sinceTimestamp)}` +
        `&items=${RECENTS_ITEMS_PARAM}` +
        `&start=${start}` +
        `&limit=${RECENTS_PAGE_LIMIT}` +
        `&api_token=${apiKey}`;

      const { response, callsMade } = await fetchWithRetry(url);
      pipedriveCalls += callsMade;
      const remainingHdr = response.headers.get('x-daily-ratelimit-token-remaining');
      const limitHdr = response.headers.get('x-daily-ratelimit-token-limit');
      if (remainingHdr != null) tokensRemaining = parseInt(remainingHdr, 10);
      if (limitHdr != null) tokensLimit = parseInt(limitHdr, 10);
      const responseBody: unknown = await response.json();
      if (!isRecord(responseBody)) throw new Error('Invalid Pipedrive recents response');
      const items: RecentsItem[] = Array.isArray(responseBody.data)
        ? responseBody.data.filter(
            (item): item is RecentsItem =>
              isRecord(item) && typeof item.item === 'string' && 'data' in item,
          )
        : [];
      for (const item of items) {
        // /recents pode devolver data como objeto ou (para alguns tipos) array.
        const payloads = Array.isArray(item.data) ? item.data : [item.data];
        for (const rawPayload of payloads) {
          if (!isPipedriveEntityPayload(rawPayload)) continue;
          const payload = rawPayload;
          const isDeleted = payload.deleted === true || payload.active_flag === false;

          if (item.item === 'deal') {
            const deal = payload as unknown as PipedriveDealPayload;
            if (isDeleted) {
              deleteIds.push(payload.id.toString());
            } else {
              upserts.push(mapDealToRow(deal, clientId, wonStageIds, stageNameMap, labelMap));
            }
            continue;
          }

          const cfg = RECENTS_ENTITIES[item.item];
          if (!cfg) continue; // pipeline/stage/filter etc.: cobertos pelo full sync

          if (isDeleted && cfg.deletable) {
            if (!entityDeletes.has(cfg.table)) entityDeletes.set(cfg.table, new Set());
            entityDeletes.get(cfg.table)!.add(payload.id.toString());
          } else {
            // Dedupe por id dentro do run (ultima ocorrencia vence), igual aos deals.
            if (!entityUpserts.has(cfg.table)) entityUpserts.set(cfg.table, new Map());
            entityUpserts.get(cfg.table)!.set(payload.id.toString(), cfg.map(payload, clientId));
          }
        }
      }

      const additionalData = isRecord(responseBody.additional_data) ? responseBody.additional_data : null;
      const pagination = additionalData && isRecord(additionalData.pagination) ? additionalData.pagination : null;
      hasMore = pagination?.more_items_in_collection === true;
      start += RECENTS_PAGE_LIMIT;
      pageNum++;
      console.log(
        `[deals-incremental] client=${clientId} page=${pageNum} fetched=${items.length} pending_upserts=${upserts.length} pending_deletes=${deleteIds.length}`,
      );
    }

    let recordsUpserted = 0;
    let recordsDeleted = 0;

    // Dedupe: Pipedrive /v1/recents pode retornar o mesmo deal mais de uma vez
    // dentro da mesma janela. Postgres ON CONFLICT nao aceita duas linhas com
    // a mesma chave no mesmo batch, entao mantemos apenas a ultima ocorrencia.
    const dedupedMap = new Map<string, ReturnType<typeof mapDealToRow>>();
    for (const row of upserts) dedupedMap.set(row.pipedrive_id, row);
    const dedupedUpserts = Array.from(dedupedMap.values());
    const dedupedDeleteIds = Array.from(new Set(deleteIds));

    if (dedupedUpserts.length > 0) {
      // Upsert em chunks para nao estourar limite de payload nem timeout
      // do edge runtime quando ha muitos deals (ex: full sync inicial).
      const CHUNK = 500;
      for (let i = 0; i < dedupedUpserts.length; i += CHUNK) {
        const chunk = dedupedUpserts.slice(i, i + CHUNK);
        const { error: upsertError } = await supabase
          .from('pipedrive_deals')
          .upsert(chunk, { onConflict: 'client_id,pipedrive_id', ignoreDuplicates: false });
        if (upsertError) throw new Error(`Upsert failed: ${upsertError.message}`);
        recordsUpserted += chunk.length;
        console.log(
          `[deals-incremental] client=${clientId} upsert chunk ${i / CHUNK + 1}: ${chunk.length} rows (total=${recordsUpserted})`,
        );
      }
    }

    if (dedupedDeleteIds.length > 0) {
      const CHUNK = 500;
      for (let i = 0; i < dedupedDeleteIds.length; i += CHUNK) {
        const chunk = dedupedDeleteIds.slice(i, i + CHUNK);
        const { error: deleteError, count } = await supabase
          .from('pipedrive_deals')
          .delete({ count: 'exact' })
          .eq('client_id', clientId)
          .in('pipedrive_id', chunk);
        if (deleteError) throw new Error(`Delete failed: ${deleteError.message}`);
        recordsDeleted += count ?? chunk.length;
      }
    }

    // Demais entidades do /recents (persons, orgs, notes, activities, users,
    // files, products): mesmo padrao de upsert em chunks + delete.
    const CHUNK = 500;
    for (const [table, rowsById] of entityUpserts) {
      const rows = Array.from(rowsById.values());
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        const { error: upsertError } = await supabase
          .from(table)
          .upsert(chunk, { onConflict: 'client_id,pipedrive_id', ignoreDuplicates: false });
        if (upsertError) throw new Error(`Upsert into ${table} failed: ${upsertError.message}`);
        recordsUpserted += chunk.length;
      }
      console.log(`[deals-incremental] client=${clientId} ${table}: ${rows.length} upserts`);
    }
    for (const [table, idSet] of entityDeletes) {
      const ids = Array.from(idSet);
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        const { error: deleteError, count } = await supabase
          .from(table)
          .delete({ count: 'exact' })
          .eq('client_id', clientId)
          .in('pipedrive_id', chunk);
        if (deleteError) throw new Error(`Delete from ${table} failed: ${deleteError.message}`);
        recordsDeleted += count ?? chunk.length;
      }
      console.log(`[deals-incremental] client=${clientId} ${table}: ${ids.length} deletes`);
    }

    await supabase
      .from('clients')
      .update({ last_deals_sync: startedAt.toISOString() })
      .eq('id', clientId);

    if (logId) {
      await supabase
        .from('pipedrive_sync_log')
        .update({
          finished_at: new Date().toISOString(),
          status: 'success',
          records_upserted: recordsUpserted,
          records_deleted: recordsDeleted,
          pipedrive_calls: pipedriveCalls,
          tokens_remaining: tokensRemaining,
          tokens_limit: tokensLimit,
        })
        .eq('id', logId);
    }

    console.log(
      `[deals-incremental] client=${clientId} done upserts=${recordsUpserted} deletes=${recordsDeleted} calls=${pipedriveCalls}`,
    );

    return new Response(
      JSON.stringify({
        success: true,
        mode,
        records_upserted: recordsUpserted,
        records_deleted: recordsDeleted,
        pipedrive_calls: pipedriveCalls,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    const code = (error as { code?: string }).code;
    const status = code === 'RATE_LIMITED' ? 'rate_limited' : 'error';
    console.error(`[deals-incremental] client=${clientId} ${status}: ${message}`);

    if (logId) {
      await supabase
        .from('pipedrive_sync_log')
        .update({
          finished_at: new Date().toISOString(),
          status,
          error_message: message,
        })
        .eq('id', logId);
    }

    return new Response(
      JSON.stringify({ success: false, error: message }),
      {
        status: status === 'rate_limited' ? 200 : 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  }
});
