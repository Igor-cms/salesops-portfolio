import { useState, useMemo, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CalendarIcon, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useDealMutations, CreateDealData } from '@/hooks/useDealMutations';
import { Deal } from '@/types/pipeline';

interface PipelineOption {
  id: string;
  name: string;
}

interface StageOption {
  id: string;
  name: string;
  pipelineId?: string | null;
}

interface CreateDealDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  currency?: string;
  pipelines: PipelineOption[];
  stages: StageOption[];
  onDealCreated: (deal: Deal) => void;
}

export function CreateDealDialog({
  open,
  onOpenChange,
  clientId,
  currency = 'BRL',
  pipelines,
  stages,
  onDealCreated,
}: CreateDealDialogProps) {
  const { createDeal, isLoading } = useDealMutations(clientId);

  // Required fields
  const [title, setTitle] = useState('');
  const [orgName, setOrgName] = useState('');
  const [personName, setPersonName] = useState('');

  // Pipeline & Stage
  const [selectedPipeline, setSelectedPipeline] = useState<string>('');
  const [selectedStage, setSelectedStage] = useState<string>('');

  // Optional fields
  const [value, setValue] = useState('');
  const [expectedCloseDate, setExpectedCloseDate] = useState<Date | undefined>();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');

  // Rastro reunião -> negócio
  const [originMeetingId, setOriginMeetingId] = useState('');
  const [noOrigin, setNoOrigin] = useState(false);
  const [noOriginReason, setNoOriginReason] = useState('');

  // É New Clients? Decide pela regex no nome do pipeline selecionado. O vínculo
  // de origem só é obrigatório nesse funil.
  const isNewClients = useMemo(() => {
    const name = pipelines.find((p) => p.id === selectedPipeline)?.name ?? '';
    return /new\s*client/i.test(name);
  }, [pipelines, selectedPipeline]);

  // Reuniões recentes da conta para escolher a origem (90 dias).
  const { data: meetings = [] } = useQuery({
    queryKey: ['origin-meetings', clientId],
    enabled: open && isNewClients,
    queryFn: async () => {
      const since = new Date();
      since.setDate(since.getDate() - 90);
      const { data } = await supabase
        .from('meetings')
        .select('id, guest_name, guest_company, scheduled_at, status')
        .eq('client_id', clientId)
        .gte('scheduled_at', since.toISOString())
        .order('scheduled_at', { ascending: false })
        .limit(200);
      return data ?? [];
    },
  });

  const filteredStages = useMemo(() => {
    if (!selectedPipeline) return stages;
    return stages.filter((s) => s.pipelineId === selectedPipeline);
  }, [stages, selectedPipeline]);

  // Limpa a origem ao alternar checkbox (mutuamente exclusivos).
  useEffect(() => {
    if (noOrigin) setOriginMeetingId('');
    else setNoOriginReason('');
  }, [noOrigin]);

  // Auto-select first pipeline if only one
  useMemo(() => {
    if (pipelines.length === 1 && !selectedPipeline) {
      setSelectedPipeline(pipelines[0].id);
    }
  }, [pipelines, selectedPipeline]);

  const resetForm = () => {
    setTitle('');
    setOrgName('');
    setPersonName('');
    setSelectedPipeline(pipelines.length === 1 ? pipelines[0].id : '');
    setSelectedStage('');
    setValue('');
    setExpectedCloseDate(undefined);
    setPhone('');
    setEmail('');
    setNotes('');
    setOriginMeetingId('');
    setNoOrigin(false);
    setNoOriginReason('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const dealData: CreateDealData = {
      title,
      org_name: orgName || undefined,
      person_name: personName || undefined,
      pipeline_id: selectedPipeline ? parseInt(selectedPipeline, 10) : undefined,
      stage_id: selectedStage ? parseInt(selectedStage, 10) : undefined,
      value: value ? parseFloat(value) : undefined,
      currency,
      expected_close_date: expectedCloseDate
        ? format(expectedCloseDate, 'yyyy-MM-dd')
        : undefined,
      phone: phone || undefined,
      email: email || undefined,
      notes: notes || undefined,
      origin_meeting_id: isNewClients && !noOrigin ? originMeetingId || undefined : undefined,
      no_origin_reason: isNewClients && noOrigin ? noOriginReason || undefined : undefined,
    };

    const result = await createDeal(dealData);
    if (result.success && result.deal) {
      onDealCreated(result.deal);
      resetForm();
      onOpenChange(false);
    }
  };

  // New Clients exige origem: reunião escolhida OU motivo de ausência preenchido.
  const originValid =
    !isNewClients ||
    (noOrigin ? noOriginReason.trim().length > 0 : originMeetingId.length > 0);
  const isValid =
    title.trim().length > 0 &&
    orgName.trim().length > 0 &&
    personName.trim().length > 0 &&
    originValid;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo Deal</DialogTitle>
          <DialogDescription>
            Crie uma nova oportunidade. Ela será sincronizada automaticamente com o Pipedrive.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Required fields */}
          <div className="space-y-3">
            <div>
              <Label htmlFor="deal-title">Título *</Label>
              <Input
                id="deal-title"
                placeholder="Ex: Contrato Empresa X"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="deal-org">Organização *</Label>
              <Input
                id="deal-org"
                placeholder="Nome da empresa"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="deal-person">Pessoa de contato *</Label>
              <Input
                id="deal-person"
                placeholder="Nome do contato"
                value={personName}
                onChange={(e) => setPersonName(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Pipeline & Stage */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Pipeline</Label>
              <Select value={selectedPipeline} onValueChange={(v) => { setSelectedPipeline(v); setSelectedStage(''); }}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {pipelines.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Etapa</Label>
              <Select value={selectedStage} onValueChange={setSelectedStage} disabled={!selectedPipeline}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {filteredStages.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Reunião de origem (obrigatória em New Clients) */}
          {isNewClients && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
              <Label>Reunião de origem *</Label>
              <Select
                value={originMeetingId}
                onValueChange={setOriginMeetingId}
                disabled={noOrigin}
              >
                <SelectTrigger>
                  <SelectValue placeholder="De qual reunião veio este negócio?" />
                </SelectTrigger>
                <SelectContent>
                  {meetings.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.guest_name}
                      {m.guest_company ? ` · ${m.guest_company}` : ''} ·{' '}
                      {format(new Date(m.scheduled_at), 'dd/MM/yyyy')}
                    </SelectItem>
                  ))}
                  {meetings.length === 0 && (
                    <div className="px-2 py-1.5 text-sm text-muted-foreground">
                      Nenhuma reunião nos últimos 90 dias
                    </div>
                  )}
                </SelectContent>
              </Select>

              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="no-origin"
                  checked={noOrigin}
                  onCheckedChange={(c) => setNoOrigin(c === true)}
                />
                <Label htmlFor="no-origin" className="font-normal cursor-pointer">
                  Sem reunião de origem (inbound / indicação)
                </Label>
              </div>
              {noOrigin && (
                <Input
                  placeholder="Motivo da ausência de reunião *"
                  value={noOriginReason}
                  onChange={(e) => setNoOriginReason(e.target.value)}
                />
              )}
            </div>
          )}

          {/* Value & Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="deal-value">Valor ({currency})</Label>
              <Input
                id="deal-value"
                type="number"
                min="0"
                step="0.01"
                placeholder="0,00"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>

            <div>
              <Label>Data prevista de fechamento</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !expectedCloseDate && 'text-muted-foreground'
                    )}
                    type="button"
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {expectedCloseDate
                      ? format(expectedCloseDate, 'dd/MM/yyyy', { locale: ptBR })
                      : 'Selecionar data'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={expectedCloseDate}
                    onSelect={setExpectedCloseDate}
                    locale={ptBR}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Contact info */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="deal-phone">Telefone</Label>
              <Input
                id="deal-phone"
                placeholder="+55 11 99999-9999"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="deal-email">Email</Label>
              <Input
                id="deal-email"
                type="email"
                placeholder="contato@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <Label htmlFor="deal-notes">Observações</Label>
            <Textarea
              id="deal-notes"
              placeholder="Notas adicionais sobre o deal..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!isValid || isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Criando...
                </>
              ) : (
                'Criar Deal'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
