// Shared helpers for Pipedrive Edge Functions.

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export interface FetchWithRetryResult {
  response: Response;
  callsMade: number;
}

// fetchWithRetry: respeita Retry-After do Pipedrive e faz backoff exponencial
// (2s, 4s, 8s) em 429. Repete tambem em 5xx. Lanca em rate-limit definitivo
// para o caller poder marcar o sync_log como rate_limited.
//
// Retorna { response, callsMade } para que o caller possa contabilizar quantas
// chamadas a API do Pipedrive foram feitas (inclui retentativas).
export async function fetchWithRetry(
  url: string,
  maxRetries: number = 3,
): Promise<FetchWithRetryResult> {
  let callsMade = 0;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    callsMade++;
    const response = await fetch(url);

    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const requestedWaitMs = retryAfter
        ? parseInt(retryAfter) * 1000
        : Math.pow(2, attempt + 1) * 1000;
      // Cap the wait at 10s. Pipedrive sometimes returns Retry-After values
      // of dozens of seconds (or more), which would exceed the 150s edge
      // function timeout. If the requested wait is too long, bail out and
      // let the next scheduled sync handle it.
      const MAX_WAIT_MS = 10_000;
      if (attempt < maxRetries && requestedWaitMs <= MAX_WAIT_MS) {
        console.log(
          `[pipedrive] Rate limited (429). Waiting ${requestedWaitMs}ms before retry ${attempt + 1}/${maxRetries}`,
        );
        await new Promise((resolve) => setTimeout(resolve, requestedWaitMs));
        continue;
      }
      console.error(
        `[pipedrive] Rate limit hit (requested wait ${requestedWaitMs}ms > cap ${MAX_WAIT_MS}ms or retries exhausted). Giving up.`,
      );
      const err = new Error(
        `Pipedrive rate limit exceeded (Retry-After=${retryAfter ?? 'n/a'}s). Will retry on next scheduled sync.`,
      );
      (err as { code?: string }).code = 'RATE_LIMITED';
      throw err;
    }

    if (!response.ok) {
      console.error(`[pipedrive] API error: ${response.status} ${response.statusText}`);
      throw new Error(`Pipedrive API error: ${response.status}`);
    }

    return { response, callsMade };
  }

  throw new Error('Max retries exceeded');
}

// formatPipedriveTimestamp: Pipedrive aceita 'YYYY-MM-DD HH:MM:SS' em UTC sem
// timezone para since_timestamp. Date.toISOString() devolve 'YYYY-MM-DDTHH:MM:SS.sssZ',
// entao precisamos reformatar.
export function formatPipedriveTimestamp(date: Date): string {
  const iso = date.toISOString();
  return iso.slice(0, 10) + ' ' + iso.slice(11, 19);
}

// parsePipedriveDate: aceita 'YYYY-MM-DD HH:MM:SS' (v1 REST) e ISO 8601
// 'YYYY-MM-DDTHH:MM:SSZ' (webhooks v2). Retorna Date ou null.
export function parsePipedriveDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const s = value.includes('T')
    ? (value.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(value) ? value : value + 'Z')
    : value.replace(' ', 'T') + 'Z';
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

// ---------------------------------------------------------------------------
// Deal mapping (compartilhado entre pipedrive-deals-incremental e
// pipedrive-webhook). Mantem um unico ponto de transformacao do payload do
// Pipedrive para a row de pipedrive_deals.
// ---------------------------------------------------------------------------

export interface PipedriveDealPayload {
  id: number;
  active_flag?: boolean;
  deleted?: boolean;
  title: string;
  value: number;
  currency: string;
  status: string;
  expected_close_date: string | null;
  won_time: string | null;
  lost_time?: string | null;
  close_time?: string | null;
  lost_reason?: string | null;
  probability?: number | null;
  visible_to?: string | number | null;
  next_activity_date?: string | null;
  last_activity_date?: string | null;
  creator_user_id?: { id?: number } | number | null;
  add_time: string | null;
  update_time: string | null;
  stage_change_time: string | null;
  pipeline_id: number;
  stage_id: number;
  label?: string | number | null;
  org_name: string | null;
  user_id: { id?: number; name?: string; email: string } | null | number;
  person_id:
    | {
        value?: number;
        name: string;
        email: Array<{ value: string; primary: boolean }>;
        phone: Array<{ value: string; primary: boolean }>;
      }
    | null
    | number;
  org_id:
    | {
        value: number;
        address: string;
      }
    | null
    | number;
}

