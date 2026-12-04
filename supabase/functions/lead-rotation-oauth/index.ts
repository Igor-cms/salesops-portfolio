// Autorização do Google para a leitura da planilha de rotação de leads.
//
// Separada de drive-documents-oauth de propósito: aquela conecta a conta do
// espelho de documentos (demo@example.com), num projeto do Google Cloud
// onde a Sheets API está desabilitada e ao qual o time não tem acesso. Esta usa
// um cliente OAuth próprio, autorizado por quem de fato tem a planilha.
//
// Por que existe um passo manual: um client_id + secret NÃO consegue, sozinho,
// ler dados de usuário no Google. O grant client_credentials é recusado
// (unsupported_grant_type) e o fluxo de dispositivo só vale para clientes do
// tipo "TVs and Limited Input devices". Quem dispensaria humano seria uma
// service account (chave JSON), que é outro tipo de credencial. Com um OAuth
// Client, alguém precisa autorizar UMA vez no navegador; a partir daí o refresh
// token guardado aqui mantém tudo automático.
//
// O refresh token fica em sheets_sync_auth, tabela sem GRANT para authenticated:
// nem o owner lê pelo navegador. Quem usa é a edge function, via service_role.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SHEETS_CLIENT_ID = Deno.env.get('SHEETS_CLIENT_ID');
const SHEETS_CLIENT_SECRET = Deno.env.get('SHEETS_CLIENT_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Só leitura de planilhas. Nada de Drive: esta credencial não precisa enxergar
// (nem poderia apagar) arquivo nenhum além do que a planilha expõe.
const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/lead-rotation-oauth/callback`;

const pagina = (titulo: string, corpo: string, ok: boolean) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>${titulo}</title>` +
      `<div style="font-family:system-ui,sans-serif;max-width:34rem;margin:15vh auto;padding:0 1.5rem;line-height:1.6">` +
      `<h1 style="font-size:1.3rem;color:${ok ? '#047857' : '#b91c1c'}">${titulo}</h1>` +
      `<p style="color:#374151">${corpo}</p></div>`,
    { status: ok ? 200 : 400, headers: { ...corsHeaders, 'Content-Type': 'text/html; charset=utf-8' } },
  );

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  if (!SHEETS_CLIENT_ID || !SHEETS_CLIENT_SECRET) {
    return pagina('Configuração faltando', 'SHEETS_CLIENT_ID / SHEETS_CLIENT_SECRET não estão definidos nos secrets.', false);
  }

  const url = new URL(req.url);
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  // ---------------------------------------------------------------------
  // Volta do Google
  // ---------------------------------------------------------------------
  if (url.pathname.endsWith('/callback')) {
    const code = url.searchParams.get('code');
    const erroGoogle = url.searchParams.get('error');

    if (erroGoogle || !code) {
      return pagina('Autorização não concluída', `O Google devolveu: ${erroGoogle || 'sem código'}.`, false);
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: SHEETS_CLIENT_ID,
          client_secret: SHEETS_CLIENT_SECRET,
          redirect_uri: REDIRECT_URI,
          grant_type: 'authorization_code',
        }),
      });
      const tokens = await tokenRes.json();
      if (!tokenRes.ok) {
        throw new Error(tokens.error_description || tokens.error || 'troca de código falhou');
      }

      // Sem refresh token não há leitura automática: o access token morre em uma
      // hora e ninguém estará logado no horário do check-out. O Google só
      // reemite com prompt=consent, que é o que pedimos na ida.
      if (!tokens.refresh_token) {
        throw new Error(
          'O Google não devolveu refresh token. Remova o acesso do app na conta ' +
            '(myaccount.google.com/permissions) e autorize de novo.',
        );
      }

      let email: string | null = null;
      try {
        const infoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        if (infoRes.ok) email = (await infoRes.json()).email ?? null;
      } catch { /* e-mail é só rótulo: não vale derrubar a autorização por ele */ }

      const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();
      const { error } = await supabase.from('sheets_sync_auth').upsert({
        id: true,
        google_email: email,
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: expiresAt,
        scopes: tokens.scope ?? SCOPES,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'id' });
      if (error) throw new Error(error.message);

      return pagina(
        'Planilha conectada',
        `Conta autorizada${email ? `: <strong>${email}</strong>` : ''}. ` +
          'A leitura de rotação e estoque já está funcionando — pode fechar esta aba.',
        true,
      );
    } catch (e) {
      return pagina('Falha ao concluir a autorização', String((e as Error).message ?? e), false);
    }
  }

  // ---------------------------------------------------------------------
  // Ida: manda para a tela de consentimento
  // ---------------------------------------------------------------------
  const consent = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: SHEETS_CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES,
    // offline + consent: é o par que garante o refresh token, inclusive quando
    // a conta já autorizou este app antes.
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
  });
  return Response.redirect(consent, 302);
});
