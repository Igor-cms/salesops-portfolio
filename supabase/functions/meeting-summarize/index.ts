import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getPromptTemplate, renderTemplate } from "../_shared/prompts.ts";

// Chave da Anthropic — secret só do servidor (Supabase/Lovable). NUNCA vai pro front:
// o navegador só chama supabase.functions.invoke('meeting-summarize').
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Teto de gasto mensal de IA (USD). Estourou → função para de chamar a API.
const AI_MONTHLY_BUDGET_USD = parseFloat(Deno.env.get('AI_MONTHLY_BUDGET_USD') || '50');

const MODEL = 'claude-opus-5';
// Preço por 1M tokens (USD) — claude-opus-5
const PRICE_IN_PER_MTOK = 5;
const PRICE_OUT_PER_MTOK = 25;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

interface AnthropicMessageResponse {
  content?: Array<{ type: string; text?: string }>;
  stop_reason?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
}

interface ActionItem {
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Structured Outputs: garante a forma do JSON na própria API (sem parsing frágil).
const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    summary: { type: 'string' },
    action_items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
        },
        required: ['title', 'description', 'priority'],
      },
    },
  },
  required: ['summary', 'action_items'],
};

function monthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { rawText, clientName, source } = await req.json();

    if (!ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not configured');
    if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
      return new Response(JSON.stringify({ error: 'rawText é obrigatório' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // 1. Teto mensal: soma o gasto do mês e bloqueia se já passou do limite.
    const { data: monthRows } = await supabase
      .from('ai_usage_log')
      .select('estimated_cost_usd')
      .gte('created_at', monthStartIso());
    const spentThisMonth = ((monthRows || []) as Array<{ estimated_cost_usd: number | string | null }>)
      .reduce((acc, r) => acc + Number(r.estimated_cost_usd || 0), 0);
    if (spentThisMonth >= AI_MONTHLY_BUDGET_USD) {
      console.warn(`[budget] limite mensal atingido: US$ ${spentThisMonth.toFixed(2)} / ${AI_MONTHLY_BUDGET_USD}`);
      return new Response(JSON.stringify({
        error: `Orçamento mensal de IA atingido (US$ ${spentThisMonth.toFixed(2)} de ${AI_MONTHLY_BUDGET_USD}). Ajuste AI_MONTHLY_BUDGET_USD para continuar.`,
      }), { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const sourceLabel = source === 'google_meet'
      ? 'transcrição de uma reunião gravada'
      : source === 'phone_call'
        ? 'anotação de uma conversa por telefone'
        : 'anotação de uma conversa';

    // Prompt editável em /copiloto/prompts (chave meeting-summarize.system)
    const DEFAULT_SUMMARIZE_TEMPLATE = `Você é um assistente que organiza reuniões comerciais para uma agência de vendas (SalesOps).
Você recebe o texto bruto de {{source_label}}{{client_clause}} e deve produzir DOIS resultados.

O texto pode ser uma conversa crua OU um documento de "Anotações do Gemini" do Google Meet, que vem com seções como "Summary", "Decisions", "Next steps" e "Details". Quando vier nesse formato: baseie o resumo nas seções Summary/Decisions/Details e extraia as atividades da seção "Next steps", onde cada item costuma vir como "[Responsável] Tarefa: detalhe" — preserve o nome do responsável no início da descrição (ex.: "Responsável: Petr Kvasnička. ...").

Resultados esperados:
1. "summary": um resumo estruturado e objetivo em português, em markdown, com as seções: **Contexto**, **Pontos discutidos**, **Decisões** e **Próximos passos**. Seja fiel ao texto; não invente fatos.
2. "action_items": as atividades/tarefas que ficaram pendentes. Para cada uma: "title" (frase curta e acionável), "description" (detalhe/contexto, ou string vazia) e "priority" (low/medium/high/urgent, inferida da urgência; use "medium" se não houver sinal claro). Se não houver tarefa clara, retorne lista vazia.`;

    const template = await getPromptTemplate(supabase, 'meeting-summarize.system', null, DEFAULT_SUMMARIZE_TEMPLATE);
    const systemPrompt = renderTemplate(template, {
      source_label: sourceLabel,
      client_clause: clientName ? ` referente ao cliente "${clientName}"` : '',
    });

    const llmStartedAt = Date.now();
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 8000,
        thinking: { type: 'adaptive' },
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
        },
        system: systemPrompt,
        messages: [{ role: 'user', content: rawText }],
      }),
    });
    const llmLatencyMs = Date.now() - llmStartedAt;

    if (!response.ok) {
      const status = response.status;
      const body = await response.text();
      console.error('Anthropic error:', status, body);
      if (status === 429) {
        return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
          status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (status === 401 || status === 403) {
        return new Response(JSON.stringify({ error: 'ANTHROPIC_API_KEY inválida ou sem permissão' }), {
          status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Anthropic API error: ${status}`);
    }

    const data = await response.json() as AnthropicMessageResponse;

    // Registra o custo desta chamada (mesmo em recusa, houve consumo de tokens).
    const usage = data.usage || {};
    const inTok = Number(usage.input_tokens || 0);
    const outTok = Number(usage.output_tokens || 0);
    const cost = (inTok / 1e6) * PRICE_IN_PER_MTOK + (outTok / 1e6) * PRICE_OUT_PER_MTOK;
    await supabase.from('ai_usage_log').insert({
      fn: 'meeting-summarize',
      model: MODEL,
      input_tokens: inTok,
      output_tokens: outTok,
      estimated_cost_usd: Number(cost.toFixed(5)),
    });

    // Trace p/ o painel de qualidade (sem client_id: função recebe só o nome)
    await supabase.from('copilot_llm_traces').insert({
      fn: 'meeting-summarize',
      model: MODEL,
      system_prompt: systemPrompt,
      user_prompt: String(rawText).slice(0, 20000),
      response_text: data.content?.find((block) => block.type === 'text')?.text || null,
      input_tokens: inTok,
      output_tokens: outTok,
      estimated_cost_usd: Number(cost.toFixed(5)),
      latency_ms: llmLatencyMs,
    });

    if (data.stop_reason === 'refusal') {
      return new Response(JSON.stringify({ error: 'A IA recusou processar este conteúdo.' }), {
        status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const textBlock = data.content?.find((block) => block.type === 'text');
    let parsed: unknown;
    try {
      parsed = JSON.parse(textBlock?.text || '');
    } catch (e) {
      console.error('JSON inválido do modelo:', textBlock?.text);
      throw new Error('A IA retornou um formato inválido. Tente novamente.');
    }

    if (!isRecord(parsed)) throw new Error('A IA retornou um formato inválido. Tente novamente.');
    const allowed: ActionItem['priority'][] = ['low', 'medium', 'high', 'urgent'];
    const actionItems = (Array.isArray(parsed.action_items) ? parsed.action_items : [])
      .filter(isRecord)
      .map((item): ActionItem => {
        const priority = String(item.priority);
        return {
          title: String(item.title || '').trim(),
          description: item.description ? String(item.description).trim() : '',
          priority: allowed.includes(priority as ActionItem['priority']) ? priority as ActionItem['priority'] : 'medium',
        };
      })
      .filter((item) => item.title);

    return new Response(
      JSON.stringify({ summary: typeof parsed.summary === 'string' ? parsed.summary : '', actionItems }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error: unknown) {
    console.error('Error in meeting-summarize function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
