import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const lovableApiKey = Deno.env.get('LOVABLE_API_KEY');
const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type MetricKey = 'checkinCompliance' | 'checkoutCompliance' | 'meetingsAchievement' | 'revenueAchievement' | 'confidence';
type MetricCategory = 'strength' | 'neutral' | 'improvement';
type MetricsAnalysis = Record<MetricKey, { value: number; category: MetricCategory }>;

interface PdiInsights {
  strengths: string[];
  improvements: string[];
  recommendations: string[];
  patterns: {
    consistency: string;
    targetAchievement: string;
    blockers: string[];
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isPdiInsights(value: unknown): value is PdiInsights {
  if (!isRecord(value) || !isRecord(value.patterns)) return false;
  return isStringArray(value.strengths)
    && isStringArray(value.improvements)
    && isStringArray(value.recommendations)
    && typeof value.patterns.consistency === 'string'
    && typeof value.patterns.targetAchievement === 'string'
    && isStringArray(value.patterns.blockers);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { pdiId, userId, periodDays = 90 } = await req.json();

    if (!lovableApiKey) {
      throw new Error('LOVABLE_API_KEY not configured');
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch checkin logs for the period
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - periodDays);
    
    const { data: checkinLogs, error: checkinError } = await supabase
      .from('daily_checkin_logs')
      .select('*')
      .eq('user_id', userId)
      .gte('log_date', startDate.toISOString().split('T')[0])
      .order('log_date', { ascending: false });

    if (checkinError) {
      console.error('Error fetching checkin logs:', checkinError);
    }

    // Fetch user goals
    const { data: goals, error: goalsError } = await supabase
      .from('daily_checkin_goals')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (goalsError) {
      console.error('Error fetching goals:', goalsError);
    }

    // Fetch manager expectations
    const { data: expectations, error: expectationsError } = await supabase
      .from('manager_expectations')
      .select('*')
      .eq('to_user_id', userId)
      .eq('is_active', true);

    if (expectationsError) {
      console.error('Error fetching expectations:', expectationsError);
    }

    // Fetch manager feedback for this PDI
    const { data: managerFeedbacks, error: feedbackError } = await supabase
      .from('pdi_manager_feedback')
      .select(`
        feedback_content,
        created_at,
        author:profiles!pdi_manager_feedback_author_id_fkey (
          full_name
        )
      `)
      .eq('pdi_id', pdiId)
      .order('created_at', { ascending: false });

    if (feedbackError) {
      console.error('Error fetching manager feedbacks:', feedbackError);
    }

    // Fetch user profile
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('id', userId)
      .single();

    if (profileError) {
      console.error('Error fetching profile:', profileError);
    }

    // Build context for AI analysis with pre-calculated metrics
    const logsCount = checkinLogs?.length || 0;
    const checkinsCompleted = checkinLogs?.filter(l => l.checkin_at)?.length || 0;
    const checkoutsCompleted = checkinLogs?.filter(l => l.checkout_at)?.length || 0;
    
    const checkinComplianceRate = logsCount > 0 ? (checkinsCompleted / logsCount) * 100 : 0;
    const checkoutComplianceRate = logsCount > 0 ? (checkoutsCompleted / logsCount) * 100 : 0;
    
    const avgMeetingsAchieved = (checkinLogs?.reduce((sum, l) => sum + (l.checkout_meetings_achieved || 0), 0) || 0) / Math.max(logsCount, 1);
    const avgMeetingsTarget = (checkinLogs?.reduce((sum, l) => sum + (l.daily_meetings_target || 0), 0) || 0) / Math.max(logsCount, 1);
    const meetingsAchievementRate = avgMeetingsTarget > 0 ? (avgMeetingsAchieved / avgMeetingsTarget) * 100 : 0;
    
    const avgRevenueAchieved = (checkinLogs?.reduce((sum, l) => sum + (l.checkout_revenue_achieved || 0), 0) || 0) / Math.max(logsCount, 1);
    const avgRevenueTarget = (checkinLogs?.reduce((sum, l) => sum + (l.daily_revenue_target || 0), 0) || 0) / Math.max(logsCount, 1);
    const revenueAchievementRate = avgRevenueTarget > 0 ? (avgRevenueAchieved / avgRevenueTarget) * 100 : 0;

    const canAchieveCount = checkinLogs?.filter(l => l.checkin_can_achieve === true)?.length || 0;
    const canAchieveRate = checkinsCompleted > 0 ? (canAchieveCount / checkinsCompleted) * 100 : 0;

    // Pre-categorize metrics for clarity
    const metricsAnalysis: MetricsAnalysis = {
      checkinCompliance: {
        value: checkinComplianceRate,
        category: checkinComplianceRate >= 75 ? 'strength' : checkinComplianceRate >= 60 ? 'neutral' : 'improvement'
      },
      checkoutCompliance: {
        value: checkoutComplianceRate,
        category: checkoutComplianceRate >= 75 ? 'strength' : checkoutComplianceRate >= 60 ? 'neutral' : 'improvement'
      },
      meetingsAchievement: {
        value: meetingsAchievementRate,
        category: meetingsAchievementRate >= 75 ? 'strength' : meetingsAchievementRate >= 60 ? 'neutral' : 'improvement'
      },
      revenueAchievement: {
        value: revenueAchievementRate,
        category: revenueAchievementRate >= 75 ? 'strength' : revenueAchievementRate >= 60 ? 'neutral' : 'improvement'
      },
      confidence: {
        value: canAchieveRate,
        category: canAchieveRate >= 75 ? 'strength' : canAchieveRate >= 60 ? 'neutral' : 'improvement'
      }
    };

    const contextData = `
## Dados de Desempenho do Colaborador (Últimos ${periodDays} dias)

### Informações Básicas
- Nome: ${profile?.full_name || 'Desconhecido'}
- Email: ${profile?.email || 'Desconhecido'}

### Métricas de Conformidade (PRÉ-CATEGORIZADAS - RESPEITE ESTAS CATEGORIAS)
- Taxa de Check-ins: ${checkinComplianceRate.toFixed(1)}% → CATEGORIA: ${metricsAnalysis.checkinCompliance.category.toUpperCase()}
- Taxa de Check-outs: ${checkoutComplianceRate.toFixed(1)}% → CATEGORIA: ${metricsAnalysis.checkoutCompliance.category.toUpperCase()}

### Métricas de Desempenho (PRÉ-CATEGORIZADAS - RESPEITE ESTAS CATEGORIAS)
- Taxa de Cumprimento de Reuniões: ${meetingsAchievementRate.toFixed(1)}% → CATEGORIA: ${metricsAnalysis.meetingsAchievement.category.toUpperCase()}
- Taxa de Cumprimento de Receita: ${revenueAchievementRate.toFixed(1)}% → CATEGORIA: ${metricsAnalysis.revenueAchievement.category.toUpperCase()}

### Mentalidade e Confiança
- Taxa de "Consigo Atingir Metas Hoje": ${canAchieveRate.toFixed(1)}% → CATEGORIA: ${metricsAnalysis.confidence.category.toUpperCase()}

### Expectativas do Gestor
${expectations?.map(e => `- ${e.message}`).join('\n') || 'Nenhuma expectativa ativa definida'}

### Metas Atuais
${goals?.map(g => `- ${g.goal_name}: Meta mensal ${g.monthly_target}, Meta diária ${g.daily_target}`).join('\n') || 'Nenhuma meta definida'}

### Feedback de Gestores/Liderança
${managerFeedbacks?.map(f => {
  const author = Array.isArray(f.author) ? f.author[0] : f.author;
  const authorName = isRecord(author) && typeof author.full_name === 'string' ? author.full_name : null;
  return `- ${authorName || 'Gestor'} (${new Date(f.created_at).toLocaleDateString('pt-BR')}): "${f.feedback_content}"`;
}).join('\n') || 'Nenhum feedback de gestores registrado'}

### Observações Recentes dos Check-ins
${checkinLogs?.slice(0, 5).map(l => l.checkin_observation ? `- ${l.log_date}: ${l.checkin_observation}` : null).filter(Boolean).join('\n') || 'Sem observações recentes'}

### Comentários Recentes de Check-out
${checkinLogs?.slice(0, 5).map(l => l.checkout_comments ? `- ${l.log_date}: ${l.checkout_comments}` : null).filter(Boolean).join('\n') || 'Sem comentários recentes'}
`;

    const systemPrompt = `Você é um analista de RH/Desempenho que gera insights para Planos de Desenvolvimento Individual (PDI).

REGRAS CRÍTICAS - VOCÊ DEVE SEGUIR RIGOROSAMENTE:

1. NUNCA CONTRADIGA AS CATEGORIAS PRÉ-DEFINIDAS:
   - Se uma métrica está marcada como "STRENGTH", ela DEVE aparecer em "strengths"
   - Se uma métrica está marcada como "IMPROVEMENT", ela DEVE aparecer em "improvements"
   - Se uma métrica está marcada como "NEUTRAL", ela pode aparecer em "recommendations" como algo a manter

2. NUNCA liste o mesmo tema em "strengths" E "improvements":
   - Exemplo ERRADO: "Alta taxa de check-ins" em strengths + "Aumentar frequência de check-ins" em improvements
   - Isso é uma contradição lógica e PROIBIDA

3. Thresholds obrigatórios:
   - ≥75% = PONTO FORTE (só pode ir para "strengths")
   - 60-74% = NEUTRO (pode ir para "recommendations")
   - <60% = ÁREA DE MELHORIA (só pode ir para "improvements")

4. Seja específico e baseie-se nos dados reais fornecidos.

5. Escreva em português brasileiro.

Responda APENAS com um objeto JSON válido (sem markdown, sem blocos de código) neste formato exato:
{
  "strengths": ["ponto forte 1 baseado em dados", "ponto forte 2", "ponto forte 3"],
  "improvements": ["área de melhoria 1 baseada em dados", "área de melhoria 2", "área de melhoria 3"],
  "recommendations": ["recomendação acionável 1", "recomendação acionável 2", "recomendação acionável 3"],
  "patterns": {
    "consistency": "Análise breve da consistência no trabalho",
    "targetAchievement": "Análise breve dos padrões de cumprimento de metas",
    "blockers": ["bloqueador identificado 1", "bloqueador identificado 2"]
  }
}`;

    console.log('Sending request to Lovable AI for PDI insights generation');

    const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${lovableApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'google/gemini-3-flash-preview',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Analise os dados deste colaborador e gere insights para o PDI:\n\n${contextData}` }
        ],
        max_tokens: 2000,
        temperature: 0.3, // Lower temperature for more consistent, less contradictory outputs
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error('Lovable AI API error:', error);
      
      if (response.status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      }
      if (response.status === 402) {
        throw new Error('Payment required. Please add credits to your workspace.');
      }
      
      throw new Error(`Lovable AI API error: ${response.status}`);
    }

    const data = await response.json();
    const content = data.choices[0]?.message?.content || '{}';
    
    console.log('Lovable AI response:', content);

    let insights: PdiInsights;
    try {
      // Clean up potential markdown formatting
      let cleanContent = content.trim();
      if (cleanContent.startsWith('```json')) {
        cleanContent = cleanContent.slice(7);
      }
      if (cleanContent.startsWith('```')) {
        cleanContent = cleanContent.slice(3);
      }
      if (cleanContent.endsWith('```')) {
        cleanContent = cleanContent.slice(0, -3);
      }
      
      const parsed: unknown = JSON.parse(cleanContent.trim());
      if (!isPdiInsights(parsed)) throw new Error('Invalid insight response');
      
      // Validate and fix contradictions
      insights = validateAndFixContradictions(parsed, metricsAnalysis);
      
    } catch (e) {
      console.error('Failed to parse AI response:', e);
      insights = generateFallbackInsights(metricsAnalysis);
    }

    // Save insights to database
    const endDate = new Date();
    const insightsToInsert = [
      ...insights.strengths.map((s: string) => ({
        pdi_id: pdiId,
        insight_type: 'strength',
        content: s,
        data_period_start: startDate.toISOString().split('T')[0],
        data_period_end: endDate.toISOString().split('T')[0],
      })),
      ...insights.improvements.map((i: string) => ({
        pdi_id: pdiId,
        insight_type: 'improvement',
        content: i,
        data_period_start: startDate.toISOString().split('T')[0],
        data_period_end: endDate.toISOString().split('T')[0],
      })),
      ...insights.recommendations.map((r: string) => ({
        pdi_id: pdiId,
        insight_type: 'recommendation',
        content: r,
        data_period_start: startDate.toISOString().split('T')[0],
        data_period_end: endDate.toISOString().split('T')[0],
      })),
      {
        pdi_id: pdiId,
        insight_type: 'pattern',
        content: JSON.stringify(insights.patterns),
        data_period_start: startDate.toISOString().split('T')[0],
        data_period_end: endDate.toISOString().split('T')[0],
      },
    ];

    // Delete old insights for this PDI
    await supabase
      .from('pdi_ai_insights')
      .delete()
      .eq('pdi_id', pdiId);

    // Insert new insights
    const { error: insertError } = await supabase
      .from('pdi_ai_insights')
      .insert(insightsToInsert);

    if (insertError) {
      console.error('Error inserting insights:', insertError);
      throw new Error('Failed to save insights');
    }

    console.log('PDI insights generated and saved successfully');

    return new Response(JSON.stringify({ 
      success: true,
      insights 
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    console.error('Error in generate-pdi-insights function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ 
      error: errorMessage,
      success: false
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

// Validate and fix contradictions between strengths and improvements
function validateAndFixContradictions(
  insights: PdiInsights,
  metricsAnalysis: MetricsAnalysis,
): PdiInsights {
  const keywords = {
    checkin: ['check-in', 'checkin', 'check in', 'registro diário', 'registros diários'],
    checkout: ['check-out', 'checkout', 'check out', 'saída'],
    meetings: ['reunião', 'reuniões', 'meeting', 'meetings', 'encontros'],
    revenue: ['receita', 'faturamento', 'vendas', 'revenue'],
    confidence: ['confiança', 'mentalidade', 'mindset', 'autoconfiança']
  };

  const fixedInsights = { ...insights };

  // Check each metric and ensure correct placement
  for (const [metric, { category }] of Object.entries(metricsAnalysis) as Array<[MetricKey, MetricsAnalysis[MetricKey]]>) {
    const metricKeywords = keywords[metric as keyof typeof keywords] || [];
    
    if (category === 'strength') {
      // Remove from improvements if present
      fixedInsights.improvements = fixedInsights.improvements.filter((item) =>
        !metricKeywords.some(kw => item.toLowerCase().includes(kw))
      );
    } else if (category === 'improvement') {
      // Remove from strengths if present
      fixedInsights.strengths = fixedInsights.strengths.filter((item) =>
        !metricKeywords.some(kw => item.toLowerCase().includes(kw))
      );
    }
  }

  return fixedInsights;
}

// Generate fallback insights based on metrics when AI fails
function generateFallbackInsights(
  metricsAnalysis: MetricsAnalysis,
): PdiInsights {
  const strengths: string[] = [];
  const improvements: string[] = [];
  const recommendations: string[] = [];

  const metricLabels: Record<MetricKey, { strength: string; improvement: string }> = {
    checkinCompliance: {
      strength: 'Alta consistência nos check-ins diários',
      improvement: 'Melhorar frequência de check-ins diários'
    },
    checkoutCompliance: {
      strength: 'Boa taxa de conclusão de check-outs',
      improvement: 'Aumentar taxa de check-outs concluídos'
    },
    meetingsAchievement: {
      strength: 'Excelente cumprimento de metas de reuniões',
      improvement: 'Aumentar número de reuniões realizadas'
    },
    revenueAchievement: {
      strength: 'Bom desempenho em metas de receita',
      improvement: 'Melhorar cumprimento de metas de receita'
    },
    confidence: {
      strength: 'Alta confiança no atingimento de metas',
      improvement: 'Trabalhar mentalidade e autoconfiança'
    }
  };

  for (const [metric, { category }] of Object.entries(metricsAnalysis) as Array<[MetricKey, MetricsAnalysis[MetricKey]]>) {
    const labels = metricLabels[metric];
    if (!labels) continue;

    if (category === 'strength') {
      strengths.push(labels.strength);
    } else if (category === 'improvement') {
      improvements.push(labels.improvement);
    } else {
      recommendations.push(`Manter ${labels.strength.toLowerCase()}`);
    }
  }

  return {
    strengths: strengths.length > 0 ? strengths : ['Dados insuficientes para análise detalhada'],
    improvements: improvements.length > 0 ? improvements : ['Continue registrando check-ins diariamente'],
    recommendations: recommendations.length > 0 ? recommendations : ['Mantenha consistência nos registros'],
    patterns: {
      consistency: 'Análise baseada em dados limitados',
      targetAchievement: 'Análise baseada em dados limitados',
      blockers: []
    }
  };
}
