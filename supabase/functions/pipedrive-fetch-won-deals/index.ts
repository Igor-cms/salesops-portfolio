import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  buildStageNameMap,
  corsHeaders,
  fetchPipedriveLabelMap,
  fetchWithRetry,
  parseLabelIds,
  resolveLabelNames,
  upsertLabelDictionary,
  type PipedriveSupabaseClient,
} from '../_shared/pipedrive.ts'

interface PipedriveDeal {
  id: number
  title: string
  value: number
  currency: string
  status: string
  won_time: string | null
  org_name: string | null
  owner_id: { email: string } | null
  stage_id: number
  pipeline_id: number
  label?: string | number | null
  expected_close_date: string | null
  add_time: string | null
  update_time: string | null
  stage_change_time: string | null
}

interface CachedResult {
  monthlyRevenue: number
  monthlyOrders: number
  weeklyRevenue: number
  weeklyOrders: number
  dailyRevenue: number
  dailyOrders: number
  cached: boolean
  lastUpdated: string
}

const CACHE_TTL_MS = 20 * 60 * 1000

// Fetch deals with pagination limit for performance
async function fetchPipedriveDeals(
  apiKey: string,
  status: string = 'won',
  maxPages: number = 10,
): Promise<{ deals: PipedriveDeal[], pipedriveCalls: number }> {
  const allDeals: PipedriveDeal[] = []
  let start = 0
  const limit = 100
  let hasMore = true
  let pageCount = 0
  let pipedriveCalls = 0

  console.log(`Fetching ${status} deals from Pipedrive (max ${maxPages} pages)...`)

  while (hasMore && pageCount < maxPages) {
    const url = `https://api.pipedrive.com/v1/deals?status=${status}&start=${start}&limit=${limit}&sort=won_time%20DESC&api_token=${apiKey}`

    const { response, callsMade } = await fetchWithRetry(url)
    pipedriveCalls += callsMade
    const data = await response.json()

    if (data.data && Array.isArray(data.data)) {
      allDeals.push(...data.data)
      console.log(`Fetched ${data.data.length} deals, total so far: ${allDeals.length}`)
    }

    hasMore = data.additional_data?.pagination?.more_items_in_collection || false
    start += limit
    pageCount++

    if (hasMore && pageCount < maxPages) {
      await new Promise(resolve => setTimeout(resolve, 200))
    }
  }

  console.log(`Total ${status} deals fetched: ${allDeals.length} (${pageCount} pages)`)
  return { deals: allDeals, pipedriveCalls }
}

function filterDealsByPeriod(deals: PipedriveDeal[], startDate: Date, endDate: Date): PipedriveDeal[] {
  return deals.filter(deal => {
    if (!deal.won_time) return false
    const wonDate = new Date(deal.won_time)
    return wonDate >= startDate && wonDate <= endDate
  })
}

function getMonthDateRange(year: number, month: number): { start: Date, end: Date } {
  const start = new Date(year, month - 1, 1, 0, 0, 0, 0)
  const end = new Date(year, month, 0, 23, 59, 59, 999)
  return { start, end }
}

function getWeekDateRange(date: Date): { start: Date, end: Date } {
  const day = date.getDay()
  const diff = date.getDate() - day + (day === 0 ? -6 : 1)
  const start = new Date(date)
  start.setDate(diff)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  end.setHours(23, 59, 59, 999)
  return { start, end }
}

function getDayDateRange(date: Date): { start: Date, end: Date } {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  const end = new Date(date)
  end.setHours(23, 59, 59, 999)
  return { start, end }
}

// Calculate metrics from deals array
function calculateMetrics(
  deals: { amount: number | null, won_date: string | null }[],
  monthRange: { start: Date, end: Date },
  weekRange: { start: Date, end: Date },
  dayRange: { start: Date, end: Date }
): CachedResult {
  const monthlyDeals = deals.filter(d => {
    if (!d.won_date) return false
    const wonDate = new Date(d.won_date)
    return wonDate >= monthRange.start && wonDate <= monthRange.end
  })

  const weeklyDeals = deals.filter(d => {
    if (!d.won_date) return false
    const wonDate = new Date(d.won_date)
    return wonDate >= weekRange.start && wonDate <= weekRange.end
  })

  const dailyDeals = deals.filter(d => {
    if (!d.won_date) return false
    const wonDate = new Date(d.won_date)
    return wonDate >= dayRange.start && wonDate <= dayRange.end
  })

  return {
    monthlyRevenue: monthlyDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0),
    monthlyOrders: monthlyDeals.length,
    weeklyRevenue: weeklyDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0),
    weeklyOrders: weeklyDeals.length,
    dailyRevenue: dailyDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0),
    dailyOrders: dailyDeals.length,
    cached: true,
    lastUpdated: new Date().toISOString()
  }
}

