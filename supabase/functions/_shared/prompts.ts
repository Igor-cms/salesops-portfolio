// Prompts versionados do Copiloto (tabela copilot_prompts).
// Resolução: override ativo da conta > global ativo > fallback do código.
// Editáveis na UI em /copiloto/prompts; os {{placeholders}} são preenchidos
// aqui pelo código — o texto editável é o "como se comportar", os dados do
// deal continuam sendo injetados pelas functions.
//
// O futuro agente ("Converse com o CRM") deve registrar cada prompt seu com
// uma prompt_key própria e usar estas mesmas funções.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export async function getPromptTemplate(
  supabase: SupabaseClient,
  promptKey: string,
  clientId: string | null,
  fallback: string,
): Promise<string> {
  try {
    if (clientId) {
      const { data: override } = await supabase
        .from('copilot_prompts')
        .select('content')
        .eq('prompt_key', promptKey)
        .eq('client_id', clientId)
        .eq('is_active', true)
        .maybeSingle();
      if (override?.content) return override.content;
    }
    const { data: global } = await supabase
      .from('copilot_prompts')
      .select('content')
      .eq('prompt_key', promptKey)
      .is('client_id', null)
      .eq('is_active', true)
      .maybeSingle();
    if (global?.content) return global.content;
  } catch (error) {
    console.error(`getPromptTemplate(${promptKey}) falhou; usando fallback:`, error);
  }
  return fallback;
}

// Substitui {{chave}} pelos valores; chave desconhecida vira string vazia
// (assim um placeholder digitado errado não vaza literal pro modelo).
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_m, key) => (key in vars ? vars[key] ?? '' : ''));
}
