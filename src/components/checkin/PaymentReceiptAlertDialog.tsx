// Aviso de que o comprovante do pagamento já está na plataforma.
//
// Mesma regra dos outros avisos financeiros: só sai pelo botão — sem X, sem
// Esc, sem clique fora.
//
// Comprovante em ARQUIVO abre aqui, sobreposto, em vez de jogar a pessoa numa
// aba nova. Comprovante em LINK vai para aba nova, porque extrato de banco e
// recibo de plataforma de pagamento quase sempre recusam ser exibidos
// embutidos — no visualizador daria tela branca.
import { useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Eye, Loader2 } from 'lucide-react';
import { format, parseISO, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { DocumentViewerDialog } from '@/components/financial/DocumentViewerDialog';

export interface PaymentReceipt {
  id: string;
  name: string;
  /** Nulo quando o comprovante é um link. */
  file_path: string | null;
  /** URL externa quando o comprovante é link em vez de arquivo. */
  external_url?: string | null;
  reference_month: string | null;
}

interface Props {
  receipt: PaymentReceipt;
  saving: boolean;
  /** Registra que a pessoa viu e fecha. */
  onAcknowledge: () => void;
}

export function PaymentReceiptAlertDialog({ receipt, saving, onAcknowledge }: Props) {
  const [viewing, setViewing] = useState(false);
  const isLink = !!receipt.external_url;

  // Link vai para aba nova; extrato de banco e recibo de plataforma de pagamento
  // quase sempre recusam ser exibidos embutidos, e o visualizador ficaria branco.
  const abrirComprovante = () => {
    if (isLink) {
      window.open(receipt.external_url!, '_blank', 'noopener');
      return;
    }
    setViewing(true);
  };

  // O comprovante é arquivado no mês em que o pagamento SAI, mas o que ele
  // remunera é o mês anterior. Dizer "pagamento de agosto" fazia a pessoa
  // procurar o trabalho de agosto num comprovante que paga julho.
  const mesReferencia = receipt.reference_month
    ? format(subMonths(parseISO(receipt.reference_month), 1), "MMMM 'de' yyyy", { locale: ptBR })
    : null;

  return (
    <>
      <AlertDialog open>
        <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()} className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-primary" />
              Comprovante de pagamento disponível
            </AlertDialogTitle>
            <AlertDialogDescription>
              {mesReferencia ? (
                <>
                  O comprovante do seu pagamento referente a{' '}
                  <span className="first-letter:uppercase">{mesReferencia}</span> já está na
                  plataforma. Ele fica guardado na sua área de Documentos.
                </>
              ) : (
                <>
                  O comprovante do seu pagamento já está na plataforma. Ele fica guardado na sua
                  área de Documentos.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {/* Quando é link, o próprio nome do documento É a URL: mostrar como
              texto seco obrigava a pessoa a copiar à mão. Vira âncora. */}
          <div className="rounded-lg border px-3 py-2 text-sm">
            <span className="text-muted-foreground">{isLink ? 'Link: ' : 'Arquivo: '}</span>
            {isLink ? (
              <a
                href={receipt.external_url!}
                target="_blank"
                rel="noopener"
                className="font-medium text-primary underline underline-offset-2 break-all"
              >
                {receipt.name}
              </a>
            ) : (
              <span className="font-medium break-all">{receipt.name}</span>
            )}
          </div>

          <AlertDialogFooter>
            {/* Mesmo destino do link acima: link abre a aba, arquivo abre o
                visualizador sobreposto. */}
            <Button variant="outline" onClick={abrirComprovante}>
              <Eye className="mr-1 h-4 w-4" />
              Ver comprovante
            </Button>
            <AlertDialogAction onClick={onAcknowledge} disabled={saving}>
              {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Entendi
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Por cima do aviso: fechar devolve exatamente para ele. Só entra para
          arquivo — link nem chega aqui. */}
      <DocumentViewerDialog
        doc={viewing && receipt.file_path ? { name: receipt.name, filePath: receipt.file_path } : null}
        onOpenChange={(open) => !open && setViewing(false)}
      />
    </>
  );
}
