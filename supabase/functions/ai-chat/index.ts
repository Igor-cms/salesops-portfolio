import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { message, context, isManager } = await req.json();

    if (!LOVABLE_API_KEY) {
      throw new Error('LOVABLE_API_KEY is not configured');
    }

    // Build context string for the AI
    let contextInfo = '';
    
    if (context?.client) {
      contextInfo += `\n\nCurrent Client: ${context.client}`;
    }

    if (context?.metrics) {
      const m = context.metrics;
      contextInfo += `\n\nCurrent Month Metrics:
- Revenue: ${m.revenueActual?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) || 'R$ 0'} of ${m.revenueTarget?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) || 'R$ 0'} target (${m.revenueTarget > 0 ? ((m.revenueActual / m.revenueTarget) * 100).toFixed(1) : 0}%)
- Orders: ${m.ordersActual || 0} of ${m.ordersTarget || 0} target
- Pipeline Value: ${m.pipelineValue?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) || 'R$ 0'}
- Open Deals: ${m.openDealsCount || 0}`;
    }

    if (context?.planning) {
      const p = context.planning;
      contextInfo += `\n\nMonthly Planning:
- AOV Target: ${p.aov_target?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) || 'Not set'}
- Pipeline Coverage Target: ${p.pipeline_coverage_target || 3}x
- Daily Revenue Target: ${p.daily_revenue_target?.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) || 'Not calculated'}
- Strategy: ${p.executive_summary || 'No strategy defined'}`;
    }

    if (context?.talkTracks && context.talkTracks.length > 0) {
      contextInfo += `\n\nClient Talk Tracks / Objection Library (use these to answer questions about products, pricing, shipping, etc.):`;
      for (const tt of context.talkTracks) {
        contextInfo += `\n- Category: ${tt.category} | Objection: ${tt.objection}`;
        if (tt.response) {
          contextInfo += ` | Answer: ${tt.response}`;
        }
      }
    }

    const systemPrompt = `You are an AI sales assistant for a sales agency management platform. You help ${isManager ? 'managers' : 'sales representatives'} with their work.

${isManager ? 'As a manager, you can provide team-level insights, performance summaries, and strategic recommendations.' : 'As a sales rep, focus on individual performance, priorities, and actionable next steps.'}

Key capabilities:
- Analyze revenue progress vs targets
- Identify priority accounts and deals
- Compare performance across periods
- Suggest actions based on pipeline gaps
- Answer questions about KPIs and metrics
- **English Message Review**: When the user asks you to review, improve, or proofread a message in English, rewrite it with a professional, clear tone appropriate for B2B sales communication. Provide the improved version and briefly explain key changes.
- **Talk Tracks & Product Knowledge**: Use the client's talk tracks provided in context to answer specific questions about products, pricing, shipping costs, policies, etc. If the information is in the talk tracks, answer precisely. If not, say you don't have that information in the talk tracks.

Be concise, actionable, and data-driven. Use bullet points for clarity. When making recommendations, explain your reasoning briefly.
Always respond in the same language the user writes in, unless they explicitly ask for a different language.

${contextInfo}`;

    console.log('Sending request to Lovable AI Gateway');

    const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${LOVABLE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'google/gemini-3-flash-preview',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: message }
        ],
        max_tokens: 1000,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ 
          error: 'Rate limit exceeded',
          reply: "I'm receiving too many requests right now. Please wait a moment and try again."
        }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ 
          error: 'Payment required',
          reply: "AI credits have been exhausted. Please add more credits to continue using the assistant."
        }), {
          status: 402,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const error = await response.text();
      console.error('AI Gateway error:', response.status, error);
      throw new Error(`AI Gateway error: ${response.status}`);
    }

    const data = await response.json();
    const reply = data.choices[0]?.message?.content || "I couldn't generate a response. Please try again.";

    console.log('AI response received successfully');

    return new Response(JSON.stringify({ reply }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    console.error('Error in ai-chat function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ 
      error: errorMessage,
      reply: "I'm having trouble connecting to my knowledge base. Please try again in a moment."
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
