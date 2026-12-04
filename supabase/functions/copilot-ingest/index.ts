import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { encode as base64Encode } from "https://deno.land/std@0.168.0/encoding/base64.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getPromptTemplate } from "../_shared/prompts.ts";

// Copiloto Fase 5 — ingestão de conversa colada (texto).
// Fluxo: cria a captura (pending) e responde NA HORA; o processamento roda em
// background (EdgeRuntime.waitUntil): IA extrai interlocutor/canal → match com
// pipedrive_persons/deals → gera a sugestão via copilot-suggest (que já aplica
// brand voice + teto de custo). Ambíguo → status needs_match com candidatos em
// `extracted.candidates`; o front resolve manualmente e re-invoca com
// {captureId, dealPipedriveId}.

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

// Extração é tarefa simples → modelo barato; a redação fica no copilot-suggest.
const EXTRACT_MODEL = 'claude-haiku-4-5-20251001';
const PRICE_IN_PER_MTOK = 1;
const PRICE_OUT_PER_MTOK = 5;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const EXTRACT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    contact_name: { type: 'string' },
    company_name: { type: 'string' },
    emails: { type: 'array', items: { type: 'string' } },
    phones: { type: 'array', items: { type: 'string' } },
    instagram_handle: { type: 'string' },
    channel: { type: 'string', enum: ['instagram', 'whatsapp', 'email', 'other'] },
    conversation_summary: { type: 'string' },
    transcription: { type: 'string' }, // texto integral da conversa (essencial p/ prints)
  },
  required: ['contact_name', 'company_name', 'emails', 'phones', 'instagram_handle', 'channel', 'conversation_summary', 'transcription'],
};

const IMAGE_MEDIA_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

interface Candidate {
  person_pipedrive_id: string;
  person_name: string | null;
  org_name: string | null;
  deal_pipedrive_id: string | null;
  deal_title: string | null;
  source: string;
}

interface ExtractedCapture {
  contact_name: string;
  company_name: string;
  emails: string[];
  phones: string[];
  instagram_handle: string;
  channel: 'instagram' | 'whatsapp' | 'email' | 'other';
  conversation_summary: string;
  transcription?: string;
}

