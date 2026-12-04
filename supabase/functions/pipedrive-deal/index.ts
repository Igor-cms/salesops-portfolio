import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  buildLabelNameMapFromDb,
  buildStageNameMap,
  isPipedriveEntityPayload,
  extractCustomFields,
  fetchPipedriveLabelMap,
  idOf,
  mapNoteToRow,
  mapOrganizationToRow,
  mapPersonToRow,
  mapUserToRow,
  parseLabelIds,
  resolveLabelNames,
  type PipedriveSupabaseClient,
} from "../_shared/pipedrive.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// resolveStageAndLabel: para o caminho manual, resolve nome da etapa (via
// pipedrive_stages no DB) e label_ids/label (via dicionario pipedrive_deal_labels;
// se vazio, cai pro /v1/dealFields) a partir do deal retornado pelo Pipedrive.
async function resolveStageAndLabel(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  apiKey: string,
  stageId: string | number | null | undefined,
  rawLabel: string | number | null | undefined,
): Promise<{ stage: string | null; label_ids: string | null; label: string | null }> {
  const stageMap = await buildStageNameMap(supabase, clientId);
  const stage = stageId != null ? (stageMap.get(stageId.toString()) ?? null) : null;
  let labelMap = await buildLabelNameMapFromDb(supabase, clientId);
  if (labelMap.size === 0) {
    labelMap = await fetchPipedriveLabelMap(apiKey);
  }
  const { label_ids, label } = resolveLabelNames(parseLabelIds(rawLabel), labelMap);
  return { stage, label_ids, label };
}

interface UpdateStatusData {
  status: "open" | "won" | "lost";
  lost_reason?: string;
  won_amount?: number;
}

interface UpdateFieldsData {
  title?: string;
  amount?: number;
  expected_close_date?: string;
  stage_id?: string;
  owner_id?: number;
}

interface CreateDealData {
  title: string;
  org_name?: string;
  person_name?: string;
  pipeline_id?: number;
  stage_id?: number;
  value?: number;
  currency?: string;
  expected_close_date?: string;
  visible_to?: number;
  phone?: string;
  email?: string;
  notes?: string;
  probability?: number;
  origin_meeting_id?: string | null;
  no_origin_reason?: string | null;
}

interface DealPayload {
  action: "update_status" | "update_fields" | "create" | "delete" | "list_users";
  deal_id?: string;
  client_id: string;
  data?: UpdateStatusData | UpdateFieldsData | CreateDealData;
}

async function getClientApiKey(supabase: PipedriveSupabaseClient, clientId: string) {
  const { data, error } = await supabase
    .from("clients")
    .select("pipedrive_api_key, currency")
    .eq("id", clientId)
    .single();

  if (error || !data?.pipedrive_api_key) {
    return null;
  }
  return data;
}

