import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Cria (ou vincula) um acesso de PORTAL para um cliente externo (role 'client'),
// associado a UM client_id. Só managers podem chamar. O cliente loga com
// email+senha e fica confinado ao /painel (RLS + hardening já aplicados).

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email, password, full_name, client_id } = await req.json();

    if (!email || !password || !client_id) {
      return new Response(
        JSON.stringify({ error: "Email, senha e client_id são obrigatórios" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Autorização necessária" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const supabaseUser = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    // Identifica e autoriza o chamador: precisa ser manager (owner/developer herdam).
    const { data: { user: currentUser }, error: userError } = await supabaseUser.auth.getUser();
    if (userError || !currentUser) {
      return new Response(
        JSON.stringify({ error: "Usuário não autenticado" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    const { data: isManager } = await supabaseAdmin.rpc("has_role", {
      _user_id: currentUser.id,
      _role: "manager",
    });
    if (!isManager) {
      return new Response(
        JSON.stringify({ error: "Apenas managers podem criar acessos de cliente" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Confirma que o client_id existe.
    const { data: clientRow, error: clientErr } = await supabaseAdmin
      .from("clients")
      .select("id, name")
      .eq("id", client_id)
      .maybeSingle();
    if (clientErr || !clientRow) {
      return new Response(
        JSON.stringify({ error: "Cliente não encontrado" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const displayName = full_name?.trim() || normalizedEmail.split("@")[0];

    // Já existe um usuário com esse email?
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const existingUser = existingUsers?.users?.find((u) => u.email === normalizedEmail);

    let userId: string;
    let existed = false;

    if (existingUser) {
      existed = true;
      userId = existingUser.id;
    } else {
      const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: { full_name: displayName },
      });
      if (createError || !created?.user) {
        return new Response(
          JSON.stringify({ error: createError?.message || "Falha ao criar usuário" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      userId = created.user.id;
    }

    // Perfil aprovado.
    await supabaseAdmin
      .from("profiles")
      .update({ is_approved: true, full_name: displayName })
      .eq("id", userId);

    // Papel 'client' (idempotente) e vínculo com o client_id.
    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: userId, role: "client" }, { onConflict: "user_id,role" });
    if (roleError) {
      return new Response(
        JSON.stringify({ error: `Falha ao atribuir papel: ${roleError.message}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { error: assignError } = await supabaseAdmin
      .from("client_user_assignments")
      .upsert({ user_id: userId, client_id }, { onConflict: "user_id,client_id" });
    if (assignError) {
      return new Response(
        JSON.stringify({ error: `Falha ao vincular cliente: ${assignError.message}` }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        existed,
        user_id: userId,
        message: existed
          ? `Usuário já existia — vinculado a ${clientRow.name}. A senha digitada NÃO foi aplicada; use "Redefinir senha" na lista de acessos.`
          : `Acesso criado para ${normalizedEmail} em ${clientRow.name}.`,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("create-client-portal-user error:", error);
    const message = error instanceof Error ? error.message : "Erro interno";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
