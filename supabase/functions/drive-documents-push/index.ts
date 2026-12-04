// Espelha no Google Drive os documentos que entram na plataforma.
//
// Consome drive_document_outbox, que o trigger de financial_documents alimenta.
// Direção única: nada do Drive volta para cá.
//
// Roda no cron a cada 10 minutos (ver migration 20260810120000) e também pode
// ser chamado à mão pelo botão do Financeiro, para quem não quer esperar.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Pasta de RH no Drive. É a ÚNICA coisa que precisa ser informada: as três
// subpastas abaixo são procuradas por nome dentro dela e criadas se faltarem.
// Pedir um id só, em vez de três, tira do caminho o erro mais provável na
// configuração — trocar a ordem dos ids e mandar contrato para a pasta de
// notas fiscais.
const PASTA_RH = Deno.env.get('DRIVE_RH_FOLDER_ID') ?? '';

const SUBPASTAS: Record<string, string> = {
  contrato_trabalho:     'Contratos',
  nota_fiscal:           'Notas fiscais',
  comprovante_pagamento: 'Comprovantes',
};

const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const AREAS: Record<string, string> = { comercial: 'Comercial', tech: 'Tech' };

const MAX_TENTATIVAS = 5;
const LOTE = 25;

interface GoogleAuth {
  access_token: string | null;
  refresh_token: string;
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
    && typeof value.refresh_token === 'string'
    && (typeof value.access_token === 'string' || value.access_token === null)
    && (typeof value.expires_at === 'string' || value.expires_at === null);
}

interface FinancialDocument {
  id: string;
  type: 'contrato_trabalho' | 'nota_fiscal' | 'comprovante_pagamento';
  file_path: string;
  file_type: string | null;
  reference_month: string | null;
  user_id: string;
  drive_file_id: string | null;
}

interface PushResult {
  documento: string;
  arquivo?: string;
  erro?: string;
}

/** Tira só o que o sistema de arquivos recusa. Acento fica: o padrão da pasta usa. */
function nomeSeguro(s: string): string {
  return s.replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}

function extensaoDe(filePath: string): string {
  const base = filePath.split('/').pop() ?? '';
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i) : '';
}

// ---------------------------------------------------------------------------
// Google
// ---------------------------------------------------------------------------

/** Access token válido, renovando pelo refresh quando faltar menos de um minuto. */
async function tokenValido(supabase: SupabaseClient, auth: GoogleAuth): Promise<string> {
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
  const data = await res.json() as GoogleTokenResponse;
  if (!res.ok) {
    // invalid_grant quase sempre significa uma destas: o acesso foi revogado na
    // conta do Google, ou a tela de consentimento do projeto está em "Testing",
    // onde o refresh token expira em 7 dias.
    throw new Error(`Renovação do token falhou: ${data.error_description || data.error}`);
  }

  if (!data.access_token) throw new Error('Renovação do token não retornou access_token');
  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString();
  await supabase.from('drive_sync_auth')
    .update({ access_token: data.access_token, expires_at: expiresAt })
    .eq('id', true);
  return data.access_token;
}

