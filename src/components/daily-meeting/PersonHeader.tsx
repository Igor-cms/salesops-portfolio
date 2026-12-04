// Cabeçalho da tela individual: identidade, posição na fila, modo,
// selo de status com motivo e timer regressivo de 90s.

import { useEffect, useState } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { PersonEntry, MeetingMode } from '@/hooks/useDailyMeeting';
import { STATUS_BADGE } from './statusVisuals';

const SECONDS = 90;

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
}

function Timer({ resetKey }: { resetKey: string }) {
  const [left, setLeft] = useState(SECONDS);

  useEffect(() => {
    setLeft(SECONDS);
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [resetKey]);

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  const tone =
    left === 0
      ? 'text-red-600 animate-pulse'
      : left <= 15
        ? 'text-red-600'
        : left <= 30
          ? 'text-amber-600'
          : 'text-muted-foreground';

  return (
    <div className={`flex items-center gap-1.5 font-semibold tabular-nums text-xl ${tone}`}>
      <Clock className="h-5 w-5" />
      {mm}:{ss}
    </div>
  );
}

interface Props {
  entry: PersonEntry;
  index: number; // 0-based
  total: number;
  mode: MeetingMode;
  dateLabel: string;
}

export function PersonHeader({ entry, index, total, mode, dateLabel }: Props) {
  const roleLabel = entry.role === 'developer' ? 'Dev' : entry.role === 'sdr' ? 'SDR' : 'AE';
  const modeLabel = mode === 'checkin' ? 'Check-in' : 'Check-out';

  return (
    <div className="flex items-center gap-4">
      <Avatar className="h-14 w-14 text-lg">
        {entry.avatarUrl && <AvatarImage src={entry.avatarUrl} alt={entry.name} />}
        <AvatarFallback className="bg-primary/10 text-primary font-semibold">
          {initials(entry.name)}
        </AvatarFallback>
      </Avatar>

      <div className="min-w-0">
        <h1 className="text-2xl font-bold leading-tight truncate">{entry.name}</h1>
        <p className="text-muted-foreground text-sm">
          {roleLabel} · {entry.clientName} · {modeLabel} · {dateLabel} · pessoa{' '}
          {index + 1} de {total}
        </p>
      </div>

      <div className="ml-auto flex items-center gap-4">
        {entry.status.color !== 'green' && (
          <span
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium ${STATUS_BADGE[entry.status.color]}`}
          >
            <AlertTriangle className="h-4 w-4" />
            {entry.status.color === 'red' ? 'Crítico' : 'Atenção'}: {entry.status.reason}
          </span>
        )}
        <Timer resetKey={`${entry.key}:${mode}`} />
      </div>
    </div>
  );
}
