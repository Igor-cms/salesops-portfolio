import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { 
  ChevronDown, 
  ChevronRight, 
  Target, 
  Clock, 
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Edit2,
  Save,
  X,
  RefreshCw,
  Plus,
  Users,
  ArrowRight,
  CheckCircle2,
  XCircle,
  BarChart3,
} from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Progress } from '@/components/ui/progress';

interface PipedriveStage {
  pipedrive_id: string;
  name: string;
  stage_order: number | null;
}

interface StageConfig {
  id: string;
  canvas_id: string;
  pipedrive_stage_id: string;
  stage_name: string;
  stage_order: number;
  objective: string | null;
  exit_validation: string | null;
  stagnation_days: number | null;
  loss_reasons: string[] | null;
  target_conversion_rate: number | null;
  advancement_goal: number | null;
  observations: string | null;
}

interface StageMetrics {
  stageId: string;
  currentDeals: number;
  totalValue: number;
  avgDaysInStage: number;
  actualConversionRate: number;
  wonFromStage: number;
  lostFromStage: number;
}

interface CanvasPipelineViewProps {
  canvasId: string;
  clientId: string;
  pipelineId: string;
}

export function CanvasPipelineView({ canvasId, clientId, pipelineId }: CanvasPipelineViewProps) {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [pipedriveStages, setPipedriveStages] = useState<PipedriveStage[]>([]);
  const [stageConfigs, setStageConfigs] = useState<StageConfig[]>([]);
  const [stageMetrics, setStageMetrics] = useState<Map<string, StageMetrics>>(new Map());
  const [expandedStages, setExpandedStages] = useState<Set<string>>(new Set());
  const [editingStage, setEditingStage] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<StageConfig>>({});

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch Pipedrive stages
      const { data: stagesData, error: stagesError } = await supabase
        .from('pipedrive_stages')
        .select('pipedrive_id, name, stage_order')
        .eq('client_id', clientId)
        .eq('pipeline_id', pipelineId)
        .order('stage_order', { ascending: true });

      if (stagesError) throw stagesError;
      setPipedriveStages(stagesData || []);

      // Fetch stage configs
      const { data: configsData, error: configsError } = await supabase
        .from('canvas_stage_config')
        .select('*')
        .eq('canvas_id', canvasId)
        .order('stage_order', { ascending: true });

      if (configsError) throw configsError;
      setStageConfigs(configsData || []);

      // Fetch real metrics from deals
      const { data: dealsData, error: dealsError } = await supabase
        .from('pipedrive_deals')
        .select('*')
        .eq('client_id', clientId)
        .eq('pipeline_id', pipelineId);

      if (!dealsError && dealsData) {
        const metricsMap = new Map<string, StageMetrics>();
        
        // Group deals by stage
        const dealsByStage = dealsData.reduce((acc, deal) => {
          const stageId = deal.stage_id || '';
          if (!acc[stageId]) acc[stageId] = [];
          acc[stageId].push(deal);
          return acc;
        }, {} as Record<string, typeof dealsData>);

        // Calculate metrics for each stage
        for (const stage of stagesData || []) {
          const stageDeals = dealsByStage[stage.pipedrive_id] || [];
          const openDeals = stageDeals.filter(d => d.status === 'open');
          const wonDeals = stageDeals.filter(d => d.status === 'won');
          const lostDeals = stageDeals.filter(d => d.status === 'lost');
          
          const totalDealsEver = stageDeals.length;
          const conversionRate = totalDealsEver > 0 
            ? (wonDeals.length / totalDealsEver) * 100 
            : 0;

          // Calculate average days in stage (simplified - based on created_at to updated_at)
          const avgDays = openDeals.length > 0
            ? openDeals.reduce((sum, deal) => {
                const created = new Date(deal.created_at || Date.now());
                const updated = new Date(deal.updated_at || Date.now());
                return sum + Math.ceil((updated.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));
              }, 0) / openDeals.length
            : 0;

          metricsMap.set(stage.pipedrive_id, {
            stageId: stage.pipedrive_id,
            currentDeals: openDeals.length,
            totalValue: openDeals.reduce((sum, d) => sum + (d.amount || 0), 0),
            avgDaysInStage: Math.round(avgDays),
            actualConversionRate: Math.round(conversionRate * 10) / 10,
            wonFromStage: wonDeals.length,
            lostFromStage: lostDeals.length,
          });
        }
        
        setStageMetrics(metricsMap);
      }
    } catch (error) {
      console.error('Error fetching stages:', error);
      toast.error('Erro ao carregar estágios');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [canvasId, clientId, pipelineId]);

  const handleImportStages = async () => {
    setSyncing(true);
    try {
      const newConfigs: Omit<StageConfig, 'id'>[] = pipedriveStages
        .filter(stage => !stageConfigs.find(c => c.pipedrive_stage_id === stage.pipedrive_id))
        .map((stage, index) => ({
          canvas_id: canvasId,
          pipedrive_stage_id: stage.pipedrive_id,
          stage_name: stage.name,
          stage_order: stage.stage_order || index,
          objective: null,
          exit_validation: null,
          stagnation_days: null,
          loss_reasons: null,
          target_conversion_rate: null,
          advancement_goal: null,
          observations: null,
        }));

      if (newConfigs.length === 0) {
        toast.info('Todos os estágios já estão importados');
        return;
      }

      const { data, error } = await supabase
        .from('canvas_stage_config')
        .insert(newConfigs)
        .select();

      if (error) throw error;

      setStageConfigs(prev => [...prev, ...(data || [])]);
      toast.success(`${data?.length || 0} estágios importados!`);
    } catch (error) {
      console.error('Error importing stages:', error);
      toast.error('Erro ao importar estágios');
    } finally {
      setSyncing(false);
    }
  };

  const toggleStage = (stageId: string) => {
    setExpandedStages(prev => {
      const newSet = new Set(prev);
      if (newSet.has(stageId)) {
        newSet.delete(stageId);
      } else {
        newSet.add(stageId);
      }
      return newSet;
    });
  };

  const startEditing = (config: StageConfig) => {
    setEditingStage(config.id);
    setEditForm({
      objective: config.objective || '',
      exit_validation: config.exit_validation || '',
      stagnation_days: config.stagnation_days,
      loss_reasons: config.loss_reasons,
      target_conversion_rate: config.target_conversion_rate,
      advancement_goal: config.advancement_goal,
      observations: config.observations || '',
    });
  };

  const cancelEditing = () => {
    setEditingStage(null);
    setEditForm({});
  };

  const saveEditing = async () => {
    if (!editingStage) return;

    try {
      const { error } = await supabase
        .from('canvas_stage_config')
        .update({
          objective: editForm.objective || null,
          exit_validation: editForm.exit_validation || null,
          stagnation_days: editForm.stagnation_days || null,
          loss_reasons: editForm.loss_reasons?.map(s => s.trim()).filter(Boolean) || null,
          target_conversion_rate: editForm.target_conversion_rate || null,
          advancement_goal: editForm.advancement_goal || null,
          observations: editForm.observations || null,
        })
        .eq('id', editingStage);

      if (error) throw error;

      setStageConfigs(prev => prev.map(c => 
        c.id === editingStage 
          ? { ...c, ...editForm } as StageConfig
          : c
      ));
      
      setEditingStage(null);
      setEditForm({});
      toast.success('Estágio atualizado!');
    } catch (error) {
      console.error('Error saving stage:', error);
      toast.error('Erro ao salvar estágio');
    }
  };

  // Calculate total funnel metrics
  const funnelSummary = useMemo(() => {
    const totalDeals = Array.from(stageMetrics.values()).reduce((sum, m) => sum + m.currentDeals, 0);
    const totalValue = Array.from(stageMetrics.values()).reduce((sum, m) => sum + m.totalValue, 0);
    return { totalDeals, totalValue };
  }, [stageMetrics]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const missingStages = pipedriveStages.filter(
    stage => !stageConfigs.find(c => c.pipedrive_stage_id === stage.pipedrive_id)
  );

  return (
    <div className="space-y-6">
      {/* Header with import button */}
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Configuração do Funil</h3>
          <p className="text-sm text-muted-foreground">
            Define metas e acompanhe métricas reais por estágio
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={fetchData} variant="outline" size="sm">
            <RefreshCw className="h-4 w-4 mr-2" />
            Atualizar
          </Button>
          {missingStages.length > 0 && (
            <Button onClick={handleImportStages} disabled={syncing} size="sm">
              <Plus className={`h-4 w-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
              Importar {missingStages.length} Estágio(s)
            </Button>
          )}
        </div>
      </div>

      {/* Funnel Summary */}
      {stageConfigs.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-xs font-medium text-muted-foreground">Total no Funil</span>
              </div>
              <p className="text-2xl font-bold">{funnelSummary.totalDeals}</p>
              <p className="text-xs text-muted-foreground">deals ativos</p>
            </CardContent>
          </Card>
          <Card className="bg-gradient-to-br from-accent/10 to-accent/5 border-accent/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <BarChart3 className="h-4 w-4 text-accent" />
                <span className="text-xs font-medium text-muted-foreground">Valor Total</span>
              </div>
              <p className="text-2xl font-bold">{formatCurrency(funnelSummary.totalValue)}</p>
              <p className="text-xs text-muted-foreground">em pipeline</p>
            </CardContent>
          </Card>
          <Card className="bg-gradient-to-br from-success/10 to-success/5 border-success/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <Target className="h-4 w-4 text-success" />
                <span className="text-xs font-medium text-muted-foreground">Estágios</span>
              </div>
              <p className="text-2xl font-bold">{stageConfigs.length}</p>
              <p className="text-xs text-muted-foreground">configurados</p>
            </CardContent>
          </Card>
          <Card className="bg-gradient-to-br from-warning/10 to-warning/5 border-warning/20">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <Clock className="h-4 w-4 text-warning" />
                <span className="text-xs font-medium text-muted-foreground">Média Geral</span>
              </div>
              <p className="text-2xl font-bold">
                {Math.round(
                  Array.from(stageMetrics.values()).reduce((sum, m) => sum + m.avgDaysInStage, 0) / 
                  Math.max(stageMetrics.size, 1)
                )}d
              </p>
              <p className="text-xs text-muted-foreground">por estágio</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Visual Pipeline Flow */}
      <Card className="overflow-hidden">
        <CardHeader className="py-3 bg-muted/30">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <ArrowRight className="h-4 w-4" />
            Fluxo do Funil
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-stretch">
            {stageConfigs.map((config, index) => {
              const metrics = stageMetrics.get(config.pipedrive_stage_id);
              const isConfigured = config.objective || config.target_conversion_rate;
              
              return (
                <div key={config.id} className="flex items-center gap-2">
                  <div 
                    className={`
                      relative p-3 rounded-lg border-2 cursor-pointer transition-all min-w-[120px]
                      ${isConfigured 
                        ? 'border-primary/50 bg-primary/5 hover:bg-primary/10' 
                        : 'border-dashed border-muted-foreground/30 hover:border-muted-foreground/50'
                      }
                    `}
                    onClick={() => toggleStage(config.id)}
                  >
                    <div className="text-center">
                      <p className="font-medium text-sm mb-1">{config.stage_name}</p>
                      <div className="flex items-center justify-center gap-1">
                        <Users className="h-3 w-3 text-muted-foreground" />
                        <span className="text-lg font-bold">{metrics?.currentDeals || 0}</span>
                      </div>
                      {config.target_conversion_rate && (
                        <Badge variant="outline" className="mt-1 text-xs">
                          Meta: {config.target_conversion_rate}%
                        </Badge>
                      )}
                    </div>
                  </div>
                  {index < stageConfigs.length - 1 && (
                    <ArrowRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Stage Details Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {stageConfigs.map((config) => {
          const isExpanded = expandedStages.has(config.id);
          const isEditing = editingStage === config.id;
          const metrics = stageMetrics.get(config.pipedrive_stage_id);
          
          const conversionDiff = config.target_conversion_rate && metrics
            ? metrics.actualConversionRate - config.target_conversion_rate
            : null;
          
          const timeDiff = config.stagnation_days && metrics
            ? metrics.avgDaysInStage - config.stagnation_days
            : null;

          return (
            <Card key={config.id} className={`overflow-hidden transition-all ${isExpanded ? 'ring-2 ring-primary/20' : ''}`}>
              <Collapsible open={isExpanded}>
                <CollapsibleTrigger asChild>
                  <CardHeader 
                    className="cursor-pointer hover:bg-muted/50 transition-colors py-4"
                    onClick={() => toggleStage(config.id)}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        {isExpanded ? (
                          <ChevronDown className="h-5 w-5 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-5 w-5 text-muted-foreground" />
                        )}
                        <div>
                          <CardTitle className="text-base">{config.stage_name}</CardTitle>
                          {config.objective && (
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                              {config.objective}
                            </p>
                          )}
                        </div>
                      </div>
                      <Badge variant={metrics?.currentDeals ? "default" : "secondary"}>
                        {metrics?.currentDeals || 0} deals
                      </Badge>
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>

                {/* Quick Metrics Row - Always visible */}
                <div className="px-4 pb-3 grid grid-cols-3 gap-2">
                  {/* Conversion Rate Box */}
                  <div className="p-2 rounded-lg bg-muted/50 text-center">
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <TrendingUp className="h-3 w-3 text-muted-foreground" />
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Conversão</span>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <div>
                        <p className="text-xs text-muted-foreground">Meta</p>
                        <p className="font-semibold text-sm">
                          {config.target_conversion_rate ? `${config.target_conversion_rate}%` : '-'}
                        </p>
                      </div>
                      <div className="h-6 w-px bg-border" />
                      <div>
                        <p className="text-xs text-muted-foreground">Real</p>
                        <p className={`font-semibold text-sm ${
                          conversionDiff !== null 
                            ? conversionDiff >= 0 ? 'text-success' : 'text-destructive'
                            : ''
                        }`}>
                          {metrics?.actualConversionRate ? `${metrics.actualConversionRate}%` : '-'}
                        </p>
                      </div>
                    </div>
                    {conversionDiff !== null && (
                      <div className={`text-[10px] mt-1 ${conversionDiff >= 0 ? 'text-success' : 'text-destructive'}`}>
                        {conversionDiff >= 0 ? '+' : ''}{conversionDiff.toFixed(1)}%
                      </div>
                    )}
                  </div>

                  {/* Time Box */}
                  <div className="p-2 rounded-lg bg-muted/50 text-center">
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <Clock className="h-3 w-3 text-muted-foreground" />
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Tempo</span>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <div>
                        <p className="text-xs text-muted-foreground">Limite</p>
                        <p className="font-semibold text-sm">
                          {config.stagnation_days ? `${config.stagnation_days}d` : '-'}
                        </p>
                      </div>
                      <div className="h-6 w-px bg-border" />
                      <div>
                        <p className="text-xs text-muted-foreground">Média</p>
                        <p className={`font-semibold text-sm ${
                          timeDiff !== null 
                            ? timeDiff <= 0 ? 'text-success' : 'text-warning'
                            : ''
                        }`}>
                          {metrics?.avgDaysInStage ? `${metrics.avgDaysInStage}d` : '-'}
                        </p>
                      </div>
                    </div>
                    {timeDiff !== null && (
                      <div className={`text-[10px] mt-1 ${timeDiff <= 0 ? 'text-success' : 'text-warning'}`}>
                        {timeDiff <= 0 ? '' : '+'}{timeDiff}d
                      </div>
                    )}
                  </div>

                  {/* Volume Box */}
                  <div className="p-2 rounded-lg bg-muted/50 text-center">
                    <div className="flex items-center justify-center gap-1 mb-1">
                      <Target className="h-3 w-3 text-muted-foreground" />
                      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Volume</span>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <div>
                        <p className="text-xs text-muted-foreground">Meta</p>
                        <p className="font-semibold text-sm">
                          {config.advancement_goal || '-'}
                        </p>
                      </div>
                      <div className="h-6 w-px bg-border" />
                      <div>
                        <p className="text-xs text-muted-foreground">Atual</p>
                        <p className="font-semibold text-sm">
                          {metrics?.currentDeals || 0}
                        </p>
                      </div>
                    </div>
                    {config.advancement_goal && metrics && (
                      <Progress 
                        value={Math.min((metrics.currentDeals / config.advancement_goal) * 100, 100)} 
                        className="h-1 mt-2"
                      />
                    )}
                  </div>
                </div>

                {/* Won/Lost indicator */}
                {metrics && (metrics.wonFromStage > 0 || metrics.lostFromStage > 0) && (
                  <div className="px-4 pb-3">
                    <div className="flex items-center gap-4 text-xs">
                      <div className="flex items-center gap-1 text-success">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>{metrics.wonFromStage} ganhos</span>
                      </div>
                      <div className="flex items-center gap-1 text-destructive">
                        <XCircle className="h-3 w-3" />
                        <span>{metrics.lostFromStage} perdidos</span>
                      </div>
                      {metrics.totalValue > 0 && (
                        <div className="flex items-center gap-1 text-muted-foreground ml-auto">
                          <span>{formatCurrency(metrics.totalValue)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <CollapsibleContent>
                  <CardContent className="border-t border-border pt-4">
                    {isEditing ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="text-sm font-medium mb-1 block">Objetivo do Estágio</label>
                            <Textarea 
                              value={editForm.objective || ''}
                              onChange={(e) => setEditForm(prev => ({ ...prev, objective: e.target.value }))}
                              placeholder="Qual o objetivo principal deste estágio?"
                              rows={2}
                            />
                          </div>
                          <div>
                            <label className="text-sm font-medium mb-1 block">Critério de Saída</label>
                            <Textarea 
                              value={editForm.exit_validation || ''}
                              onChange={(e) => setEditForm(prev => ({ ...prev, exit_validation: e.target.value }))}
                              placeholder="O que valida que o deal pode avançar?"
                              rows={2}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-4">
                          <div>
                            <label className="text-sm font-medium mb-1 block">
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                Tempo Máximo (dias)
                              </span>
                            </label>
                            <Input 
                              type="number"
                              value={editForm.stagnation_days || ''}
                              onChange={(e) => setEditForm(prev => ({ ...prev, stagnation_days: parseInt(e.target.value) || null }))}
                              placeholder="7"
                            />
                          </div>
                          <div>
                            <label className="text-sm font-medium mb-1 block">
                              <span className="flex items-center gap-1">
                                <TrendingUp className="h-3 w-3" />
                                Meta Conversão (%)
                              </span>
                            </label>
                            <Input 
                              type="number"
                              value={editForm.target_conversion_rate || ''}
                              onChange={(e) => setEditForm(prev => ({ ...prev, target_conversion_rate: parseFloat(e.target.value) || null }))}
                              placeholder="25"
                            />
                          </div>
                          <div>
                            <label className="text-sm font-medium mb-1 block">
                              <span className="flex items-center gap-1">
                                <Target className="h-3 w-3" />
                                Meta Volume
                              </span>
                            </label>
                            <Input 
                              type="number"
                              value={editForm.advancement_goal || ''}
                              onChange={(e) => setEditForm(prev => ({ ...prev, advancement_goal: parseInt(e.target.value) || null }))}
                              placeholder="50"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-sm font-medium mb-1 block">
                            <span className="flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              Motivos de Perda (separar por vírgula)
                            </span>
                          </label>
                          <Input 
                            value={editForm.loss_reasons?.join(', ') || ''}
                            onChange={(e) => {
                              const rawValue = e.target.value;
                              // Only split by comma, preserve spaces within items
                              const items = rawValue.split(',').map(s => s.trimStart());
                              // Filter only completely empty strings (not whitespace-only during typing)
                              setEditForm(prev => ({ 
                                ...prev, 
                                loss_reasons: items.length === 1 && items[0] === '' ? [] : items
                              }));
                            }}
                            placeholder="Sem resposta, Fora do ICP, Preço..."
                          />
                        </div>

                        <div>
                          <label className="text-sm font-medium mb-1 block">Observações</label>
                          <Textarea 
                            value={editForm.observations || ''}
                            onChange={(e) => setEditForm(prev => ({ ...prev, observations: e.target.value }))}
                            placeholder="Anotações e dicas para este estágio"
                            rows={2}
                          />
                        </div>

                        <div className="flex gap-2">
                          <Button onClick={saveEditing} size="sm">
                            <Save className="h-4 w-4 mr-2" />
                            Salvar
                          </Button>
                          <Button onClick={cancelEditing} variant="outline" size="sm">
                            <X className="h-4 w-4 mr-2" />
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {(config.objective || config.exit_validation) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {config.objective && (
                              <div className="p-3 rounded-lg bg-primary/5 border border-primary/10">
                                <h4 className="text-xs font-medium text-primary mb-1 flex items-center gap-1">
                                  <Target className="h-3 w-3" /> Objetivo
                                </h4>
                                <p className="text-sm">{config.objective}</p>
                              </div>
                            )}
                            {config.exit_validation && (
                              <div className="p-3 rounded-lg bg-accent/5 border border-accent/10">
                                <h4 className="text-xs font-medium text-accent mb-1 flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3" /> Critério de Saída
                                </h4>
                                <p className="text-sm">{config.exit_validation}</p>
                              </div>
                            )}
                          </div>
                        )}

                        {config.loss_reasons && config.loss_reasons.length > 0 && (
                          <div>
                            <h4 className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" /> Motivos de Perda Comuns
                            </h4>
                            <div className="flex flex-wrap gap-2">
                              {config.loss_reasons.map((reason, i) => (
                                <Badge key={i} variant="outline" className="text-destructive border-destructive/30">
                                  {reason}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}

                        {config.observations && (
                          <div className="p-3 rounded-lg bg-muted/50">
                            <h4 className="text-xs font-medium text-muted-foreground mb-1">Observações</h4>
                            <p className="text-sm">{config.observations}</p>
                          </div>
                        )}

                        {!config.objective && !config.exit_validation && !config.loss_reasons?.length && (
                          <p className="text-sm text-muted-foreground italic text-center py-4">
                            Configure este estágio para definir objetivos e metas
                          </p>
                        )}

                        <Button 
                          onClick={() => startEditing(config)} 
                          variant="outline" 
                          size="sm"
                          className="w-full"
                        >
                          <Edit2 className="h-4 w-4 mr-2" />
                          Configurar Estágio
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>
          );
        })}
      </div>

      {stageConfigs.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <Target className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">Nenhum Estágio Configurado</h3>
            <p className="text-muted-foreground mb-4">
              Importe os estágios do Pipedrive para começar a configurar o canvas
            </p>
            {missingStages.length > 0 && (
              <Button onClick={handleImportStages} disabled={syncing}>
                <Plus className="h-4 w-4 mr-2" />
                Importar Estágios do Pipedrive
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
