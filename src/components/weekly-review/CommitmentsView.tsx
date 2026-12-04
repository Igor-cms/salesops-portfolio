// Fechamento da reunião do Check-out Semanal: registrar os compromissos da
// próxima semana (com vínculo opcional a conta/funil ou SDR) e revisar os
// pendentes — tudo numa tela só, sem scroll desnecessário.

import { useMemo, useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { WeeklyReviewData } from '@/hooks/useWeeklyReview';

interface Props {
  data: WeeklyReviewData;
  onBack: () => void;
  onAddCommitment: (input: {
    description: string;
    ownerName: string;
    dueDate: string | null;
    clientId: string | null;
    sdrUserId: string | null;
    pipelineId: string | null;
  }) => Promise<void>;
  onToggleCommitment: (id: string, done: boolean) => void;
}

export function CommitmentsView({ data, onBack, onAddCommitment, onToggleCommitment }: Props) {
  const [description, setDescription] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [link, setLink] = useState<string>('none'); // 'none' | 'acc:{clientId}' | 'sdr:{userId}:{clientId}'
  const [pipelineId, setPipelineId] = useState<string>('none');
  const [saving, setSaving] = useState(false);

  const linkedAccount = useMemo(() => {
    if (!link.startsWith('acc:')) return null;
    const clientId = link.slice(4);
    return data.accounts.find((a) => a.clientId === clientId) ?? null;
  }, [link, data.accounts]);

  const canSubmit = description.trim().length > 0 && ownerName.trim().length > 0 && !saving;

  const submit = async () => {
    if (!canSubmit) return;
    let clientId: string | null = null;
    let sdrUserId: string | null = null;
    if (link.startsWith('acc:')) {
      clientId = link.slice(4);
    } else if (link.startsWith('sdr:')) {
      sdrUserId = link.split(':')[1] ?? null;
    }
    setSaving(true);
    try {
      await onAddCommitment({
        description: description.trim(),
        ownerName: ownerName.trim(),
        dueDate: dueDate || null,
        clientId,
        sdrUserId,
        pipelineId: clientId && pipelineId !== 'none' ? pipelineId : null,
      });
      setDescription('');
      setOwnerName('');
      setDueDate('');
      setLink('none');
      setPipelineId('none');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-4 min-h-0">
      {/* Cabeçalho */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="mr-1 h-4 w-4" /> Voltar
        </Button>
        <h1 className="text-2xl font-bold">Compromissos da próxima semana</h1>
      </div>

      {/* Form de novo compromisso */}
      <div className="rounded-xl border bg-card p-5">
        <p className="mb-3 text-base font-medium">Novo compromisso</p>
        <div className="grid grid-cols-[3fr_1.5fr_1fr_1.5fr_1.5fr_auto] items-end gap-2">
          <div>
            <p className="mb-1 text-sm text-muted-foreground">Descrição</p>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="O que será feito até a próxima sexta"
            />
          </div>
          <div>
            <p className="mb-1 text-sm text-muted-foreground">Dono</p>
            <Input
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Responsável"
            />
          </div>
          <div>
            <p className="mb-1 text-sm text-muted-foreground">Prazo</p>
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div>
            <p className="mb-1 text-sm text-muted-foreground">Vínculo</p>
            <Select
              value={link}
              onValueChange={(v) => {
                setLink(v);
                setPipelineId('none');
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Vínculo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Sem vínculo</SelectItem>
                <SelectGroup>
                  <SelectLabel>Contas</SelectLabel>
                  {data.accounts.map((a) => (
                    <SelectItem key={a.clientId} value={`acc:${a.clientId}`}>
                      {a.clientName}
                    </SelectItem>
                  ))}
                </SelectGroup>
                <SelectGroup>
                  <SelectLabel>SDRs</SelectLabel>
                  {data.sdrs.map((s) => (
                    <SelectItem key={`${s.userId}:${s.clientId}`} value={`sdr:${s.userId}:${s.clientId}`}>
                      {s.name} · {s.clientName}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div>
            <p className="mb-1 text-sm text-muted-foreground">Funil (opcional)</p>
            <Select
              value={pipelineId}
              onValueChange={setPipelineId}
              disabled={!linkedAccount}
            >
              <SelectTrigger>
                <SelectValue placeholder="Funil" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Conta toda</SelectItem>
                {(linkedAccount?.funnels ?? []).map((f) => (
                  <SelectItem key={f.pipelineId} value={f.pipelineId}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={submit} disabled={!canSubmit}>
            <Plus className="mr-1 h-4 w-4" /> Registrar
          </Button>
        </div>
      </div>

      {/* Registrados nesta semana + pendentes antigos */}
      <div className="flex flex-1 flex-col rounded-xl border bg-card p-4 min-h-0">
        <p className="mb-2 text-base font-medium">Registrados e pendentes</p>
        <div className="grid flex-1 auto-rows-min grid-cols-2 gap-2 overflow-auto">
          {data.prevCommitments.map((c) => (
            <div
              key={`${c.source}:${c.id}`}
              className={`flex items-start gap-3 rounded-lg border p-3 ${
                c.status === 'open' && c.ageWeeks >= 1 ? 'border-red-200 bg-red-50/60' : 'border-border'
              }`}
            >
              {c.source === 'weekly' ? (
                <Checkbox
                  className="mt-1"
                  checked={c.status === 'done'}
                  onCheckedChange={(v) => onToggleCommitment(c.id, v === true)}
                />
              ) : (
                <Badge variant="secondary" className="mt-0.5 shrink-0">
                  1:1
                </Badge>
              )}
              <div className="min-w-0">
                <p className={`leading-snug ${c.status === 'done' ? 'text-muted-foreground line-through' : ''}`}>
                  {c.description}
                </p>
                <p className="text-sm text-muted-foreground">
                  {c.ownerName}
                  {c.linkLabel && ` · ${c.linkLabel}`}
                  {c.dueDate &&
                    ` · prazo ${new Date(`${c.dueDate}T12:00:00`).toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                    })}`}
                  {c.status === 'open' && c.ageWeeks >= 1 && (
                    <span className="font-medium text-red-700">
                      {' '}· pendente há {c.ageWeeks} semana{c.ageWeeks > 1 ? 's' : ''}
                    </span>
                  )}
                </p>
              </div>
            </div>
          ))}
          {data.prevCommitments.length === 0 && (
            <p className="text-muted-foreground">Nenhum compromisso registrado ainda.</p>
          )}
        </div>
      </div>
    </div>
  );
}
