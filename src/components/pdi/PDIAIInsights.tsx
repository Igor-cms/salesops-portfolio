import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  Sparkles,
  ThumbsUp,
  AlertTriangle,
  Lightbulb,
  TrendingUp,
  RefreshCw,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface AIInsight {
  id: string;
  pdi_id: string;
  insight_type: string;
  content: string;
  data_period_start: string | null;
  data_period_end: string | null;
  generated_at: string;
}

interface PDIAIInsightsProps {
  pdiId: string;
  userId: string;
  canGenerate: boolean;
}

export function PDIAIInsights({ pdiId, userId, canGenerate }: PDIAIInsightsProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [insights, setInsights] = useState<AIInsight[]>([]);
  const [patterns, setPatterns] = useState<{
    consistency: string;
    targetAchievement: string;
    blockers: string[];
  } | null>(null);

  useEffect(() => {
    fetchInsights();
  }, [pdiId]);

  const fetchInsights = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('pdi_ai_insights')
        .select('*')
        .eq('pdi_id', pdiId)
        .order('generated_at', { ascending: false });

      if (error) throw error;

      const patternInsight = data?.find(i => i.insight_type === 'pattern');
      if (patternInsight) {
        try {
          setPatterns(JSON.parse(patternInsight.content));
        } catch {
          setPatterns(null);
        }
      }

      setInsights(data?.filter(i => i.insight_type !== 'pattern') || []);
    } catch (error) {
      console.error('Error fetching insights:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateInsights = async () => {
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('generate-pdi-insights', {
        body: { pdiId, userId, periodDays: 90 },
      });

      if (error) throw error;

      if (data.success) {
        toast({
          title: "Análise gerada com sucesso!",
          description: "Os insights foram atualizados.",
        });
        fetchInsights();
      } else {
        throw new Error(data.error || 'Unknown error');
      }
    } catch (error) {
      console.error('Error generating insights:', error);
      toast({
        title: "Erro ao gerar análise",
        description: "Tente novamente mais tarde.",
        variant: "destructive",
      });
    } finally {
      setGenerating(false);
    }
  };

  const getInsightIcon = (type: string) => {
    switch (type) {
      case 'strength':
        return <ThumbsUp className="h-4 w-4 text-green-500" />;
      case 'improvement':
        return <AlertTriangle className="h-4 w-4 text-amber-500" />;
      case 'recommendation':
        return <Lightbulb className="h-4 w-4 text-blue-500" />;
      default:
        return <Sparkles className="h-4 w-4 text-purple-500" />;
    }
  };

  const getInsightLabel = (type: string) => {
    switch (type) {
      case 'strength':
        return 'Ponto Forte';
      case 'improvement':
        return 'Área de Melhoria';
      case 'recommendation':
        return 'Recomendação';
      default:
        return type;
    }
  };

  const getInsightColor = (type: string) => {
    switch (type) {
      case 'strength':
        return 'bg-green-500/10 text-green-600 border-green-500/20';
      case 'improvement':
        return 'bg-amber-500/10 text-amber-600 border-amber-500/20';
      case 'recommendation':
        return 'bg-blue-500/10 text-blue-600 border-blue-500/20';
      default:
        return '';
    }
  };

  const strengths = insights.filter(i => i.insight_type === 'strength');
  const improvements = insights.filter(i => i.insight_type === 'improvement');
  const recommendations = insights.filter(i => i.insight_type === 'recommendation');

  const lastGenerated = insights[0]?.generated_at;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2 text-foreground">
            <Sparkles className="h-5 w-5 text-purple-500" />
            Análise de IA
          </h2>
          {lastGenerated && (
            <p className="text-sm text-muted-foreground">
              Última análise: {new Date(lastGenerated).toLocaleDateString('pt-BR')}
            </p>
          )}
        </div>
        {canGenerate && (
          <Button onClick={handleGenerateInsights} disabled={generating}>
            {generating ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-2" />
            )}
            {insights.length === 0 ? 'Gerar Análise' : 'Atualizar Análise'}
          </Button>
        )}
      </div>

      {insights.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Sparkles className="h-12 w-12 mx-auto mb-4 opacity-30" />
            <p>Nenhuma análise de IA disponível</p>
            {canGenerate && (
              <p className="text-sm mt-2">
                Clique em "Gerar Análise" para criar insights baseados nos dados de check-in/checkout
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Strengths */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ThumbsUp className="h-4 w-4 text-green-500" />
                Pontos Fortes Identificados
              </CardTitle>
              <CardDescription>
                Áreas onde o colaborador se destaca
              </CardDescription>
            </CardHeader>
            <CardContent>
              {strengths.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum ponto forte identificado ainda
                </p>
              ) : (
                <ul className="space-y-2">
                  {strengths.map((insight) => (
                    <li key={insight.id} className="flex items-start gap-2">
                      <Badge variant="outline" className={getInsightColor('strength')}>
                        {getInsightIcon('strength')}
                      </Badge>
                      <span className="text-sm">{insight.content}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Improvements */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Áreas de Melhoria
              </CardTitle>
              <CardDescription>
                Pontos que precisam de desenvolvimento
              </CardDescription>
            </CardHeader>
            <CardContent>
              {improvements.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma área de melhoria identificada
                </p>
              ) : (
                <ul className="space-y-2">
                  {improvements.map((insight) => (
                    <li key={insight.id} className="flex items-start gap-2">
                      <Badge variant="outline" className={getInsightColor('improvement')}>
                        {getInsightIcon('improvement')}
                      </Badge>
                      <span className="text-sm">{insight.content}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Recommendations */}
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lightbulb className="h-4 w-4 text-blue-500" />
                Recomendações
              </CardTitle>
              <CardDescription>
                Sugestões de ações para desenvolvimento
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recommendations.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma recomendação disponível
                </p>
              ) : (
                <ul className="space-y-3">
                  {recommendations.map((insight) => (
                    <li key={insight.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
                      <Badge variant="outline" className={getInsightColor('recommendation')}>
                        {getInsightIcon('recommendation')}
                      </Badge>
                      <span className="text-sm">{insight.content}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Patterns Analysis */}
          {patterns && (
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <TrendingUp className="h-4 w-4 text-purple-500" />
                  Padrões Identificados
                </CardTitle>
                <CardDescription>
                  Análise de comportamento e tendências
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <h4 className="font-medium text-sm mb-1">Consistência</h4>
                  <p className="text-sm text-muted-foreground">{patterns.consistency}</p>
                </div>
                <div>
                  <h4 className="font-medium text-sm mb-1">Atingimento de Metas</h4>
                  <p className="text-sm text-muted-foreground">{patterns.targetAchievement}</p>
                </div>
                {patterns.blockers && patterns.blockers.length > 0 && (
                  <div>
                    <h4 className="font-medium text-sm mb-1">Bloqueadores Identificados</h4>
                    <ul className="space-y-1">
                      {patterns.blockers.map((blocker, idx) => (
                        <li key={idx} className="text-sm text-muted-foreground flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                          {blocker}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}