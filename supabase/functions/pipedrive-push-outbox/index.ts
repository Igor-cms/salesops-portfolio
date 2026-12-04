// pipedrive-push-outbox
//
// Worker do sync de SAIDA (banco -> Pipedrive). Roda a cada minuto via cron.
//
// O trigger pipedrive_outbox_capture (ver migration pipedrive_full_replica)
// enfileira em pipedrive_outbox o diff de todo UPDATE feito localmente nas
// tabelas-espelho (UPDATE que nao veio do sync — deteccao via update_time).
// Este worker:
//   1. Reivindica um lote de linhas pending/error (claim atomico via UPDATE
//      condicionado ao status, em ordem de criacao);
//   2. Traduz as colunas alteradas para o shape da API (ex: amount -> value,
//      owner_id -> user_id) e faz PUT na entidade;
//   3. No sucesso, marca done e grava o update_time devolvido pela API na
//      row-espelho — o que tambem suprime o trigger (anti-loop) e alinha a
//      guarda anti-out-of-order do webhook;
//   4. No erro, incrementa attempts (max 5) e guarda a mensagem. 404/410
//      viram skipped (objeto ja nao existe no Pipedrive).
//
// Criacoes e delecoes locais NAO passam por aqui (ver migration): continuam
// nas edge functions pipedrive-deal / pipedrive-activity / pipedrive-notes.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/pipedrive.ts';

const BATCH_SIZE = 50;
const MAX_ATTEMPTS = 5;

// Traducao coluna do banco -> campo da API, por entidade. `num` converte
// IDs/strings para numero (a API v1 espera int em ids e done em 0/1).
type FieldSpec = { api: string; kind?: 'num' | 'bool01' };
const ENTITY_CONFIG: Record<
  string,
  { endpoint: string; table: string; timeCol: string; fields: Record<string, FieldSpec> }
> = {
  deal: {
    endpoint: 'deals',
    table: 'pipedrive_deals',
    timeCol: 'pipedrive_update_time',
    fields: {
      title: { api: 'title' },
      amount: { api: 'value' },
      currency: { api: 'currency' },
      expected_close_date: { api: 'expected_close_date' },
      stage_id: { api: 'stage_id', kind: 'num' },
      lost_reason: { api: 'lost_reason' },
      probability: { api: 'probability' },
      owner_id: { api: 'user_id', kind: 'num' },
      label_ids: { api: 'label' },
    },
  },
  person: {
    endpoint: 'persons',
    table: 'pipedrive_persons',
    timeCol: 'pipedrive_update_time',
    fields: {
      name: { api: 'name' },
      emails: { api: 'email' },
      phones: { api: 'phone' },
      org_pipedrive_id: { api: 'org_id', kind: 'num' },
      owner_id: { api: 'owner_id', kind: 'num' },
      label_ids: { api: 'label', kind: 'num' },
      marketing_status: { api: 'marketing_status' },
    },
  },
  organization: {
    endpoint: 'organizations',
    table: 'pipedrive_organizations',
    timeCol: 'update_time',
    fields: {
      name: { api: 'name' },
      address: { api: 'address' },
      owner_id: { api: 'owner_id', kind: 'num' },
      label_ids: { api: 'label', kind: 'num' },
    },
  },
  activity: {
    endpoint: 'activities',
    table: 'pipedrive_activities',
    timeCol: 'pipedrive_update_time',
    fields: {
      subject: { api: 'subject' },
      type: { api: 'type' },
      due_date: { api: 'due_date' },
      due_time: { api: 'due_time' },
      duration: { api: 'duration' },
      done: { api: 'done', kind: 'bool01' },
      note: { api: 'note' },
      location: { api: 'location' },
      deal_pipedrive_id: { api: 'deal_id', kind: 'num' },
      person_pipedrive_id: { api: 'person_id', kind: 'num' },
      org_pipedrive_id: { api: 'org_id', kind: 'num' },
    },
  },
  note: {
    endpoint: 'notes',
    table: 'pipedrive_notes',
    timeCol: 'pipedrive_update_time',
    fields: {
      content: { api: 'content' },
      deal_pipedrive_id: { api: 'deal_id', kind: 'num' },
      person_pipedrive_id: { api: 'person_id', kind: 'num' },
      org_pipedrive_id: { api: 'org_id', kind: 'num' },
      pinned_to_deal: { api: 'pinned_to_deal_flag', kind: 'bool01' },
      pinned_to_person: { api: 'pinned_to_person_flag', kind: 'bool01' },
      pinned_to_organization: { api: 'pinned_to_organization_flag', kind: 'bool01' },
    },
  },
};

function convertValue(value: unknown, kind?: 'num' | 'bool01'): unknown {
  if (value == null) return null;
  if (kind === 'num') {
    const n = Number(value);
    return isNaN(n) ? value : n;
  }
  if (kind === 'bool01') return value === true || value === 1 ? 1 : 0;
  return value;
}

