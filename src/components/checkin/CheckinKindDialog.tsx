// Escolha entre registrar check-in ou check-out.
//
// Existe para quem NÃO tem check-in obrigatório (gestor, owner): o popup
// automático não persegue essas pessoas, e elas costumam querer registrar só o
// resultado do dia, antes da reunião de check-out. Obrigá-las a passar pelo
// check-in primeiro só para destravar o botão de check-out seria burocracia sem
// dono. Para sales_rep e developer nada muda: o dia continua começando no
// check-in, então eles não veem esta tela.
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, Moon, Sun } from 'lucide-react';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Falso quando o check-in do dia já foi registrado em todos os clientes. */
  checkinDisponivel: boolean;
  carregando: boolean;
  onEscolherCheckin: () => void;
  onEscolherCheckout: () => void;
}

function Opcao({
  icone, titulo, descricao, onClick, desabilitado, aviso, carregando,
}: {
  icone: React.ReactNode;
  titulo: string;
  descricao: string;
  onClick: () => void;
  desabilitado?: boolean;
  aviso?: string;
  carregando?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={desabilitado || carregando}
      className="flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-colors hover:border-primary hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:bg-transparent"
    >
      <div className="mt-0.5 shrink-0">
        {carregando ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : icone}
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium text-foreground">{titulo}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{aviso || descricao}</p>
      </div>
    </button>
  );
}

export function CheckinKindDialog({
  open, onOpenChange, checkinDisponivel, carregando, onEscolherCheckin, onEscolherCheckout,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>O que você quer registrar?</DialogTitle>
          <DialogDescription>
            Seu check-in é opcional. Se só quiser lançar o resultado do dia, vá direto
            ao check-out.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Opcao
            icone={<Sun className="h-5 w-5 text-amber-500" />}
            titulo="Check-in"
            descricao="Planejar o dia: metas, prioridades e direcionamento."
            aviso={checkinDisponivel ? undefined : 'Já registrado hoje em todos os seus clientes.'}
            desabilitado={!checkinDisponivel}
            onClick={onEscolherCheckin}
          />
          <Opcao
            icone={<Moon className="h-5 w-5 text-primary" />}
            titulo="Check-out"
            descricao="Lançar o que foi realizado. Não exige ter feito o check-in."
            onClick={onEscolherCheckout}
            carregando={carregando}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
