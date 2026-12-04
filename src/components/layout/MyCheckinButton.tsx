// Atalho do topo para o próprio check-in.
//
// Duas portas conforme o estado do dia:
//  - Falta o check-in de hoje: abre o registro, o mesmo fluxo do botão da
//    página de Check-ins (para gestor e owner, a escolha entre check-in e
//    check-out).
//  - Check-in já feito: abre o card de histórico, o mesmo que a Visão Geral
//    mostra quando se clica no próprio nome.
//
// Antes isto listava as "Metas do Dia" numa tela própria. O histórico já mostra
// as metas do dia junto do que foi registrado, e ainda deixa editar e fechar o
// check-out, então a tela separada só duplicava informação.
import { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useAuth } from '@/contexts/AuthContext';
import { useManualCheckin } from '@/hooks/useManualCheckin';
import { CheckinLogsView } from '@/components/checkin/CheckinLogsView';

function iniciais(nome: string): string {
  return nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

export function MyCheckinButton() {
  const { user, profile, effectiveUserId } = useAuth();
  const userId = effectiveUserId || user?.id || null;
  const registro = useManualCheckin(userId);
  const [historicoAberto, setHistoricoAberto] = useState(false);

  if (!userId) return null;

  const nome = profile?.full_name || profile?.email || 'Meu histórico';

  // Sem check-in hoje, o atalho leva ao registro; com check-in, ao histórico.
  const rotulo = registro.precisaCheckin ? 'Fazer meu check-in' : 'Meu check-in';

  const aoClicar = () => {
    if (registro.precisaCheckin) registro.abrir();
    else setHistoricoAberto(true);
  };

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={aoClicar}
            aria-label={rotulo}
          >
            <ClipboardCheck className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{rotulo}</TooltipContent>
      </Tooltip>

      <Dialog open={historicoAberto} onOpenChange={setHistoricoAberto}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <Avatar className="h-8 w-8">
                <AvatarImage src={profile?.avatar_url || undefined} />
                <AvatarFallback>{iniciais(nome)}</AvatarFallback>
              </Avatar>
              <span>Histórico - {nome}</span>
            </DialogTitle>
          </DialogHeader>

          {/* Sem clientId: mostra o check-in de todas as contas, igual ao card
              que a Visão Geral abre. */}
          <CheckinLogsView userId={userId} />
        </DialogContent>
      </Dialog>

      {registro.dialogos}
    </>
  );
}
