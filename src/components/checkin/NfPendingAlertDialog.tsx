// Alerta de nota fiscal em atraso, logo depois do check-in ou do check-out.
//
// O check-in NÃO é bloqueado — ele já aconteceu quando este modal aparece. A
// ideia é lembrar no único momento do dia em que a pessoa passa por aqui de
// qualquer jeito, com o campo de envio à mão para resolver na hora.
//
// Só sai pelo "Entendi": sem X, sem clique fora, sem Esc. É um aviso de
// pendência financeira, não um popup que se descarta sem ler.
import { useRef, useState } from 'react';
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
import { AlertTriangle, CheckCircle2, Loader2, Upload, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { NF_ACCEPT, uploadNotaFiscal } from '@/lib/notaFiscalUpload';
import type { NfMonth } from '@/lib/nfMonths';

interface Props {
  open: boolean;
  userId: string;
  /** Competências vencidas e sem nota, da mais antiga para a mais recente. */
  months: NfMonth[];
  /** Chamado quando uma nota é enviada, para a lista se recalcular. */
  onUploaded: () => void;
  onClose: () => void;
}

export function NfPendingAlertDialog({ open, userId, months, onUploaded, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pendingMonth, setPendingMonth] = useState<string | null>(null);
  const [uploadingMonth, setUploadingMonth] = useState<string | null>(null);
  // Enviadas nesta sessão do modal: a lista de meses vem de fora e só atualiza
  // no próximo cálculo, mas o feedback tem que ser imediato.
  const [enviadas, setEnviadas] = useState<Set<string>>(new Set());

  const pick = (monthKey: string) => {
    setPendingMonth(monthKey);
    inputRef.current?.click();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite reenviar o mesmo arquivo depois de um erro
    const monthKey = pendingMonth;
    setPendingMonth(null);
    if (!file || !monthKey) return;

    setUploadingMonth(monthKey);
    try {
      await uploadNotaFiscal(userId, monthKey, file);
      setEnviadas((prev) => new Set(prev).add(monthKey));
      toast.success('Nota fiscal enviada');
      onUploaded();
    } catch (err) {
      console.error('Erro ao enviar nota fiscal:', err);
      toast.error('Não foi possível enviar a nota fiscal', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUploadingMonth(null);
    }
  };

  const faltam = months.filter((m) => !enviadas.has(m.key)).length;

  return (
    <AlertDialog open={open}>
      <AlertDialogContent
        // Só o "Entendi" fecha: Esc e clique fora ficam sem efeito.
        onEscapeKeyDown={(e) => e.preventDefault()}
        className="max-w-lg"
      >
        <input
          ref={inputRef}
          type="file"
          accept={NF_ACCEPT}
          onChange={handleFile}
          className="hidden"
        />

        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            {months.length === 1
              ? 'Você tem uma nota fiscal em atraso'
              : `Você tem ${months.length} notas fiscais em atraso`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            Estes meses passaram do prazo — dia 10 do mês seguinte à competência — e ainda não
            têm nota registrada. Dá para enviar agora mesmo, sem sair daqui.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="max-h-[45vh] divide-y overflow-y-auto rounded-lg border">
          {months.map((m) => {
            const enviada = enviadas.has(m.key);
            return (
              <div key={m.key} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-sm first-letter:uppercase">
                  {enviada ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                  )}
                  <span className="truncate">
                    {format(m.date, "MMMM 'de' yyyy", { locale: ptBR })}
                  </span>
                </span>
                {enviada ? (
                  <span className="shrink-0 text-xs text-muted-foreground">enviada</span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => pick(m.key)}
                    disabled={uploadingMonth !== null}
                  >
                    {uploadingMonth === m.key ? (
                      <>
                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                        Enviando
                      </>
                    ) : (
                      <>
                        <Upload className="mr-1 h-4 w-4" />
                        Enviar
                      </>
                    )}
                  </Button>
                )}
              </div>
            );
          })}
        </div>

        {faltam === 0 && (
          <p className="text-sm text-primary">
            Tudo enviado. Obrigado!
          </p>
        )}

        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose} disabled={uploadingMonth !== null}>
            Entendi
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
