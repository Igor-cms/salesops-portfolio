// pipedrive-register-webhooks
//
// Provisionamento de webhooks no onboarding de um cliente: garante token/secret
// e registra no Pipedrive (POST /v1/webhooks, v2) um webhook por objeto
// espelhado (deal, person, organization, note, activity). Idempotente.
//
// Dois modos:
//   - { clientId } → registra essa conta (usado no onboarding manual).
//   - body vazio   → modo "todas pendentes": registra TODAS as contas ativas
//     com API key que ainda não têm webhook (pipedrive_webhook_enabled_at NULL).
//     É o que o cron chama para auto-onboardar contas novas.
//
// O resto do two-way sync (full sync, incremental, outbox DB->Pipedrive) já
// inclui qualquer conta ativa com API key automaticamente — os crons iteram
// todas as contas e o trigger da outbox é por tabela. Só o registro de
// webhook é por-conta; é o que esta função automatiza.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  corsHeaders,
  fetchWithRetry,
  isRecord,
  type PipedriveSupabaseClient,
} from '../_shared/pipedrive.ts';

const WEBHOOK_OBJECTS = ['deal', 'person', 'organization', 'note', 'activity'];

interface ClientRow {
  id: string;
  pipedrive_api_key: string | null;
  pipedrive_webhook_token: string | null;
  pipedrive_webhook_secret: string | null;
}

async function registerForClient(
  supabase: PipedriveSupabaseClient,
  supabaseUrl: string,
  client: ClientRow,
): Promise<{ clientId: string; subscriptionUrl: string; webhooks: { object: string; status: string; error?: string }[] }> {
  const apiKey = client.pipedrive_api_key as string;

  // 1. Garante token + secret.
  let token = client.pipedrive_webhook_token;
  let secret = client.pipedrive_webhook_secret;
  if (!token || !secret) {
    token = token ?? crypto.randomUUID().replace(/-/g, '');
    secret = secret ?? crypto.randomUUID().replace(/-/g, '');
    const { error: updErr } = await supabase
      .from('clients')
      .update({
        pipedrive_webhook_token: token,
        pipedrive_webhook_secret: secret,
        pipedrive_webhook_enabled_at: new Date().toISOString(),
      })
      .eq('id', client.id);
    if (updErr) throw new Error(`failed to store webhook credentials: ${updErr.message}`);
  }

  const subscriptionUrl = `${supabaseUrl}/functions/v1/pipedrive-webhook/${token}`;

  // 2. Lista webhooks já registrados (idempotência).
  const { response: listResp } = await fetchWithRetry(
    `https://api.pipedrive.com/v1/webhooks?api_token=${apiKey}`,
  );
  const listData: unknown = await listResp.json();
  const existing = isRecord(listData) && Array.isArray(listData.data)
    ? listData.data.filter(isRecord)
    : [];

  // 3. Cria o que falta.
  const webhooks: { object: string; status: string; error?: string }[] = [];
  for (const object of WEBHOOK_OBJECTS) {
    const already = existing.some(
      (w) =>
        w?.subscription_url === subscriptionUrl &&
        (w?.event_object === object || w?.event_object === '*'),
    );
    if (already) {
      webhooks.push({ object, status: 'exists' });
      continue;
    }
    try {
      const resp = await fetch(`https://api.pipedrive.com/v1/webhooks?api_token=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription_url: subscriptionUrl,
          event_action: '*',
          event_object: object,
          http_auth_user: client.id,
          http_auth_password: secret,
          version: '2.0',
        }),
      });
      const parsedResponse: unknown = await resp.json().catch(() => null);
      const data = isRecord(parsedResponse) ? parsedResponse : {};
      webhooks.push(
        resp.ok && data?.success !== false
          ? { object, status: 'created' }
          : {
              object,
              status: 'failed',
              error: typeof data.error === 'string' ? data.error : `HTTP ${resp.status}`,
            },
      );
    } catch (err) {
      webhooks.push({ object, status: 'failed', error: err instanceof Error ? err.message : String(err) });
    }
  }

  console.log(`[register-webhooks] client=${client.id}`, webhooks);
  return { clientId: client.id, subscriptionUrl, webhooks };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const body = await req.json().catch(() => ({}));
    const clientId = body.clientId ?? body.client_id;
    const SELECT = 'id, pipedrive_api_key, pipedrive_webhook_token, pipedrive_webhook_secret';

    // --- Modo single (onboarding manual de uma conta) ---
    if (clientId) {
      const { data: client, error } = await supabase
        .from('clients')
        .select(SELECT)
        .eq('id', clientId)
        .maybeSingle();
      if (error || !client) {
        return new Response(
          JSON.stringify({ success: false, error: error?.message ?? 'client not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      if (!client.pipedrive_api_key) {
        return new Response(
          JSON.stringify({ success: false, error: 'client has no pipedrive_api_key' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      const result = await registerForClient(supabase, supabaseUrl, client as ClientRow);
      return new Response(JSON.stringify({ success: true, ...result }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // --- Modo "todas pendentes" (cron auto-onboarding) ---
    // Contas ativas, com API key e ainda SEM webhook configurado.
    const { data: pending, error: pendErr } = await supabase
      .from('clients')
      .select(SELECT)
      .eq('is_active', true)
      .not('pipedrive_api_key', 'is', null)
      .is('pipedrive_webhook_enabled_at', null);
    if (pendErr) throw pendErr;

    const results = [];
    for (const client of (pending ?? []) as ClientRow[]) {
      try {
        results.push({ ...(await registerForClient(supabase, supabaseUrl, client)), ok: true });
      } catch (err) {
        results.push({ clientId: client.id, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    }
    console.log(`[register-webhooks] auto-onboarding: ${results.length} conta(s) processada(s)`);
    return new Response(JSON.stringify({ success: true, processed: results.length, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[register-webhooks] error:', message);
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
