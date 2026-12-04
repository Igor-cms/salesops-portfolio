import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  fetchPipedriveLabelOptions,
  upsertLabelDictionary,
  type PipedriveSupabaseClient,
} from '../_shared/pipedrive.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface PipedriveStage {
  id: number;
  name: string;
  pipeline_id: number;
  order_nr: number;
  active_flag: boolean;
}

interface PipedrivePipeline {
  id: number;
  name: string;
  active: boolean;
}

interface DealSummary {
  stage_id: number;
  count: number;
}

// Fetch pipelines from Pipedrive
async function fetchPipedrivePipelines(apiKey: string): Promise<PipedrivePipeline[]> {
  const url = `https://api.pipedrive.com/v1/pipelines?api_token=${apiKey}`;
  
  console.log('Quick sync: Fetching pipelines from Pipedrive');
  const response = await fetch(url);
  const data = await response.json();

  if (!data.success) {
    console.error('Pipedrive pipelines API error:', data.error);
    return [];
  }

  const pipelines = data.data || [];
  console.log(`Quick sync: Fetched ${pipelines.length} pipelines`);
  return pipelines;
}

// Fetch only stages - fast operation
async function fetchPipedriveStages(apiKey: string, pipelineId: string | null): Promise<PipedriveStage[]> {
  let url = `https://api.pipedrive.com/v1/stages?api_token=${apiKey}`;
  if (pipelineId) {
    url += `&pipeline_id=${pipelineId}`;
  }

  console.log('Quick sync: Fetching stages from Pipedrive');
  const response = await fetch(url);
  const data = await response.json();

  if (!data.success) {
    console.error('Pipedrive API error:', data.error);
    throw new Error(data.error || 'Failed to fetch stages from Pipedrive');
  }

  const stages = data.data || [];
  console.log(`Quick sync: Fetched ${stages.length} stages`);
  return stages;
}

