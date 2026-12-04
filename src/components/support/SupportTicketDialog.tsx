import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2 } from 'lucide-react';
import { useClient } from '@/contexts/ClientContext';
import { useToast } from '@/hooks/use-toast';
import { DealSearchCombobox } from '@/components/common/DealSearchCombobox';
import { SUPPORT_PRIORITY } from './supportMeta';
import { useSupportTickets, SupportPriority } from '@/hooks/useSupportTickets';

interface SupportTicketDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pré-seleciona o cliente (ex.: board já filtrado por conta). */
  defaultClientId?: string | null;
}

export default function SupportTicketDialog({ open, onOpenChange, defaultClientId }: SupportTicketDialogProps) {
  const { clients } = useClient();
  const { toast } = useToast();
  const [clientId, setClientId] = useState<string>(defaultClientId || '');
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [needed, setNeeded] = useState('');
  const [priority, setPriority] = useState<SupportPriority>('medium');
  const [dealId, setDealId] = useState('');

  const { createTicket } = useSupportTickets(undefined);

  const reset = () => {
    setClientId(defaultClientId || '');
    setTitle('');
    setProblem('');
    setNeeded('');
    setPriority('medium');
    setDealId('');
  };

  const handleSubmit = async () => {
    if (!clientId || !title.trim()) {
      toast({ title: 'Faltam dados', description: 'Selecione o cliente e dê um título ao card.', variant: 'destructive' });
      return;
    }
    try {
      await createTicket.mutateAsync({
        client_id: clientId,
        title: title.trim(),
        problem: problem.trim() || null,
        needed_to_proceed: needed.trim() || null,
        priority,
        deal_pipedrive_id: dealId || null,
      });
      toast({ title: 'Card criado', description: 'O card de suporte foi aberto.' });
      reset();
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Erro', description: 'Não foi possível criar o card.', variant: 'destructive' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Novo card de suporte</DialogTitle>
          <DialogDescription>Abra um card e vincule o deal do Pipedrive.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-2">
            <Label>Cliente</Label>
            <Select value={clientId} onValueChange={(v) => { setClientId(v); setDealId(''); }}>
              <SelectTrigger><SelectValue placeholder="Selecionar cliente" /></SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label>Deal vinculado (Pipedrive)</Label>
            <DealSearchCombobox
              value={dealId}
              onValueChange={setDealId}
              clientId={clientId || undefined}
              placeholder={clientId ? 'Buscar deal...' : 'Selecione o cliente primeiro'}
            />
          </div>

          <div className="grid gap-2">
            <Label>Título</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Resumo do suporte" />
          </div>

          <div className="grid gap-2">
            <Label>Qual problema estamos tratando?</Label>
            <Textarea value={problem} onChange={(e) => setProblem(e.target.value)} rows={2} placeholder="Descreva o problema do deal" />
          </div>

          <div className="grid gap-2">
            <Label>O que precisamos para prosseguir?</Label>
            <Textarea value={needed} onChange={(e) => setNeeded(e.target.value)} rows={2} placeholder="O que falta para avançar" />
          </div>

          <div className="grid gap-2">
            <Label>Prioridade</Label>
            <Select value={priority} onValueChange={(v) => setPriority(v as SupportPriority)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(SUPPORT_PRIORITY) as SupportPriority[]).map((p) => (
                  <SelectItem key={p} value={p}>{SUPPORT_PRIORITY[p].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={createTicket.isPending}>
            {createTicket.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Criar card
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