async function handleCreate(supabase: PipedriveSupabaseClient, clientId: string, apiKey: string, clientCurrency: string, dealData: CreateDealData) {
  const baseUrl = "https://api.pipedrive.com/v1";

  // Step 1: Create or find organization if org_name provided
  let orgId: number | undefined;
  if (dealData.org_name) {
    // Search for existing org first
    const searchResponse = await fetch(
      `${baseUrl}/organizations/search?term=${encodeURIComponent(dealData.org_name)}&exact_match=true&api_token=${apiKey}`
    );
    const searchResult = await searchResponse.json();
    
    if (searchResult.success && searchResult.data?.items?.length > 0) {
      orgId = searchResult.data.items[0].item.id;
      console.log(`[pipedrive-deal] Found existing org: ${orgId}`);
    } else {
      // Create new organization
      const orgResponse = await fetch(`${baseUrl}/organizations?api_token=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: dealData.org_name, visible_to: 3 }),
      });
      const orgResult = await orgResponse.json();
      if (orgResult.success && orgResult.data?.id) {
        orgId = orgResult.data.id;
        // Espelho local (best-effort)
        await supabase
          .from("pipedrive_organizations")
          .upsert(mapOrganizationToRow(orgResult.data, clientId), { onConflict: "client_id,pipedrive_id" });
      }
      console.log(`[pipedrive-deal] Created org: ${orgId}`);
    }
  }

  // Step 2: Create or find person if person_name provided
  let personId: number | undefined;
  if (dealData.person_name) {
    const personPayload: Record<string, unknown> = {
      name: dealData.person_name,
    };
    if (orgId) personPayload.org_id = orgId;
    if (dealData.phone) {
      personPayload.phone = [{ value: dealData.phone, primary: true, label: "work" }];
    }
    if (dealData.email) {
      personPayload.email = [{ value: dealData.email, primary: true, label: "work" }];
    }

    const personResponse = await fetch(`${baseUrl}/persons?api_token=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(personPayload),
    });
    const personResult = await personResponse.json();
    if (personResult.success && personResult.data?.id) {
      personId = personResult.data.id;
      // Espelho local (best-effort)
      await supabase
        .from("pipedrive_persons")
        .upsert(mapPersonToRow(personResult.data, clientId), { onConflict: "client_id,pipedrive_id" });
    }
    console.log(`[pipedrive-deal] Person created/found: ${personId}`);
  }

  // Step 3: Create deal in Pipedrive
  const pipedrivePayload: Record<string, unknown> = {
    title: dealData.title,
    visible_to: dealData.visible_to ?? 3,
  };

  if (orgId) pipedrivePayload.org_id = orgId;
  if (personId) pipedrivePayload.person_id = personId;
  if (dealData.pipeline_id) pipedrivePayload.pipeline_id = dealData.pipeline_id;
  if (dealData.stage_id) pipedrivePayload.stage_id = dealData.stage_id;
  if (dealData.value !== undefined && dealData.value !== null) pipedrivePayload.value = dealData.value;
  if (dealData.currency) pipedrivePayload.currency = dealData.currency;
  else pipedrivePayload.currency = clientCurrency || "BRL";
  if (dealData.expected_close_date) pipedrivePayload.expected_close_date = dealData.expected_close_date;
  if (dealData.probability !== undefined) pipedrivePayload.probability = dealData.probability;

  console.log(`[pipedrive-deal] Creating deal in Pipedrive:`, JSON.stringify(pipedrivePayload));

  const dealResponse = await fetch(`${baseUrl}/deals?api_token=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pipedrivePayload),
  });

  const dealResult = await dealResponse.json();

  if (!dealResponse.ok || !dealResult.success) {
    console.error("Pipedrive create deal error:", dealResult);
    return new Response(
      JSON.stringify({ error: "Failed to create deal in Pipedrive", details: dealResult }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const pipedriveDeal = dealResult.data;
  console.log(`[pipedrive-deal] Deal created in Pipedrive: ${pipedriveDeal.id}`);

  // Step 3: Add note if provided
  if (dealData.notes) {
    const noteResponse = await fetch(`${baseUrl}/notes?api_token=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: dealData.notes,
        deal_id: pipedriveDeal.id,
      }),
    });
    const noteResult = await noteResponse.json().catch(() => ({}));
    if (noteResult?.success && noteResult.data?.id) {
      // Espelho local (best-effort)
      await supabase
        .from("pipedrive_notes")
        .upsert(mapNoteToRow(noteResult.data, clientId), { onConflict: "client_id,pipedrive_id" });
    }
  }

  // Step 4: Save to local cache
  const { stage, label_ids, label } = await resolveStageAndLabel(
    supabase,
    clientId,
    apiKey,
    pipedriveDeal.stage_id,
    pipedriveDeal.label,
  );
  const localDeal = {
    pipedrive_id: String(pipedriveDeal.id),
    client_id: clientId,
    title: pipedriveDeal.title || dealData.title,
    amount: pipedriveDeal.value || dealData.value || null,
    status: pipedriveDeal.status || "open",
    stage_id: pipedriveDeal.stage_id ? String(pipedriveDeal.stage_id) : null,
    stage,
    label_ids,
    label,
    pipeline_id: pipedriveDeal.pipeline_id ? String(pipedriveDeal.pipeline_id) : null,
    organization_name: pipedriveDeal.org_name || dealData.org_name || null,
    org_pipedrive_id: idOf(pipedriveDeal.org_id),
    expected_close_date: pipedriveDeal.expected_close_date || null,
    owner_id: idOf(pipedriveDeal.user_id),
    owner_name: pipedriveDeal.owner_name || null,
    owner_email: pipedriveDeal.user_id?.email || null,
    person_pipedrive_id: personId ? String(personId) : idOf(pipedriveDeal.person_id),
    person_name: pipedriveDeal.person_name || dealData.person_name || null,
    person_email: dealData.email || null,
    person_phone: dealData.phone || null,
    currency: pipedriveDeal.currency || clientCurrency || "BRL",
    probability: pipedriveDeal.probability ?? null,
    visible_to: pipedriveDeal.visible_to != null ? String(pipedriveDeal.visible_to) : null,
    // Rastro reunião -> negócio (só um dos dois é preenchido)
    origin_meeting_id: dealData.origin_meeting_id ?? null,
    no_origin_reason: dealData.no_origin_reason ?? null,
    custom_fields: extractCustomFields(pipedriveDeal),
    raw: pipedriveDeal,
    // update_time presente = trigger da outbox reconhece como write do sync.
    pipedrive_add_time: pipedriveDeal.add_time || null,
    pipedrive_update_time: pipedriveDeal.update_time || null,
    pipedrive_stage_change_time: pipedriveDeal.stage_change_time || null,
  };

  // Upsert (nao insert): com webhooks ativos, o evento deal.create pode chegar
  // e inserir a row antes desta resposta.
  const { data: insertedDeal, error: insertError } = await supabase
    .from("pipedrive_deals")
    .upsert(localDeal, { onConflict: "client_id,pipedrive_id" })
    .select("*")
    .single();

  if (insertError) {
    console.error("Error inserting deal to local cache:", insertError);
    // Deal was created in Pipedrive, return success with pipedrive data
    return new Response(
      JSON.stringify({ success: true, deal: { ...localDeal, id: pipedriveDeal.id } }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  return new Response(
    JSON.stringify({ success: true, deal: insertedDeal }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

async function handleUpdateStatus(supabase: PipedriveSupabaseClient, dealId: string, apiKey: string, statusData: UpdateStatusData) {
  const baseUrl = "https://api.pipedrive.com/v1";

  const { data: currentDeal, error: dealError } = await supabase
    .from("pipedrive_deals")
    .select("pipedrive_id, status")
    .eq("id", dealId)
    .single();

  if (dealError || !currentDeal) {
    return new Response(
      JSON.stringify({ error: "Deal not found" }),
      { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  console.log(`[pipedrive-deal] Updating deal ${currentDeal.pipedrive_id} from ${currentDeal.status} to ${statusData.status}`);

  const pipedrivePayload: Record<string, unknown> = { status: statusData.status };
  if (statusData.status === "lost" && statusData.lost_reason) {
    pipedrivePayload.lost_reason = statusData.lost_reason;
  }
  if (statusData.status === "won" && statusData.won_amount) {
    pipedrivePayload.value = statusData.won_amount;
  }

  const pipedriveResponse = await fetch(
    `${baseUrl}/deals/${currentDeal.pipedrive_id}?api_token=${apiKey}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pipedrivePayload),
    }
  );

  const responseData = await pipedriveResponse.json();
  if (!pipedriveResponse.ok || !responseData.success) {
    console.error("Pipedrive API error:", responseData);
    return new Response(
      JSON.stringify({ error: "Failed to update deal in Pipedrive", details: responseData }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const localUpdate: Record<string, unknown> = {
    status: statusData.status,
    updated_at: new Date().toISOString(),
    // update_time da resposta = trigger da outbox reconhece como write do sync
    // (a mudanca ja foi para o Pipedrive nesta mesma chamada).
    pipedrive_update_time: responseData.data?.update_time ?? null,
  };
  if (statusData.status === "won") {
    const wonAt = new Date().toISOString();
    localUpdate.won_date = wonAt.split("T")[0];
    localUpdate.won_time = wonAt;
    if (statusData.won_amount) {
      localUpdate.amount = statusData.won_amount;
    }
  }
  if (statusData.status === "lost") {
    localUpdate.lost_reason = statusData.lost_reason ?? responseData.data?.lost_reason ?? null;
    localUpdate.lost_time = responseData.data?.lost_time
      ? new Date(responseData.data.lost_time.replace(" ", "T") + "Z").toISOString()
      : new Date().toISOString();
  }
  if (responseData.data?.close_time) {
    localUpdate.close_time = new Date(
      responseData.data.close_time.replace(" ", "T") + "Z",
    ).toISOString();
  }

  await supabase.from("pipedrive_deals").update(localUpdate).eq("id", dealId);

  const { data: updatedDeal } = await supabase
    .from("pipedrive_deals")
    .select("*")
    .eq("id", dealId)
    .single();

  return new Response(
    JSON.stringify({ success: true, deal: updatedDeal }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

async function handleUpdateFields(supabase: PipedriveSupabaseClient, dealId: string, apiKey: string, fieldsData: UpdateFieldsData) {
  const baseUrl = "https://api.pipedrive.com/v1";

  const { data: currentDeal, error: dealError } = await supabase
    .from("pipedrive_deals")
    .select("pipedrive_id, client_id")
    .eq("id", dealId)
    .single();

  if (dealError || !currentDeal) {
    return new Response(
      JSON.stringify({ error: "Deal not found" }),
      { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  console.log(`[pipedrive-deal] Updating fields for deal ${currentDeal.pipedrive_id}`, fieldsData);

  const pipedrivePayload: Record<string, unknown> = {};
  const localUpdate: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (fieldsData.title !== undefined) {
    pipedrivePayload.title = fieldsData.title;
    localUpdate.title = fieldsData.title;
  }
  if (fieldsData.amount !== undefined) {
    pipedrivePayload.value = fieldsData.amount;
    localUpdate.amount = fieldsData.amount;
  }
  if (fieldsData.expected_close_date !== undefined) {
    pipedrivePayload.expected_close_date = fieldsData.expected_close_date;
    localUpdate.expected_close_date = fieldsData.expected_close_date;
  }
  if (fieldsData.stage_id !== undefined) {
    pipedrivePayload.stage_id = parseInt(fieldsData.stage_id, 10);
    localUpdate.stage_id = fieldsData.stage_id;
  }
  if (fieldsData.owner_id !== undefined) {
    pipedrivePayload.user_id = fieldsData.owner_id;
    // owner_email will be updated after Pipedrive responds with the actual user info
  }

  const pipedriveResponse = await fetch(
    `${baseUrl}/deals/${currentDeal.pipedrive_id}?api_token=${apiKey}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pipedrivePayload),
    }
  );

  const responseData = await pipedriveResponse.json();
  if (!pipedriveResponse.ok || !responseData.success) {
    console.error("Pipedrive API error:", responseData);
    return new Response(
      JSON.stringify({ error: "Failed to update deal in Pipedrive", details: responseData }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // update_time da resposta = trigger da outbox reconhece como write do sync.
  localUpdate.pipedrive_update_time = responseData.data?.update_time ?? null;

  // If owner was changed, update the owner_email from Pipedrive response
  if (fieldsData.owner_id !== undefined && responseData.data?.user_id) {
    const ownerName = responseData.data.owner_name || responseData.data.user_id?.name || null;
    const ownerEmail = responseData.data.user_id?.email || null;
    localUpdate.owner_id = String(fieldsData.owner_id);
    localUpdate.owner_email = ownerEmail || ownerName || String(fieldsData.owner_id);
  }

  // Resolve nome da etapa (quando stage_id mudou) e label(s) a partir da
  // resposta do Pipedrive, mantendo as colunas desnormalizadas consistentes.
  const stageChanged = fieldsData.stage_id !== undefined;
  const responseLabel = responseData.data?.label;
  if (stageChanged || responseLabel !== undefined) {
    const resolved = await resolveStageAndLabel(
      supabase,
      currentDeal.client_id,
      apiKey,
      stageChanged ? fieldsData.stage_id : (responseData.data?.stage_id ?? null),
      responseLabel,
    );
    if (stageChanged) localUpdate.stage = resolved.stage;
    if (responseLabel !== undefined) {
      localUpdate.label_ids = resolved.label_ids;
      localUpdate.label = resolved.label;
    }
  }

  await supabase.from("pipedrive_deals").update(localUpdate).eq("id", dealId);

  const { data: updatedDeal } = await supabase
    .from("pipedrive_deals")
    .select("*")
    .eq("id", dealId)
    .single();

  return new Response(
    JSON.stringify({ success: true, deal: updatedDeal }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

async function handleDelete(supabase: PipedriveSupabaseClient, dealId: string, apiKey: string) {
  const baseUrl = "https://api.pipedrive.com/v1";

  const { data: currentDeal, error: dealError } = await supabase
    .from("pipedrive_deals")
    .select("pipedrive_id")
    .eq("id", dealId)
    .single();

  if (dealError || !currentDeal) {
    return new Response(
      JSON.stringify({ error: "Deal not found" }),
      { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  console.log(`[pipedrive-deal] Deleting deal ${currentDeal.pipedrive_id}`);

  const pipedriveResponse = await fetch(
    `${baseUrl}/deals/${currentDeal.pipedrive_id}?api_token=${apiKey}`,
    { method: "DELETE" }
  );

  const responseData = await pipedriveResponse.json();
  if (!pipedriveResponse.ok || !responseData.success) {
    console.error("Pipedrive delete error:", responseData);
    return new Response(
      JSON.stringify({ error: "Failed to delete deal in Pipedrive", details: responseData }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  await supabase.from("pipedrive_deals").delete().eq("id", dealId);

  return new Response(
    JSON.stringify({ success: true }),
    { headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const payload: DealPayload = await req.json();
    const { action, deal_id, client_id, data } = payload;

    console.log(`[pipedrive-deal] Action: ${action}, Deal ID: ${deal_id}, Client: ${client_id}`);

    const clientData = await getClientApiKey(supabase, client_id);
    if (!clientData) {
      return new Response(
        JSON.stringify({ error: "Pipedrive API key not configured for this client" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const apiKey = clientData.pipedrive_api_key;

    switch (action) {
      case "create":
        return await handleCreate(supabase, client_id, apiKey, clientData.currency || "BRL", data as CreateDealData);

      case "update_status": {
        if (!deal_id || !(data as UpdateStatusData)?.status) {
          return new Response(
            JSON.stringify({ error: "deal_id and status are required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        return await handleUpdateStatus(supabase, deal_id, apiKey, data as UpdateStatusData);
      }

      case "update_fields": {
        if (!deal_id) {
          return new Response(
            JSON.stringify({ error: "deal_id is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        return await handleUpdateFields(supabase, deal_id, apiKey, data as UpdateFieldsData);
      }

      case "delete": {
        if (!deal_id) {
          return new Response(
            JSON.stringify({ error: "deal_id is required" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        return await handleDelete(supabase, deal_id, apiKey);
      }

      case "list_users": {
        // Espelho local primeiro (pipedrive_users e mantido pelo incremental e
        // pelo full sync). So cai pra API ao vivo se o espelho ainda estiver
        // vazio (conta recem-onboardada antes do primeiro sync).
        const { data: mirrorUsers } = await supabase
          .from("pipedrive_users")
          .select("pipedrive_id, name, email")
          .eq("client_id", client_id)
          .eq("active_flag", true)
          .order("name");

        if (mirrorUsers && mirrorUsers.length > 0) {
          const users = (mirrorUsers as Array<{ pipedrive_id: string; name: string | null; email: string | null }>).map((u) => ({
            id: parseInt(u.pipedrive_id, 10),
            name: u.name,
            email: u.email,
          }));
          return new Response(
            JSON.stringify({ success: true, users }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const baseUrl = "https://api.pipedrive.com/v1";
        const usersResponse = await fetch(`${baseUrl}/users?api_token=${apiKey}`);
        const usersData: unknown = await usersResponse.json();
        if (
          !usersResponse.ok ||
          typeof usersData !== "object" ||
          usersData === null ||
          !("success" in usersData) ||
          !usersData.success
        ) {
          return new Response(
            JSON.stringify({ error: "Failed to fetch Pipedrive users" }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        // Aproveita o fallback para popular o espelho.
        const userPayloads = "data" in usersData && Array.isArray(usersData.data)
          ? usersData.data.filter(isPipedriveEntityPayload)
          : [];
        const rows = userPayloads.map((u) => mapUserToRow(u, client_id));
        if (rows.length > 0) {
          await supabase
            .from("pipedrive_users")
            .upsert(rows, { onConflict: "client_id,pipedrive_id" });
        }
        const users = userPayloads.filter((u) => Boolean(u.active_flag)).map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
        }));
        return new Response(
          JSON.stringify({ success: true, users }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      default:
        return new Response(
          JSON.stringify({ error: `Unknown action: ${action}` }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in pipedrive-deal function:", error);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
