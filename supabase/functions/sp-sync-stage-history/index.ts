// sp-sync-stage-history: para cada deal modificado nas últimas 24h
// (segundo pipedrive_deals.pipedrive_update_time), busca /v1/deals/{id}/flow
// e popula sp_stage_history com dedupe.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
};

interface ReqBody {
  client_id?: string; // se vier, sincroniza só esse cliente
  hours_back?: number; // default 24
  max_deals?: number; // default 200
  full_backfill?: boolean; // ignora updated_at, pega deals por pipedrive_add_time nos últimos N dias
}

const PARALLELISM = 5;

function getErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error && error.message != null) {
    return String(error.message);
  }
  return String(error);
}

async function processInBatches<T, R>(
  items: T[],
  worker: (item: T) => Promise<R>,
  parallelism = PARALLELISM,
) {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += parallelism) {
    const batch = items.slice(i, i + parallelism);
    const r = await Promise.all(batch.map(worker));
    results.push(...r);
  }
  return results;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = (req.method === 'POST' ? await req.json().catch(() => ({})) : {}) as ReqBody;
    const hoursBack = body.hours_back ?? 24;
    const maxDeals = body.max_deals ?? 200;

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Lista clientes a processar
    let clientsQuery = supabase
      .from('clients')
      .select('id, name, pipedrive_api_key')
      .eq('is_active', true)
      .not('pipedrive_api_key', 'is', null);
    if (body.client_id) clientsQuery = clientsQuery.eq('id', body.client_id);

    const { data: clients, error: clientsError } = await clientsQuery;
    if (clientsError) throw clientsError;

    const since = new Date(Date.now() - hoursBack * 3600 * 1000);
    const sinceIso = since.toISOString();

    const summary: Array<{
      client_id: string;
      client_name: string;
      deals_processed: number;
      events_inserted: number;
      errors: number;
    }> = [];

    for (const client of clients ?? []) {
      const apiKey = client.pipedrive_api_key as string;
      let dealsProcessed = 0;
      let eventsInserted = 0;
      let errors = 0;

      // Pega deals com mudanca real de stage OU que viraram won/lost na janela.
      // O filtro antigo (pipedrive_deals.updated_at) era refrescado a cada upsert
      // do cron incremental (toda hora), trazendo ~200 deals/dia mesmo quando
      // apenas ~10-20 tinham mudado de stage. pipedrive_stage_change_time e
      // mantido pelo proprio Pipedrive e so muda em mudanca de stage real;
      // a segunda query cobre deals que viraram won/lost sem mudar stage_id.
      type DealRow = {
        pipedrive_id: string;
        pipeline_id: string | null;
        status: string;
      };
      let deals: DealRow[] = [];
      let dealsError: unknown = null;

      if (body.full_backfill) {
        const { data, error } = await supabase
          .from('pipedrive_deals')
          .select('pipedrive_id, pipeline_id, status')
          .eq('client_id', client.id)
          .gte('pipedrive_add_time', sinceIso)
          .order('pipedrive_add_time', { ascending: false })
          .limit(maxDeals);
        deals = (data as DealRow[] | null) ?? [];
        dealsError = error;
      } else {
        const [stageChangeRes, wonLostRes] = await Promise.all([
          supabase
            .from('pipedrive_deals')
            .select('pipedrive_id, pipeline_id, status')
            .eq('client_id', client.id)
            .gte('pipedrive_stage_change_time', sinceIso)
            .order('pipedrive_stage_change_time', { ascending: false })
            .limit(maxDeals),
          supabase
            .from('pipedrive_deals')
            .select('pipedrive_id, pipeline_id, status')
            .eq('client_id', client.id)
            .in('status', ['won', 'lost'])
            .gte('pipedrive_update_time', sinceIso)
            .order('pipedrive_update_time', { ascending: false })
            .limit(maxDeals),
        ]);
        dealsError = stageChangeRes.error ?? wonLostRes.error;
        const seen = new Map<string, DealRow>();
        for (const d of (stageChangeRes.data as DealRow[] | null) ?? []) {
          seen.set(String(d.pipedrive_id), d);
        }
        for (const d of (wonLostRes.data as DealRow[] | null) ?? []) {
          seen.set(String(d.pipedrive_id), d);
        }
        deals = Array.from(seen.values()).slice(0, maxDeals);
      }

      if (dealsError) {
        console.error(`Error loading deals for ${client.name}`, dealsError);
        summary.push({
          client_id: client.id,
          client_name: client.name,
          deals_processed: 0,
          events_inserted: 0,
          errors: 1,
        });
        continue;
      }

      const validDeals = (deals ?? []).filter((d) => d.pipedrive_id);
      console.log(`[${client.name}] Processing ${validDeals.length} deals`);

      const rowsToInsert: Array<Record<string, unknown>> = [];

      await processInBatches(validDeals, async (d) => {
        try {
          const url = `https://api.pipedrive.com/v1/deals/${d.pipedrive_id}/flow?api_token=${apiKey}&items=dealChange`;
          const resp = await fetch(url);
          if (!resp.ok) {
            errors++;
            return;
          }
          const json = await resp.json();
          const items = (json?.data ?? []) as Array<{
            object: string;
            timestamp?: string;
            data: {
              id?: number;
              field_key?: string;
              old_value?: unknown;
              new_value?: unknown;
              log_time?: string;
            };
          }>;
          dealsProcessed++;

          for (const it of items) {
            // Data real da mudança: data.log_time (ou it.timestamp). O flow do
            // Pipedrive NÃO tem data.add_time — usá-lo zerava todos os timestamps.
            const changedAtIso = (() => {
              const when = it.data.log_time ?? it.timestamp;
              return when
                ? new Date(when.replace(' ', 'T') + 'Z').toISOString()
                : new Date().toISOString();
            })();
            if (it.object !== 'dealChange') continue;
            const fk = it.data.field_key;
            if (fk === 'stage_id') {
              rowsToInsert.push({
                client_id: client.id,
                deal_pipedrive_id: String(d.pipedrive_id),
                pipeline_id: d.pipeline_id ? String(d.pipeline_id) : null,
                from_stage_id: it.data.old_value != null ? String(it.data.old_value) : null,
                to_stage_id: it.data.new_value != null ? String(it.data.new_value) : null,
                changed_at: changedAtIso,
                is_resolved_event: false,
                resolved_status: null,
                pipedrive_flow_id: it.data.id != null ? String(it.data.id) : null,
              });
            } else if (fk === 'status') {
              const newVal = String(it.data.new_value ?? '');
              if (newVal === 'won' || newVal === 'lost') {
                rowsToInsert.push({
                  client_id: client.id,
                  deal_pipedrive_id: String(d.pipedrive_id),
                  pipeline_id: d.pipeline_id ? String(d.pipeline_id) : null,
                  from_stage_id: null,
                  to_stage_id: null,
                  changed_at: changedAtIso,
                  is_resolved_event: true,
                  resolved_status: newVal,
                  pipedrive_flow_id: it.data.id != null ? String(it.data.id) : null,
                });
              }
            }
          }
        } catch (err) {
          errors++;
          console.error(`[${client.name}] flow error deal ${d.pipedrive_id}`, err);
        }
      });

      // Insert em chunks com onConflict no índice único
      const CHUNK = 500;
      for (let i = 0; i < rowsToInsert.length; i += CHUNK) {
        const chunk = rowsToInsert.slice(i, i + CHUNK);
        const { error: upsertError } = await supabase
          .from('sp_stage_history')
          .upsert(chunk, {
            onConflict: 'client_id,deal_pipedrive_id,pipedrive_flow_id,changed_at',
            ignoreDuplicates: true,
          });
        if (upsertError) {
          console.error(`[${client.name}] upsert error`, upsertError);
          errors++;
        } else {
          eventsInserted += chunk.length;
        }
      }

      summary.push({
        client_id: client.id,
        client_name: client.name,
        deals_processed: dealsProcessed,
        events_inserted: eventsInserted,
        errors,
      });
    }

    return new Response(
      JSON.stringify({ ok: true, summary }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('sp-sync-stage-history error', err);
    return new Response(
      JSON.stringify({ error: getErrorMessage(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
