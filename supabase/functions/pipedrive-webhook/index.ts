// pipedrive-webhook
//
// Endpoint publico (verify_jwt=false) que recebe eventos do Pipedrive (deal,
// person, organization, note, activity) e atualiza as tabelas-espelho em tempo
// (quase) real. Convive com o cron pipedrive-deals-incremental: este e o
// caminho rapido; o cron e a rede de seguranca/reconciliacao.
//
// URL por cliente: /functions/v1/pipedrive-webhook/<client_webhook_token>
// Auth: token na URL + (opcional) Basic Auth com client_id:webhook_secret.
//
// Comportamento por action (Pipedrive Webhooks v1/v2):
//   - added / create  -> upsert
//   - updated / change -> upsert (com guarda anti-out-of-order)
//   - deleted / delete -> delete local
//   - merged           -> delete do loser + upsert do winner (GET se preciso)
//
// Idempotencia: unique(client_id, correlation_id) em pipedrive_webhook_events.
// Reentregas viram no-op com status='duplicate'.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  buildLabelNameMapFromDb,
  buildStageNameMap,
  asPipedriveEntityPayload,
  corsHeaders,
  fetchPipedriveLabelMap,
  fetchWithRetry,
  isPipedriveEntityPayload,
  isRecord,
  mapActivityToRow,
  mapDealToRow,
  mapNoteToRow,
  mapOrganizationToRow,
  mapPersonToRow,
  parsePipedriveDate,
  upsertLabelDictionary,
  type PipedriveDealPayload,
  type PipedriveEntityPayload,
  type PipedriveSupabaseClient,
} from '../_shared/pipedrive.ts';

// Entidades alem de deal espelhadas via webhook. timeCol: coluna que guarda o
// update_time da API (organizations usa nome legado).
const WEBHOOK_ENTITIES: Record<
  string,
  {
    table: string;
    endpoint: string;
    map: (payload: PipedriveEntityPayload, clientId: string) => Record<string, unknown>;
    timeCol: string;
  }
> = {
  person: { table: 'pipedrive_persons', endpoint: 'persons', map: mapPersonToRow, timeCol: 'pipedrive_update_time' },
  organization: { table: 'pipedrive_organizations', endpoint: 'organizations', map: mapOrganizationToRow, timeCol: 'update_time' },
  note: { table: 'pipedrive_notes', endpoint: 'notes', map: mapNoteToRow, timeCol: 'pipedrive_update_time' },
  activity: { table: 'pipedrive_activities', endpoint: 'activities', map: mapActivityToRow, timeCol: 'pipedrive_update_time' },
};

// Cache em memoria por worker, invalidado a cada N ms. Evita bater no DB e no
// Pipedrive a cada evento.
const CACHE_TTL_MS = 5 * 60 * 1000;
interface ClientCache {
  stageMap: Map<string, string>;
  labelMap: Map<string, string>;
  fetchedAt: number;
}
const clientCaches = new Map<string, ClientCache>();

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseBasicAuth(header: string | null): { user: string; pass: string } | null {
  if (!header || !header.toLowerCase().startsWith('basic ')) return null;
  try {
    const decoded = atob(header.slice(6).trim());
    const idx = decoded.indexOf(':');
    if (idx < 0) return null;
    return { user: decoded.slice(0, idx), pass: decoded.slice(idx + 1) };
  } catch {
    return null;
  }
}

function normalizeAction(meta: Record<string, unknown> | undefined, body: Record<string, unknown>): string {
  // v2: meta.action ('create'|'change'|'delete'|'merge')
  // v1: top-level 'event' like 'updated.deal' / 'added.deal' / 'deleted.deal' / 'merged.deal'
  const raw =
    (meta?.action as string | undefined) ??
    (body.event as string | undefined) ??
    '';
  const lower = raw.toLowerCase();
  if (lower.includes('add') || lower.includes('create')) return 'create';
  if (lower.includes('delete')) return 'delete';
  if (lower.includes('merge')) return 'merge';
  if (lower.includes('change') || lower.includes('update')) return 'update';
  return lower || 'unknown';
}

