// Varre a pasta da Knowledge Base no Drive e atualiza o catálogo.
//
// Só metadados: nome, categoria, tipo, tamanho e o link do visualizador. O
// conteúdo nunca é baixado — quem abre o arquivo vai para o Drive, que já tem
// visualizador melhor do que qualquer coisa que a gente escreveria.
//
// Estrutura esperada na pasta:
//   RAIZ/                      -> arquivos soltos ficam sem categoria
//   RAIZ/<Categoria>/          -> subpasta de 1º nível vira categoria
//   RAIZ/<Categoria>/<sub>/    -> mais fundo, herda a categoria do 1º nível
//
// Roda no cron a cada 30 minutos (migration 20260810160000).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsHeaders,
  listarPasta,
  MIME_PASTA,
  PASTA_KB,
  tokenKb,
  type DriveItem,
} from "../_shared/kbDrive.ts";

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

// Atalhos do Drive apontam para outro arquivo; catalogar os dois deixaria o
// mesmo material aparecendo duas vezes na lista.
const MIME_ATALHO = 'application/vnd.google-apps.shortcut';

interface Achado {
  item: DriveItem;
  categoria: string | null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const token = await tokenKb(supabase);
    if (!token) {
      // Instalação ainda não configurada não é erro — é o estado inicial.
      return new Response(JSON.stringify({ conectado: false, catalogados: 0 }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!PASTA_KB) {
      return new Response(JSON.stringify({
        conectado: true,
        catalogados: 0,
        error: 'DRIVE_KB_FOLDER_ID não configurado',
      }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Para com folga antes do teto de 150s da edge function.
    const prazo = Date.now() + 110_000;
    let completou = true;

    const achados: Achado[] = [];
    // Fila de pastas a visitar, cada uma carregando a categoria herdada.
    const fila: Array<{ id: string; categoria: string | null }> = [
      { id: PASTA_KB, categoria: null },
    ];
    // Guarda contra atalho circular de pasta, que faria a varredura girar sem fim.
    const visitadas = new Set<string>();

    while (fila.length) {
      if (Date.now() > prazo) {
        completou = false;
        break;
      }
      const atual = fila.shift()!;
      if (visitadas.has(atual.id)) continue;
      visitadas.add(atual.id);

      const filhos = await listarPasta(token, atual.id);
      for (const item of filhos) {
        if (item.mimeType === MIME_PASTA) {
          // Subpasta da raiz nomeia a categoria; mais fundo, herda a de cima.
          fila.push({ id: item.id, categoria: atual.categoria ?? item.name });
          continue;
        }
        if (item.mimeType === MIME_ATALHO) continue;
        achados.push({ item, categoria: atual.categoria });
      }
    }

    // Upsert por drive_file_id: rodar de novo atualiza em vez de duplicar.
    if (achados.length) {
      const linhas = achados.map(({ item, categoria }) => ({
        drive_file_id: item.id,
        name: item.name,
        categoria,
        mime_type: item.mimeType,
        size_bytes: item.size ? Number(item.size) : null,
        web_view_link: item.webViewLink ?? null,
        modified_at: item.modifiedTime ?? null,
        updated_at: new Date().toISOString(),
      }));

      // Em blocos: uma pasta grande estouraria o limite de tamanho do payload.
      for (let i = 0; i < linhas.length; i += 200) {
        const { error } = await supabase
          .from('knowledge_files')
          .upsert(linhas.slice(i, i + 200), { onConflict: 'drive_file_id' });
        if (error) throw error;
      }
    }

    // Remoção só quando a varredura terminou inteira. Se parou pelo prazo, o
    // que não foi visto ainda não é o que sumiu — apagar aqui esvaziaria o
    // catálogo a cada sync interrompido.
    let removidos = 0;
    if (completou) {
      const vistos = new Set(achados.map((a) => a.item.id));
      const { data: catalogo } = await supabase
        .from('knowledge_files')
        .select('id, drive_file_id');

      const sumiram = (catalogo ?? [])
        .filter((r: { drive_file_id: string }) => !vistos.has(r.drive_file_id))
        .map((r: { id: string }) => r.id);

      if (sumiram.length) {
        const { error } = await supabase.from('knowledge_files').delete().in('id', sumiram);
        if (error) throw error;
        removidos = sumiram.length;
      }

      await supabase.from('kb_drive_auth')
        .update({ last_sync_at: new Date().toISOString() })
        .eq('id', true);
    }

    return new Response(JSON.stringify({
      conectado: true,
      catalogados: achados.length,
      removidos,
      completou,
      categorias: [...new Set(achados.map((a) => a.categoria).filter(Boolean))],
    }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    console.error('[kb-sync] erro:', err);
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
