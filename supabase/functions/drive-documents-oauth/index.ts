// Autorização do Google para o espelho de documentos no Drive.
//
// Separado de google-calendar-oauth de propósito: aquele conecta o calendário
// DE CADA PESSOA; este conecta UMA conta, a dona da pasta de RH, usada por um
// worker que roda no cron sem ninguém logado. Misturar os dois faria o espelho
// parar de funcionar no dia em que alguém desconectasse o próprio calendário.
//
// O refresh token fica em drive_sync_auth, tabela sem GRANT para authenticated:
// nem o owner lê pelo navegador. Quem usa é a edge function, via service_role.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// drive.file sozinho não basta: ele só enxerga o que o próprio app criou, então
// as subpastas que já existem (criadas à mão) ficariam invisíveis e o worker
// criaria pastas duplicadas ao lado. Com readonly ele acha o que já está lá, e
// com file ele escreve. Somados, ainda é menos poder que o escopo 'drive'
// completo, que também permitiria apagar o Drive inteiro.
const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/drive-documents-oauth/callback`;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // ---------------------------------------------------------------------
  // Volta do Google
  // ---------------------------------------------------------------------
  if (url.pathname.endsWith('/callback')) {
    const code = url.searchParams.get('code');
    const stateRaw = url.searchParams.get('state');
    const erroGoogle = url.searchParams.get('error');

    let redirectUrl = '/financial';
    try {
      if (stateRaw) redirectUrl = JSON.parse(atob(stateRaw)).redirect_url || redirectUrl;
    } catch { /* state ilegível: cai no destino padrão */ }

    if (erroGoogle || !code) {
      return Response.redirect(`${redirectUrl}?drive_error=${erroGoogle || 'sem_codigo'}`, 302);
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID!,
          client_secret: GOOGLE_CLIENT_SECRET!,
          redirect_uri: REDIRECT_URI,
          grant_type: 'authorization_code',
        }),
      });
      const tokens = await tokenRes.json();
      if (!tokenRes.ok) {
        throw new Error(tokens.error_description || tokens.error || 'troca de código falhou');
      }

      // Sem refresh token não há sync: o access token morre em uma hora e o
      // worker do cron não tem como pedir outro. Acontece quando a conta já
      // autorizou antes e o Google resolve não reemitir — o prompt=consent na
      // ida existe justamente para forçar a reemissão.
      if (!tokens.refresh_token) {
        throw new Error(
          'O Google não devolveu refresh token. Remova o acesso do app em ' +
          'myaccount.google.com/permissions e autorize de novo.'
        );
      }

      let email: string | null = null;
      try {
        const infoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        if (infoRes.ok) email = (await infoRes.json()).email ?? null;
      } catch { /* e-mail é só para mostrar na tela; não vale derrubar o fluxo */ }

      const { error } = await supabase.from('drive_sync_auth').upsert({
        id: true,
        google_email: email,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
        scopes: SCOPES,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'id' });
      if (error) throw error;

      return Response.redirect(`${redirectUrl}?drive_conectado=1`, 302);
    } catch (err) {
      console.error('[drive-oauth] callback falhou:', err);
      const msg = err instanceof Error ? err.message : String(err);
      return Response.redirect(`${redirectUrl}?drive_error=${encodeURIComponent(msg)}`, 302);
    }
  }

  // ---------------------------------------------------------------------
  // API chamada pela aplicação
  // ---------------------------------------------------------------------
  try {
    const { action, redirect_url } = await req.json();

    // Conectar e desconectar mexem na credencial da empresa inteira: é ação de
    // owner, e o JWT de quem chamou é quem diz isso.
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: userData } = await supabase.auth.getUser(jwt);
    const userId = userData?.user?.id;
    if (!userId) {
      return new Response(JSON.stringify({ error: 'não autenticado' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: ehOwner } = await supabase.rpc('has_role', {
      _user_id: userId,
      _role: 'owner',
    });
    if (!ehOwner) {
      return new Response(JSON.stringify({ error: 'apenas o owner conecta o Drive' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    switch (action) {
      case 'initiate_auth': {
        const state = btoa(JSON.stringify({ redirect_url: redirect_url || '/financial' }));
        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', GOOGLE_CLIENT_ID!);
        authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', SCOPES);
        authUrl.searchParams.set('access_type', 'offline');
        // Força o Google a reemitir o refresh token mesmo se a conta já tiver
        // autorizado antes — sem ele o worker não sobrevive à primeira hora.
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('state', state);

        return new Response(JSON.stringify({ auth_url: authUrl.toString() }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'get_status': {
        const { data } = await supabase
          .from('drive_sync_auth')
          .select('google_email, expires_at, updated_at')
          .eq('id', true)
          .maybeSingle();

        return new Response(JSON.stringify({
          conectado: !!data,
          google_email: data?.google_email ?? null,
          atualizado_em: data?.updated_at ?? null,
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      case 'disconnect': {
        // Só apaga daqui. Revogar do lado do Google é na conta da pessoa, em
        // myaccount.google.com/permissions — não dá para fazer por ela.
        const { error } = await supabase.from('drive_sync_auth').delete().eq('id', true);
        if (error) throw error;
        return new Response(JSON.stringify({ ok: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      default:
        return new Response(JSON.stringify({ error: `ação desconhecida: ${action}` }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
    }
  } catch (err) {
    console.error('[drive-oauth] erro:', err);
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