// ---------------------------------------------------------------------------
// Custom fields / raw
//
// A API devolve os campos customizados como chaves top-level com hash hex de
// 40 chars (e subcampos como `<hash>_currency` em campos monetary). Para a
// replica nada pode se perder: extraimos esses pares para custom_fields e
// guardamos o payload integro em raw. A interpretacao (nome/tipo/options de
// cada hash, por cliente) vive em pipedrive_fields.
// ---------------------------------------------------------------------------

const CUSTOM_KEY_RE = /^[0-9a-f]{40}(_[a-z_]+)?$/;

export function extractCustomFields(
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!payload) return null;
  const out: Record<string, unknown> = {};
  let found = false;
  for (const [key, value] of Object.entries(payload)) {
    if (CUSTOM_KEY_RE.test(key)) {
      out[key] = value ?? null;
      found = true;
    }
  }
  return found ? out : null;
}

// idOf: a API ora devolve relacionamentos como numero (webhooks v2), ora como
// objeto rico (v1 REST: {value} para person/org, {id} para user). Normaliza
// para string ou null.
export function idOf(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'number' || typeof value === 'string') return value.toString();
  if (typeof value === 'object') {
    const obj = value as { value?: unknown; id?: unknown };
    if (obj.value != null) return obj.value.toString();
    if (obj.id != null) return obj.id.toString();
  }
  return null;
}

function toIso(value: string | null | undefined): string | null {
  return parsePipedriveDate(value)?.toISOString() ?? null;
}

export function mapDealToRow(
  deal: PipedriveDealPayload,
  clientId: string,
  wonStageIds: string[] | null,
  stageNameMap: Map<string, string>,
  labelMap: Map<string, string>,
) {
  let status = deal.status;
  if (wonStageIds && wonStageIds.includes(deal.stage_id?.toString())) {
    status = 'won';
  }

  // person_id pode vir como objeto rico (recents) ou apenas como numero (webhook v2).
  const personObj =
    deal.person_id && typeof deal.person_id === 'object'
      ? (deal.person_id as {
          name: string;
          email: Array<{ value: string; primary: boolean }>;
          phone: Array<{ value: string; primary: boolean }>;
        })
      : null;
  const personEmail =
    personObj?.email?.find((e) => e.primary)?.value ||
    personObj?.email?.[0]?.value ||
    null;
  const personPhone =
    personObj?.phone?.find((p) => p.primary)?.value ||
    personObj?.phone?.[0]?.value ||
    null;

  const orgObj =
    deal.org_id && typeof deal.org_id === 'object'
      ? (deal.org_id as { value: number; address: string })
      : null;

  const ownerObj =
    deal.user_id && typeof deal.user_id === 'object'
      ? (deal.user_id as { id?: number; name?: string; email: string })
      : null;

  const stage = deal.stage_id != null ? (stageNameMap.get(deal.stage_id.toString()) ?? null) : null;
  const { label_ids, label } = resolveLabelNames(parseLabelIds(deal.label), labelMap);

  return {
    client_id: clientId,
    pipedrive_id: deal.id.toString(),
    title: deal.title,
    amount: deal.value || 0,
    currency: deal.currency,
    status,
    expected_close_date: deal.expected_close_date || null,
    won_date: deal.won_time
      ? deal.won_time.split(' ')[0]
      : deal.stage_change_time
        ? deal.stage_change_time.split(' ')[0]
        : null,
    won_time: deal.won_time
      ? (parsePipedriveDate(deal.won_time)?.toISOString() ?? null)
      : null,
    lost_time: toIso(deal.lost_time),
    close_time: toIso(deal.close_time),
    lost_reason: deal.lost_reason ?? null,
    probability: deal.probability ?? null,
    visible_to: deal.visible_to != null ? deal.visible_to.toString() : null,
    next_activity_date: deal.next_activity_date || null,
    last_activity_date: deal.last_activity_date || null,
    pipeline_id: deal.pipeline_id?.toString() || null,
    stage_id: deal.stage_id?.toString() || null,
    stage,
    label_ids,
    label,
    organization_name: deal.org_name || null,
    owner_id: idOf(deal.user_id),
    owner_name: ownerObj?.name || null,
    owner_email: ownerObj?.email || null,
    creator_user_id: idOf(deal.creator_user_id),
    person_pipedrive_id: idOf(deal.person_id),
    person_name: personObj?.name || null,
    person_email: personEmail,
    person_phone: personPhone,
    org_address: orgObj?.address || null,
    // org_id vem como objeto ({value}) na API REST v1, mas como numero puro nos
    // payloads de webhook. idOf() aceita ambos — sem ele, deals espelhados via
    // webhook ficavam com org_pipedrive_id NULL ate o proximo sync incremental.
    org_pipedrive_id: idOf(deal.org_id),
    custom_fields: extractCustomFields(deal as unknown as Record<string, unknown>),
    raw: deal as unknown as Record<string, unknown>,
    pipedrive_add_time: deal.add_time || null,
    pipedrive_update_time: deal.update_time || null,
    pipedrive_stage_change_time: deal.stage_change_time || null,
  };
}