function normalizeEntity(meta: Record<string, unknown> | undefined, body: Record<string, unknown>): string {
  return (
    ((meta?.entity as string | undefined) ??
      (meta?.object as string | undefined) ??
      (body.object as string | undefined) ??
      '')
      .toString()
      .toLowerCase()
  );
}

async function getCaches(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  apiKey: string,
): Promise<ClientCache> {
  const cached = clientCaches.get(clientId);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < CACHE_TTL_MS) return cached;
  const stageMap = await buildStageNameMap(supabase, clientId);
  // Labels do dicionario local (0 tokens Pipedrive). /v1/dealFields ao vivo
  // apenas se o dicionario ainda nao foi populado (conta recem-onboardada) —
  // antes era 1 chamada de lista por worker frio/TTL a cada burst de eventos.
  let labelMap = await buildLabelNameMapFromDb(supabase, clientId);
  if (labelMap.size === 0) {
    labelMap = await fetchPipedriveLabelMap(apiKey);
    await upsertLabelDictionary(supabase, clientId, labelMap);
  }
  const fresh = { stageMap, labelMap, fetchedAt: now };
  clientCaches.set(clientId, fresh);
  return fresh;
}

// fetchEntityById: GET generico /v1/<endpoint>/<id> para payloads truncados ou
// ausentes (e para o winner de merges de person/org).
async function fetchEntityById(
  apiKey: string,
  endpoint: string,
  id: string,
): Promise<PipedriveEntityPayload | null> {
  try {
    const url = `https://api.pipedrive.com/v1/${endpoint}/${id}?api_token=${apiKey}`;
    const { response } = await fetchWithRetry(url);
    const data: unknown = await response.json();
    return isRecord(data) ? asPipedriveEntityPayload(data.data) : null;
  } catch (err) {
    console.error(`[webhook] fetchEntityById failed ${endpoint}/${id}`, err);
    return null;
  }
}

// guardedUpsertGeneric: mesma regra anti-out-of-order do guardedUpsert de
// deals, parametrizada por tabela e coluna de update_time. Retorna true se pulou.
async function guardedUpsertGeneric(
  supabase: PipedriveSupabaseClient,
  table: string,
  timeCol: string,
  clientId: string,
  row: Record<string, unknown>,
): Promise<boolean> {
  const incomingRaw = row[timeCol] as string | null | undefined;
  if (incomingRaw) {
    const { data: existing } = await supabase
      .from(table)
      .select(timeCol)
      .eq('client_id', clientId)
      .eq('pipedrive_id', row.pipedrive_id)
      .maybeSingle();
    const storedRaw = existing?.[timeCol] as string | null | undefined;
    if (storedRaw) {
      const incoming = parsePipedriveDate(incomingRaw)?.getTime();
      const stored = parsePipedriveDate(storedRaw)?.getTime();
      if (incoming != null && stored != null && incoming < stored) {
        return true; // skipped
      }
    }
  }
  const { error } = await supabase
    .from(table)
    .upsert(row, { onConflict: 'client_id,pipedrive_id', ignoreDuplicates: false });
  if (error) throw new Error(`${table} upsert failed: ${error.message}`);
  return false;
}

