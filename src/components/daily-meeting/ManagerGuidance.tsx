// Pergunta do gestor na Reunião Diária.
//
// Mostra a pergunta que o gestor configurou para o representante no período
// (daily_checkin_settings, com snapshot do log do dia). No check-out, exibe
// também as respostas do rep.
//
// O DIRECIONAMENTO do gestor não entra aqui: a reunião é projetada para o time
// todo e o direcionamento é combinado entre gestor e pessoa. Ele segue gravado
// e visível nas telas de check-in — só não aparece na reunião.

import { MessageSquareQuote } from 'lucide-react';
import type { ManagerGuidance as Guidance, MeetingMode } from '@/hooks/useDailyMeeting';

interface Props {
  guidance: Guidance;
  mode: MeetingMode;
}

export function ManagerGuidance({ guidance, mode }: Props) {
  const hasAnything = guidance.question || guidance.answers.length > 0;
  if (!hasAnything) return null;

  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-start gap-4">
        {guidance.question && (
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-medium text-primary">
              <MessageSquareQuote className="h-4 w-4" /> Pergunta do gestor
            </p>
            <p className="mt-1 text-lg italic leading-snug">“{guidance.question}”</p>
            {mode === 'checkout' &&
              guidance.answers.map((a, i) => (
                <p key={i} className="mt-1 text-base text-muted-foreground">
                  → {a.answer}
                </p>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
