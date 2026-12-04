// Visualizador de documento por cima do modal que o chamou.
//
// Antes, abrir uma NF ou um contrato jogava a pessoa numa aba nova e o contexto
// da ficha se perdia. Aqui o arquivo aparece sobreposto e fechar devolve
// exatamente para onde estava — inclusive com a edição não salva intacta, já
// que a ficha continua montada por baixo.
import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, ExternalLink, FileQuestion, Loader2 } from 'lucide-react';

export interface ViewerDoc {
  name: string;
  filePath: string;
}

// PDF e imagem o navegador desenha embutido; o resto (zip, docx…) ele não
// exibe inline, então oferecemos download em vez de um quadro em branco.
type Kind = 'pdf' | 'image' | 'other';

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp', 'svg'];

function kindOf(...candidates: string[]): Kind {
  for (const candidate of candidates) {
    const ext = candidate.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'pdf') return 'pdf';
    if (IMAGE_EXTS.includes(ext)) return 'image';
  }
  return 'other';
}

export function DocumentViewerDialog({
  doc,
  onOpenChange,
}: {
  doc: ViewerDoc | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const filePath = doc?.filePath ?? null;

  useEffect(() => {
    if (!filePath) return;
    // Zera antes de buscar: sem isso, trocar de documento mostraria por um
    // instante o arquivo anterior no lugar do novo.
    setUrl(null);
    setFailed(false);
    let cancelled = false;
    supabase.storage
      .from('financial-documents')
      .createSignedUrl(filePath, 60 * 10)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) {
          console.error('Erro ao gerar link do documento:', error);
          setFailed(true);
          return;
        }
        setUrl(data.signedUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [filePath]);

  const kind = doc ? kindOf(doc.filePath, doc.name) : 'other';

  return (
    <Dialog open={doc !== null} onOpenChange={onOpenChange}>
      {/* pr-14 no cabeçalho: o X do dialog é absoluto e encavalaria no nome. */}
      <DialogContent className="flex h-[85vh] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-6 py-4 pr-14">
          <DialogTitle className="min-w-0 flex-1 truncate text-base" title={doc?.name}>
            {doc?.name ?? 'Documento'}
          </DialogTitle>
          {url && (
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                Nova aba
              </a>
            </Button>
          )}
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-auto bg-muted/30">
          {failed ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
              <FileQuestion className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Não foi possível abrir o documento.
              </p>
            </div>
          ) : !url ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : kind === 'pdf' ? (
            <iframe src={url} title={doc?.name ?? 'Documento'} className="h-full w-full border-0" />
          ) : kind === 'image' ? (
            <div className="flex min-h-full items-center justify-center p-4">
              <img src={url} alt={doc?.name ?? 'Documento'} className="max-w-full" />
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-sm text-muted-foreground">
                Este tipo de arquivo não abre dentro da plataforma.
              </p>
              <Button asChild variant="outline" size="sm">
                <a href={url} download={doc?.name}>
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Baixar arquivo
                </a>
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