// ---------------------------------------------------------------------------
// Mappers das demais entidades-espelho. Mesmo contrato do mapDealToRow:
// payload da API (v1 REST ou webhook) -> row pronta para upsert com
// onConflict 'client_id,pipedrive_id'. Todos carregam raw (payload integro) e,
// quando a entidade suporta campos customizados, custom_fields.
// ---------------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
type AnyPayload = Record<string, any>;

function primaryOf(
  arr: Array<{ value: string; primary?: boolean }> | null | undefined,
): string | null {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  return arr.find((e) => e?.primary)?.value ?? arr[0]?.value ?? null;
}

export function mapPersonToRow(person: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: person.id.toString(),
    name: person.name ?? null,
    first_name: person.first_name ?? null,
    last_name: person.last_name ?? null,
    emails: Array.isArray(person.email) ? person.email : null,
    phones: Array.isArray(person.phone) ? person.phone : null,
    primary_email: primaryOf(person.email),
    primary_phone: primaryOf(person.phone),
    org_pipedrive_id: idOf(person.org_id),
    owner_id: idOf(person.owner_id),
    owner_email:
      person.owner_id && typeof person.owner_id === 'object'
        ? (person.owner_id.email ?? null)
        : null,
    label_ids: person.label != null ? person.label.toString() : null,
    label: null, // resolvido via pipedrive_fields quando necessario
    visible_to: person.visible_to != null ? person.visible_to.toString() : null,
    marketing_status: person.marketing_status ?? null,
    open_deals_count: person.open_deals_count ?? 0,
    won_deals_count: person.won_deals_count ?? 0,
    lost_deals_count: person.lost_deals_count ?? 0,
    activities_count: person.activities_count ?? 0,
    notes_count: person.notes_count ?? 0,
    next_activity_date: person.next_activity_date ?? null,
    last_activity_date: person.last_activity_date ?? null,
    active_flag: person.active_flag !== false,
    custom_fields: extractCustomFields(person),
    raw: person,
    pipedrive_add_time: toIso(person.add_time),
    pipedrive_update_time: toIso(person.update_time),
  };
}

