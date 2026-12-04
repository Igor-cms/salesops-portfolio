import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Video } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

interface MeetingSlot {
  label: string;
  link: string;
  startHour: number;
  startMinute: number;
  days: number[]; // 0=Sun..6=Sat
}

interface MeetingLinksConfig {
  checkin: MeetingSlot;
  checkout: MeetingSlot;
  checkout_friday: MeetingSlot;
}

const DEFAULT_CONFIG: MeetingLinksConfig = {
  checkin: { label: 'Check-in', link: 'https://meet.google.com/cxg-csqf-oaa', startHour: 7, startMinute: 15, days: [1, 2, 3, 4, 5] },
  checkout: { label: 'Check-out', link: 'https://meet.google.com/ten-asaq-swx', startHour: 12, startMinute: 45, days: [1, 2, 3, 4] },
  checkout_friday: { label: 'Check-out (Sexta)', link: 'https://meet.google.com/pao-ugbm-hrb', startHour: 12, startMinute: 15, days: [5] },
};

const WINDOW_BEFORE = 15; // minutes before
const WINDOW_AFTER = 15;  // minutes after
const BLINK_DURATION = 5; // first 5 minutes

/**
 * As reuniões acontecem no horário de Brasília, independente de onde a pessoa
 * está. Antes isto usava new Date().getHours()/getDay(), ou seja, o relógio da
 * máquina: quem estava em outro fuso via o botão errado na hora errada, ou o
 * Virtual Office no meio do check-in. O fuso é fixo de propósito, e não o do
 * usuário: a reunião é uma só, e é aqui.
 */
const MEETING_TIMEZONE = 'America/Sao_Paulo';

/**
 * Virtual Office: o destino fora das janelas de reunião.
 *
 * Aqui NÃO entra link de convite (discord.gg/...). Convite expira, e foi assim
 * que o botão passou um tempo apontando para um convite morto. Nenhum destes
 * dois expira: o primeiro é o protocolo do aplicativo instalado, o segundo é o
 * cliente web, que serve de rede de segurança para quem não tem o app.
 */
const DISCORD_APP = 'discord://';
const DISCORD_WEB = 'https://discord.com/app';

/** Quanto esperar pelo aplicativo antes de desistir e abrir o site. */
const APP_FALLBACK_DELAY = 2000;