async function fetchDealById(apiKey: string, dealId: string): Promise<PipedriveDealPayload | null> {
  try {
    const url = `https://api.pipedrive.com/v1/deals/${dealId}?api_token=${apiKey}`;
    const { response } = await fetchWithRetry(url);
    const data: unknown = await response.json();
    return isRecord(data) ? asPipedriveEntityPayload(data.data) as PipedriveDealPayload | null : null;
  } catch (err) {
    console.error(`[webhook] fetchDealById failed deal=${dealId}`, err);
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // --- 1. Extrai token da URL ---
  const url = new URL(req.url);
  // Path esperado: /functions/v1/pipedrive-webhook/<token>  ou  /pipedrive-webhook/<token>
  const segments = url.pathname.split('/').filter(Boolean);
  const fnIdx = segments.findIndex((s) => s === 'pipedrive-webhook');
  const token = fnIdx >= 0 ? segments[fnIdx + 1] : undefined;

  if (!token) {
    return new Response(JSON.stringify({ error: 'missing token' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // --- 2. Resolve cliente ---
  const { data: client, error: clientErr } = await supabase
    .from('clients')
    .select(
      'id, pipedrive_api_key, pipedrive_won_stage_ids, pipedrive_webhook_token, pipedrive_webhook_secret',
    )
    .eq('pipedrive_webhook_token', token)
    .maybeSingle();

  if (clientErr || !client) {
    console.warn('[webhook] invalid token');
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // --- 3. Basic Auth (se configurado) ---
  if (client.pipedrive_webhook_secret) {
    const basic = parseBasicAuth(req.headers.get('authorization'));
    if (
      !basic ||
      !timingSafeEqual(basic.user, client.id) ||
      !timingSafeEqual(basic.pass, client.pipedrive_webhook_secret)
    ) {
      console.warn(`[webhook] client=${client.id} basic auth failed`);
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }

  // --- 4. Le e valida o body ---
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'invalid json' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const meta = (body.meta as Record<string, unknown> | undefined) ?? undefined;
  const action = normalizeAction(meta, body);
  const entity = normalizeEntity(meta, body);
  const correlationId =
    (meta?.correlation_id as string | undefined) ??
    (meta?.webhook_id && meta?.timestamp
      ? `${meta.webhook_id}-${meta.id ?? ''}-${meta.timestamp}`
      : undefined) ??
    (body.retry as string | undefined) ??
    `${action}-${meta?.id ?? body.current ? (body.current as { id?: unknown })?.id : ''}-${Date.now()}-${Math.random()}`;

  const tsRaw =
    (meta?.timestamp as string | number | undefined) ??
    (meta?.timestamp_micro as string | number | undefined);
  let eventTime: Date;
  if (tsRaw == null) {
    eventTime = new Date();
  } else if (typeof tsRaw === 'number') {
    eventTime = new Date(tsRaw > 1e12 ? tsRaw : tsRaw * 1000);
  } else {
    const n = Number(tsRaw);
    if (!isNaN(n) && /^\d+$/.test(tsRaw)) {
      eventTime = new Date(n > 1e12 ? n : n * 1000);
    } else {
      eventTime = parsePipedriveDate(tsRaw) ?? new Date(tsRaw);
    }
  }
  if (isNaN(eventTime.getTime())) eventTime = new Date();

  // Pipedrive v1: body.current/previous. v2: body.data/previous.
  const dataPayload =
    asPipedriveEntityPayload(body.data) ??
    asPipedriveEntityPayload(body.current);
  const previousPayload = asPipedriveEntityPayload(body.previous);

  // v2: meta.entity_id; v1: meta.id. Fallback para o id do payload.
  const objectIdRaw =
    (meta?.entity_id as number | string | undefined) ??
    (meta?.id as number | string | undefined) ??
    dataPayload?.id ??
    previousPayload?.id ??
    null;
  const dealId = objectIdRaw != null ? objectIdRaw.toString() : null;

  // --- 5. Idempotencia: grava evento (received) ---
  const { data: insertedEvent, error: insertErr } = await supabase
    .from('pipedrive_webhook_events')
    .insert({
      client_id: client.id,
      correlation_id: correlationId,
      event: action,
      object: entity || 'deal',
      deal_id: dealId,
      pipedrive_event_time: eventTime.toISOString(),
      payload: body,
      status: 'received',
    })
    .select('id')
    .maybeSingle();

  if (insertErr) {
    // Provavelmente conflito unique (reentrega). Tratar como duplicado.
    const isDuplicate =
      insertErr.code === '23505' ||
      /duplicate key|unique constraint/i.test(insertErr.message ?? '');
    if (isDuplicate) {
      console.log(`[webhook] client=${client.id} duplicate correlation_id=${correlationId}`);
      return new Response(JSON.stringify({ ok: true, duplicate: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    console.error('[webhook] failed to insert event', insertErr);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  const eventId = insertedEvent?.id as string | undefined;

  // --- 6. Filtra: deal + entidades espelhadas (person/org/note/activity) ---
  const isMirroredEntity = !entity || entity === 'deal' || entity in WEBHOOK_ENTITIES;
  if (!isMirroredEntity || !dealId) {
    await supabase
      .from('pipedrive_webhook_events')
      .update({ status: 'skipped', error_message: `unhandled entity: ${entity || 'unknown'}`, processed_at: new Date().toISOString() })
      .eq('id', eventId!);
    return new Response(JSON.stringify({ ok: true, skipped: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const startedAt = new Date();
  let pipedriveCalls = 0;
  let recordsUpserted = 0;
  let recordsDeleted = 0;
  let finalStatus: 'processed' | 'skipped' | 'error' = 'processed';
  let errorMessage: string | null = null;

  try {
    const apiKey = client.pipedrive_api_key as string | null;
    const wonStageIds = (client.pipedrive_won_stage_ids as string[] | null) ?? null;

    // ---- ENTIDADES NAO-DEAL (person / organization / note / activity) ----
    if (entity && entity !== 'deal') {
      const cfg = WEBHOOK_ENTITIES[entity];
      const objectId = dealId; // id generico do objeto (coluna legada chama deal_id)

      if (action === 'delete') {
        const { error: delErr, count } = await supabase
          .from(cfg.table)
          .delete({ count: 'exact' })
          .eq('client_id', client.id)
          .eq('pipedrive_id', objectId);
        if (delErr) throw new Error(`${entity} delete failed: ${delErr.message}`);
        recordsDeleted = count ?? 0;
      } else if (action === 'merge') {
        // Loser (meta.id) some no Pipedrive; winner e re-buscado e upsertado.
        const { count } = await supabase
          .from(cfg.table)
          .delete({ count: 'exact' })
          .eq('client_id', client.id)
          .eq('pipedrive_id', objectId);
        recordsDeleted = count ?? 0;
        const winnerId =
          ((body.merge_with_id ?? meta?.merge_with_id) as number | string | undefined)?.toString() ?? null;
        if (winnerId && apiKey) {
          const winner = await fetchEntityById(apiKey, cfg.endpoint, winnerId);
          pipedriveCalls += 1;
          if (winner) {
            const row = cfg.map(winner, client.id);
            const skipped = await guardedUpsertGeneric(supabase, cfg.table, cfg.timeCol, client.id, row);
            if (!skipped) recordsUpserted = 1;
          }
        }
      } else if (action === 'create' || action === 'update') {
        let payload = asPipedriveEntityPayload(dataPayload);
        if (!payload && apiKey) {
          payload = await fetchEntityById(apiKey, cfg.endpoint, objectId!);
          pipedriveCalls += 1;
        }
        if (!payload) throw new Error(`no ${entity} data available (and no api key to fetch)`);
        const row = cfg.map(payload, client.id);
        const skipped = await guardedUpsertGeneric(supabase, cfg.table, cfg.timeCol, client.id, row);
        if (skipped) {
          finalStatus = 'skipped';
          errorMessage = 'stale event (older than stored update_time)';
        } else {
          recordsUpserted = 1;
        }
      } else {
        finalStatus = 'skipped';
        errorMessage = `unhandled action: ${action}`;
      }
    }

    // ---- DEAL: DELETE ----
    else if (action === 'delete') {
      const { error: delErr, count } = await supabase
        .from('pipedrive_deals')
        .delete({ count: 'exact' })
        .eq('client_id', client.id)
        .eq('pipedrive_id', dealId);
      if (delErr) throw new Error(`delete failed: ${delErr.message}`);
      recordsDeleted = count ?? 0;
    }

    // ---- MERGE ----
    else if (action === 'merge') {
      // O deal "loser" (meta.id) some no Pipedrive. Apagamos local.
      const loserId = dealId;
      const { error: delErr, count } = await supabase
        .from('pipedrive_deals')
        .delete({ count: 'exact' })
        .eq('client_id', client.id)
        .eq('pipedrive_id', loserId);
      if (delErr) throw new Error(`merge delete failed: ${delErr.message}`);
      recordsDeleted = count ?? 0;

      // Winner: campo varia (merge_with_id no payload top-level v1 ou em meta).
      const winnerId =
        ((body.merge_with_id ?? meta?.merge_with_id ?? (dataPayload as unknown as { merge_with_id?: unknown })?.merge_with_id) as
          | number
          | string
          | undefined)?.toString() ?? null;

      if (winnerId && apiKey) {
        const winnerDeal = await fetchDealById(apiKey, winnerId);
        pipedriveCalls += 1;
        if (winnerDeal) {
          const { stageMap, labelMap } = await getCaches(supabase, client.id, apiKey);
          const row = mapDealToRow(winnerDeal, client.id, wonStageIds, stageMap, labelMap);
          const { error: upErr } = await supabase
            .from('pipedrive_deals')
            .upsert(row, { onConflict: 'client_id,pipedrive_id' });
          if (upErr) throw new Error(`merge winner upsert failed: ${upErr.message}`);
          recordsUpserted = 1;
        }
      }
    }

    // ---- CREATE / UPDATE ----
    else if (action === 'create' || action === 'update') {
      let deal: PipedriveDealPayload | null = dataPayload as PipedriveDealPayload | null;

      // Fallback: payload truncado ou ausente -> busca por id.
      if ((!deal || deal.id == null) && apiKey) {
        deal = await fetchDealById(apiKey, dealId);
        pipedriveCalls += 1;
      }

      if (!deal) {
        throw new Error('no deal data available (and no api key to fetch)');
      }

      // Replica completa: sem filtro de pipeline — todo deal da conta e espelhado.
      if (!apiKey) {
        // Sem api key nao da pra montar labelMap; usa cache do DB sozinho.
        const stageMap = await buildStageNameMap(supabase, client.id);
        const row = mapDealToRow(deal, client.id, wonStageIds, stageMap, new Map());
        await guardedUpsert(supabase, client.id, row);
        recordsUpserted = 1;
      } else {
        const { stageMap, labelMap } = await getCaches(supabase, client.id, apiKey);
        const row = mapDealToRow(deal, client.id, wonStageIds, stageMap, labelMap);
        const skipped = await guardedUpsert(supabase, client.id, row);
        if (skipped) {
          finalStatus = 'skipped';
          errorMessage = 'stale event (older than stored pipedrive_update_time)';
        } else {
          recordsUpserted = 1;
        }
      }
    } else {
      finalStatus = 'skipped';
      errorMessage = `unhandled action: ${action}`;
    }
  } catch (err) {
    finalStatus = 'error';
    errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`[webhook] client=${client.id} deal=${dealId} action=${action} error:`, err);
  }

  // --- 7. Atualiza evento ---
  await supabase
    .from('pipedrive_webhook_events')
    .update({
      status: finalStatus,
      error_message: errorMessage,
      processed_at: new Date().toISOString(),
    })
    .eq('id', eventId!);

  // --- 8. Linha no sync_log (para a UI de sync) ---
  await supabase.from('pipedrive_sync_log').insert({
    client_id: client.id,
    function_name: 'pipedrive-webhook',
    mode: 'webhook',
    started_at: startedAt.toISOString(),
    finished_at: new Date().toISOString(),
    status: finalStatus === 'error' ? 'error' : 'success',
    records_upserted: recordsUpserted,
    records_deleted: recordsDeleted,
    pipedrive_calls: pipedriveCalls,
    error_message: errorMessage,
  });

  console.log(
    `[webhook] client=${client.id} deal=${dealId} action=${action} status=${finalStatus} upserts=${recordsUpserted} deletes=${recordsDeleted} calls=${pipedriveCalls}`,
  );

  return new Response(JSON.stringify({ ok: true, status: finalStatus }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});

// guardedUpsert: aplica regra "nao sobrescreve com dado mais antigo".
// Compara pipedrive_update_time recebido com o gravado. Retorna true se pulou.
async function guardedUpsert(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  row: ReturnType<typeof mapDealToRow>,
): Promise<boolean> {
  if (row.pipedrive_update_time) {
    const { data: existing } = await supabase
      .from('pipedrive_deals')
      .select('pipedrive_update_time')
      .eq('client_id', clientId)
      .eq('pipedrive_id', row.pipedrive_id)
      .maybeSingle();
    if (existing?.pipedrive_update_time) {
      const incoming = parsePipedriveDate(row.pipedrive_update_time)?.getTime();
      const stored = parsePipedriveDate(existing.pipedrive_update_time as string)?.getTime();
      if (incoming != null && stored != null && incoming < stored) {
        return true; // skipped
      }
    }
  }
  const { error } = await supabase
    .from('pipedrive_deals')
    .upsert(row, { onConflict: 'client_id,pipedrive_id', ignoreDuplicates: false });
  if (error) throw new Error(`upsert failed: ${error.message}`);
  return false;
}