export function mapNoteToRow(note: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: note.id.toString(),
    content: note.content ?? null,
    deal_pipedrive_id: idOf(note.deal_id),
    person_pipedrive_id: idOf(note.person_id),
    org_pipedrive_id: idOf(note.org_id),
    lead_pipedrive_id: note.lead_id != null ? note.lead_id.toString() : null,
    user_id: idOf(note.user_id),
    user_name: note.user?.name ?? null,
    pinned_to_deal: note.pinned_to_deal_flag === true,
    pinned_to_person: note.pinned_to_person_flag === true,
    pinned_to_organization: note.pinned_to_organization_flag === true,
    pinned_to_lead: note.pinned_to_lead_flag === true,
    active_flag: note.active_flag !== false,
    raw: note,
    pipedrive_add_time: toIso(note.add_time),
    pipedrive_update_time: toIso(note.update_time),
  };
}

export function mapActivityToRow(activity: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: activity.id.toString(),
    subject: activity.subject ?? null,
    type: activity.type ?? null,
    due_date: activity.due_date || null,
    due_time: activity.due_time || null,
    duration: activity.duration || null,
    done: activity.done === true,
    note: activity.note ?? null,
    public_description: activity.public_description ?? null,
    location: activity.location ?? null,
    deal_pipedrive_id: idOf(activity.deal_id),
    person_pipedrive_id: idOf(activity.person_id),
    org_pipedrive_id: idOf(activity.org_id),
    owner_id: idOf(activity.user_id ?? activity.owner_id),
    owner_email:
      activity.assigned_to_user_id && typeof activity.assigned_to_user_id === 'object'
        ? (activity.assigned_to_user_id.email ?? null)
        : (activity.owner_email ?? null),
    busy_flag: activity.busy_flag ?? null,
    marked_as_done_time: toIso(activity.marked_as_done_time),
    active_flag: activity.active_flag !== false,
    participants: Array.isArray(activity.participants) ? activity.participants : null,
    attendees: Array.isArray(activity.attendees) ? activity.attendees : null,
    raw: activity,
    pipedrive_add_time: toIso(activity.add_time),
    pipedrive_update_time: toIso(activity.update_time),
  };
}

export function mapOrganizationToRow(org: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: org.id.toString(),
    name: org.name ?? '',
    address: org.address ?? null,
    address_locality: org.address_locality ?? null,
    address_country: org.address_country ?? null,
    address_postal_code: org.address_postal_code ?? null,
    cc_email: org.cc_email ?? null,
    owner_id: idOf(org.owner_id),
    owner_email:
      org.owner_id && typeof org.owner_id === 'object' ? (org.owner_id.email ?? null) : null,
    label_ids: org.label != null ? org.label.toString() : null,
    label: null,
    visible_to: org.visible_to != null ? org.visible_to.toString() : null,
    people_count: org.people_count ?? 0,
    open_deals_count: org.open_deals_count ?? 0,
    won_deals_count: org.won_deals_count ?? 0,
    lost_deals_count: org.lost_deals_count ?? 0,
    activities_count: org.activities_count ?? 0,
    next_activity_date: org.next_activity_date ?? null,
    last_activity_date: org.last_activity_date ?? null,
    active_flag: org.active_flag !== false,
    custom_fields: extractCustomFields(org),
    raw: org,
    add_time: toIso(org.add_time),
    update_time: toIso(org.update_time),
  };
}

export function mapUserToRow(user: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: user.id.toString(),
    name: user.name ?? null,
    email: user.email ?? null,
    active_flag: user.active_flag !== false,
    is_admin: user.is_admin === 1 || user.is_admin === true,
    icon_url: user.icon_url ?? null,
    timezone_name: user.timezone_name ?? null,
    last_login: toIso(user.last_login),
    raw: user,
    pipedrive_add_time: toIso(user.created),
    pipedrive_update_time: toIso(user.modified),
  };
}