interface AnthropicMessageResponse {
  content?: Array<{ type: string; text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseExtractedCapture(value: unknown): ExtractedCapture {
  if (!isRecord(value)) throw new Error('A IA retornou metadados inválidos.');
  const channel = value.channel;
  return {
    contact_name: typeof value.contact_name === 'string' ? value.contact_name : '',
    company_name: typeof value.company_name === 'string' ? value.company_name : '',
    emails: Array.isArray(value.emails) ? value.emails.filter((item): item is string => typeof item === 'string') : [],
    phones: Array.isArray(value.phones) ? value.phones.filter((item): item is string => typeof item === 'string') : [],
    instagram_handle: typeof value.instagram_handle === 'string' ? value.instagram_handle : '',
    channel: channel === 'instagram' || channel === 'whatsapp' || channel === 'email' || channel === 'other'
      ? channel
      : 'other',
    conversation_summary: typeof value.conversation_summary === 'string' ? value.conversation_summary : '',
    ...(typeof value.transcription === 'string' ? { transcription: value.transcription } : {}),
  };
}

async function generateSuggestion(
  authHeader: string,
  clientId: string,
  dealPipedriveId: string,
  conversationText: string,
  captureId: string,
) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/copilot-suggest`, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      apikey: SUPABASE_ANON_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ clientId, dealPipedriveId, conversationText, captureId }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`copilot-suggest falhou (${res.status}): ${body.slice(0, 200)}`);
  }
  return res.json();
}

async function processCapture(
  supabase: SupabaseClient,
  authHeader: string,
  capture: { id: string; client_id: string; raw_text: string | null; image_path: string | null },
) {
  const setStatus = (fields: Record<string, unknown>) =>
    supabase.from('copilot_captures').update(fields).eq('id', capture.id);

  try {
    await setStatus({ status: 'processing' });

    // 1) IA extrai quem é o interlocutor e o canal (texto OU print, com visão)
    // Prompt editável em /copiloto/prompts (chave copilot-ingest.extract)
    const DEFAULT_EXTRACT_PROMPT = 'Você extrai metadados de uma conversa comercial capturada por um vendedor (Instagram/WhatsApp/e-mail — texto colado ou print de tela). Identifique o INTERLOCUTOR (o cliente, não o vendedor), a empresa dele, e todos os e-mails/telefones/handles visíveis. "transcription": o texto INTEGRAL da conversa, em ordem, no formato "Nome: mensagem" por linha (num print, transcreva fielmente o que está na imagem; NÃO invente o que estiver cortado). "conversation_summary": 2 frases em pt-BR sobre o que a conversa trata e o que o cliente pediu/respondeu. Campos sem informação: string vazia ou lista vazia.';
    const systemPrompt = await getPromptTemplate(supabase, 'copilot-ingest.extract', capture.client_id, DEFAULT_EXTRACT_PROMPT);

    let userContent: unknown;
    if (capture.image_path) {
      const { data: blob, error: dlError } = await supabase.storage
        .from('copilot-captures')
        .download(capture.image_path);
      if (dlError || !blob) throw new Error(`Falha ao baixar o print: ${dlError?.message || 'arquivo vazio'}`);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.byteLength > 8 * 1024 * 1024) throw new Error('Print muito grande (máx. 8MB)');
      const ext = (capture.image_path.split('.').pop() || 'png').toLowerCase();
      userContent = [
        {
          type: 'image',
          source: {
            type: 'base64',
            media_type: IMAGE_MEDIA_TYPES[ext] || 'image/png',
            data: base64Encode(bytes),
          },
        },
        { type: 'text', text: 'Extraia os metadados e transcreva a conversa deste print.' },
      ];
    } else {
      userContent = (capture.raw_text || '').slice(0, 12000);
    }

    const llmStartedAt = Date.now();
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY!,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: EXTRACT_MODEL,
        max_tokens: 3000,
        output_config: { format: { type: 'json_schema', schema: EXTRACT_SCHEMA } },
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      }),
    });
    const llmLatencyMs = Date.now() - llmStartedAt;
    if (!response.ok) throw new Error(`Extração falhou (${response.status})`);
    const data = await response.json() as AnthropicMessageResponse;

    const usage = data.usage || {};
    const cost = (Number(usage.input_tokens || 0) / 1e6) * PRICE_IN_PER_MTOK
      + (Number(usage.output_tokens || 0) / 1e6) * PRICE_OUT_PER_MTOK;
    await supabase.from('ai_usage_log').insert({
      fn: 'copilot-ingest',
      model: EXTRACT_MODEL,
      input_tokens: Number(usage.input_tokens || 0),
      output_tokens: Number(usage.output_tokens || 0),
      estimated_cost_usd: Number(cost.toFixed(5)),
    });

    const textBlock = data.content?.find((block) => block.type === 'text');
    const extracted = parseExtractedCapture(JSON.parse(textBlock?.text || '{}'));

    // Trace (prints entram como referência ao arquivo, não a imagem em si)
    await supabase.from('copilot_llm_traces').insert({
      client_id: capture.client_id,
      fn: 'copilot-ingest',
      model: EXTRACT_MODEL,
      system_prompt: systemPrompt,
      user_prompt: capture.image_path
        ? `[print: ${capture.image_path}]`
        : (capture.raw_text || '').slice(0, 12000),
      response_text: textBlock?.text || null,
      input_tokens: Number(usage.input_tokens || 0),
      output_tokens: Number(usage.output_tokens || 0),
      estimated_cost_usd: Number(cost.toFixed(5)),
      latency_ms: llmLatencyMs,
      capture_id: capture.id,
    });

    // Print: a transcrição vira o raw_text da captura (contexto da sugestão)
    let conversationText = capture.raw_text || '';
    if (capture.image_path && extracted.transcription) {
      conversationText = String(extracted.transcription);
      await setStatus({ raw_text: conversationText.slice(0, 20000) });
    }
    delete extracted.transcription; // não duplicar o texto no jsonb extracted

    // 2) Match do deal — uma RPC só (copilot_match_capture), que pontua cada
    // sinal: e-mail no deal (90), e-mail da pessoa (100), Instagram (80),
    // telefone (70), empresa (50) e nome (40), somando quando mais de um sinal
    // aponta para o mesmo deal. A versão anterior fazia uma sequência de
    // consultas, ignorava o handle do Instagram (o sinal mais forte que a
    // operação tem) e comparava nome com acento.
    const clientId = capture.client_id;
    const handleRaw = String(extracted.instagram_handle || '').trim();
    // O link também pode vir no corpo da conversa, não só no campo extraído.
    const linkInText = conversationText.match(/instagram\.com\/([A-Za-z0-9_.]+)/i);
    const handle = handleRaw || (linkInText ? linkInText[1] : '');

    const { data: matchRows, error: matchError } = await supabase.rpc('copilot_match_capture', {
      p_client_id: clientId,
      p_emails: (extracted.emails || []).filter(Boolean),
      p_phones: (extracted.phones || []).filter(Boolean),
      p_handle: handle || null,
      p_contact_name: extracted.contact_name || null,
      p_company_name: extracted.company_name || null,
    });
    if (matchError) throw new Error(`match falhou: ${matchError.message}`);

    const ranked = (matchRows || []) as Array<{
      deal_pipedrive_id: string;
      deal_title: string | null;
      person_pipedrive_id: string | null;
      person_name: string | null;
      org_pipedrive_id: string | null;
      org_name: string | null;
      score: number;
      signals: string[];
    }>;

    const candidates = ranked.map(r => ({
      person_pipedrive_id: r.person_pipedrive_id || '',
      person_name: r.person_name,
      org_name: r.org_name,
      deal_pipedrive_id: r.deal_pipedrive_id,
      deal_title: r.deal_title,
      source: r.signals.join(' + '),
      score: r.score,
    }));

    const best = ranked[0];
    const second = ranked[1];
    // Casa direto quando o melhor tem sinal forte E está claramente na frente.
    // Nos outros casos NÃO desiste: manda o melhor palpite como sugestão de
    // confirmação, em vez de devolver uma lista crua.
    const strongEnough = !!best && best.score >= 90;
    const clearWinner = !!best && (!second || best.score >= second.score * 1.5);
    const auto = strongEnough && clearWinner;

    if (auto) {
      await setStatus({
        matched_person_pipedrive_id: best.person_pipedrive_id,
        matched_deal_pipedrive_id: best.deal_pipedrive_id,
        match_confidence: Math.min(0.99, best.score / 150),
        extracted: { ...extracted, candidates },
      });
      await generateSuggestion(authHeader, clientId, best.deal_pipedrive_id, conversationText, capture.id);
      await setStatus({ status: 'ready', processed_at: new Date().toISOString() });
    } else {
      await setStatus({
        status: 'needs_match',
        // O primeiro candidato é o palpite a confirmar; o front destaca ele.
        extracted: {
          ...extracted,
          candidates,
          suggested_deal_pipedrive_id: best?.deal_pipedrive_id ?? null,
          suggested_reason: best ? `Casou por ${best.signals.join(' + ')}` : null,
        },
        match_confidence: best ? Math.min(0.89, best.score / 150) : 0,
        processed_at: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.error('processCapture error:', error);
    await setStatus({
      status: 'error',
      error_message: error instanceof Error ? error.message : String(error),
      processed_at: new Date().toISOString(),
    });
  }
}

// Re-processa uma captura com o deal escolhido manualmente (needs_match → ready)
async function processManualMatch(
  supabase: SupabaseClient,
  authHeader: string,
  captureId: string,
  clientId: string,
  dealPipedriveId: string,
) {
  const setStatus = (fields: Record<string, unknown>) =>
    supabase.from('copilot_captures').update(fields).eq('id', captureId);
  try {
    const { data: capture } = await supabase
      .from('copilot_captures')
      .select('raw_text')
      .eq('id', captureId)
      .single();
    const { data: deal } = await supabase
      .from('pipedrive_deals')
      .select('person_pipedrive_id')
      .eq('client_id', clientId)
      .eq('pipedrive_id', dealPipedriveId)
      .maybeSingle();
    await setStatus({
      status: 'processing',
      matched_deal_pipedrive_id: dealPipedriveId,
      matched_person_pipedrive_id: deal?.person_pipedrive_id ?? null,
      match_confidence: 1,
      error_message: null,
    });
    await generateSuggestion(authHeader, clientId, dealPipedriveId, capture?.raw_text || '', captureId);
    await setStatus({ status: 'ready', processed_at: new Date().toISOString() });
  } catch (error) {
    console.error('processManualMatch error:', error);
    await setStatus({
      status: 'error',
      error_message: error instanceof Error ? error.message : String(error),
      processed_at: new Date().toISOString(),
    });
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not configured');

    const authHeader = req.headers.get('Authorization') || '';
    const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await authClient.auth.getUser();
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: 'Não autenticado' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const userId = userData.user.id;

    const { clientId, rawText, imagePath, channel, captureId, dealPipedriveId } = await req.json();
    if (!clientId) {
      return new Response(JSON.stringify({ error: 'clientId é obrigatório' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Mesma checagem de acesso do copilot-suggest
    const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', userId);
    const roles = ((roleRows || []) as Array<{ role: string }>).map((row) => row.role);
    if (roles.includes('client')) {
      return new Response(JSON.stringify({ error: 'Sem acesso' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const isPrivileged = roles.some((r: string) => ['manager', 'owner', 'developer'].includes(r));
    if (!isPrivileged) {
      const { data: assignment } = await supabase
        .from('client_user_assignments')
        .select('id')
        .eq('client_id', clientId)
        .eq('user_id', userId)
        .maybeSingle();
      if (!assignment) {
        return new Response(JSON.stringify({ error: 'Sem acesso a este cliente' }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const runInBackground = (p: Promise<unknown>) => {
      const runtime = (globalThis as typeof globalThis & {
        EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void };
      }).EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(p);
      else p.catch((e: unknown) => console.error('background error:', e));
    };

    // Caso 1: desambiguação manual (captura existente + deal escolhido)
    if (captureId && dealPipedriveId) {
      const { data: capture } = await supabase
        .from('copilot_captures')
        .select('id, user_id, client_id')
        .eq('id', captureId)
        .maybeSingle();
      if (!capture || (capture.user_id !== userId && !isPrivileged)) {
        return new Response(JSON.stringify({ error: 'Captura não encontrada' }), {
          status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      runInBackground(processManualMatch(supabase, authHeader, captureId, clientId, String(dealPipedriveId)));
      return new Response(JSON.stringify({ captureId, status: 'processing' }), {
        status: 202, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Caso 2/3: captura nova — texto colado ou print já subido no bucket
    const isImage = typeof imagePath === 'string' && imagePath.trim();
    const isText = typeof rawText === 'string' && rawText.trim();
    if (!isImage && !isText) {
      return new Response(JSON.stringify({ error: 'rawText ou imagePath é obrigatório' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    // O print deve estar na pasta do próprio usuário (mesma regra do bucket)
    if (isImage && !imagePath.startsWith(`${userId}/`)) {
      return new Response(JSON.stringify({ error: 'imagePath inválido' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: capture, error: insertError } = await supabase
      .from('copilot_captures')
      .insert({
        client_id: clientId,
        user_id: userId,
        source: isImage ? 'image' : 'text',
        channel: ['instagram', 'whatsapp', 'email', 'other'].includes(channel) ? channel : null,
        raw_text: isText ? rawText.slice(0, 20000) : null,
        image_path: isImage ? imagePath.trim() : null,
        status: 'pending',
      })
      .select('id, client_id, raw_text, image_path')
      .single();
    if (insertError) throw insertError;

    runInBackground(processCapture(supabase, authHeader, capture));

    return new Response(JSON.stringify({ captureId: capture.id, status: 'pending' }), {
      status: 202, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    console.error('Error in copilot-ingest function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
