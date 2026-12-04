// Rotação e estoque de leads a partir da planilha "List Building - SalesOps".
//
// A planilha é a fonte da verdade do time: cada linha é um lead. A coluna de
// origem diz de onde ele veio (Rotação, Manual, Bot - NEW, Reactivation...), a
// coluna de elegibilidade diz a partir de quando ele pode ser usado de novo, e
// há uma coluna por conta guardando a DATA em que aquela conta usou o lead.
//
// Por conta, o check-out do dev responde:
//   VALIDADOS — todo lead que a conta consumiu na data (coluna da conta == a
//               data), com a meta diária ao lado.
//   BOT / ROTAÇÃO — os dois recortes de `validados` que o time acompanha. A
//               soma dos dois pode ser menor que o total: a diferença é
//               Manual/Reactivation, origens sem coluna própria.
//   ESTOQUE  — quantos leads a conta ainda pode puxar: já elegíveis na data e
//               nunca usados POR AQUELA conta (a coluna dela está vazia). Um
//               lead que a Harbor já usou continua valendo para a Cedar, por
//               isso o estoque é por conta e não um número único.
//
// O estoque é um retrato do momento: a planilha guarda só o estado atual de
// cada lead, não o histórico. Congelado no check-out, ele vale para aquele dia.
//
// Por que edge function e não direto do navegador: ler a planilha exige o
// refresh token do Google (drive_sync_auth) e o client secret, que só existem
// no servidor. O front chama esta função; a credencial nunca sai daqui.
//
// DUAS CREDENCIAIS POSSÍVEIS, nesta ordem (ver escolherCredencial):
//   1. sheets_sync_auth — cliente OAuth dedicado a planilhas, autorizado em
//      lead-rotation-oauth por quem tem o arquivo. É a que vale.
//   2. drive_sync_auth — a conta do espelho de documentos (demo@example.com).
//      Rede de segurança para a leitura não parar entre o deploy e a
//      autorização da primeira; assim que ela existir, assume sozinha.
//
// DOIS CAMINHOS DE LEITURA, nesta ordem:
//   1. Sheets API — estruturada, é a certa. Exige a API habilitada no projeto
//      do Google Cloud a que a credencial pertence.
//   2. Export CSV do Drive — funciona sem habilitar nada, porque usa o mesmo
//      endpoint de download que o Drive já autoriza, e respeita o gid da aba.
// A resposta traz `via` e `credencial` para não haver dúvida sobre qual par
// respondeu numa dada chamada.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// Credencial dedicada a planilhas (autorizada em lead-rotation-oauth).
const SHEETS_CLIENT_ID = Deno.env.get('SHEETS_CLIENT_ID');
const SHEETS_CLIENT_SECRET = Deno.env.get('SHEETS_CLIENT_SECRET');
// Credencial do espelho de documentos no Drive — usada só como rede de
// segurança enquanto a de planilhas não estiver autorizada.
const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const SHEET_ID = Deno.env.get('LEAD_ROTATION_SHEET_ID')?.trim();
const configuredSheetGid = Deno.env.get('LEAD_ROTATION_SHEET_GID');
const SHEET_GID = configuredSheetGid ? Number(configuredSheetGid) : Number.NaN;

// Cabeçalhos da planilha. Resolvemos por NOME (não por posição) para uma coluna
// nova inserida no meio não desalinhar tudo silenciosamente.
const COL_ORIGEM = 'Bot - NEW, Manual ou Reaproveitamento?';
const COL_ELEGIVEL = 'Elegível a partir de';
const CONTAS = ['Northstar', 'Cedar', 'Harbor', 'Summit'];

// Origens (coluna E). "Rotação" e "Manual" são valores exatos; bot casa por
// prefixo porque a planilha tem variantes raras além de "Bot - NEW" ("Bot",
// "Bot - reactivation"). O que não cair em nenhuma das três vira `outros`
// (Reaproveitamento, Reactivation, origem em branco) — sem essa quarta gaveta
// as partes não fechariam com o total em ~1 a cada 4 dias.
const ORIGEM_ROTACAO = 'rotação';
const ORIGEM_MANUAL = 'manual';
const ORIGEM_BOT = /^bot\b/;

// Meta diária de leads validados por conta. Mora aqui para ser a única fonte:
// o total da métrica é a soma destas, e o front não redefine nada.
const METAS: Record<string, number> = Object.fromEntries(
  CONTAS.map((conta) => [conta, 25]),
);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const ehDataISO = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

interface Credencial {
  /** Tabela onde o token vive — também identifica qual credencial é. */
  tabela: 'sheets_sync_auth' | 'drive_sync_auth';
  clientId: string;
  clientSecret: string;
  auth: GoogleAuth;
}

interface GoogleAuth {
  access_token: string | null;
  refresh_token: string | null;
  expires_at: string | null;
}