export function mapLeadToRow(lead: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: lead.id.toString(), // leads usam UUID na API
    title: lead.title ?? null,
    owner_id: idOf(lead.owner_id),
    person_pipedrive_id: idOf(lead.person_id),
    org_pipedrive_id: idOf(lead.organization_id),
    amount: lead.value?.amount ?? null,
    currency: lead.value?.currency ?? null,
    expected_close_date: lead.expected_close_date ?? null,
    label_ids: Array.isArray(lead.label_ids) ? lead.label_ids : null,
    source_name: lead.source_name ?? null,
    origin: lead.origin ?? null,
    channel: lead.channel != null ? lead.channel.toString() : null,
    was_seen: lead.was_seen === true,
    is_archived: lead.is_archived === true,
    custom_fields: extractCustomFields(lead),
    raw: lead,
    pipedrive_add_time: toIso(lead.add_time),
    pipedrive_update_time: toIso(lead.update_time),
  };
}

export function mapFileToRow(file: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: file.id.toString(),
    file_name: file.file_name ?? file.name ?? null,
    file_type: file.file_type ?? null,
    file_size: file.file_size ?? null,
    url: file.url ?? null,
    remote_location: file.remote_location ?? null,
    deal_pipedrive_id: idOf(file.deal_id),
    person_pipedrive_id: idOf(file.person_id),
    org_pipedrive_id: idOf(file.org_id),
    activity_pipedrive_id: idOf(file.activity_id),
    lead_pipedrive_id: file.lead_id != null ? file.lead_id.toString() : null,
    active_flag: file.active_flag !== false,
    raw: file,
    pipedrive_add_time: toIso(file.add_time),
    pipedrive_update_time: toIso(file.update_time),
  };
}

export function mapProductToRow(product: AnyPayload, clientId: string) {
  return {
    client_id: clientId,
    pipedrive_id: product.id.toString(),
    name: product.name ?? null,
    code: product.code ?? null,
    unit: product.unit ?? null,
    prices: Array.isArray(product.prices) ? product.prices : null,
    owner_id: idOf(product.owner_id),
    visible_to: product.visible_to != null ? product.visible_to.toString() : null,
    active_flag: product.active_flag !== false,
    custom_fields: extractCustomFields(product),
    raw: product,
    pipedrive_add_time: toIso(product.add_time),
    pipedrive_update_time: toIso(product.update_time),
  };
}

// ---------------------------------------------------------------------------
// pipedrive_fields: dicionario por-cliente das definicoes de campos de cada
// entidade (inclusive customizados). Permite interpretar custom_fields/raw sem
// migration por cliente. Best-effort por entidade: uma falha nao derruba o sync.
// ---------------------------------------------------------------------------

const FIELD_ENDPOINTS: Array<{ entity: string; endpoint: string }> = [
  { entity: 'deal', endpoint: 'dealFields' },
  { entity: 'person', endpoint: 'personFields' },
  { entity: 'organization', endpoint: 'organizationFields' },
  { entity: 'activity', endpoint: 'activityFields' },
  { entity: 'product', endpoint: 'productFields' },
];

export async function syncPipedriveFields(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  clientId: string,
  apiKey: string,
): Promise<{ upserted: number; calls: number }> {
  let upserted = 0;
  let calls = 0;
  for (const { entity, endpoint } of FIELD_ENDPOINTS) {
    try {
      const fields: AnyPayload[] = [];
      let start = 0;
      while (true) {
        const url = `https://api.pipedrive.com/v1/${endpoint}?api_token=${apiKey}&start=${start}&limit=500`;
        const { response, callsMade } = await fetchWithRetry(url);
        calls += callsMade;
        const data = await response.json();
        if (Array.isArray(data?.data)) fields.push(...data.data);
        if (!data?.additional_data?.pagination?.more_items_in_collection) break;
        start += 500;
      }
      const rows = fields
        .filter((f) => f?.key)
        .map((f) => ({
          client_id: clientId,
          entity,
          field_key: f.key,
          pipedrive_id: f.id != null ? f.id.toString() : null,
          name: f.name ?? null,
          field_type: f.field_type ?? null,
          options: Array.isArray(f.options) ? f.options : null,
          is_custom: /^[0-9a-f]{40}$/.test(f.key),
          active_flag: f.active_flag !== false,
          order_nr: f.order_nr ?? null,
          raw: f,
        }));
      if (rows.length > 0) {
        const { error } = await supabase
          .from('pipedrive_fields')
          .upsert(rows, { onConflict: 'client_id,entity,field_key', ignoreDuplicates: false });
        if (error) {
          console.warn(`[pipedrive] syncPipedriveFields upsert failed for ${entity}:`, error.message);
        } else {
          upserted += rows.length;
        }
      }
    } catch (err) {
      console.warn(`[pipedrive] syncPipedriveFields failed for ${entity} (non-fatal)`, err);
    }
  }
  return { upserted, calls };
}