async function driveFetch(token: string, url: string, init: RequestInit = {}) {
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

/** Acha a subpasta pelo nome; cria se não existir. */
async function pastaFilha(token: string, paiId: string, nome: string): Promise<string> {
  const nomeEscapado = nome.replace(/'/g, "\\'");
  const q = [
    `'${paiId}' in parents`,
    `name = '${nomeEscapado}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    'trashed = false',
  ].join(' and ');

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', q);
  url.searchParams.set('fields', 'files(id,name)');
  url.searchParams.set('pageSize', '10');

  const achou = await (await driveFetch(token, url.toString())).json();
  if (achou.files?.length) return achou.files[0].id;

  const criada = await (await driveFetch(token, 'https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: nome,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [paiId],
    }),
  })).json();
  return criada.id;
}

/** Sobe (ou substitui) o arquivo e devolve o id no Drive. */
async function subirArquivo(
  token: string,
  opts: { nome: string; pastaId: string; conteudo: Blob; mime: string; substituirId?: string | null },
): Promise<string> {
  const { nome, pastaId, conteudo, mime, substituirId } = opts;

  // Substituição envia só o conteúdo: mexer em 'parents' num PATCH exigiria
  // addParents/removeParents, e o arquivo já está na pasta certa.
  if (substituirId) {
    const res = await driveFetch(
      token,
      `https://www.googleapis.com/upload/drive/v3/files/${substituirId}?uploadType=media`,
      { method: 'PATCH', headers: { 'Content-Type': mime }, body: conteudo },
    );
    return (await res.json()).id ?? substituirId;
  }

  // Multipart montado como Blob de partes: o Blob aceita string e binário lado
  // a lado, o que evita concatenar buffers na mão só para grudar o cabeçalho.
  const limite = '-------314159265358979323846';
  const meta = JSON.stringify({ name: nome, parents: [pastaId] });
  const corpo = new Blob([
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
    `--${limite}\r\nContent-Type: ${mime}\r\n\r\n`,
    conteudo,
    `\r\n--${limite}--`,
  ]);

  const res = await driveFetch(
    token,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
      body: corpo,
    },
  );
  return (await res.json()).id;
}

// ---------------------------------------------------------------------------
// Nome e destino de cada documento
// ---------------------------------------------------------------------------

/**
 * Onde o arquivo mora e como se chama, seguindo o padrão que já existe na pasta.
 *
 *   Contratos/       {Nome} - Contrato de Serviços - SalesOps - {Área} - Assinado.pdf
 *   Notas fiscais/   {Nome}/{Ano}/07. Julho - {Nome}.pdf
 *   Comprovantes/    {Nome}/{Ano}/07. Julho - {Nome}.pdf
 *
 * O número do mês leva zero à esquerda — sem ele, "10. Outubro" cai entre
 * "1. Janeiro" e "2. Fevereiro" na ordenação do Drive, que é alfabética.
 * A pasta por ano evita a colisão de julho/2026 com julho/2027 sem precisar
 * carregar o ano no nome do arquivo.
 */
async function destinoDe(
  token: string,
  doc: FinancialDocument,
  nomePessoa: string,
  area: string | null,
): Promise<{ pastaId: string; nomeArquivo: string }> {
  // Achada por nome dentro da pasta de RH; criada se ainda não existir.
  const raiz = await pastaFilha(token, PASTA_RH, SUBPASTAS[doc.type]);
  const ext = extensaoDe(doc.file_path);
  const pessoa = nomeSeguro(nomePessoa);

  if (doc.type === 'contrato_trabalho') {
    // Pasta plana: um contrato por pessoa, sem subpasta.
    const areaLabel = AREAS[area ?? ''] ?? 'Comercial';
    return {
      pastaId: raiz,
      nomeArquivo: `${pessoa} - Contrato de Serviços - SalesOps - ${areaLabel} - Assinado${ext}`,
    };
  }

  if (!doc.reference_month) {
    throw new Error('documento mensal sem competência definida');
  }
  const [ano, mes] = doc.reference_month.split('-');
  const idxMes = Number(mes) - 1;
  if (idxMes < 0 || idxMes > 11) throw new Error(`competência inválida: ${doc.reference_month}`);

  const pastaPessoa = await pastaFilha(token, raiz, pessoa);
  const pastaAno = await pastaFilha(token, pastaPessoa, ano);

  return {
    pastaId: pastaAno,
    nomeArquivo: `${mes}. ${MESES[idxMes]} - ${pessoa}${ext}`,
  };
}

