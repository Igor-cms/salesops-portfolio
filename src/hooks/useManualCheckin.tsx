// Fluxo de registro manual de check-in/check-out, compartilhado.
//
// Vive aqui, e não dentro da página de Check-ins, porque o atalho do topo abre
// exatamente o mesmo fluxo. Duplicar isso nos dois lugares faria as duas portas
// divergirem na primeira mudança de regra, e a semente de metas do check-out
// (a parte mais delicada) seria copiada junto.
import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { UnifiedCheckinDialog } from '@/components/checkin/UnifiedCheckinDialog';
import { UnifiedCheckoutDialog } from '@/components/checkin/UnifiedCheckoutDialog';
import { CheckinKindDialog } from '@/components/checkin/CheckinKindDialog';
import { fetchCheckinDayTargets, type CheckinDayTargets } from '@/lib/checkinTargets';

interface ClienteCheckin {
  id: string;
  name: string;
}

export interface ManualCheckin {
  /** Tem check-in habilitado em pelo menos um cliente. */
  configurado: boolean;
  /** Falta o check-in de hoje em pelo menos um cliente. */
  precisaCheckin: boolean;
  /** Clientes com check-in habilitado, tenham ou não registro hoje. */
  clientesHabilitados: ClienteCheckin[];
  /** Clientes ainda sem check-in hoje. */
  clientesSemCheckin: ClienteCheckin[];
  /** Escolhe entre check-in e check-out em vez de ir direto ao check-in. */
  escolheRegistro: boolean;
  /** Dispara o fluxo. */
  abrir: () => void;
  /** Relê o estado do dia (depois de registrar, ou sob demanda). */
  recarregar: () => Promise<void>;
  /** Os diálogos. Precisa ser montado por quem usa o hook. */
  dialogos: React.ReactNode;
}

export function useManualCheckin(userId?: string | null): ManualCheckin {
  const { effectiveIsSalesRep, effectiveIsDeveloper } = useAuth();

  const [clientesHabilitados, setClientesHabilitados] = useState<ClienteCheckin[]>([]);
  const [clientesSemCheckin, setClientesSemCheckin] = useState<ClienteCheckin[]>([]);
  const [configurado, setConfigurado] = useState(false);

  const [kindOpen, setKindOpen] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [seed, setSeed] = useState<Record<string, CheckinDayTargets>>({});

  // Quem não é perseguido pelo popup automático escolhe o que registrar. É o
  // mesmo recorte que o UnifiedCheckinManager usa para decidir quem ele cobra:
  // sales_rep e developer seguem com o dia começando no check-in.
  const escolheRegistro = !effectiveIsSalesRep && !effectiveIsDeveloper;

  const recarregar = useCallback(async () => {
    if (!userId) {
      setClientesHabilitados([]);
      setClientesSemCheckin([]);
      setConfigurado(false);
      return;
    }

    const { data: settings } = await supabase
      .from('daily_checkin_settings')
      .select('client_id')
      .eq('user_id', userId)
      // A coluna é TEXT no banco, não boolean.
      .eq('checkin_enabled', 'true');

    setConfigurado((settings?.length ?? 0) > 0);

    if (!settings || settings.length === 0) {
      setClientesHabilitados([]);
      setClientesSemCheckin([]);
      return;
    }

    const { data: clients } = await supabase
      .from('clients')
      .select('id, name')
      .in('id', settings.map((s) => s.client_id));

    const habilitados = clients ?? [];
    setClientesHabilitados(habilitados);

    const hoje = format(new Date(), 'yyyy-MM-dd');
    const { data: logsHoje } = await supabase
      .from('daily_checkin_logs')
      .select('client_id')
      .eq('user_id', userId)
      .eq('log_date', hoje)
      .not('checkin_at', 'is', null);

    const jaFezCheckin = new Set((logsHoje ?? []).map((l) => l.client_id));
    setClientesSemCheckin(habilitados.filter((c) => !jaFezCheckin.has(c.id)));
  }, [userId]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  // Abre o check-out sem exigir check-in. As metas do dia vêm da configuração
  // viva, e não do check-in da manhã, que não existe. Elas só chegam ao banco
  // quando a pessoa salva: um diálogo aberto e abandonado não pode deixar um
  // dia zerado no histórico dela.
  const abrirCheckout = async () => {
    if (!userId || clientesHabilitados.length === 0) return;
    setPreparando(true);
    try {
      const hoje = format(new Date(), 'yyyy-MM-dd');
      const { data: logsHoje } = await supabase
        .from('daily_checkin_logs')
        .select('client_id')
        .eq('user_id', userId)
        .eq('log_date', hoje);

      const comLinha = new Set((logsHoje ?? []).map((l) => l.client_id));
      // Onde já houve check-in, as metas congeladas de manhã continuam valendo.
      const semLinha = clientesHabilitados.filter((c) => !comLinha.has(c.id));

      const pares = await Promise.all(
        semLinha.map(async (c) => [c.id, await fetchCheckinDayTargets(userId, c.id)] as const),
      );
      setSeed(Object.fromEntries(pares));
      setKindOpen(false);
      setCheckoutOpen(true);
    } catch (error) {
      console.error('Erro ao preparar o check-out:', error);
      toast.error('Não foi possível carregar as metas do dia.');
    } finally {
      setPreparando(false);
    }
  };

  const abrir = () => {
    if (escolheRegistro) setKindOpen(true);
    else setCheckinOpen(true);
  };

  const aoConcluir = () => {
    setCheckinOpen(false);
    setCheckoutOpen(false);
    void recarregar();
  };

  const dialogos = userId ? (
    <>
      <UnifiedCheckinDialog
        open={checkinOpen}
        onOpenChange={setCheckinOpen}
        userId={userId}
        userClients={clientesSemCheckin}
        onComplete={aoConcluir}
      />
      {escolheRegistro && (
        <>
          <CheckinKindDialog
            open={kindOpen}
            onOpenChange={setKindOpen}
            checkinDisponivel={clientesSemCheckin.length > 0}
            carregando={preparando}
            onEscolherCheckin={() => {
              setKindOpen(false);
              setCheckinOpen(true);
            }}
            onEscolherCheckout={abrirCheckout}
          />
          <UnifiedCheckoutDialog
            open={checkoutOpen}
            onOpenChange={setCheckoutOpen}
            userId={userId}
            userClients={clientesHabilitados}
            seedTargets={seed}
            onComplete={aoConcluir}
          />
        </>
      )}
    </>
  ) : null;

  return {
    configurado,
    precisaCheckin: clientesSemCheckin.length > 0,
    clientesHabilitados,
    clientesSemCheckin,
    escolheRegistro,
    abrir,
    recarregar,
    dialogos,
  };
}