interface GoogleTokenResponse {
  access_token: string;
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
 * Qual credencial usar. A de planilhas é a certa: cliente OAuth próprio, escopo
 * só de leitura de planilhas, autorizado por quem tem o arquivo. A do Drive
 * fica como rede de segurança para a leitura não parar entre o deploy e a
 * autorização — assim que alguém autorizar a nova, ela assume sozinha.
 */
async function escolherCredencial(supabase: SupabaseClient): Promise<Credencial> {
  if (SHEETS_CLIENT_ID && SHEETS_CLIENT_SECRET) {
    const { data } = await supabase
      .from('sheets_sync_auth').select('*').eq('id', true).maybeSingle();
    if (isGoogleAuth(data) && data.refresh_token) {
      return {
        tabela: 'sheets_sync_auth',
        clientId: SHEETS_CLIENT_ID,
        clientSecret: SHEETS_CLIENT_SECRET,
        auth: data,
      };
    }
  }
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) {
    const { data } = await supabase
      .from('drive_sync_auth').select('*').eq('id', true).maybeSingle();
    if (isGoogleAuth(data) && data.refresh_token) {
      return {
        tabela: 'drive_sync_auth',
        clientId: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
        auth: data,
      };
    }
  }
  throw new Error(
    'Nenhuma conta do Google autorizada. Abra /functions/v1/lead-rotation-oauth e autorize com a conta que tem a planilha.',
  );
}

/** Access token válido, renovando pelo refresh quando faltar menos de um minuto. */
async function tokenValido(supabase: SupabaseClient, cred: Credencial): Promise<string> {
  const { auth } = cred;
  if (!auth.refresh_token) throw new Error('Credencial sem refresh token');
  const expira = auth.expires_at ? new Date(auth.expires_at).getTime() : 0;
  if (auth.access_token && expira > Date.now() + 60_000) return auth.access_token;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cred.clientId,
      client_secret: cred.clientSecret,
      refresh_token: auth.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json() as GoogleTokenResponse;
  if (!res.ok) {
    // invalid_grant quase sempre significa uma destas: o acesso foi revogado na
    // conta do Google, ou a tela de consentimento do projeto está em "Testing",
    // onde o refresh token expira em 7 dias.
    throw new Error(`Renovação do token falhou: ${data.error_description || data.error}`);
  }

  if (!data.access_token) throw new Error('Renovação do token não retornou access_token');
  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString();
  await supabase.from(cred.tabela)
    .update({ access_token: data.access_token, expires_at: expiresAt })
    .eq('id', true);
  return data.access_token;
}

// --- Rota 1: Sheets API ----------------------------------------------------

async function sheetsFetch(token: string, url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const data: unknown = await res.json();
  if (!res.ok) {
    const message = isRecord(data) && isRecord(data.error) && typeof data.error.message === 'string'
      ? data.error.message
      : res.statusText;
    throw new Error(message);
  }
  return data;
}

async function lerViaSheetsApi(token: string): Promise<{ aba: string; linhas: string[][] }> {
  // A API de valores trabalha com o NOME da aba, não com o gid.
  const meta = await sheetsFetch(
    token,
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}?fields=sheets(properties(sheetId,title))`,
  );
  const sheets = isRecord(meta) && Array.isArray(meta.sheets) ? meta.sheets : [];
  const alvo = sheets.find((sheet) =>
    isRecord(sheet) && isRecord(sheet.properties) && sheet.properties.sheetId === SHEET_GID);
  if (!isRecord(alvo) || !isRecord(alvo.properties) || typeof alvo.properties.title !== 'string') {
    throw new Error(`Aba gid=${SHEET_GID} não encontrada.`);
  }
  const aba = alvo.properties.title;

  const valores = await sheetsFetch(
    token,
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/` +
      `${encodeURIComponent(`${aba}!A1:Z`)}?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`,
  );
  const rows = isRecord(valores) && Array.isArray(valores.values) ? valores.values : [];
  const linhas = rows
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) => row.map((cell) => String(cell ?? '')));
  return { aba, linhas };
}

// --- Rota 2: export CSV ----------------------------------------------------

/** CSV no padrão RFC4180: aspas duplicadas escapam aspas, campo pode conter quebra de linha. */
function parseCsv(texto: string): string[][] {
  const linhas: string[][] = [];
  let campo = '';
  let linha: string[] = [];
  let dentroDeAspas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentroDeAspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; }
        else dentroDeAspas = false;
      } else campo += c;
      continue;
    }
    if (c === '"') { dentroDeAspas = true; continue; }
    if (c === ',') { linha.push(campo); campo = ''; continue; }
    if (c === '\r') continue;
    if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; continue; }
    campo += c;
  }
  if (campo !== '' || linha.length > 0) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

async function lerViaExportCsv(token: string): Promise<{ aba: string; linhas: string[][] }> {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${SHEET_GID}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    throw new Error(
      `Export CSV falhou (${res.status}). Confirme que a planilha está compartilhada com a conta conectada no Drive.`,
    );
  }
  return { aba: `gid=${SHEET_GID}`, linhas: parseCsv(await res.text()) };
}

