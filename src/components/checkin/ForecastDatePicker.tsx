// Campo de "Previsão de conclusão" das tarefas de developer.
//
// Substitui o <input type="date"> nativo, que renderizava no locale do
// navegador (em en-US aparecia "mm/dd/yyyy", com três caixinhas). Aqui o valor
// aparece só como dd/MM — o ano continua existindo no dado e é escolhido pelo
// calendário, que abre no mês da data atual quando ainda não há previsão.
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarPicker } from '@/components/ui/calendar';
import { CalendarDays } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { shortForecast } from '@/lib/devSubtasks';

interface ForecastDatePickerProps {
  /** Data no formato 'yyyy-MM-dd' (como vai para o banco). */
  value?: string | null;
  /** Recebe 'yyyy-MM-dd', ou '' quando a previsão é limpa. */
  onChange: (value: string) => void;
  className?: string;
}

// 'yyyy-MM-dd' -> Date ao meio-dia: evita o deslocamento de fuso que faria
// 01/08 virar 31/07 em fusos negativos.
function toDate(iso?: string | null): Date | undefined {
  if (!iso) return undefined;
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function ForecastDatePicker({ value, onChange, className }: ForecastDatePickerProps) {
  const selected = toDate(value);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-label="Escolher previsão de conclusão"
          className={cn(
            'h-7 w-[6.5rem] justify-between bg-background px-2 text-xs font-normal',
            !value && 'text-muted-foreground',
            className,
          )}
        >
          {value ? shortForecast(value) : 'dd/mm'}
          <CalendarDays className="h-3.5 w-3.5 opacity-70" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <CalendarPicker
          mode="single"
          locale={ptBR}
          selected={selected}
          defaultMonth={selected}
          // Clicar na data já marcada limpa a previsão (onSelect vem undefined).
          onSelect={(date) => onChange(date ? format(date, 'yyyy-MM-dd') : '')}
          initialFocus
        />
        {value && (
          <div className="border-t p-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-full text-xs"
              onClick={() => onChange('')}
            >
              Limpar previsão
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
