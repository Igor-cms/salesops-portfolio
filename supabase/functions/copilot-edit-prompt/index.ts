import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Copiloto — reescrita de prompt por direção em linguagem natural.
// O manager manda o prompt atual + um direcionamento; a IA devolve o prompt
// revisado, PRESERVANDO os {{placeholders}} obrigatórios. O humano ainda
// revisa e publica pela UI (/copiloto/prompts) — nada é salvo aqui.

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const AI_MONTHLY_BUDGET_USD = parseFloat(Deno.env.get('AI_MONTHLY_BUDGET_USD') || '50');

const MODEL = 'claude-opus-5';
const PRICE_IN_PER_MTOK = 5;
const PRICE_OUT_PER_MTOK = 25;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface AnthropicMessageResponse {
  content?: Array<{ type: string; text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    revised_prompt: { type: 'string' },
    summary: { type: 'string' }, // 1 frase em pt-BR: o que mudou
  },
  required: ['revised_prompt', 'summary'],
};

function monthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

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

    const { currentPrompt, direction, requiredPlaceholders } = await req.json();
    if (!currentPrompt || !direction) {
      return new Response(JSON.stringify({ error: 'currentPrompt e direction são obrigatórios' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Só manager/owner edita prompts.
    const { data: roleRows } = await supabase.from('user_roles').select('role').eq('user_id', userId);
    const roles = (roleRows || []).map((row: { role: string }) => row.role);
    if (!roles.some((r: string) => ['manager', 'owner', 'developer'].includes(r))) {
      return new Response(JSON.stringify({ error: 'Apenas managers editam prompts' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Teto mensal de IA (compartilhado com as outras functions).
    const { data: monthRows } = await supabase
      .from('ai_usage_log').select('estimated_cost_usd').gte('created_at', monthStartIso());
    const spent = ((monthRows || []) as Array<{ estimated_cost_usd: number | string | null }>)
      .reduce((acc, row) => acc + Number(row.estimated_cost_usd || 0), 0);
    if (spent >= AI_MONTHLY_BUDGET_USD) {
      return new Response(JSON.stringify({ error: `Orçamento mensal de IA atingido (US$ ${spent.toFixed(2)}).` }), {
        status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const placeholders: string[] = Array.isArray(requiredPlaceholders) ? requiredPlaceholders : [];
    const systemPrompt = `Você é um engenheiro de prompts. Recebe um PROMPT DE SISTEMA em produção (que orienta uma IA de vendas) e uma DIREÇÃO de ajuste do gestor. Reescreva o prompt aplicando a direção, mantendo o resto intacto e coerente.

REGRAS INVIOLÁVEIS:
- Preserve EXATAMENTE os placeholders no formato {{nome}} que já existem${placeholders.length ? ` (obrigatórios: ${placeholders.join(', ')})` : ''}. Não os renomeie, não os remova, não crie novos.
- Não invente regras que a direção não pediu; seja cirúrgico.
- Mantenha o idioma e o estilo do prompt original.
- "revised_prompt": o prompt completo já reescrito (não um diff).
- "summary": 1 frase em pt-BR resumindo o que você mudou.`;

    const userPrompt = `PROMPT ATUAL:
"""
${String(currentPrompt).slice(0, 12000)}
"""

DIREÇÃO DO GESTOR:
${String(direction).slice(0, 2000)}`;

    const started = Date.now();
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    const latencyMs = Date.now() - started;

    if (!response.ok) {
      const status = response.status;
      console.error('Anthropic error:', status, await response.text());
      return new Response(JSON.stringify({ error: status === 429 ? 'Rate limit — tente de novo' : `Erro da IA (${status})` }), {
        status: status === 429 ? 429 : 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const data = await response.json() as AnthropicMessageResponse;
    const usage = data.usage || {};
    const inTok = Number(usage.input_tokens || 0);
    const outTok = Number(usage.output_tokens || 0);
    const cost = (inTok / 1e6) * PRICE_IN_PER_MTOK + (outTok / 1e6) * PRICE_OUT_PER_MTOK;
    await supabase.from('ai_usage_log').insert({
      fn: 'copilot-edit-prompt', model: MODEL, input_tokens: inTok, output_tokens: outTok,
      estimated_cost_usd: Number(cost.toFixed(5)),
    });

    const textBlock = data.content?.find((block) => block.type === 'text');
    let parsed: unknown;
    try { parsed = JSON.parse(textBlock?.text || ''); }
    catch { throw new Error('A IA retornou um formato inválido. Tente novamente.'); }
    if (!isRecord(parsed)) throw new Error('A IA retornou um formato inválido. Tente novamente.');

    // Trave: se a IA perdeu algum placeholder obrigatório, não devolve resultado.
    const revisedPrompt = typeof parsed.revised_prompt === 'string' ? parsed.revised_prompt : '';
    const summary = typeof parsed.summary === 'string' ? parsed.summary : '';
    const missing = placeholders.filter(p => !revisedPrompt.includes(p));
    if (missing.length > 0) {
      return new Response(JSON.stringify({ error: `A revisão perdeu placeholders obrigatórios (${missing.join(', ')}). Tente reformular a direção.` }), {
        status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    await supabase.from('copilot_llm_traces').insert({
      user_id: userId, fn: 'copilot-edit-prompt', model: MODEL,
      system_prompt: systemPrompt, user_prompt: userPrompt, response_text: textBlock?.text || null,
      input_tokens: inTok, output_tokens: outTok, estimated_cost_usd: Number(cost.toFixed(5)), latency_ms: latencyMs,
    });

    return new Response(
      JSON.stringify({ revisedPrompt, summary }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error: unknown) {
    console.error('Error in copilot-edit-prompt:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