// ---------------------------------------------------------------------------
// Stage / Label helpers
//
// O payload de deal do Pipedrive (/v1/recents, /v1/deals) so traz stage_id
// (numero) e label (STRING de IDs separados por virgula, ex "36,43"). O nome
// da etapa vive em pipedrive_stages; o nome do label vem de /v1/dealFields
// (field key='label', options[{id,label}]) e e por-conta. Estes helpers
// resolvem os nomes na hora do sync e mantem o dicionario pipedrive_deal_labels.
// ---------------------------------------------------------------------------

interface DealFieldOption {
  id: number | string;
  label: string;
  color?: string | null;
}

// fetchPipedriveLabelMap: busca /v1/dealFields, acha o campo key='label' e
// devolve Map(optionId(string) -> nome). Nao lanca: retorna map vazio se o
// campo/options nao existirem, para a resolucao degradar suavemente.
export async function fetchPipedriveLabelMap(
  apiKey: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const url = `https://api.pipedrive.com/v1/dealFields?api_token=${apiKey}&start=0&limit=500`;
    const { response } = await fetchWithRetry(url);
    const data = await response.json();
    const fields = (data?.data ?? []) as Array<{ key?: string; options?: DealFieldOption[] }>;
    const labelField = fields.find((f) => f.key === 'label');
    for (const option of labelField?.options ?? []) {
      if (option?.id != null) {
        map.set(option.id.toString(), option.label);
      }
    }
  } catch (error) {
    console.warn('[pipedrive] fetchPipedriveLabelMap failed; continuing without label names', error);
  }
  return map;
}

// fetchPipedriveLabelOptions: igual ao fetchPipedriveLabelMap mas devolve as
// options cruas (id/label/color), usadas para popular pipedrive_deal_labels.
export async function fetchPipedriveLabelOptions(
  apiKey: string,
): Promise<DealFieldOption[]> {
  try {
    const url = `https://api.pipedrive.com/v1/dealFields?api_token=${apiKey}&start=0&limit=500`;
    const { response } = await fetchWithRetry(url);
    const data = await response.json();
    const fields = (data?.data ?? []) as Array<{ key?: string; options?: DealFieldOption[] }>;
    const labelField = fields.find((f) => f.key === 'label');
    return (labelField?.options ?? []).filter((o) => o?.id != null);
  } catch (error) {
    console.warn('[pipedrive] fetchPipedriveLabelOptions failed', error);
    return [];
  }
}

// parseLabelIds: o campo label pode vir como string "36,43", um numero, ou
// null/vazio. Devolve um array de IDs (string), sem vazios.
export function parseLabelIds(raw: string | number | null | undefined): string[] {
  if (raw == null) return [];
  return raw
    .toString()
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
}

// resolveLabelNames: a partir dos IDs e do dicionario, devolve label_ids (IDs
// crus, ex "36,43") e label (nomes resolvidos, ex "FUP 3, Offer 20%"). Cai pro
// ID cru quando o map nao tem o nome (erro visivel, nao silencioso).
export function resolveLabelNames(
  ids: string[],
  map: Map<string, string>,
): { label_ids: string | null; label: string | null } {
  if (ids.length === 0) return { label_ids: null, label: null };
  return {
    label_ids: ids.join(',') || null,
    label: ids.map((id) => map.get(id) ?? id).join(', ') || null,
  };
}

