// Helpers do Drive da Knowledge Base, compartilhados por kb-drive-sync e
// kb-drive-upload.
//
// Ficam aqui, e não copiados nas duas, porque renovação de token e tratamento
// de erro do Drive são o tipo de código que se corrige uma vez e se esquece:
// duplicado, a correção entra numa cópia e a outra segue quebrada.
//
// Mesma mecânica de drive-documents-push, com a tabela trocada — a KB é outra
// conta Google, com credencial própria.
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export const PASTA_KB = Deno.env.get('DRIVE_KB_FOLDER_ID') ?? '';

// O helper valida o formato dos dados de credencial antes de acessar tokens.
export type Supa = SupabaseClient;

interface GoogleAuth {
  access_token: string | null;
  refresh_token: string | null;
  expires_at: string | null;
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isGoogleAuth(value: unknown): value is GoogleAuth {
  return isRecord(value)
    && (typeof value.access_token === 'string' || value.access_token === null)
    && (typeof value.refresh_token === 'string' || value.refresh_token === null)
    && (typeof value.expires_at === 'string' || value.expires_at === null);
}

/**
 * Access token válido, renovando pelo refresh quando faltar menos de um minuto.
 *
 * Devolve null quando não há conta conectada — que é instalação pendente, não
 * erro: quem chama decide o que responder.
 */
export async function tokenKb(supabase: Supa): Promise<string | null> {
  const { data } = await supabase
    .from('kb_drive_auth').select('*').eq('id', true).maybeSingle();
  const auth = isGoogleAuth(data) ? data : null;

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
  const tokenData = await res.json() as GoogleTokenResponse;
  if (!res.ok) {
    // invalid_grant quase sempre significa uma destas: o acesso foi revogado na
    // conta do Google, ou a tela de consentimento do projeto está em "Testing",
    // onde o refresh token expira em 7 dias.
    throw new Error(`Renovação do token falhou: ${tokenData.error_description || tokenData.error}`);
  }

  if (!tokenData.access_token) throw new Error('Renovação do token não retornou access_token');
  const expiresAt = new Date(Date.now() + (tokenData.expires_in ?? 3600) * 1000).toISOString();
  await supabase.from('kb_drive_auth')
    .update({ access_token: tokenData.access_token, expires_at: expiresAt })
    .eq('id', true);
  return tokenData.access_token;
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

    const pagina: unknown = await (await driveFetch(token, url.toString())).json();
    const files = isRecord(pagina) && Array.isArray(pagina.files) ? pagina.files : [];
    for (const file of files) {
      if (!isRecord(file) || typeof file.id !== 'string' || typeof file.name !== 'string' || typeof file.mimeType !== 'string') {
        continue;
      }
      itens.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        ...(typeof file.size === 'string' ? { size: file.size } : {}),
        ...(typeof file.modifiedTime === 'string' ? { modifiedTime: file.modifiedTime } : {}),
        ...(typeof file.webViewLink === 'string' ? { webViewLink: file.webViewLink } : {}),
      });
    }
    pageToken = isRecord(pagina) && typeof pagina.nextPageToken === 'string'
      ? pagina.nextPageToken
      : undefined;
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

  const achou: unknown = await (await driveFetch(token, url.toString())).json();
  const files = isRecord(achou) && Array.isArray(achou.files) ? achou.files : [];
  const existing = files.find((file) => isRecord(file) && typeof file.id === 'string');
  if (isRecord(existing) && typeof existing.id === 'string') return existing.id;

  const criada: unknown = await (await driveFetch(token, 'https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nome, mimeType: MIME_PASTA, parents: [paiId] }),
  })).json();
  if (!isRecord(criada) || typeof criada.id !== 'string') {
    throw new Error('Google Drive não retornou o id da pasta criada');
  }
  return criada.id;
}