function isRecord(value: Json | undefined): value is { [key: string]: Json | undefined } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeMeetingSlot(value: Json | undefined, fallback: MeetingSlot): MeetingSlot {
  if (!isRecord(value)) return fallback;

  const days = value.days;
  const startHour = value.startHour;
  const startMinute = value.startMinute;
  return {
    label: typeof value.label === 'string' ? value.label : fallback.label,
    link: typeof value.link === 'string' ? value.link : fallback.link,
    startHour: typeof startHour === 'number' && Number.isInteger(startHour) && startHour >= 0 && startHour <= 23
      ? startHour
      : fallback.startHour,
    startMinute: typeof startMinute === 'number' && Number.isInteger(startMinute) && startMinute >= 0 && startMinute <= 59
      ? startMinute
      : fallback.startMinute,
    days: Array.isArray(days) && days.every((day): day is number =>
      typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6)
      ? days
      : fallback.days,
  };
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

/** Dia da semana (0=domingo) e minutos desde a meia-noite, em Brasília. */
function nowInMeetingTimezone(): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: MEETING_TIMEZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    // h23 e não hour12:false: com hour12 algumas engines devolvem 24 para a
    // meia-noite, o que jogaria o cálculo para 1440 minutos.
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';

  return {
    // -1 quando o weekday não for reconhecido: não casa com dia nenhum, então
    // o botão cai no Virtual Office em vez de fingir que é domingo.
    day: WEEKDAY_INDEX[get('weekday')] ?? -1,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

export function CheckinMeetingButton() {
  const [activeMeeting, setActiveMeeting] = useState<MeetingSlot | null>(null);
  const [isBlinking, setIsBlinking] = useState(false);
  const [config, setConfig] = useState<MeetingLinksConfig>(DEFAULT_CONFIG);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'meeting_links')
        .maybeSingle();
      if (!cancelled && data?.value) {
        const settings = data.value;
        const v: { [key: string]: Json | undefined } = isRecord(settings) ? settings : {};
        setConfig({
          checkin: mergeMeetingSlot(v.checkin, DEFAULT_CONFIG.checkin),
          checkout: mergeMeetingSlot(v.checkout, DEFAULT_CONFIG.checkout),
          checkout_friday: mergeMeetingSlot(v.checkout_friday, DEFAULT_CONFIG.checkout_friday),
        });
      }
    };
    load();
    const interval = setInterval(load, 60_000);
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  useEffect(() => {
    const check = () => {
      const { day, minutes: nowMinutes } = nowInMeetingTimezone();
      const slots: MeetingSlot[] = [config.checkin, config.checkout, config.checkout_friday]
        .filter((s) => Array.isArray(s.days) && s.days.includes(day));

      for (const w of slots) {
        const meetingMinutes = w.startHour * 60 + w.startMinute;
        const windowStart = meetingMinutes - WINDOW_BEFORE;
        const windowEnd = meetingMinutes + WINDOW_AFTER;

        if (nowMinutes >= windowStart && nowMinutes <= windowEnd) {
          setActiveMeeting(w);
          setIsBlinking(nowMinutes >= meetingMinutes && nowMinutes < meetingMinutes + BLINK_DURATION);
          return;
        }
      }
      setActiveMeeting(null);
      setIsBlinking(false);
    };

    check();
    const interval = setInterval(check, 15_000);
    return () => clearInterval(interval);
  }, [config]);

  const link = activeMeeting?.link ?? DISCORD_WEB;
  const label = activeMeeting?.label ?? 'Virtual Office';

  /**
   * Tenta o aplicativo e cai para o site se ele não responder.
   *
   * Não existe API que diga se um protocolo custom foi atendido. O sinal usado
   * é a página perder o foco, e ela perde nos dois desfechos bons: o app assume
   * a tela, ou o próprio navegador abre a confirmação "Abrir Discord?". Sem
   * aplicativo instalado nada disso acontece, o foco fica onde está, e só aí o
   * site é aberto.
   *
   * A aba de reserva nasce dentro do clique de propósito: um window.open
   * disparado lá de dentro do setTimeout seria barrado pelo bloqueador de
   * pop-ups, e a pessoa ficaria sem app e sem site.
   */
  const abrirVirtualOffice = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();

    const reserva = window.open('', '_blank');
    // Corta a referência de volta para esta aba antes de mandar a reserva para
    // um domínio de terceiro.
    if (reserva) reserva.opener = null;

    let respondeu = false;
    const marcar = () => { respondeu = true; };
    window.addEventListener('blur', marcar, { once: true });
    document.addEventListener('visibilitychange', marcar, { once: true });

    window.location.href = DISCORD_APP;

    window.setTimeout(() => {
      window.removeEventListener('blur', marcar);
      document.removeEventListener('visibilitychange', marcar);

      if (respondeu) {
        reserva?.close();
        return;
      }
      if (reserva) reserva.location.href = DISCORD_WEB;
      else window.open(DISCORD_WEB, '_blank', 'noopener,noreferrer');
    }, APP_FALLBACK_DELAY);
  };

  return (
    // Sem rótulo: o ícone basta, e o texto variava a cada troca de reunião,
    // empurrando o resto da barra. O nome vive no tooltip e no aria-label, que
    // é o que o leitor de tela anuncia.
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={activeMeeting ? 'default' : 'outline'}
          size="icon"
          className={cn('h-9 w-9', isBlinking && 'animate-pulse')}
          asChild
        >
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            onClick={activeMeeting ? undefined : abrirVirtualOffice}
          >
            <Video className="h-4 w-4" />
          </a>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
