import { useState, useEffect, useCallback, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { UnifiedCheckinDialog } from "./UnifiedCheckinDialog";
import { UnifiedCheckoutDialog } from "./UnifiedCheckoutDialog";
import { NfPendingAlertDialog } from "./NfPendingAlertDialog";
import { CommissionConfirmDialog } from "./CommissionConfirmDialog";
import { PaymentReceiptAlertDialog } from "./PaymentReceiptAlertDialog";
import { useMyNfPendencies } from "@/hooks/useMyNfPendencies";
import { useCommissionConfirmationPrompt } from "@/hooks/useCommissionConfirmationPrompt";
import { usePendingPaymentReceipt } from "@/hooks/usePendingPaymentReceipt";
import { CHECKIN_DONE_EVENT } from "@/lib/notaFiscalUpload";
import { format } from "date-fns";

interface UserClient {
  id: string;
  name: string;
}

interface CheckinSettings {
  client_id: string;
  checkin_time: string;
  checkout_time: string;
  timezone: string;
  checkin_enabled: boolean;
}

export function UnifiedCheckinManager() {
  const { user, isReadOnlyMode, roles, isSalesRep, isDeveloper } = useAuth();
  const location = useLocation();
  const [showCheckin, setShowCheckin] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [checkinEnabledClients, setCheckinEnabledClients] = useState<UserClient[]>([]);
  const [clientsNeedingCheckin, setClientsNeedingCheckin] = useState<UserClient[]>([]);
  const [clientsNeedingCheckout, setClientsNeedingCheckout] = useState<UserClient[]>([]);
  // The log_date of the pending session the checkout dialog should close. May be a
  // previous day for sessions abandoned over a weekend; null when nothing is pending.
  const [checkoutTargetDate, setCheckoutTargetDate] = useState<string | null>(null);
  const [settingsMap, setSettingsMap] = useState<Map<string, CheckinSettings>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const dismissedCheckoutRef = useRef(false);

  const fetchUserClients = useCallback(async () => {
    if (!user?.id) return;

    // Reuse roles from AuthContext - no extra queries for profile/roles
    const isEligible = isSalesRep || isDeveloper;
    if (!isEligible) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    const today = format(new Date(), 'yyyy-MM-dd');
    const { data: pauseData } = await supabase
      .from('checkin_pause_dates')
      .select('id')
      .eq('pause_date', today)
      .maybeSingle();

    if (pauseData) {
      setIsLoading(false);
      return;
    }

    const { data: settingsData } = await supabase
      .from('daily_checkin_settings')
      .select('client_id, checkin_time, checkout_time, timezone, checkin_enabled, clients(id, name)')
      .eq('user_id', user.id)
      .eq('checkin_enabled', 'true');

    const clients: UserClient[] = (settingsData || [])
      .map((setting) => {
        const client = Array.isArray(setting.clients) ? setting.clients[0] : setting.clients;
        return client ? { id: client.id, name: client.name } : null;
      })
      .filter((client): client is UserClient => client !== null);

    const newSettingsMap = new Map<string, CheckinSettings>();
    (settingsData || []).forEach(s => {
      newSettingsMap.set(s.client_id, {
        client_id: s.client_id,
        checkin_time: s.checkin_time,
        checkout_time: s.checkout_time,
        timezone: s.timezone,
        checkin_enabled: true
      });
    });

    setCheckinEnabledClients(clients);
    setSettingsMap(newSettingsMap);

    await fetchTodayLogsForCheckin(clients);
    await fetchClientsNeedingCheckout(newSettingsMap);
    
    setIsLoading(false);
  }, [user?.id, isSalesRep, isDeveloper]);

  const queryPendingCheckins = async (clients: UserClient[]): Promise<UserClient[]> => {
    if (!user?.id || clients.length === 0) return [];
    const today = format(new Date(), 'yyyy-MM-dd');
    const clientIds = clients.map(c => c.id);
    const { data: logsData } = await supabase
      .from('daily_checkin_logs')
      .select('client_id, checkin_at')
      .eq('user_id', user.id)
      .eq('log_date', today)
      .in('client_id', clientIds);
    const logsMap = new Map<string, { checkin_at: string | null }>();
    (logsData || []).forEach(l => { logsMap.set(l.client_id, l); });
    return clients.filter(c => !logsMap.get(c.id)?.checkin_at);
  };

  const fetchTodayLogsForCheckin = async (clients: UserClient[]): Promise<UserClient[]> => {
    const needCheckin = await queryPendingCheckins(clients);
    setClientsNeedingCheckin(needCheckin);
    return needCheckin;
  };

  const fetchClientsNeedingCheckout = async (currentSettingsMap?: Map<string, CheckinSettings>) => {
    if (!user?.id) {
      setClientsNeedingCheckout([]);
      return;
    }

    const today = format(new Date(), 'yyyy-MM-dd');

    // Only surface check-out for sessions checked in TODAY. Sessions left open on a
    // previous day are intentionally NOT auto-surfaced — they would pop up before the
    // current day's configured check-out time and confuse the user. Such abandoned
    // sessions can still be closed manually from the check-in logs page.
    const { data: logsData } = await supabase
      .from('daily_checkin_logs')
      .select('client_id, log_date, checkin_at, checkout_at, clients(id, name)')
      .eq('user_id', user.id)
      .eq('log_date', today)
      .not('checkin_at', 'is', null)
      .is('checkout_at', null);

    if (!logsData || logsData.length === 0) {
      setClientsNeedingCheckout([]);
      setCheckoutTargetDate(null);
      return;
    }

    const targetDate = today;

    const needCheckout: UserClient[] = logsData
      .filter(l => l.clients)
      .map(l => ({
        id: l.client_id,
        name: Array.isArray(l.clients) ? l.clients[0]?.name ?? "" : l.clients?.name ?? "",
      }));

    const clientIds = needCheckout.map(c => c.id);
    const { data: checkoutSettingsData } = await supabase
      .from('daily_checkin_settings')
      .select('client_id, checkout_time, timezone')
      .eq('user_id', user.id)
      .in('client_id', clientIds);

    if (checkoutSettingsData) {
      const baseMap = currentSettingsMap || settingsMap;
      const newMap = new Map(baseMap);
      checkoutSettingsData.forEach(s => {
        if (!newMap.has(s.client_id)) {
          newMap.set(s.client_id, {
            client_id: s.client_id,
            checkin_time: '06:30:00',
            checkout_time: s.checkout_time,
            timezone: s.timezone,
            checkin_enabled: false
          });
        }
      });
      setSettingsMap(newMap);
    }

    setCheckoutTargetDate(targetDate);
    setClientsNeedingCheckout(needCheckout);
  };

  // Returns true if any of the given clients is currently within its check-in window
  const isAnyClientInCheckinWindow = (clients: UserClient[], now: Date) =>
    clients.some(client => {
      const s = settingsMap.get(client.id);
      if (!s) return false;
      const currentMinutes = getCurrentMinutesInTimezone(now, s.timezone);
      const checkinMinutes = parseTimeToMinutes(s.checkin_time);
      const checkoutMinutes = parseTimeToMinutes(s.checkout_time);
      return currentMinutes >= checkinMinutes && currentMinutes < checkoutMinutes;
    });

  // Evaluate whether to show popups based on current time
  const evaluatePopups = useCallback(async () => {
    if (isLoading || !user?.id) return;

    const now = new Date();

    // --- Check-in logic: show if ANY client needs checkin and is within time window ---
    if (clientsNeedingCheckin.length > 0 && isAnyClientInCheckinWindow(clientsNeedingCheckin, now)) {
      // Re-validate against the DB before opening: the user may have already
      // checked in (early, in another tab, or on another device) since the last
      // fetch, in which case the cached state is stale and the popup is spurious.
      const stillPending = await queryPendingCheckins(checkinEnabledClients);
      if (stillPending.length > 0 && isAnyClientInCheckinWindow(stillPending, new Date())) {
        setShowCheckin(true);
        return;
      }
    }

    // --- Checkout logic: show only for TODAY's session, once the configured checkout
    // time has been reached. Previous-day sessions are not auto-surfaced (see
    // fetchClientsNeedingCheckout). ---
    if (!dismissedCheckoutRef.current && clientsNeedingCheckout.length > 0) {
      const shouldShowCheckout = clientsNeedingCheckout.some(client => {
        const s = settingsMap.get(client.id);
        if (!s) return false;
        const currentMinutes = getCurrentMinutesInTimezone(now, s.timezone);
        const checkoutMinutes = parseTimeToMinutes(s.checkout_time);
        return currentMinutes >= checkoutMinutes;
      });

      if (shouldShowCheckout) {
        setShowCheckout(true);
      }
    }
  }, [isLoading, settingsMap, clientsNeedingCheckin, clientsNeedingCheckout, checkoutTargetDate, checkinEnabledClients, user?.id]);

  // Nota fiscal em atraso vira alerta logo depois do check-in/check-out. O
  // check-in não é bloqueado: quando isto abre, ele já foi registrado. É só o
  // momento do dia em que a pessoa passa por aqui de qualquer jeito.
  //
  // Fica ACIMA dos efeitos de propósito: a lista de dependências do efeito de
  // realtime cita maybeShowNfAlert e é montada durante o render, então declarar
  // isto depois dispararia "Cannot access before initialization".
  const { months: nfPendentes, refresh: refreshNfPendencies } = useMyNfPendencies(user?.id);
  const [showNfAlert, setShowNfAlert] = useState(false);
  // Uma vez por sessão da página. O check-in grava uma linha por cliente, então
  // o realtime dispara várias vezes seguidas; sem isto o modal reabriria
  // sozinho depois de a pessoa fechar.
  const nfAlertShownRef = useRef(false);

  // Confirmação da comissão do mês passado: só depois do CHECK-OUT, e só
  // dentro da janela (dia 1 até o 5º dia útil). O gate é barato; quem descobre
  // se existe comissão é o próprio modal.
  const {
    shouldAsk: askCommission,
    evaluate: evaluateCommissionPrompt,
    dismiss: dismissCommissionPrompt,
  } = useCommissionConfirmationPrompt(user?.id);

  // Comprovante de pagamento recém-anexado: o aviso não espera check-out, ele
  // aparece na primeira vez que a pessoa abre a plataforma depois do depósito.
  const {
    receipt: pendingReceipt,
    saving: savingReceiptAck,
    acknowledge: acknowledgeReceipt,
    evaluate: evaluateReceipt,
  } = usePendingPaymentReceipt(user?.id);

  const maybeShowNfAlert = useCallback(() => {
    if (nfAlertShownRef.current) return;
    // Relê antes de decidir: a pessoa pode ter enviado a nota faltante desde
    // que a página abriu.
    void refreshNfPendencies().then((pendentes) => {
      if (pendentes.length === 0) return;
      nfAlertShownRef.current = true;
      setShowNfAlert(true);
    });
  }, [refreshNfPendencies]);

  useEffect(() => {
    // Defer checkin manager queries so they don't compete with dashboard load.
    const timer = setTimeout(() => { fetchUserClients(); }, 3500);
    return () => clearTimeout(timer);
  }, [fetchUserClients]);

  // Re-evaluate on route change and reset checkout dismiss
  useEffect(() => {
    dismissedCheckoutRef.current = false;
    evaluatePopups();
  }, [location.pathname]);

  // Re-fetch every 5 minutes (reduced from 2 min to lower DB load)
  useEffect(() => {
    if (!user?.id) return;
    const interval = setInterval(() => {
      if (!showCheckin && !showCheckout) {
        dismissedCheckoutRef.current = false;
        fetchUserClients();
      }
    }, 300000);
    return () => clearInterval(interval);
  }, [user?.id, showCheckin, showCheckout, fetchUserClients]);

  // Refresh cached state in real time whenever this user's check-in logs change
  // (e.g. an early manual check-in done from the logs page or another tab/device),
  // so the auto popup doesn't fire against stale "needs check-in" state.
  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel('checkin-manager-logs')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'daily_checkin_logs', filter: `user_id=eq.${user.id}` },
        () => {
          if (!showCheckin && !showCheckout) {
            fetchUserClients();
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, showCheckin, showCheckout, fetchUserClients]);

  // Cobre TODO check-in/check-out, não só o popup daqui: a página de Check-ins
  // monta o próprio diálogo e não passa por handleComplete. Quem dispara é o
  // diálogo, então qualquer tela que o use já entra coberta.
  useEffect(() => {
    const onCheckinDone = (e: Event) => {
      maybeShowNfAlert();
      // A comissão só é perguntada no check-out: é o fim do expediente, e o
      // check-in já carrega o alerta de nota fiscal.
      if ((e as CustomEvent).detail?.kind === 'checkout') {
        void evaluateCommissionPrompt();
      }
      // Barato e sem janela: relê para pegar o comprovante que entrou enquanto
      // a pessoa estava com a página aberta.
      void evaluateReceipt();
    };
    window.addEventListener(CHECKIN_DONE_EVENT, onCheckinDone);
    return () => window.removeEventListener(CHECKIN_DONE_EVENT, onCheckinDone);
  }, [maybeShowNfAlert, evaluateCommissionPrompt, evaluateReceipt]);

  // Check time every 60s
  useEffect(() => {
    if (!isLoading && settingsMap.size > 0) {
      evaluatePopups();
      const interval = setInterval(evaluatePopups, 60000);
      return () => clearInterval(interval);
    }
  }, [evaluatePopups, settingsMap, isLoading]);

  const handleComplete = () => {
    dismissedCheckoutRef.current = false;
    fetchUserClients();
    // O alerta de NF não é disparado aqui: quem avisa é o próprio diálogo, por
    // evento, para valer também quando ele é montado por outra tela.
  };

  if (!user?.id || isReadOnlyMode) return null;

  return (
    <>
      <UnifiedCheckinDialog
        open={showCheckin}
        onOpenChange={(open) => {
          setShowCheckin(open);
        }}
        userId={user.id}
        userClients={clientsNeedingCheckin}
        onComplete={handleComplete}
      />
      <UnifiedCheckoutDialog
        open={showCheckout}
        onOpenChange={(open) => {
          setShowCheckout(open);
          if (!open) {
            // User dismissed without completing - suppress for 2 min then retry
            dismissedCheckoutRef.current = true;
            setTimeout(() => {
              dismissedCheckoutRef.current = false;
              evaluatePopups();
            }, 120000);
          }
        }}
        userId={user.id}
        userClients={clientsNeedingCheckout}
        targetDate={checkoutTargetDate || undefined}
        onComplete={handleComplete}
      />
      {/* Sem pendência vencida, nem abre — por isso o length no open. */}
      <NfPendingAlertDialog
        open={showNfAlert && nfPendentes.length > 0}
        userId={user.id}
        months={nfPendentes}
        onUploaded={refreshNfPendencies}
        onClose={() => setShowNfAlert(false)}
      />
      {/* Só monta quando é para perguntar: o modal recalcula a comissão do mês
          passado, e isso não pode acontecer a cada render do app. */}
      {askCommission && (
        <CommissionConfirmDialog userId={user.id} onClose={dismissCommissionPrompt} />
      )}
      {pendingReceipt && (
        <PaymentReceiptAlertDialog
          receipt={pendingReceipt}
          saving={savingReceiptAck}
          onAcknowledge={acknowledgeReceipt}
        />
      )}
    </>
  );
}

function getCurrentMinutesInTimezone(date: Date, timezone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
  const timeStr = formatter.format(date);
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
}

function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}
