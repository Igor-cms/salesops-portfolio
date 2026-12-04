import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const pageNames: Record<string, string> = {
  "/": "Dashboard",
  "/planning": "Planning",
  "/pipeline": "Pipeline",
  "/calendar": "Agenda",
  "/tasks": "Tarefas",
  "/team": "Time",
  "/clients": "Clientes",
  "/commissions": "Comissões",
  "/chat": "AI Chat",
  "/settings": "Configurações",
  "/checkin-logs": "Check-in Logs",
  "/meetings": "Reuniões",
  "/sales": "Vendas",
  "/documents": "Documentos",
  "/financial": "Financeiro",
  "/goals": "Metas",
  "/pdi": "PDI",
  "/sales-canvas": "Canvas de Vendas",
  "/strategy-execution": "Execução de Estratégia",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { content, page_route } = await req.json();

    if (!content) {
      return new Response(
        JSON.stringify({ error: "Content is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    const pageName = pageNames[page_route] || page_route || "Desconhecida";

    const systemPrompt = `Você é um assistente técnico que transforma sugestões de usuários em prompts estruturados e prontos para desenvolvimento.

Dado o texto de uma sugestão e a página do sistema onde foi feita, gere um prompt curto, claro e técnico no seguinte formato (use apenas texto puro, sem markdown, sem negrito, sem asteriscos, sem letras maiúsculas nos rótulos):

nome da melhoria: [título curto e descritivo]

local afetado: [página, módulo, seção ou componente específico]

problema principal: [descrição objetiva do problema ou necessidade]

comportamento esperado: [o que deve acontecer após a implementação]

Regras:
- Seja conciso e direto
- Use linguagem técnica mas acessível
- Foque no que é relevante para implementação
- Não adicione informações que não estejam na sugestão original
- Responda sempre em português do Brasil
- NÃO use markdown, negrito, asteriscos ou qualquer formatação especial
- NÃO use letras maiúsculas nos rótulos (nome da melhoria, local afetado, etc.)
- Separe cada seção com uma linha em branco para facilitar leitura`;

    const response = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            { role: "system", content: systemPrompt },
            {
              role: "user",
              content: `Página do sistema: ${pageName}\n\nSugestão do usuário:\n${content}`,
            },
          ],
        }),
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Limite de requisições excedido. Tente novamente em alguns instantes." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Créditos de IA esgotados." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const text = await response.text();
      console.error("AI gateway error:", response.status, text);
      throw new Error("AI gateway error");
    }

    const data = await response.json();
    const generatedPrompt = data.choices?.[0]?.message?.content || "";

    return new Response(
      JSON.stringify({ prompt: generatedPrompt }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("generate-suggestion-prompt error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