interface OutboxRow {
  id: string;
  client_id: string;
  entity: string;
  pipedrive_id: string;
  operation: string;
  changed: Record<string, unknown>;
  attempts: number;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  try {
    // 1. Busca candidatos (pending, ou error com tentativas restantes).
    const { data: candidates, error: selErr } = await supabase
      .from('pipedrive_outbox')
      .select('id, client_id, entity, pipedrive_id, operation, changed, attempts')
      .in('status', ['pending', 'error'])
      .lt('attempts', MAX_ATTEMPTS)
      .order('created_at', { ascending: true })
      .limit(BATCH_SIZE);
    if (selErr) throw selErr;

    if (!candidates || candidates.length === 0) {
      return new Response(JSON.stringify({ success: true, processed: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Claim atomico: so processa as linhas que ESTE worker conseguiu mover
    //    para processing (um worker concorrente perde o UPDATE condicionado).
    const { data: claimed, error: claimErr } = await supabase
      .from('pipedrive_outbox')
      .update({ status: 'processing' })
      .in('id', candidates.map((c: OutboxRow) => c.id))
      .in('status', ['pending', 'error'])
      .select('id');
    if (claimErr) throw claimErr;
    const claimedIds = new Set((claimed ?? []).map((c: { id: string }) => c.id));
    const rows = (candidates as OutboxRow[]).filter((c) => claimedIds.has(c.id));

    // Cache de API keys por cliente dentro do run.
    const apiKeys = new Map<string, string | null>();
    async function getApiKey(clientId: string): Promise<string | null> {
      if (apiKeys.has(clientId)) return apiKeys.get(clientId)!;
      const { data } = await supabase
        .from('clients')
        .select('pipedrive_api_key')
        .eq('id', clientId)
        .maybeSingle();
      const key = (data?.pipedrive_api_key as string | null) ?? null;
      apiKeys.set(clientId, key);
      return key;
    }

    let done = 0;
    let failed = 0;
    let skipped = 0;

    for (const row of rows) {
      const finish = async (
        status: 'done' | 'error' | 'skipped',
        errorMessage: string | null = null,
      ) => {
        await supabase
          .from('pipedrive_outbox')
          .update({
            status,
            attempts: row.attempts + 1,
            error_message: errorMessage,
            processed_at: new Date().toISOString(),
          })
          .eq('id', row.id);
      };

      try {
        const cfg = ENTITY_CONFIG[row.entity];
        if (!cfg) {
          await finish('skipped', `unknown entity: ${row.entity}`);
          skipped++;
          continue;
        }
        const apiKey = await getApiKey(row.client_id);
        if (!apiKey) {
          await finish('skipped', 'client has no pipedrive_api_key');
          skipped++;
          continue;
        }

        // Traduz o diff para o shape da API; ignora colunas fora do mapa.
        const payload: Record<string, unknown> = {};
        for (const [col, value] of Object.entries(row.changed ?? {})) {
          const spec = cfg.fields[col];
          if (spec) payload[spec.api] = convertValue(value, spec.kind);
        }
        if (Object.keys(payload).length === 0) {
          await finish('skipped', 'no mappable fields in diff');
          skipped++;
          continue;
        }

        const resp = await fetch(
          `https://api.pipedrive.com/v1/${cfg.endpoint}/${row.pipedrive_id}?api_token=${apiKey}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
        );
        const data = await resp.json().catch(() => ({}));

        if (resp.status === 404 || resp.status === 410) {
          await finish('skipped', 'object no longer exists in Pipedrive');
          skipped++;
          continue;
        }
        if (resp.status === 429) {
          // Rate limit / orçamento diário: devolve o item para a fila SEM
          // contar tentativa e PARA o run inteiro — martelar só queima a cota.
          // O cron do próximo minuto (ou do dia seguinte) retoma.
          await supabase
            .from('pipedrive_outbox')
            .update({ status: 'pending' })
            .eq('id', row.id);
          console.warn('[push-outbox] 429 do Pipedrive; pausando o run inteiro');
          break;
        }
        if (!resp.ok || data?.success === false) {
          await finish('error', data?.error ?? `HTTP ${resp.status}`);
          failed++;
          continue;
        }

        // Sucesso: grava o update_time devolvido na row-espelho. Isso suprime
        // o trigger (update_time muda) e mantem a guarda do webhook coerente.
        const updateTime = data?.data?.update_time ?? null;
        if (updateTime) {
          const iso = updateTime.includes('T')
            ? updateTime
            : new Date(updateTime.replace(' ', 'T') + 'Z').toISOString();
          await supabase
            .from(cfg.table)
            .update({ [cfg.timeCol]: iso })
            .eq('client_id', row.client_id)
            .eq('pipedrive_id', row.pipedrive_id);
        }

        await finish('done');
        done++;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await finish('error', message);
        failed++;
      }
    }

    if (rows.length > 0) {
      await supabase.from('pipedrive_sync_log').insert({
        client_id: rows[0].client_id, // lote pode misturar clientes; log e por run
        function_name: 'pipedrive-push-outbox',
        mode: 'outbox',
        started_at: new Date().toISOString(),
        finished_at: new Date().toISOString(),
        status: failed > 0 ? 'error' : 'success',
        records_upserted: done,
        error_message: failed > 0 ? `${failed} item(s) failed` : null,
      });
    }

    console.log(`[push-outbox] done=${done} failed=${failed} skipped=${skipped}`);
    return new Response(
      JSON.stringify({ success: true, processed: rows.length, done, failed, skipped }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[push-outbox] error:', message);
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
