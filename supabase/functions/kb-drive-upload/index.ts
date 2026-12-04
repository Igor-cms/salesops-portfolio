// Sobe material para a Knowledge Base pela plataforma.
//
// O arquivo vai para o mesmo Drive de onde a base é lida — uma fonte só. Quem
// escreve é a credencial da INSTALAÇÃO, não a conta Google de quem está
// subindo: as pessoas não precisam ter acesso de escrita ao Drive, e a maioria
// nem tem conta lá. A autoria real fica em knowledge_files.uploaded_by.
//
// Recebe multipart/form-data com os campos `file` e `categoria`.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsHeaders,
  driveFetch,
  pastaFilha,
  PASTA_KB,
  tokenKb,
} from "../_shared/kbDrive.ts";

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const TAMANHO_MAX_MB = 100;

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    // Qualquer pessoa interna autenticada pode adicionar material — decisão de
    // produto. O que não pode é anônimo: sem saber quem subiu, a base vira
    // depósito sem dono.
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: userData } = await supabase.auth.getUser(jwt);
    const userId = userData?.user?.id;
    if (!userId) return json({ error: 'não autenticado' }, 401);

    const token = await tokenKb(supabase);
    if (!token) return json({ error: 'Knowledge Base ainda não conectada ao Drive' }, 409);
    if (!PASTA_KB) return json({ error: 'DRIVE_KB_FOLDER_ID não configurado' }, 500);

    const form = await req.formData();
    const arquivo = form.get('file');
    const categoria = (form.get('categoria') as string | null)?.trim() || null;

    if (!(arquivo instanceof File)) return json({ error: 'arquivo não enviado' }, 400);
    if (arquivo.size > TAMANHO_MAX_MB * 1024 * 1024) {
      return json({ error: `Arquivo muito grande (máx. ${TAMANHO_MAX_MB}MB)` }, 413);
    }

    // Sem categoria o arquivo fica na raiz, que é como o sync trata "sem
    // categoria" — os dois lados precisam concordar, senão o próximo sync
    // moveria o arquivo de categoria sozinho.
    const pastaDestino = categoria
      ? await pastaFilha(token, PASTA_KB, categoria)
      : PASTA_KB;

    const limite = '-------314159265358979323846';
    const meta = JSON.stringify({ name: arquivo.name, parents: [pastaDestino] });
    const mime = arquivo.type || 'application/octet-stream';
    const corpo = new Blob([
      `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`,
      `--${limite}\r\nContent-Type: ${mime}\r\n\r\n`,
      arquivo,
      `\r\n--${limite}--`,
    ]);

    const criado = await (await driveFetch(
      token,
      'https://www.googleapis.com/upload/drive/v3/files' +
        '?uploadType=multipart&supportsAllDrives=true' +
        '&fields=id,name,mimeType,size,modifiedTime,webViewLink',
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
        body: corpo,
      },
    )).json();

    // Cataloga na hora, em vez de esperar a próxima varredura: quem acabou de
    // subir espera ver o arquivo na lista, não daqui a meia hora.
    const { error } = await supabase.from('knowledge_files').upsert({
      drive_file_id: criado.id,
      name: criado.name,
      categoria,
      mime_type: criado.mimeType,
      size_bytes: criado.size ? Number(criado.size) : arquivo.size,
      web_view_link: criado.webViewLink ?? null,
      modified_at: criado.modifiedTime ?? new Date().toISOString(),
      uploaded_by: userId,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'drive_file_id' });
    if (error) throw error;

    return json({ ok: true, drive_file_id: criado.id, name: criado.name });
  } catch (err) {
    console.error('[kb-upload] erro:', err);
    const msg = err instanceof Error ? err.message : String(err);
    return json({ error: msg }, 500);
  }
});