// buildStageNameMap: le pipedrive_stages do cliente e devolve Map(stage_id ->
// nome). Permite resolver o nome da etapa sem chamada extra ao Pipedrive.
export async function buildStageNameMap(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  clientId: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const { data, error } = await supabase
    .from('pipedrive_stages')
    .select('pipedrive_id, name')
    .eq('client_id', clientId);
  if (error) {
    console.warn('[pipedrive] buildStageNameMap failed', error);
    return map;
  }
  for (const row of (data ?? []) as Array<{ pipedrive_id: string; name: string }>) {
    if (row?.pipedrive_id != null) map.set(row.pipedrive_id.toString(), row.name);
  }
  return map;
}

// buildLabelNameMapFromDb: le pipedrive_deal_labels do cliente e devolve
// Map(label_id -> nome). Usado por caminhos que preferem o dicionario do DB
// (ex: criacao manual de deal) em vez de bater no /v1/dealFields.
export async function buildLabelNameMapFromDb(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  clientId: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const { data, error } = await supabase
    .from('pipedrive_deal_labels')
    .select('pipedrive_id, name')
    .eq('client_id', clientId);
  if (error) {
    console.warn('[pipedrive] buildLabelNameMapFromDb failed', error);
    return map;
  }
  for (const row of (data ?? []) as Array<{ pipedrive_id: string; name: string }>) {
    if (row?.pipedrive_id != null) map.set(row.pipedrive_id.toString(), row.name);
  }
  return map;
}

// upsertLabelDictionary: grava as options de label em pipedrive_deal_labels
// (onConflict client_id,pipedrive_id). Aceita o Map (id->nome) ou as options
// cruas (com color). Nao lanca em erro de upsert; apenas loga.
export async function upsertLabelDictionary(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  clientId: string,
  options: Map<string, string> | DealFieldOption[],
): Promise<void> {
  const rows = Array.isArray(options)
    ? options.map((o) => ({
        client_id: clientId,
        pipedrive_id: o.id.toString(),
        name: o.label,
        color: o.color ?? null,
      }))
    : Array.from(options.entries()).map(([id, name]) => ({
        client_id: clientId,
        pipedrive_id: id,
        name,
      }));
  if (rows.length === 0) return;
  const { error } = await supabase
    .from('pipedrive_deal_labels')
    .upsert(rows, { onConflict: 'client_id,pipedrive_id', ignoreDuplicates: false });
  if (error) console.warn('[pipedrive] upsertLabelDictionary failed', error);
}

// ---------------------------------------------------------------------------
// Organization email backfill
//
// Organizacoes no Pipedrive nao tem campo de e-mail padrao: o e-mail mora num
// campo customizado (chave hex de 40 chars), com NOME variavel por cliente.
// Ao marcar uma reuniao vinculada a um deal, aproveitamos o e-mail informado
// para completar o cadastro da org SEM sobrescrever o que ja existe.
//
// Estrategia de descoberta do campo (auto-deteccao): mirror local
// pipedrive_fields -> fallback ao vivo GET /organizationFields, casando o nome
// com /^e-?mail$/i (cobre "Email" e "E-mail").
// ---------------------------------------------------------------------------

const ORG_EMAIL_NAME_RE = /^e-?mail$/i;

export type OrgEmailStatus =
  | 'already_registered'
  | 'saved'
  | 'skipped_no_field'
  | 'skipped_no_org'
  | 'skipped_blank_email'
  | 'error';

export interface BackfillOrgEmailArgs {
  // deno-lint-ignore no-explicit-any
  supabase: any;
  clientId: string;
  pipedriveApiKey: string;
  orgPipedriveId: number | string | null | undefined;
  email: string | null | undefined;
}

export interface BackfillOrgEmailResult {
  status: OrgEmailStatus;
  fieldKey?: string | null;
  error?: string | null;
}

