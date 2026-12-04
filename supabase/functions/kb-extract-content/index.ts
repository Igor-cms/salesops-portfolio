// Baixa o TEXTO dos arquivos da Knowledge Base e guarda em knowledge_files.
//
// O kb-drive-sync cataloga (nome, tipo, link) mas nunca baixa conteúdo — o que
// bastava para a pessoa abrir no Drive, e não bastava para a IA escrever copy.
// Esta função fecha essa lacuna: os arquivos da base são markdown puro
// (41 arquivos, 0,48 MB), então dá para baixar direto com alt=media, sem
// export nem parser.
//
// Idempotente: só rebaixa o que mudou no Drive desde a última extração.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, driveFetch, tokenKb } from "../_shared/kbDrive.ts";

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Só formatos que já são texto. Docs/PDF exigiriam export/parser e hoje não
// existem na pasta; quando existirem, tratar aqui explicitamente.
const MIMES_TEXTO = [
  'text/markdown', 'text/plain', 'text/csv', 'application/json', 'text/x-markdown',
];

// Teto por arquivo: a base inteira tem 0,48 MB, então 400k caracteres é folga
// larga e ainda protege contra alguém jogar um dump gigante na pasta.
const MAX_CHARS = 400_000;

interface PendingKnowledgeFile {
  id: string;
  drive_file_id: string;
  name: string;
  modified_at: string | null;
  content_synced_at: string | null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const token = await tokenKb(supabase);
    if (!token) {
      return new Response(JSON.stringify({ conectado: false, extraidos: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: arquivos, error } = await supabase
      .from('knowledge_files')
      .select('id, drive_file_id, name, mime_type, modified_at, content_synced_at')
      .in('mime_type', MIMES_TEXTO)
      .limit(500);
    if (error) throw error;

    // Rebaixa só o que mudou: sem isso, cada rodada do cron puxaria os 41.
    const pendentes = ((arquivos || []) as PendingKnowledgeFile[]).filter((a) =>
      !a.content_synced_at ||
      (a.modified_at && new Date(a.modified_at) > new Date(a.content_synced_at)));

    const prazo = Date.now() + 110_000; // teto de 150s da edge function
    let extraidos = 0;
    let falhas = 0;
    let completou = true;

    for (const arq of pendentes) {
      if (Date.now() > prazo) { completou = false; break; }
      try {
        const res = await driveFetch(
          token,
          `https://www.googleapis.com/drive/v3/files/${arq.drive_file_id}?alt=media&supportsAllDrives=true`,
        );
        const texto = (await res.text()).slice(0, MAX_CHARS);
        const { error: upErr } = await supabase
          .from('knowledge_files')
          .update({
            content_text: texto,
            content_chars: texto.length,
            content_synced_at: new Date().toISOString(),
          })
          .eq('id', arq.id);
        if (upErr) throw upErr;
        extraidos++;
      } catch (e) {
        // Um arquivo problemático não pode derrubar a rodada inteira.
        console.error(`kb-extract-content falhou em ${arq.name}:`, e);
        falhas++;
      }
    }

    return new Response(JSON.stringify({
      conectado: true,
      candidatos: pendentes.length,
      extraidos,
      falhas,
      completou,
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('kb-extract-content error:', error);
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : 'erro interno',
    }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