// ---------------------------------------------------------------------------

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const { data: authData } = await supabase
      .from('drive_sync_auth').select('*').eq('id', true).maybeSingle();

    const auth = isGoogleAuth(authData) ? authData : null;
    if (!auth) {
      // Sem conta conectada não é erro: é a instalação ainda não configurada.
      return new Response(JSON.stringify({ conectado: false, processados: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Conta conectada mas sem pasta configurada: falhar aqui, uma vez, é melhor
    // do que deixar cada documento da fila queimar uma tentativa para descobrir
    // a mesma coisa.
    if (!PASTA_RH) {
      return new Response(JSON.stringify({
        conectado: true,
        processados: 0,
        error: 'DRIVE_RH_FOLDER_ID não configurado',
      }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const token = await tokenValido(supabase, auth);

    const { data: fila } = await supabase
      .from('drive_document_outbox')
      .select('id, document_id, attempts')
      .in('status', ['pending', 'error'])
      .lt('attempts', MAX_TENTATIVAS)
      .order('created_at', { ascending: true })
      .limit(LOTE);

    // Para com folga antes do teto de 150s da edge function; o que sobrar sai
    // na próxima rodada do cron.
    const prazo = Date.now() + 110_000;
    const resultados: PushResult[] = [];
    // Conta TUDO que saiu da fila, inclusive o que foi pulado — sem isso, um
    // documento apagado faria o retorno dizer que ainda há trabalho sobrando.
    let tratados = 0;

    for (const item of fila ?? []) {
      if (Date.now() > prazo) break;
      tratados++;

      const falhar = async (msg: string) => {
        await supabase.from('drive_document_outbox').update({
          status: 'error',
          attempts: item.attempts + 1,
          error_message: msg.slice(0, 500),
          processed_at: new Date().toISOString(),
        }).eq('id', item.id);
        resultados.push({ documento: item.document_id, erro: msg });
      };

      try {
        const { data: doc } = await supabase
          .from('financial_documents')
          .select('id, type, file_path, file_type, reference_month, user_id, drive_file_id')
          .eq('id', item.document_id)
          .maybeSingle();

        if (!doc) {
          // Documento apagado entre a fila e agora: não é falha, não há o que subir.
          await supabase.from('drive_document_outbox').update({
            status: 'skipped',
            error_message: 'documento não existe mais',
            processed_at: new Date().toISOString(),
          }).eq('id', item.id);
          continue;
        }

        // O nome do contrato vem da ficha (nome_completo), que é o nome que a
        // pessoa usa em documento — full_name do perfil é o nome de usuário e
        // pode ser só o primeiro nome.
        const [{ data: ficha }, { data: perfil }] = await Promise.all([
          supabase.from('contract_drafts')
            .select('nome_completo, role').eq('profile_id', doc.user_id).maybeSingle(),
          supabase.from('profiles')
            .select('full_name, email').eq('id', doc.user_id).maybeSingle(),
        ]);

        const nomePessoa =
          ficha?.nome_completo?.trim() ||
          perfil?.full_name?.trim() ||
          perfil?.email?.split('@')[0];
        if (!nomePessoa) {
          await falhar('pessoa sem nome cadastrado');
          continue;
        }

        const { pastaId, nomeArquivo } = await destinoDe(token, doc, nomePessoa, ficha?.role ?? null);

        const { data: arquivo, error: erroDownload } = await supabase
          .storage.from('financial-documents').download(doc.file_path);
        if (erroDownload || !arquivo) {
          await falhar(`arquivo não encontrado no storage: ${erroDownload?.message ?? 'vazio'}`);
          continue;
        }

        const driveId = await subirArquivo(token, {
          nome: nomeArquivo,
          pastaId,
          conteudo: arquivo,
          mime: doc.file_type || 'application/octet-stream',
          substituirId: doc.drive_file_id,
        });

        await supabase.from('financial_documents')
          .update({ drive_file_id: driveId }).eq('id', doc.id);
        await supabase.from('drive_document_outbox').update({
          status: 'done',
          attempts: item.attempts + 1,
          error_message: null,
          processed_at: new Date().toISOString(),
        }).eq('id', item.id);

        resultados.push({ documento: doc.id, arquivo: nomeArquivo });
      } catch (e) {
        await falhar(e instanceof Error ? e.message : String(e));
      }
    }

    // Lote cheio ou prazo estourado: provavelmente ainda há fila esperando a
    // próxima rodada do cron.
    const restantes = tratados < (fila?.length ?? 0) || (fila?.length ?? 0) === LOTE;
    return new Response(JSON.stringify({
      conectado: true,
      processados: resultados.filter((r) => !r.erro).length,
      erros: resultados.filter((r) => r.erro).length,
      restantes,
      resultados,
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error('[drive-push] erro:', err);
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