// resolveOrgEmailFieldKey discovers the organization email field by name.
// It checks the local mirror first, then falls back to the live Pipedrive API.
export async function resolveOrgEmailFieldKey(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  clientId: string,
  pipedriveApiKey: string,
): Promise<string | null> {
  // 1. Mirror local.
  try {
    const { data: fields } = await supabase
      .from('pipedrive_fields')
      .select('field_key, name')
      .eq('client_id', clientId)
      .eq('entity', 'organization')
      .eq('is_custom', true);
    const list = (fields ?? []) as Array<{ field_key?: string; name?: string }>;
    const byName = list.find((f) => f.name && ORG_EMAIL_NAME_RE.test(f.name.trim()));
    if (byName?.field_key) return byName.field_key;
  } catch (err) {
    console.warn('[orgEmail] pipedrive_fields lookup failed (non-fatal)', err);
  }

  // 2. Fallback ao vivo.
  try {
    const res = await fetch(
      `https://api.pipedrive.com/v1/organizationFields?api_token=${pipedriveApiKey}&limit=500`,
    );
    const json = await res.json();
    if (json?.success && Array.isArray(json.data)) {
      const list = json.data as Array<{ key?: string; name?: string }>;
      const byName = list.find((f) => f.name && ORG_EMAIL_NAME_RE.test(f.name.trim()));
      if (byName?.key) return byName.key;
    }
  } catch (err) {
    console.error('[orgEmail] organizationFields lookup failed', err);
  }
  return null;
}

// backfillOrgEmail: le o valor atual do campo de e-mail da org direto do
// Pipedrive (fonte autoritativa) e so grava se estiver vazio. Nunca lanca:
// devolve sempre um status, para nao bloquear a marcacao da reuniao.
export async function backfillOrgEmail(
  args: BackfillOrgEmailArgs,
): Promise<BackfillOrgEmailResult> {
  const { supabase, clientId, pipedriveApiKey, orgPipedriveId, email } = args;

  if (orgPipedriveId == null || orgPipedriveId === '') return { status: 'skipped_no_org' };
  if (!email || !email.trim()) return { status: 'skipped_blank_email' };

  try {
    const fieldKey = await resolveOrgEmailFieldKey(supabase, clientId, pipedriveApiKey);
    if (!fieldKey) return { status: 'skipped_no_field', fieldKey: null };

    // Le o valor atual e autoritativo do Pipedrive.
    const getRes = await fetch(
      `https://api.pipedrive.com/v1/organizations/${orgPipedriveId}?api_token=${pipedriveApiKey}`,
    );
    const getJson = await getRes.json().catch(() => null);
    if (!getRes.ok || !getJson?.success || !getJson.data) {
      return { status: 'error', fieldKey, error: `GET organization failed (${getRes.status})` };
    }

    const current = getJson.data[fieldKey];
    const hasValue = current != null && String(current).trim() !== '';
    if (hasValue) return { status: 'already_registered', fieldKey };

    // Sem valor: grava (sem sobrescrever nada — o campo esta vazio).
    const putRes = await fetch(
      `https://api.pipedrive.com/v1/organizations/${orgPipedriveId}?api_token=${pipedriveApiKey}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [fieldKey]: email }),
      },
    );
    const putJson = await putRes.json().catch(() => null);
    if (!putRes.ok || !putJson?.success) {
      return { status: 'error', fieldKey, error: `PUT organization failed (${putRes.status})` };
    }

    // Atualiza o mirror local para imediatismo (nao-fatal; incremental reconcilia).
    try {
      const { data: orgRow } = await supabase
        .from('pipedrive_organizations')
        .select('id, custom_fields')
        .eq('client_id', clientId)
        .eq('pipedrive_id', String(orgPipedriveId))
        .maybeSingle();
      if (orgRow) {
        const merged = { ...((orgRow.custom_fields as Record<string, unknown> | null) ?? {}), [fieldKey]: email };
        await supabase
          .from('pipedrive_organizations')
          .update({ custom_fields: merged })
          .eq('id', orgRow.id);
      }
    } catch (err) {
      console.error('[orgEmail] mirror update failed (non-fatal)', err);
    }

    return { status: 'saved', fieldKey };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : 'unknown error' };
  }
}