// Contagem de deals abertos por etapa a partir do espelho local
// (pipedrive_deals). O espelho e mantido fresco por webhook + incremental, e a
// contagem e so informativa para a UI — nao justifica gastar cota da API
// (/deals/summary custava 1 chamada de lista por clique de sync).
async function fetchDealSummaryByStage(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  pipelineId: string | null,
): Promise<DealSummary[]> {
  const stageCounts: Record<string, number> = {};
  const PAGE = 1000;
  let from = 0;
  while (true) {
    let q = supabase
      .from('pipedrive_deals')
      .select('stage_id')
      .eq('client_id', clientId)
      .eq('status', 'open')
      .range(from, from + PAGE - 1);
    if (pipelineId) q = q.eq('pipeline_id', pipelineId);
    const { data, error } = await q;
    if (error) {
      console.error('Quick sync: deal count from mirror failed:', error.message);
      return [];
    }
    for (const deal of data ?? []) {
      if (deal.stage_id != null) {
        stageCounts[deal.stage_id] = (stageCounts[deal.stage_id] || 0) + 1;
      }
    }
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }

  return Object.entries(stageCounts).map(([stageId, count]) => ({
    stage_id: parseInt(stageId),
    count,
  }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Get client ID from request
    const { clientId } = await req.json();
    
    if (!clientId) {
      throw new Error('clientId is required');
    }

    // Fetch client config
    const { data: client, error: clientError } = await supabase
      .from('clients')
      .select('id, name, pipedrive_api_key, pipedrive_pipeline_id')
      .eq('id', clientId)
      .single();

    if (clientError || !client) {
      throw new Error('Client not found');
    }

    if (!client.pipedrive_api_key) {
      throw new Error('No Pipedrive API key configured for this client');
    }

    console.log(`Quick sync starting for client: ${client.name}`);

    // Fetch pipelines, stages, and deal counts in parallel.
    // Stages SEM filtro de pipeline: o espelho agora cobre a conta inteira
    // (replica completa) e a limpeza de orfaos abaixo compara contra o set
    // completo — com filtro, ela apagaria as stages dos demais pipelines que o
    // full sync acabou de gravar. O summary de deals continua escopado: e so
    // contagem para a UI do pipeline configurado.
    const [pipelines, stages, dealSummaries] = await Promise.all([
      fetchPipedrivePipelines(client.pipedrive_api_key),
      fetchPipedriveStages(client.pipedrive_api_key, null),
      fetchDealSummaryByStage(supabase, clientId, client.pipedrive_pipeline_id),
    ]);

    // Upsert pipelines
    if (pipelines.length > 0) {
      const pipelineData = pipelines.map(pipeline => ({
        client_id: clientId,
        pipedrive_id: pipeline.id.toString(),
        name: pipeline.name,
        active_flag: pipeline.active !== false,
      }));

      const { error: pipelineError } = await supabase
        .from('pipedrive_pipelines')
        .upsert(pipelineData, { 
          onConflict: 'client_id,pipedrive_id',
          ignoreDuplicates: false 
        });

      if (pipelineError) {
        console.error('Error upserting pipelines:', pipelineError);
      } else {
        console.log(`Quick sync: Upserted ${pipelines.length} pipelines`);

        // Deactivate pipelines that no longer exist in Pipedrive
        const validPipelineIds = pipelines.map(p => p.id.toString());
        const { error: deactivateError } = await supabase
          .from('pipedrive_pipelines')
          .update({ active_flag: false })
          .eq('client_id', clientId)
          .not('pipedrive_id', 'in', `(${validPipelineIds.join(',')})`);

        if (deactivateError) {
          console.error('Error deactivating orphan pipelines:', deactivateError);
        } else {
          console.log('Quick sync: Deactivated orphan pipelines');
        }
      }
    }

    // Batch upsert stages
    const stageData = stages.map(stage => ({
      client_id: clientId,
      pipedrive_id: stage.id.toString(),
      pipeline_id: stage.pipeline_id?.toString() || null,
      name: stage.name,
      stage_order: stage.order_nr || 0,
      active_flag: stage.active_flag !== false,
    }));

    if (stageData.length > 0) {
      const { error: stageError } = await supabase
        .from('pipedrive_stages')
        .upsert(stageData, { 
          onConflict: 'client_id,pipedrive_id',
          ignoreDuplicates: false 
        });

      if (stageError) {
        console.error('Error upserting stages:', stageError);
      }

      // Clean up stages that no longer exist in Pipedrive
      const validStageIds = stages.map(s => s.id.toString());
      const { error: deleteError } = await supabase
        .from('pipedrive_stages')
        .delete()
        .eq('client_id', clientId)
        .not('pipedrive_id', 'in', `(${validStageIds.join(',')})`);

      if (deleteError) {
        console.error('Error cleaning up orphan stages:', deleteError);
      } else {
        console.log('Quick sync: Cleaned up orphan stages');
      }
    }

    // Sincroniza o dicionario de labels (id -> nome) a partir de /v1/dealFields.
    // Quick-sync passa a ser o dono do dicionario em regime permanente.
    const labelOptions = await fetchPipedriveLabelOptions(client.pipedrive_api_key);
    await upsertLabelDictionary(supabase, clientId, labelOptions);
    console.log(`Quick sync: Upserted ${labelOptions.length} deal labels`);

    const elapsed = Date.now() - startTime;
    console.log(`Quick sync completed in ${elapsed}ms`);

    // Build deal counts map for response
    const dealCounts: Record<string, number> = {};
    for (const summary of dealSummaries) {
      dealCounts[summary.stage_id.toString()] = summary.count;
    }

    // Build pipelines map for response
    const pipelinesMap: Record<string, string> = {};
    for (const pipeline of pipelines) {
      pipelinesMap[pipeline.id.toString()] = pipeline.name;
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        stages: stages.length,
        pipelines: pipelines.length,
        pipelinesMap,
        dealCounts,
        elapsed_ms: elapsed,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Quick sync error:', error);
    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});