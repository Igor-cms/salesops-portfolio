// Helpers do Drive da Knowledge Base, compartilhados por kb-drive-sync e
// kb-drive-upload.
//
// Ficam aqui, e não copiados nas duas, porque renovação de token e tratamento
// de erro do Drive são o tipo de código que se corrige uma vez e se esquece:
// duplicado, a correção entra numa cópia e a outra segue quebrada.
//
// Mesma mecânica de drive-documents-push, com a tabela trocada — a KB é outra
// conta Google, com credencial própria.
const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export const PASTA_KB = Deno.env.get('DRIVE_KB_FOLDER_ID') ?? '';

// O cliente vem tipado de formas diferentes em cada função (os genéricos do
// supabase-js mudam conforme o schema inferido), e amarrar o helper a um deles
// só produziria erro de tipo sem ganhar segurança nenhuma. Mesmo tratamento
// que drive-meeting-sync já dá.
// deno-lint-ignore no-explicit-any
export type Supa = any;

/**
 * Access token válido, renovando pelo refresh quando faltar menos de um minuto.
 *
 * Devolve null quando não há conta conectada — que é instalação pendente, não
 * erro: quem chama decide o que responder.
 */
export async function tokenKb(supabase: Supa): Promise<string | null> {
  const { data: auth } = await supabase
    .from('kb_drive_auth').select('*').eq('id', true).maybeSingle();

  if (!auth?.refresh_token) return null;

  const expira = auth.expires_at ? new Date(auth.expires_at).getTime() : 0;
  if (auth.access_token && expira > Date.now() + 60_000) return auth.access_token;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID!,
      client_secret: GOOGLE_CLIENT_SECRET!,
      refresh_token: auth.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    // invalid_grant quase sempre significa uma destas: o acesso foi revogado na
    // conta do Google, ou a tela de consentimento do projeto está em "Testing",
    // onde o refresh token expira em 7 dias.
    throw new Error(`Renovação do token falhou: ${data.error_description || data.error}`);
  }

  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString();
  await supabase.from('kb_drive_auth')
    .update({ access_token: data.access_token, expires_at: expiresAt })
    .eq('id', true);
  return data.access_token;
}

export async function driveFetch(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const corpo = await res.text();
    throw new Error(`Drive ${res.status}: ${corpo.slice(0, 300)}`);
  }
  return res;
}

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export const MIME_PASTA = 'application/vnd.google-apps.folder';

/**
 * Todos os filhos diretos de uma pasta, seguindo o nextPageToken até o fim.
 *
 * A paginação não é detalhe: o Drive devolve no máximo 1000 por página e o
 * padrão é 100. Sem seguir o cursor, uma pasta grande sincronizaria pela
 * metade e ninguém notaria — a lista simplesmente pareceria menor.
 */
export async function listarPasta(
  token: string,
  pastaId: string,
  pageSize = 200,
): Promise<DriveItem[]> {
  const itens: DriveItem[] = [];
  let pageToken: string | undefined;

  do {
    const url = new URL('https://www.googleapis.com/drive/v3/files');
    url.searchParams.set('q', `'${pastaId}' in parents and trashed = false`);
    url.searchParams.set(
      'fields',
      'nextPageToken, files(id,name,mimeType,size,modifiedTime,webViewLink)',
    );
    url.searchParams.set('pageSize', String(pageSize));
    url.searchParams.set('orderBy', 'name');
    // Necessários para enxergar conteúdo de Drive Compartilhado; inofensivos
    // quando a pasta está no Meu Drive.
    url.searchParams.set('includeItemsFromAllDrives', 'true');
    url.searchParams.set('supportsAllDrives', 'true');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const pagina = await (await driveFetch(token, url.toString())).json();
    itens.push(...(pagina.files ?? []));
    pageToken = pagina.nextPageToken;
  } while (pageToken);

  return itens;
}

/** Acha a subpasta pelo nome; cria se não existir. */
export async function pastaFilha(
  token: string,
  paiId: string,
  nome: string,
): Promise<string> {
  const nomeEscapado = nome.replace(/'/g, "\\'");
  const q = [
    `'${paiId}' in parents`,
    `name = '${nomeEscapado}'`,
    `mimeType = '${MIME_PASTA}'`,
    'trashed = false',
  ].join(' and ');

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', q);
  url.searchParams.set('fields', 'files(id,name)');
  url.searchParams.set('pageSize', '10');
  url.searchParams.set('includeItemsFromAllDrives', 'true');
  url.searchParams.set('supportsAllDrives', 'true');

  const achou = await (await driveFetch(token, url.toString())).json();
  if (achou.files?.length) return achou.files[0].id;

  const criada = await (await driveFetch(token, 'https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nome, mimeType: MIME_PASTA, parents: [paiId] }),
  })).json();
  return criada.id;
}