// refreshFromPipedrive: pull-fetch das won deals para o cache local. Grava
// uma linha em pipedrive_sync_log para que falhas em background nao sejam
// silenciosas.
async function refreshFromPipedrive(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  _monthRange: { start: Date, end: Date }
): Promise<{ records_upserted: number, pipedrive_calls: number }> {
  console.log(`[Background] Starting Pipedrive refresh for client ${clientId}`)
  const startedAt = new Date()

  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('pipedrive_api_key, pipedrive_pipeline_id, pipedrive_won_stage_ids')
    .eq('id', clientId)
    .single()

  if (clientError || !client?.pipedrive_api_key) {
    console.log(`[Background] No API key for client ${clientId}, skipping refresh`)
    return { records_upserted: 0, pipedrive_calls: 0 }
  }

  const { data: logRow } = await supabase
    .from('pipedrive_sync_log')
    .insert({
      client_id: clientId,
      function_name: 'pipedrive-fetch-won-deals',
      mode: 'background',
      started_at: startedAt.toISOString(),
    })
    .select('id')
    .single()
  const logId: string | null = logRow?.id ?? null

  try {
    const { data: recentDeals } = await supabase
      .from('pipedrive_deals')
      .select('updated_at')
      .eq('client_id', clientId)
      .eq('status', 'won')
      .order('updated_at', { ascending: false })
      .limit(1)

    const lastUpdate = recentDeals?.[0]?.updated_at
    const timeSinceLastSync = lastUpdate ? Date.now() - new Date(lastUpdate).getTime() : Infinity

    // Sempre busca 3 paginas (300 deals) para evitar pontos cegos quando o
    // cliente tem multiplos pipelines misturados na ordem won_time DESC.
    const maxPages = 3
    console.log(`[Background] Time since last sync: ${Math.round(timeSinceLastSync / 60000)}min, fetching ${maxPages} page(s)`)

    const { deals: wonDeals, pipedriveCalls } = await fetchPipedriveDeals(
      client.pipedrive_api_key, 'won', maxPages
    )

    let filteredDeals = wonDeals
    if (client.pipedrive_pipeline_id) {
      const pipelineId = parseInt(client.pipedrive_pipeline_id)
      filteredDeals = wonDeals.filter(deal => deal.pipeline_id === pipelineId)
      console.log(`[Background] Filtered to pipeline ${pipelineId}: ${filteredDeals.length} deals`)
    }

    const dealsToSync = filteredDeals.filter(d => d.won_time)
    let recordsUpserted = 0
    let totalCalls = pipedriveCalls

    if (dealsToSync.length > 0) {
      console.log(`[Background] Syncing ${dealsToSync.length} won deals to database...`)

      // Mapas de resolucao: stages do DB (0 chamadas) e labels via dealFields
      // (1 chamada), atualizando tambem o dicionario pipedrive_deal_labels.
      const stageNameMap = await buildStageNameMap(supabase, clientId)
      const labelMap = await fetchPipedriveLabelMap(client.pipedrive_api_key)
      totalCalls += 1
      await upsertLabelDictionary(supabase, clientId, labelMap)

      const dealsToUpsert = dealsToSync.map(deal => {
        const stage = deal.stage_id != null ? (stageNameMap.get(deal.stage_id.toString()) ?? null) : null
        const { label_ids, label } = resolveLabelNames(parseLabelIds(deal.label), labelMap)
        return {
        client_id: clientId,
        pipedrive_id: deal.id.toString(),
        title: deal.title,
        amount: deal.value,
        currency: deal.currency,
        status: deal.status,
        won_date: deal.won_time
          ? deal.won_time.split(' ')[0]
          : deal.stage_change_time
            ? deal.stage_change_time.split(' ')[0]
            : null,
        won_time: deal.won_time
          ? new Date(deal.won_time.replace(' ', 'T') + 'Z').toISOString()
          : null,
        organization_name: deal.org_name,
        owner_email: deal.owner_id?.email || null,
        stage_id: deal.stage_id?.toString() || null,
        stage,
        label_ids,
        label,
        pipeline_id: deal.pipeline_id?.toString() || null,
        expected_close_date: deal.expected_close_date,
        pipedrive_add_time: deal.add_time || null,
        pipedrive_update_time: deal.update_time || null,
        pipedrive_stage_change_time: deal.stage_change_time || null,
        }
      })

      const { error: upsertError } = await supabase
        .from('pipedrive_deals')
        .upsert(dealsToUpsert, {
          onConflict: 'client_id,pipedrive_id',
          ignoreDuplicates: false
        })

      if (upsertError) throw new Error(`Upsert failed: ${upsertError.message}`)
      recordsUpserted = dealsToSync.length
      console.log('[Background] Deals synced successfully')
    } else {
      console.log('[Background] No won deals to sync')
    }

    if (logId) {
      await supabase
        .from('pipedrive_sync_log')
        .update({
          finished_at: new Date().toISOString(),
          status: 'success',
          records_upserted: recordsUpserted,
          pipedrive_calls: totalCalls,
        })
        .eq('id', logId)
    }

    return { records_upserted: recordsUpserted, pipedrive_calls: totalCalls }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    const code = (err as { code?: string }).code
    const status = code === 'RATE_LIMITED' ? 'rate_limited' : 'error'
    console.error(`[Background] ${status} for client ${clientId}: ${message}`)

    if (logId) {
      await supabase
        .from('pipedrive_sync_log')
        .update({
          finished_at: new Date().toISOString(),
          status,
          error_message: message,
        })
        .eq('id', logId)
    }
    throw err
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const { clientId, month, year, syncAll } = body

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // ========== SYNC ALL MODE (cron-triggered) ==========
    if (syncAll === true) {
      console.log('[SyncAll] Starting sequential sync for all active clients')

      const { data: clients, error: clientsError } = await supabase
        .from('clients')
        .select('id, name, pipedrive_api_key, last_pipedrive_sync')
        .eq('is_active', true)
        .not('pipedrive_api_key', 'is', null)

      if (clientsError) {
        console.error('[SyncAll] Error fetching clients:', clientsError)
        return new Response(
          JSON.stringify({ success: false, error: clientsError.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const today = new Date()
      const currentMonth = today.getMonth() + 1
      const currentYear = today.getFullYear()
      const monthRange = getMonthDateRange(currentYear, currentMonth)

      const results: { clientId: string, name: string, status: string, error?: string }[] = []

      for (let i = 0; i < (clients || []).length; i++) {
        const c = clients![i]
        try {
          // Skip if synced less than 5 min ago (cron runs every 30 min, so this still
          // ensures every cron tick performs a real sync without redundant duplicates).
          if (c.last_pipedrive_sync) {
            const ageMs = Date.now() - new Date(c.last_pipedrive_sync).getTime()
            if (ageMs < 5 * 60 * 1000) {
              console.log(`[SyncAll] Skipping ${c.name} - synced ${Math.round(ageMs / 60000)}min ago`)
              results.push({ clientId: c.id, name: c.name, status: 'skipped_recent' })
              continue
            }
          }

          console.log(`[SyncAll] (${i + 1}/${clients!.length}) Syncing ${c.name}...`)
          await refreshFromPipedrive(supabase, c.id, monthRange)

          // Update last_pipedrive_sync
          await supabase
            .from('clients')
            .update({ last_pipedrive_sync: new Date().toISOString() })
            .eq('id', c.id)

          results.push({ clientId: c.id, name: c.name, status: 'synced' })

          // 5-second delay between clients to avoid rate limit
          if (i < clients!.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 5000))
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unknown error'
          console.error(`[SyncAll] Error syncing ${c.name}:`, msg)
          results.push({ clientId: c.id, name: c.name, status: 'error', error: msg })
        }
      }

      console.log('[SyncAll] Completed:', JSON.stringify(results))
      return new Response(
        JSON.stringify({ success: true, mode: 'syncAll', results }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // ========== SINGLE CLIENT MODE ==========
    console.log(`Processing request for client: ${clientId}, month: ${month}, year: ${year}`)

    if (!clientId || !month || !year) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing required parameters: clientId, month, year (or pass syncAll: true)' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const today = new Date()
    const monthRange = getMonthDateRange(year, month)
    const weekRange = getWeekDateRange(today)
    const dayRange = getDayDateRange(today)

    // ========== ALWAYS RETURN DB DATA FIRST (fast path) ==========
    // O espelho agora contem TODOS os pipelines da conta (replica completa);
    // as metricas continuam escopadas ao pipeline configurado do cliente.
    const { data: clientConfig } = await supabase
      .from('clients')
      .select('pipedrive_pipeline_id')
      .eq('id', clientId)
      .maybeSingle()

    let cachedQuery = supabase
      .from('pipedrive_deals')
      .select('amount, won_date')
      .eq('client_id', clientId)
      .eq('status', 'won')
      .gte('won_date', monthRange.start.toISOString().split('T')[0])
      .lte('won_date', monthRange.end.toISOString().split('T')[0])
    if (clientConfig?.pipedrive_pipeline_id) {
      cachedQuery = cachedQuery.eq('pipeline_id', clientConfig.pipedrive_pipeline_id)
    }
    const { data: cachedDeals } = await cachedQuery

    const metrics = calculateMetrics(cachedDeals || [], monthRange, weekRange, dayRange)

    // ========== CHECK CACHE FRESHNESS ==========
    const { data: recentDeals } = await supabase
      .from('pipedrive_deals')
      .select('updated_at')
      .eq('client_id', clientId)
      .eq('status', 'won')
      .order('updated_at', { ascending: false })
      .limit(1)

    const lastUpdate = recentDeals?.[0]?.updated_at
    const isFresh = lastUpdate && (Date.now() - new Date(lastUpdate).getTime()) < CACHE_TTL_MS

    // Retorna metricas do cache local. Sync sob demanda (sem refresh automatico
    // em background) - dados sao atualizados apenas quando alguem invocar
    // explicitamente (syncAll=true ou pipedrive-deals-incremental).
    return new Response(
      JSON.stringify({
        success: true,
        cached: true,
        stale: !isFresh,
        data: metrics
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error) {
    console.error('Error in pipedrive-fetch-won-deals:', error)
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    return new Response(
      JSON.stringify({ success: false, error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
