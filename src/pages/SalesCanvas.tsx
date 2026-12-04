import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useClient, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { 
  Plus, 
  RefreshCw, 
  Target,
  MessageSquare,
  Layers,
  BookOpen,
  Mail,
  Sparkles,
} from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CanvasPipelineView } from '@/components/canvas/CanvasPipelineView';
import { CanvasCadenceList } from '@/components/canvas/CanvasCadenceList';
import { CanvasObjectionLibrary } from '@/components/canvas/CanvasObjectionLibrary';
import { CanvasProcessesList } from '@/components/canvas/CanvasProcessesList';
import { CanvasEmailTemplates } from '@/components/canvas/CanvasEmailTemplates';
import { CanvasBrandVoice } from '@/components/canvas/CanvasBrandVoice';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUrlTab } from '@/hooks/useUrlState';

interface Pipeline {
  pipedrive_id: string;
  name: string;
}

interface SalesCanvas {
  id: string;
  client_id: string;
  pipeline_id: string;
  pipeline_name: string | null;
  description: string | null;
  is_active: boolean;
}

export default function SalesCanvas() {
  const { selectedClient } = useClient();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [canvases, setCanvases] = useState<SalesCanvas[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useUrlTab('funnel');
  
  // Get pipelineId from URL query param
  const urlPipelineId = searchParams.get('pipelineId');

  const clientId = selectedClient?.id === ALL_CLIENTS_ID ? null : selectedClient?.id;

  const fetchData = async () => {
    if (!clientId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      // Fetch pipelines from pipedrive_pipelines
      const { data: pipelineData, error: pipelineError } = await supabase
        .from('pipedrive_pipelines')
        .select('pipedrive_id, name')
        .eq('client_id', clientId)
        .eq('active_flag', true);

      if (pipelineError) throw pipelineError;
      setPipelines(pipelineData || []);

      // Fetch existing canvases
      const { data: canvasData, error: canvasError } = await supabase
        .from('sales_model_canvas')
        .select('*')
        .eq('client_id', clientId)
        .eq('is_active', true as any);

      if (canvasError) throw canvasError;
      setCanvases(canvasData || []);

      // Priority: URL param > first pipeline
      if (pipelineData && pipelineData.length > 0) {
        if (urlPipelineId && pipelineData.some(p => p.pipedrive_id === urlPipelineId)) {
          setSelectedPipelineId(urlPipelineId);
        } else if (!selectedPipelineId) {
          setSelectedPipelineId(pipelineData[0].pipedrive_id);
        }
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Erro ao carregar dados');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [clientId]);

  const selectedCanvas = useMemo(() => {
    return canvases.find(c => c.pipeline_id === selectedPipelineId);
  }, [canvases, selectedPipelineId]);

  const handleCreateCanvas = async () => {
    if (!clientId || !selectedPipelineId) return;

    const pipeline = pipelines.find(p => p.pipedrive_id === selectedPipelineId);
    if (!pipeline) return;

    try {
      const { data, error } = await supabase
        .from('sales_model_canvas')
        .insert({
          client_id: clientId,
          pipeline_id: selectedPipelineId,
          pipeline_name: pipeline.name,
        })
        .select()
        .single();

      if (error) throw error;
      
      setCanvases(prev => [...prev, data]);
      toast.success('Canvas criado com sucesso!');
    } catch (error) {
      console.error('Error creating canvas:', error);
      toast.error('Erro ao criar canvas');
    }
  };

  const handleSync = async () => {
    if (!clientId) return;
    
    setSyncing(true);
    try {
      const { error } = await supabase.functions.invoke('pipedrive-quick-sync', {
        body: { clientId },
      });

      if (error) throw error;
      
      await fetchData();
      toast.success('Sincronizado com Pipedrive!');
    } catch (error) {
      console.error('Error syncing:', error);
      toast.error('Erro ao sincronizar');
    } finally {
      setSyncing(false);
    }
  };

  if (!clientId) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Selecione um cliente para ver o Sales Model Canvas</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Sales Model Canvas</h1>
            <p className="text-muted-foreground mt-1">
              Visualize e gerencie todo o processo de vendas
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => window.location.reload()}
              title="Recarregar página"
              aria-label="Recarregar página"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSync}
              disabled={syncing}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
              Sync Pipedrive
            </Button>
          </div>
        </div>

        {/* Pipeline Selector */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
              <div className="flex-1 max-w-xs">
                <label className="text-sm font-medium text-muted-foreground mb-2 block">
                  Selecione o Pipeline
                </label>
                <Select
                  value={selectedPipelineId || ''}
                  onValueChange={setSelectedPipelineId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione um pipeline" />
                  </SelectTrigger>
                  <SelectContent>
                    {pipelines.map((pipeline) => (
                      <SelectItem key={pipeline.pipedrive_id} value={pipeline.pipedrive_id}>
                        {pipeline.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedPipelineId && !selectedCanvas && (
                <Button onClick={handleCreateCanvas} className="mt-auto">
                  <Plus className="h-4 w-4 mr-2" />
                  Criar Canvas para este Pipeline
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : selectedCanvas ? (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
            <TabsList className="grid w-full max-w-3xl grid-cols-6">
              <TabsTrigger value="funnel" className="flex items-center gap-2">
                <Layers className="h-4 w-4" />
                Funil
              </TabsTrigger>
              <TabsTrigger value="cadences" className="flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                Cadências
              </TabsTrigger>
              <TabsTrigger value="objections" className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4" />
                Talk Tracks
              </TabsTrigger>
              <TabsTrigger value="emails" className="flex items-center gap-2">
                <Mail className="h-4 w-4 shrink-0" />
                Email Templates
              </TabsTrigger>
              <TabsTrigger value="brandvoice" className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0" />
                Brand Voice
              </TabsTrigger>
              <TabsTrigger value="logins" className="flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                Processos
              </TabsTrigger>
            </TabsList>

            <TabsContent value="funnel">
              <CanvasPipelineView 
                canvasId={selectedCanvas.id} 
                clientId={clientId}
                pipelineId={selectedPipelineId!}
              />
            </TabsContent>

            <TabsContent value="cadences">
              <CanvasCadenceList 
                canvasId={selectedCanvas.id} 
                clientId={clientId}
                pipelineId={selectedPipelineId!}
              />
            </TabsContent>

            <TabsContent value="objections">
              <CanvasObjectionLibrary clientId={clientId!} />
            </TabsContent>

            <TabsContent value="emails">
              <CanvasEmailTemplates clientId={clientId!} pipelineId={selectedPipelineId!} />
            </TabsContent>

            <TabsContent value="brandvoice">
              <CanvasBrandVoice clientId={clientId!} />
            </TabsContent>

            <TabsContent value="logins">
              <CanvasProcessesList canvasId={selectedCanvas.id} />
            </TabsContent>
          </Tabs>
        ) : selectedPipelineId ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Layers className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2 text-foreground">Nenhum Canvas Configurado</h3>
              <p className="text-muted-foreground mb-4">
                Crie um canvas para configurar o processo de vendas deste pipeline
              </p>
              <Button onClick={handleCreateCanvas}>
                <Plus className="h-4 w-4 mr-2" />
                Criar Canvas
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-12 text-center">
              <Target className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2 text-foreground">Selecione um Pipeline</h3>
              <p className="text-muted-foreground">
                Escolha um pipeline do Pipedrive para visualizar ou criar o canvas
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