// --- Agregação -------------------------------------------------------------

interface ContaVM {
  conta: string;
  /** Todo lead que a conta consumiu no dia, qualquer origem. */
  validados: number;
  meta: number;
  /** Recortes de `validados` por origem. Os quatro somados fecham exatamente
   *  com `validados` — é o que permite conferir a conta na tela. */
  bot: number;
  rotacao: number;
  manual: number;
  outros: number;
  estoque: number;
}

function agregar(linhas: string[][], data: string) {
  const cabecalho = linhas[0] ?? [];
  const idx = (nome: string) => {
    const i = cabecalho.indexOf(nome);
    if (i < 0) throw new Error(`Coluna "${nome}" não encontrada na planilha.`);
    return i;
  };

  const iOrigem = idx(COL_ORIGEM);
  const iElegivel = idx(COL_ELEGIVEL);
  const iConta = new Map(CONTAS.map((c) => [c, idx(c)]));

  const celula = (linha: string[], i: number) => (linha[i] ?? '').trim();

  const contas: ContaVM[] = CONTAS.map((conta) => ({
    conta,
    validados: 0,
    meta: METAS[conta] ?? 0,
    bot: 0,
    rotacao: 0,
    manual: 0,
    outros: 0,
    estoque: 0,
  }));
  const porConta = new Map(contas.map((c) => [c.conta, c]));

  for (const linha of linhas.slice(1)) {
    const origem = celula(linha, iOrigem).toLowerCase();
    const ehRotacao = origem === ORIGEM_ROTACAO;
    const ehManual = origem === ORIGEM_MANUAL;
    const ehBot = ORIGEM_BOT.test(origem);
    const elegivel = celula(linha, iElegivel);
    // Lead liberado: a data de elegibilidade já passou na data de referência.
    // Sem data válida não dá para afirmar que está liberado, então fica fora.
    const liberado = ehDataISO(elegivel) && elegivel <= data;

    for (const conta of CONTAS) {
      const usoDaConta = celula(linha, iConta.get(conta)!);
      const vm = porConta.get(conta)!;
      if (usoDaConta === data) {
        vm.validados += 1;
        // Gavetas exclusivas e exaustivas: bot + rotacao + manual + outros
        // sempre soma validados.
        if (ehBot) vm.bot += 1;
        else if (ehRotacao) vm.rotacao += 1;
        else if (ehManual) vm.manual += 1;
        else vm.outros += 1;
      }
      if (liberado && usoDaConta === '') vm.estoque += 1;
    }
  }

  // Da maior meta para a menor, e o realizado desempata: a leitura de cima para
  // baixo passa a acompanhar o peso de cada conta.
  contas.sort((a, b) => b.meta - a.meta || b.validados - a.validados);

  return {
    data,
    contas,
    totalValidados: contas.reduce((s, c) => s + c.validados, 0),
    totalMeta: contas.reduce((s, c) => s + c.meta, 0),
    linhasLidas: Math.max(linhas.length - 1, 0),
  };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    if (!SHEET_ID || !Number.isSafeInteger(SHEET_GID) || SHEET_GID < 0) {
      return json({
        error: 'Configure LEAD_ROTATION_SHEET_ID and LEAD_ROTATION_SHEET_GID to enable this integration.',
      }, 503);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const cred = await escolherCredencial(supabase);

    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const data: string = typeof body.date === 'string' && ehDataISO(body.date)
      ? body.date
      : new Date().toISOString().slice(0, 10);

    const token = await tokenValido(supabase, cred);

    let via = 'sheets-api';
    let leitura: { aba: string; linhas: string[][] };
    try {
      leitura = await lerViaSheetsApi(token);
    } catch (eSheets) {
      via = 'export-csv';
      try {
        leitura = await lerViaExportCsv(token);
      } catch (eCsv) {
        // Os dois caminhos falharam: devolvemos as duas causas, senão fica
        // impossível saber se é permissão ou API desabilitada.
        return json({
          error: 'Não foi possível ler a planilha pelos dois caminhos.',
          sheetsApi: String((eSheets as Error).message ?? eSheets),
          exportCsv: String((eCsv as Error).message ?? eCsv),
        }, 502);
      }
    }

    // Modo diagnóstico: cabeçalho + amostra crus, para conferir a planilha sem
    // precisar de outro deploy quando alguma coluna mudar de nome.
    if (body.preview) {
      return json({
        via,
        credencial: cred.tabela,
        aba: leitura.aba,
        totalLinhas: leitura.linhas.length,
        cabecalho: leitura.linhas[0] ?? [],
        amostra: leitura.linhas.slice(1, 1 + Number(body.limit ?? 10)),
      });
    }

    return json({ via, credencial: cred.tabela, aba: leitura.aba, ...agregar(leitura.linhas, data) });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
