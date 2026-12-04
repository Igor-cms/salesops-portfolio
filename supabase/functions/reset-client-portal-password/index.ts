import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Redefine a senha de um acesso de PORTAL (role 'client') pelo admin, na aba
// Acesso do Client Settings. Só managers chamam (owner/developer herdam), e o
// alvo precisa ser um usuário 'client' vinculado ao client_id — contas
// internas (owner/manager/sales_rep/developer) são recusadas: para essas,
// existe o fluxo de link de senha da tela Team.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { user_id, client_id, password } = await req.json();

    if (!user_id || !client_id || !password) {
      return json({ error: "user_id, client_id e senha são obrigatórios" }, 400);
    }
    if (String(password).length < 6) {
      return json({ error: "A senha precisa ter ao menos 6 caracteres" }, 400);
    }

    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      return json({ error: "Autorização necessária" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAdmin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const supabaseUser = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    // Identifica e autoriza o chamador: precisa ser manager (owner/developer herdam).
    const { data: { user: currentUser }, error: userError } = await supabaseUser.auth.getUser();
    if (userError || !currentUser) {
      return json({ error: "Usuário não autenticado" }, 401);
    }
    const { data: isManager } = await supabaseAdmin.rpc("has_role", {
      _user_id: currentUser.id,
      _role: "manager",
    });
    if (!isManager) {
      return json({ error: "Apenas managers podem redefinir senha de cliente" }, 403);
    }

    // O alvo precisa ser um acesso de portal DESTE cliente: role 'client' +
    // vínculo em client_user_assignments com o client_id informado.
    const { data: targetRoles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", user_id);
    const roles = (targetRoles ?? []).map((r) => r.role);
    if (!roles.includes("client")) {
      return json({ error: "O usuário não tem acesso de cliente" }, 400);
    }
    const internal = roles.filter((r) => r !== "client");
    if (internal.length > 0) {
      return json(
        { error: "Esta conta também é interna do time — redefina a senha pela tela Team (link de senha)." },
        400,
      );
    }
    const { data: assignment } = await supabaseAdmin
      .from("client_user_assignments")
      .select("id")
      .eq("user_id", user_id)
      .eq("client_id", client_id)
      .maybeSingle();
    if (!assignment) {
      return json({ error: "O usuário não está vinculado a este cliente" }, 400);
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(user_id, {
      password,
      email_confirm: true,
    });
    if (updateError) {
      return json({ error: `Falha ao redefinir a senha: ${updateError.message}` }, 400);
    }

    return json({ success: true, message: "Senha redefinida — o cliente já pode entrar com a nova senha." });
  } catch (error) {
    console.error("reset-client-portal-password error:", error);
    const message = error instanceof Error ? error.message : "Erro interno";
    return json({ error: message }, 500);
  }
});
