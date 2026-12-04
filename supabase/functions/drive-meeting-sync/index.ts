import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type DriveClient = {
  id: string;
  name: string;
  is_active: boolean | null;
  google_calendar_access_token: string | null;
  google_calendar_email: string | null;
  google_calendar_expires_at: string | null;
  google_calendar_refresh_token: string | null;
  last_drive_recordings_sync: string | null;
};

type MeetingNoteInsert = {
  client_id: string;
  meeting_id: null;
  source: 'google_meet';
  title: string;
  guest_company: null;
  raw_text: string;
  summary: string | null;
  drive_file_id: string;
  recording_url: string | null;
  occurred_at: string;
  status: string;
};

type MeetingNoteRow = {
  id: string;
  client_id: string;
  drive_file_id: string | null;
};

type MeetingActionItemInsert = {
  note_id: string;
  client_id: string;
  title: string;
  description: string | null;
  suggested_priority: string;
  status: 'proposed';
};

type UnmatchedDriveNoteInsert = {
  drive_file_id: string;
  file_name: string;
  parsed_title: string;
  occurred_at: string;
  reason: string;
  drive_email: string | null;
  web_view_link: string | null;
  last_seen_at: string;
};

type DriveSyncDatabase = {
  public: {
    Tables: {
      clients: Table<DriveClient, Partial<DriveClient>, Partial<DriveClient>>;
      meeting_notes: Table<MeetingNoteRow, MeetingNoteInsert, Partial<MeetingNoteInsert>>;
      meeting_action_items: Table<
        { id: string; note_id: string; client_id: string },
        MeetingActionItemInsert,
        Partial<MeetingActionItemInsert>
      >;
      drive_notes_unmatched: Table<
        { drive_file_id: string },
        UnmatchedDriveNoteInsert,
        Partial<UnmatchedDriveNoteInsert>
      >;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

type DriveSyncClient = SupabaseClient<DriveSyncDatabase>;

type Account = { id: string; name: string; key: string };
type DriveFile = { id: string; name: string; webViewLink?: string | null };
type ActionItem = { title: string; description?: string | null; priority?: string | null };
type ScanResult = {
  drive: string;
  ingested: number;
  skipped: number;
  skippedReasons: Record<string, number>;
  stoppedEarly?: boolean;
};
type DriveResult = ScanResult | { drive: string; skipped_run: string };

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const FIRST_RUN_LOOKBACK_DAYS = 30;
const MIN_NOTE_TEXT_LEN = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDriveFile(value: unknown): value is DriveFile {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && (value.webViewLink === undefined || value.webViewLink === null || typeof value.webViewLink === 'string');
}

function isActionItem(value: unknown): value is ActionItem {
  return isRecord(value)
    && typeof value.title === 'string'
    && (value.description === undefined || value.description === null || typeof value.description === 'string')
    && (value.priority === undefined || value.priority === null || typeof value.priority === 'string');
}

// Normaliza p/ casar nome de conta no título: minúsculo, sem acento, sem
// apóstrofo (Summit = Summit), pontuação vira espaço.
function norm(s: string): string {
  return (s || '').toString().toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
function titleHasName(normTitle: string, key: string): boolean {
  return key ? (' ' + normTitle + ' ').includes(' ' + key + ' ') : false;
}

// Nome do arquivo: "<Título> - YYYY/MM/DD HH:MM GMT-03:00 - Anotações do Gemini"
function parseGeminiFilename(name: string): { title: string; occurredAt: string } | null {
  const m = name.match(/(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2})\s+GMT([+-]\d{2}):?(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, hh, mm, offH, offM] = m;
  const t = new Date(`${y}-${mo}-${d}T${hh}:${mm}:00${offH}:${offM}`);
  if (isNaN(t.getTime())) return null;
  const title = name.slice(0, m.index).replace(/\s*[-–]\s*$/, '').trim();
  return { title: title || name, occurredAt: t.toISOString() };
}

function geminiHasNoContent(text: string): boolean {
  return /wasn't produced for this meeting|não foi produzido|n[ãa]o foi poss[íi]vel gerar/i.test(text)
    && !/###\s*Next steps[\s\S]*?\[/i.test(text);
}

async function refreshClientToken(supabase: DriveSyncClient, client: DriveClient): Promise<string> {
  const expiresAt = client.google_calendar_expires_at ? new Date(client.google_calendar_expires_at).getTime() : 0;
  if (client.google_calendar_access_token && expiresAt > Date.now() + 60_000) {
    return client.google_calendar_access_token;
  }
  const refreshToken = client.google_calendar_refresh_token;
  if (!refreshToken) throw new Error('Google refresh token is not configured');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID!,
      client_secret: GOOGLE_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const response: unknown = await res.json();
  const data = isRecord(response) ? response : {};
  if (!res.ok) {
    const detail = data.error_description || data.error || res.status;
    throw new Error(`Token refresh failed: ${String(detail)}`);
  }
  if (typeof data.access_token !== 'string' || typeof data.expires_in !== 'number') {
    throw new Error('Token refresh returned an invalid response');
  }
  const newExpiry = new Date(Date.now() + data.expires_in * 1000).toISOString();
  await supabase.from('clients')
    .update({ google_calendar_access_token: data.access_token, google_calendar_expires_at: newExpiry })
    .eq('id', client.id);
  return data.access_token;
}

class DriveApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'DriveApiError';
  }
}

async function driveList(token: string, q: string): Promise<DriveFile[]> {
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', q);
  url.searchParams.set('fields', 'files(id,name,mimeType,createdTime,modifiedTime,webViewLink)');
  url.searchParams.set('pageSize', '100');
  url.searchParams.set('orderBy', 'modifiedTime desc');
  url.searchParams.set('includeItemsFromAllDrives', 'true');
  url.searchParams.set('supportsAllDrives', 'true');
  const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const body = await res.text();
    throw new DriveApiError(`Drive list error ${res.status}: ${body}`, res.status);
  }
  const response: unknown = await res.json();
  if (!isRecord(response) || !Array.isArray(response.files)) return [];
  return response.files.filter(isDriveFile);
}

async function exportDocText(token: string, fileId: string): Promise<string> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=text/plain`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) return '';
  return (await res.text()).trim();
}

async function summarize(rawText: string, clientName: string): Promise<{ summary: string; actionItems: ActionItem[] }> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/meeting-summarize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
    body: JSON.stringify({ rawText, source: 'google_meet', clientName }),
  });
  const response: unknown = await res.json();
  const data = isRecord(response) ? response : {};
  if (!res.ok || data.error) {
    const detail = typeof data.error === 'string' ? data.error : `summarize failed ${res.status}`;
    throw new Error(detail);
  }
  return {
    summary: typeof data.summary === 'string' ? data.summary : '',
    actionItems: Array.isArray(data.actionItems) ? data.actionItems.filter(isActionItem) : [],
  };
}

// Varre UM Drive (uma conta conectada) e distribui as notas por conta via título.
// `registrarNaoAssociadas` fica falso quando a varredura foi limitada a uma
// conta: ali "não casou" só quer dizer "não é dessa conta", e registrar isso
// encheria a tela de avisos falsos.
async function scanDrive(
  supabase: DriveSyncClient,
  client: DriveClient,
  matchAccounts: (title: string) => Account[],
  deadline: number,
  registrarNaoAssociadas = true,
): Promise<ScanResult> {
  const token = await refreshClientToken(supabase, client);
  const since = client.last_drive_recordings_sync
    ? new Date(client.last_drive_recordings_sync).toISOString()
    : new Date(Date.now() - FIRST_RUN_LOOKBACK_DAYS * 86400_000).toISOString();

  const files = await driveList(
    token,
    `name contains 'Gemini' and mimeType = 'application/vnd.google-apps.document' and trashed = false and modifiedTime > '${since}'`,
  );

  let ingested = 0;
  let skipped = 0;
  const skippedReasons: Record<string, number> = {};
  const bump = (r: string) => { skippedReasons[r] = (skippedReasons[r] || 0) + 1; skipped++; };
  let stoppedEarly = false;

  for (const doc of files) {
    // Orçamento de tempo: para antes do teto de 150s da edge function. O resto
    // fica para o próximo run (idempotência por arquivo+conta evita duplicar).
    if (Date.now() > deadline) { stoppedEarly = true; break; }

    const parsed = parseGeminiFilename(doc.name);
    if (!parsed) { bump('nome sem data (não é nota de reunião)'); continue; }

    const matched = matchAccounts(parsed.title);
    if (matched.length === 0) {
      bump('título sem conta reconhecida');
      // Deixa rastro do descarte. Sem isto a nota some sem aviso: existe
      // conteúdo de reunião no Drive que o sistema nunca vai mostrar, e
      // ninguém tem como descobrir que faltou o nome da conta no título.
      if (registrarNaoAssociadas) {
        await supabase.from('drive_notes_unmatched').upsert({
          drive_file_id: doc.id,
          file_name: doc.name,
          parsed_title: parsed.title,
          occurred_at: parsed.occurredAt,
          reason: 'título sem conta reconhecida',
          drive_email: client.google_calendar_email || null,
          web_view_link: doc.webViewLink || null,
          last_seen_at: new Date().toISOString(),
        }, { onConflict: 'drive_file_id' });
      }
      continue;
    }

    // Idempotência por (arquivo, conta): só processa contas que ainda não têm a nota.
    const { data: existing } = await supabase
      .from('meeting_notes').select('client_id').eq('drive_file_id', doc.id);
    const existingSet = new Set((existing || []).map((row) => row.client_id));
    const targets = matched.filter((account) => !existingSet.has(account.id));
    if (targets.length === 0) { bump('já processado'); continue; }

    const text = await exportDocText(token, doc.id);
    if (!text || text.length < MIN_NOTE_TEXT_LEN || geminiHasNoContent(text)) {
      bump('Gemini sem conteúdo');
      continue;
    }

    // Resume UMA vez; a mesma nota/atividades vão para cada conta citada.
    let summary: string | null = null;
    let items: ActionItem[] = [];
    let status = 'pending';
    try {
      const ai = await summarize(text, targets.map((account) => account.name).join(', '));
      summary = ai.summary || null;
      items = ai.actionItems || [];
      status = 'summarized';
    } catch (e) {
      console.error('[drive-sync] resumo falhou:', e);
    }

    for (const acc of targets) {
      const { data: note, error: insErr } = await supabase
        .from('meeting_notes')
        .insert({
          client_id: acc.id,
          meeting_id: null,
          source: 'google_meet',
          title: parsed.title,
          guest_company: null,
          raw_text: text,
          summary,
          drive_file_id: doc.id,
          recording_url: doc.webViewLink || null,
          occurred_at: parsed.occurredAt,
          status,
        })
        .select()
        .single();
      if (insErr) continue; // corrida com índice único → ignora

      const rows = (items || [])
        .filter((item) => item.title)
        .map((item) => ({
          note_id: note.id,
          client_id: acc.id,
          title: item.title,
          description: item.description || null,
          suggested_priority: item.priority || 'medium',
          status: 'proposed' as const,
        }));
      if (rows.length > 0) await supabase.from('meeting_action_items').insert(rows);
      ingested++;
    }

    // Entrou: se o arquivo já tinha constado como não associado (o evento foi
    // renomeado, por exemplo), o aviso deixa de fazer sentido.
    if (registrarNaoAssociadas) {
      await supabase.from('drive_notes_unmatched').delete().eq('drive_file_id', doc.id);
    }
  }

  // Só avança o cursor se varreu o Drive inteiro. Se parou por tempo, mantém a
  // janela para o próximo run reprocessar (idempotência pula o que já entrou).
  if (!stoppedEarly) {
    await supabase.from('clients')
      .update({ last_drive_recordings_sync: new Date().toISOString() })
      .eq('id', client.id);
  }

  return { drive: client.google_calendar_email || client.name, ingested, skipped, skippedReasons, ...(stoppedEarly ? { stoppedEarly: true } : {}) };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const supabase = createClient<DriveSyncDatabase>(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Body opcional { clientId }: limita a atribuição a essa conta (ainda varre o Drive todo).
    let onlyClientId: string | undefined;
    try {
      const body: unknown = await req.json();
      if (isRecord(body) && typeof body.clientId === 'string') onlyClientId = body.clientId;
    } catch { /* sem corpo */ }

    const { data: allClients, error } = await supabase
      .from('clients')
      .select('id, name, is_active, google_calendar_access_token, google_calendar_email, google_calendar_expires_at, google_calendar_refresh_token, last_drive_recordings_sync')
      .eq('is_active', true);
    if (error) throw new Error(`Falha ao buscar clientes: ${error.message || JSON.stringify(error)}`);

    // Índice de contas (todos os clientes ativos) p/ casar o título.
    const accounts = (allClients || [])
      .map((client) => ({ id: client.id, name: client.name, key: norm(client.name) }))
      .filter((account) => account.key);
    const salesops = accounts.find((account) => account.key === 'salesops');

    const matchAccounts = (title: string): Account[] => {
      const t = norm(title);
      // SalesOps é a agência: só conta quando NENHUMA outra conta aparece no título.
      let matched = accounts.filter((account) => account.key !== 'salesops' && titleHasName(t, account.key));
      if (matched.length === 0 && salesops && titleHasName(t, 'salesops')) matched = [salesops];
      if (onlyClientId) matched = matched.filter((account) => account.id === onlyClientId);
      return matched;
    };

    // Drives a varrer = clientes com refresh token, deduplicados por e-mail
    // (todas as reuniões caem em um Drive só — o do dono da conta conectada).
    const scanClients = (allClients || [])
      .filter((client) => client.google_calendar_refresh_token)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const seenEmails = new Set<string>();
    const results: DriveResult[] = [];
    // Para com folga antes do teto de 150s da edge function.
    const deadline = Date.now() + 120_000;

    for (const client of scanClients) {
      const email = (client.google_calendar_email || '').toLowerCase();
      if (email && seenEmails.has(email)) continue;
      if (email) seenEmails.add(email);
      if (Date.now() > deadline) { results.push({ drive: email || client.name, skipped_run: 'tempo esgotado' }); continue; }
      try {
        results.push(await scanDrive(supabase, client, matchAccounts, deadline, !onlyClientId));
      } catch (e: unknown) {
        const status = e instanceof DriveApiError ? e.status : undefined;
        const detail = e instanceof Error ? e.message : String(e);
        console.error(`[drive-sync] Drive ${email || client.name} falhou:`, detail);
        results.push({
          drive: email || client.name,
          status: status || null,
          // Surfaça o corpo real do erro do Drive (distingue "escopo ausente"
          // de "Drive API não habilitada" etc.).
          error: (status === 403 || status === 401)
            ? `Drive bloqueado (${status}): ${detail}`
            : detail,
        });
      }
    }

    // incomplete = ainda há reuniões para processar (rode de novo / aguarde o cron).
    const incomplete = results.some((result) => 'skipped_run' in result || result.stoppedEarly === true);
    return new Response(JSON.stringify({ drives: results.length, incomplete, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error: unknown) {
    console.error('Error in drive-meeting-sync:', error);
    const msg = error instanceof Error ? error.message
      : (typeof error === 'string' ? error : JSON.stringify(error));
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
