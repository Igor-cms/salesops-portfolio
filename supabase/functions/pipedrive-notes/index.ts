import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  asPipedriveEntityPayload,
  isRecord,
  mapNoteToRow,
  type PipedriveSupabaseClient,
} from "../_shared/pipedrive.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Dual-write: alem de operar na API, mantem o espelho pipedrive_notes em dia
// imediatamente (o webhook/incremental confirmaria depois, mas assim a replica
// nunca fica atras da acao do proprio usuario). Best-effort: falha aqui nao
// quebra a operacao principal.
async function mirrorNoteUpsert(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  note: unknown,
): Promise<void> {
  const payload = asPipedriveEntityPayload(note);
  if (!payload) return;
  const { error } = await supabase
    .from("pipedrive_notes")
    .upsert(mapNoteToRow(payload, clientId), { onConflict: "client_id,pipedrive_id" });
  if (error) console.warn("[pipedrive-notes] mirror upsert failed:", error.message);
}

async function mirrorNoteDelete(
  supabase: PipedriveSupabaseClient,
  clientId: string,
  noteId: number,
): Promise<void> {
  const { error } = await supabase
    .from("pipedrive_notes")
    .delete()
    .eq("client_id", clientId)
    .eq("pipedrive_id", noteId.toString());
  if (error) console.warn("[pipedrive-notes] mirror delete failed:", error.message);
}

interface NotesPayload {
  action: "list" | "create" | "update" | "delete";
  client_id: string;
  deal_pipedrive_id?: string;
  note_id?: number;
  content?: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const payload: NotesPayload = await req.json();
    const { action, client_id, deal_pipedrive_id, note_id, content } = payload;

    console.log(`[pipedrive-notes] Action: ${action}, Deal: ${deal_pipedrive_id}, Client: ${client_id}`);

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

    switch (action) {
      case "list": {
        if (!deal_pipedrive_id) {
          return new Response(
            JSON.stringify({ error: "deal_pipedrive_id is required for list" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Leitura 100% do espelho local (pipedrive_notes). O espelho e mantido
        // pelo webhook (tempo real), pelo incremental (15min) e pelos dual-writes
        // de create/update/delete abaixo — nao ha por que gastar cota da API
        // do Pipedrive a cada abertura de deal.
        const { data: rows, error: listError } = await supabase
          .from("pipedrive_notes")
          .select("pipedrive_id, content, pipedrive_add_time, pipedrive_update_time, user_name, raw, active_flag")
          .eq("client_id", client_id)
          .eq("deal_pipedrive_id", deal_pipedrive_id)
          .eq("active_flag", true)
          .order("pipedrive_update_time", { ascending: false, nullsFirst: false })
          .limit(500);

        if (listError) {
          console.error("[pipedrive-notes] mirror list failed:", listError);
          return new Response(
            JSON.stringify({ error: "Failed to list notes", details: listError.message }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const notes = ((rows || []) as Array<{
          pipedrive_id: string;
          content: string | null;
          pipedrive_add_time: string | null;
          pipedrive_update_time: string | null;
          user_name: string | null;
          raw: unknown;
          active_flag: boolean | null;
        }>).map((row) => ({
          id: parseInt(row.pipedrive_id, 10),
          content: row.content,
          add_time: row.pipedrive_add_time,
          update_time: row.pipedrive_update_time,
          user: row.user_name
            ? {
                name: row.user_name,
                email: isRecord(row.raw) && isRecord(row.raw.user) && typeof row.raw.user.email === "string"
                  ? row.raw.user.email
                  : "",
              }
            : null,
          active_flag: row.active_flag,
        }));

        return new Response(
          JSON.stringify({ success: true, notes }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "create": {
        if (!deal_pipedrive_id || !content) {
          return new Response(
            JSON.stringify({ error: "deal_pipedrive_id and content are required for create" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const response = await fetch(
          `${baseUrl}/notes?api_token=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              content,
              deal_id: parseInt(deal_pipedrive_id),
            }),
          }
        );
        const data = await response.json();

        if (!response.ok || !data.success) {
          console.error("Pipedrive API error:", data);
          return new Response(
            JSON.stringify({ error: "Failed to create note in Pipedrive", details: data }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        await mirrorNoteUpsert(supabase, client_id, data.data);

        return new Response(
          JSON.stringify({ success: true, note: data.data }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "update": {
        if (!note_id || !content) {
          return new Response(
            JSON.stringify({ error: "note_id and content are required for update" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const response = await fetch(
          `${baseUrl}/notes/${note_id}?api_token=${apiKey}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content }),
          }
        );
        const data = await response.json();

        if (!response.ok || !data.success) {
          console.error("Pipedrive API error:", data);
          return new Response(
            JSON.stringify({ error: "Failed to update note in Pipedrive", details: data }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        await mirrorNoteUpsert(supabase, client_id, data.data);

        return new Response(
          JSON.stringify({ success: true, note: data.data }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      case "delete": {
        if (!note_id) {
          return new Response(
            JSON.stringify({ error: "note_id is required for delete" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const response = await fetch(
          `${baseUrl}/notes/${note_id}?api_token=${apiKey}`,
          { method: "DELETE" }
        );
        const data = await response.json();

        if (!response.ok || !data.success) {
          console.error("Pipedrive API error:", data);
          return new Response(
            JSON.stringify({ error: "Failed to delete note in Pipedrive", details: data }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        await mirrorNoteDelete(supabase, client_id, note_id);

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
    console.error("Error in pipedrive-notes function:", error);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
