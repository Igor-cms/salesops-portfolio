// Rodapé da tela individual: impedimentos abertos (com envelhecimento) e
// registro rápido. Regra do rito: impedimento não se discute na reunião —
// registra, ganha dono e prazo, e segue.

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarIcon, Check, ChevronsUpDown, Flag, LifeBuoy, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import type { ImpedimentVM, SupportTicketVM } from '@/hooks/useDailyMeeting';

const TICKET_PRIORITY: Record<string, { label: string; cls: string }> = {
  urgent: { label: 'Urgente', cls: 'bg-red-500/15 text-red-600' },
  high: { label: 'Alta', cls: 'bg-amber-500/15 text-amber-600' },
  medium: { label: 'Média', cls: 'bg-primary/15 text-primary' },
  low: { label: 'Baixa', cls: 'bg-muted text-muted-foreground' },
};

function ageLabel(openedAt: string): string {
  const days = Math.floor((Date.now() - new Date(openedAt).getTime()) / 86_400_000);
  if (days <= 0) return 'hoje';
  const opened = new Date(openedAt);
  const weekday = opened.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  return days < 7 ? `desde ${weekday}` : `há ${days} dias`;
}

interface Person {
  id: string;
  full_name: string | null;
  email: string;
}

interface Props {
  impediments: ImpedimentVM[];
  tickets?: SupportTicketVM[];
  onAdd: (
    description: string,
    ownerName: string,
    ownerUserId: string | null,
    dueDate: string | null,
  ) => Promise<void>;
  onResolve?: (id: string, note: string | null) => Promise<void>;
}

// Botão de resolver impedimento (inline, sem sair da tela): popover com nota
// opcional de como foi resolvido + confirmar.
function ResolveImpediment({ id, onResolve }: { id: string; onResolve: (id: string, note: string | null) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const confirm = async () => {
    setSaving(true);
    try {
      await onResolve(id, note.trim() || null);
      setOpen(false);
      setNote('');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-6 shrink-0 px-1.5 text-xs text-emerald-600" title="Marcar como resolvido">
          <Check className="mr-0.5 h-3.5 w-3.5" /> Resolver
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-2" align="end">
        <p className="text-sm font-medium">Resolver impedimento</p>
        <Textarea placeholder="Como foi resolvido (opcional)…" value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="resize-none" />
        <Button size="sm" className="w-full" onClick={confirm} disabled={saving}>
          <Check className="mr-1 h-4 w-4" /> Marcar como resolvido
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export function ImpedimentsBar({ impediments, tickets = [], onAdd, onResolve }: Props) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState<string>('');
  const [ownerName, setOwnerName] = useState<string>('');
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [due, setDue] = useState<Date | undefined>(() => new Date());
  const [saving, setSaving] = useState(false);

  // Pessoas ativas para o dono do impedimento (combobox com busca).
  const { data: people = [] } = useQuery({
    queryKey: ['impediment-people'],
    enabled: open,
    queryFn: async (): Promise<Person[]> => {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, is_active')
        .order('full_name');
      return (data ?? [])
        .filter((p) => String(p.is_active) !== 'false')
        .map((p) => ({ id: p.id, full_name: p.full_name, email: p.email }));
    },
  });

  const reset = () => {
    setDescription('');
    setOwnerId('');
    setOwnerName('');
    setDue(new Date());
  };

  const submit = async () => {
    if (!description.trim() || !ownerName.trim()) return;
    setSaving(true);
    try {
      await onAdd(
        description.trim(),
        ownerName.trim(),
        ownerId || null,
        due ? format(due, 'yyyy-MM-dd') : null,
      );
      reset();
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="min-w-0 flex-1 space-y-1">
        {impediments.length === 0 && tickets.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2">
            <Flag className="h-4 w-4 shrink-0" /> Sem impedimentos ou tickets abertos
          </p>
        ) : (
          <>
            {impediments.slice(0, 2).map((i) => (
              <div
                key={i.id}
                className="flex items-center gap-2 rounded-md bg-amber-500/10 px-2 py-1"
              >
                <Flag className="h-4 w-4 shrink-0 text-amber-600" />
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 shrink-0">
                  Impedimento
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {i.description}{' '}
                  <span className="text-muted-foreground">
                    (dono: {i.ownerName}, {ageLabel(i.openedAt)})
                  </span>
                </span>
                {onResolve && <ResolveImpediment id={i.id} onResolve={onResolve} />}
              </div>
            ))}
            {tickets.slice(0, 2).map((t) => {
              const p = TICKET_PRIORITY[t.priority] ?? TICKET_PRIORITY.medium;
              return (
                <div key={t.id} className="flex items-center gap-2 rounded-md bg-primary/[0.06] px-2 py-1">
                  <LifeBuoy className="h-4 w-4 shrink-0 text-primary" />
                  <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium text-primary shrink-0">
                    Ticket
                  </span>
                  <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium shrink-0', p.cls)}>
                    {p.label}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                </div>
              );
            })}
            {Math.max(0, impediments.length - 2) + Math.max(0, tickets.length - 2) > 0 && (
              <p className="text-sm text-muted-foreground">
                +{Math.max(0, impediments.length - 2) + Math.max(0, tickets.length - 2)} outros
              </p>
            )}
          </>
        )}
      </div>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="shrink-0">
            <Plus className="mr-1 h-4 w-4" /> Impedimento
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-96 space-y-3" align="end">
          <p className="text-sm font-medium">Registrar impedimento</p>

          {/* Descrição com mais espaço */}
          <Textarea
            placeholder="Descreva o impedimento…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            className="resize-none"
          />

          {/* Dono: combobox de pessoas com busca */}
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Dono da resolução</label>
            <Popover open={ownerOpen} onOpenChange={setOwnerOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  className="w-full justify-between font-normal"
                >
                  <span className={cn(!ownerName && 'text-muted-foreground')}>
                    {ownerName || 'Selecionar pessoa…'}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Buscar pessoa…" />
                  <CommandList>
                    <CommandEmpty>Ninguém encontrado.</CommandEmpty>
                    <CommandGroup>
                      {people.map((p) => {
                        const label = p.full_name || p.email;
                        return (
                          <CommandItem
                            key={p.id}
                            value={label}
                            onSelect={() => {
                              setOwnerId(p.id);
                              setOwnerName(label);
                              setOwnerOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4',
                                ownerId === p.id ? 'opacity-100' : 'opacity-0',
                              )}
                            />
                            {label}
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          {/* Prazo: hoje pré-preenchido, abre calendário */}
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">Prazo</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-start font-normal"
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {due ? format(due, 'dd/MM/yyyy', { locale: ptBR }) : 'Sem prazo'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={due} onSelect={setDue} locale={ptBR} initialFocus />
              </PopoverContent>
            </Popover>
          </div>

          <Button
            className="w-full"
            size="sm"
            onClick={submit}
            disabled={saving || !description.trim() || !ownerName.trim()}
          >
            Registrar e seguir
          </Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}
