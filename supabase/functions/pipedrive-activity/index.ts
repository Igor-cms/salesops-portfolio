import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  asPipedriveEntityPayload,
  isRecord,
  mapActivityToRow,
  type PipedriveSupabaseClient,
} from "../_shared/pipedrive.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Espelha a activity completa devolvida pela API (inclui pipedrive_update_time,
// o que faz o trigger da outbox reconhecer o write como vindo do sync e nao
// re-enfileirar um push). Best-effort: falha aqui nao quebra a operacao.
async function mirrorActivityUpsert(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  activity: unknown,
): Promise<void> {
  const payload = asPipedriveEntityPayload(activity);
  if (!payload) return;
  const { error } = await supabase
    .from("pipedrive_activities")
    .upsert(mapActivityToRow(payload, clientId), { onConflict: "client_id,pipedrive_id" });
  if (error) console.warn("[pipedrive-activity] mirror upsert failed:", error.message);
}

interface ActivityWritePayload {
  subject?: string;
  type?: string;
  deal_id?: number;
  done?: number;
  due_date?: string;
  due_time?: string;
  note?: string;
}

interface ActivityPayload {
  action: "mark_done" | "create" | "update" | "delete";
  activity_id?: string;
  deal_pipedrive_id?: string;
  client_id: string;
  data?: {
    subject?: string;
    type?: string;
    due_date?: string;
    due_time?: string;
    done?: boolean;
    note?: string;
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const payload: ActivityPayload = await req.json();
    const { action, activity_id, deal_pipedrive_id, client_id, data } = payload;

    console.log(`[pipedrive-activity] Action: ${action}, Activity ID: ${activity_id}, Client: ${client_id}`);

    // Get client's Pipedrive API key
    const { data: clientData, error: clientError } = await supabase
      .from("clients")
      .select("pipedrive_api_key")
      .eq("id", client_id)
      .single();

    if (clientError || !clientData?.pipedrive_api_key) {
      console.error("Client API key not found:", clientError);
      return new Response(
        JSON.stringify({ error: "Pipedrive API key not configured for this client" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const apiKey = clientData.pipedrive_api_key;
    const baseUrl = "https://api.pipedrive.com/v1";

    let pipedriveResponse: Response;
    let responseData: Record<string, unknown>;

    switch (action) {
      case "mark_done": {
        if (!activity_id) {
          return new Response(
            JSON.stringify({ error: "activity_id is required for mark_done" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Get the current activity to check if we're toggling
        const { data: currentActivity } = await supabase
          .from("pipedrive_activities")
          .select("done, pipedrive_id")
          .eq("id", activity_id)
          .single();

        if (!currentActivity) {
          return new Response(
            JSON.stringify({ error: "Activity not found" }),
            { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const newDoneStatus = data?.done !== undefined ? data.done : !currentActivity.done;

        // Update in Pipedrive
        pipedriveResponse = await fetch(
          `${baseUrl}/activities/${currentActivity.pipedrive_id}?api_token=${apiKey}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ done: newDoneStatus ? 1 : 0 }),
          }
        );

        const parsedResponse: unknown = await pipedriveResponse.json();
        responseData = isRecord(parsedResponse) ? parsedResponse : {};

        if (!pipedriveResponse.ok || !responseData.success) {
          console.error("Pipedrive API error:", responseData);
          return new Response(
            JSON.stringify({ error: "Failed to update activity in Pipedrive", details: responseData }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Espelho local com o payload completo devolvido pela API
        await mirrorActivityUpsert(supabase, client_id, responseData.data);

        return new Response(
          JSON.stringify({ success: true, done: newDoneStatus }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "create": {
        if (!deal_pipedrive_id || !data?.subject || !data?.type) {
          return new Response(
            JSON.stringify({ error: "deal_pipedrive_id, subject and type are required for create" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const activityPayload: ActivityWritePayload = {
          subject: data.subject,
          type: data.type,
          deal_id: parseInt(deal_pipedrive_id),
          done: data.done ? 1 : 0,
        };

        if (data.due_date) {
          activityPayload.due_date = data.due_date;
        }
        if (data.due_time) {
          activityPayload.due_time = data.due_time;
        }
        if (data.note) {
          activityPayload.note = data.note;
        }

        pipedriveResponse = await fetch(
          `${baseUrl}/activities?api_token=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(activityPayload),
          }
        );

        const parsedResponse: unknown = await pipedriveResponse.json();
        responseData = isRecord(parsedResponse) ? parsedResponse : {};

        if (!pipedriveResponse.ok || !responseData.success) {
          console.error("Pipedrive API error:", responseData);
          return new Response(
            JSON.stringify({ error: "Failed to create activity in Pipedrive", details: responseData }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const newActivity = asPipedriveEntityPayload(responseData.data);
        if (!newActivity) {
          return new Response(
            JSON.stringify({ error: "Pipedrive returned an invalid activity" }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Espelho local com o payload completo devolvido pela API
        await mirrorActivityUpsert(supabase, client_id, newActivity);
        const { data: insertedActivity } = await supabase
          .from("pipedrive_activities")
          .select()
          .eq("client_id", client_id)
          .eq("pipedrive_id", String(newActivity.id))
          .maybeSingle();

        return new Response(
          JSON.stringify({ success: true, activity: insertedActivity || newActivity }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "update": {
        if (!activity_id) {
          return new Response(
            JSON.stringify({ error: "activity_id is required for update" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Get the pipedrive_id from local record
        const { data: currentActivity } = await supabase
          .from("pipedrive_activities")
          .select("pipedrive_id")
          .eq("id", activity_id)
          .single();

        if (!currentActivity) {
          return new Response(
            JSON.stringify({ error: "Activity not found" }),
            { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const updatePayload: ActivityWritePayload = {};
        if (data?.subject !== undefined) updatePayload.subject = data.subject;
        if (data?.type !== undefined) updatePayload.type = data.type;
        if (data?.due_date !== undefined) updatePayload.due_date = data.due_date;
        if (data?.due_time !== undefined) updatePayload.due_time = data.due_time;
        if (data?.done !== undefined) updatePayload.done = data.done ? 1 : 0;
        if (data?.note !== undefined) updatePayload.note = data.note;

        pipedriveResponse = await fetch(
          `${baseUrl}/activities/${currentActivity.pipedrive_id}?api_token=${apiKey}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(updatePayload),
          }
        );

        const parsedResponse: unknown = await pipedriveResponse.json();
        responseData = isRecord(parsedResponse) ? parsedResponse : {};

        if (!pipedriveResponse.ok || !responseData.success) {
          console.error("Pipedrive API error:", responseData);
          return new Response(
            JSON.stringify({ error: "Failed to update activity in Pipedrive", details: responseData }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Espelho local com o payload completo devolvido pela API
        await mirrorActivityUpsert(supabase, client_id, responseData.data);

        return new Response(
          JSON.stringify({ success: true, activity: responseData.data }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "delete": {
        if (!activity_id) {
          return new Response(
            JSON.stringify({ error: "activity_id is required for delete" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Get the pipedrive_id from local record
        const { data: currentActivity } = await supabase
          .from("pipedrive_activities")
          .select("pipedrive_id")
          .eq("id", activity_id)
          .single();

        if (!currentActivity) {
          return new Response(
            JSON.stringify({ error: "Activity not found" }),
            { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        pipedriveResponse = await fetch(
          `${baseUrl}/activities/${currentActivity.pipedrive_id}?api_token=${apiKey}`,
          {
            method: "DELETE",
          }
        );

        responseData = await pipedriveResponse.json();

        if (!pipedriveResponse.ok || !responseData.success) {
          const isAlreadyDeleted =
            pipedriveResponse.status === 404 ||
            pipedriveResponse.status === 410 ||
            responseData?.code === "ERR_ACTIVITY_DELETED";

          if (!isAlreadyDeleted) {
            console.error("Pipedrive API error:", responseData);
            return new Response(
              JSON.stringify({ error: "Failed to delete activity in Pipedrive", details: responseData }),
              { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }
          console.log("Activity already deleted in Pipedrive, proceeding with local cleanup");
        }

        // Delete from local cache
        await supabase
          .from("pipedrive_activities")
          .delete()
          .eq("id", activity_id);

        return new Response(
          JSON.stringify({ success: true }),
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
    console.error("Error in pipedrive-activity function:", error);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
