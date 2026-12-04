import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Card, CardContent } from '@/components/ui/card';
import { ExternalLink, Loader2, Trash2, Building2, CalendarClock, CheckCircle2, Circle } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { DealSearchCombobox } from '@/components/common/DealSearchCombobox';
import { SUPPORT_COLUMNS, SUPPORT_PRIORITY, SUPPORT_STATUS_LABEL } from './supportMeta';
import {
  useSupportTickets,
  useLinkedDeal,
  useDealActivities,
  SUPPORT_DEAL_URL,
  SupportPriority,
  SupportStatus,
  SupportTicket,
} from '@/hooks/useSupportTickets';

interface SupportTicketSheetProps {
  ticket: SupportTicket | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientName?: string;
  /** Cliente externo: sem edição. */
  readOnly?: boolean;
}

function fmt(date: string | null) {
  if (!date) return null;
  try {
    return format(new Date(date), "dd/MM/yyyy HH:mm", { locale: ptBR });
  } catch {
    return date;
  }
}

export default function SupportTicketSheet({ ticket, open, onOpenChange, clientName, readOnly }: SupportTicketSheetProps) {
  const { toast } = useToast();
  const { updateTicket, deleteTicket, tickets } = useSupportTickets(undefined);
  const { data: deal } = useLinkedDeal(ticket?.deal_pipedrive_id);
  const { data: activities, isLoading: activitiesLoading } = useDealActivities(ticket?.deal_pipedrive_id);

  const [status, setStatus] = useState<SupportStatus>('open');
  const [priority, setPriority] = useState<SupportPriority>('medium');
  const [assigned, setAssigned] = useState<string>('');
  const [problem, setProblem] = useState('');
  const [needed, setNeeded] = useState('');
  const [dealId, setDealId] = useState('');
  const [dirty, setDirty] = useState(false);

  // Pessoas ativas para o responsável pelo ticket.
  const { data: people = [] } = useQuery({
    queryKey: ['ticket-assignee-people'],
    enabled: open,
    queryFn: async () => {
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, is_active')
        .order('full_name');
      return (data ?? [])
        .filter((p) => String(p.is_active) !== 'false')
        .map((p) => ({ id: p.id as string, label: (p.full_name as string) || (p.email as string) }));
    },
  });

  useEffect(() => {
    if (!ticket) return;
    setStatus(ticket.status);
    setPriority(ticket.priority);
    setAssigned(ticket.assigned_to ?? '');
    setProblem(ticket.problem ?? '');
    setNeeded(ticket.needed_to_proceed ?? '');
    setDealId(ticket.deal_pipedrive_id ?? '');
    setDirty(false);
  }, [ticket?.id]);

  if (!ticket) return null;

  const priorMeta = SUPPORT_PRIORITY[priority] ?? SUPPORT_PRIORITY.medium;

  // Histórico de tickets anteriores da mesma conta (exclui o atual).
  const previousTickets = tickets.filter((t) => t.client_id === ticket.client_id && t.id !== ticket.id);

  const persist = async (patch: Partial<SupportTicket>) => {
    try {
      await updateTicket.mutateAsync({ id: ticket.id, patch });
      setDirty(false);
    } catch {
      toast({ title: 'Erro', description: 'Não foi possível salvar.', variant: 'destructive' });
    }
  };

  const handleStatus = (v: SupportStatus) => { setStatus(v); persist({ status: v }); };
  const handlePriority = (v: SupportPriority) => { setPriority(v); persist({ priority: v }); };
  const handleAssigned = (v: string) => {
    const next = v === 'none' ? null : v;
    setAssigned(next ?? '');
    persist({ assigned_to: next });
  };
  const handleDeal = (v: string) => { setDealId(v); persist({ deal_pipedrive_id: v || null }); };

  const saveText = () => persist({ problem: problem.trim() || null, needed_to_proceed: needed.trim() || null });

  const handleDelete = async () => {
    try {
      await deleteTicket.mutateAsync(ticket.id);
      onOpenChange(false);
    } catch {
      toast({ title: 'Erro', description: 'Não foi possível excluir.', variant: 'destructive' });
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader className="text-left">
          <SheetTitle className="pr-6">{ticket.title}</SheetTitle>
          <SheetDescription className="flex items-center gap-2">
            {clientName && (
              <span className="flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{clientName}</span>
            )}
            {readOnly && <Badge variant="outline" className="text-[10px]">somente leitura</Badge>}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-5">
          {/* Status + prioridade */}
          {readOnly ? (
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{SUPPORT_STATUS_LABEL[status]}</Badge>
              <Badge variant="secondary" className={priorMeta.className}>{priorMeta.label}</Badge>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-xs">Status</Label>
                <Select value={status} onValueChange={(v) => handleStatus(v as SupportStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SUPPORT_COLUMNS.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs">Prioridade</Label>
                <Select value={priority} onValueChange={(v) => handlePriority(v as SupportPriority)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SUPPORT_PRIORITY) as SupportPriority[]).map((p) =>
                      <SelectItem key={p} value={p}>{SUPPORT_PRIORITY[p].label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* Responsável pelo ticket */}
          <div className="grid gap-1.5">
            <Label className="text-xs">Responsável</Label>
            {readOnly ? (
              <Badge variant="secondary" className="w-fit">
                {people.find((p) => p.id === assigned)?.label ?? 'Sem responsável'}
              </Badge>
            ) : (
              <Select value={assigned || 'none'} onValueChange={handleAssigned}>
                <SelectTrigger><SelectValue placeholder="Sem responsável" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem responsável</SelectItem>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Deal vinculado */}
          <div className="grid gap-1.5">
            <Label className="text-xs">Deal vinculado</Label>
            {!readOnly && (
              <DealSearchCombobox value={dealId} onValueChange={handleDeal} clientId={ticket.client_id} />
            )}
            {deal ? (
              <Card className="bg-muted/30">
                <CardContent className="space-y-1 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{deal.title || `Deal #${deal.pipedrive_id}`}</span>
                    <a
                      href={SUPPORT_DEAL_URL(deal.pipedrive_id)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      Abrir no Pipedrive <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  {deal.organization_name && <p className="text-xs text-muted-foreground">{deal.organization_name}</p>}
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    {deal.stage && <span>Etapa: {deal.stage}</span>}
                    {deal.status && <span>Status: {deal.status}</span>}
                    {deal.amount != null && (
                      <span>Valor: {deal.amount.toLocaleString('pt-BR', { style: 'currency', currency: deal.currency || 'BRL' })}</span>
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : ticket.deal_pipedrive_id ? (
              <p className="text-xs text-muted-foreground">Deal #{ticket.deal_pipedrive_id} (não sincronizado localmente)</p>
            ) : (
              !readOnly && <p className="text-xs text-muted-foreground">Nenhum deal vinculado.</p>
            )}
          </div>

          {/* Problema / o que falta */}
          <div className="grid gap-1.5">
            <Label className="text-xs">Qual problema estamos tratando?</Label>
            {readOnly ? (
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{problem || '—'}</p>
            ) : (
              <Textarea value={problem} onChange={(e) => { setProblem(e.target.value); setDirty(true); }} onBlur={saveText} rows={3} />
            )}
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs">O que precisamos para prosseguir?</Label>
            {readOnly ? (
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{needed || '—'}</p>
            ) : (
              <Textarea value={needed} onChange={(e) => { setNeeded(e.target.value); setDirty(true); }} onBlur={saveText} rows={3} />
            )}
          </div>

          <Separator />

          {/* Histórico: atividades do deal */}
          <div className="grid gap-2">
            <Label className="text-xs">Atividades do deal</Label>
            {!ticket.deal_pipedrive_id ? (
              <p className="text-xs text-muted-foreground">Vincule um deal para ver as atividades.</p>
            ) : activitiesLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : activities && activities.length > 0 ? (
              <div className="space-y-2">
                {activities.map((a) => (
                  <div key={a.id} className="flex items-start gap-2 rounded-md border border-border/60 p-2 text-xs">
                    {a.done ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium">{a.subject || a.type || 'Atividade'}</p>
                      {(a.note || a.public_description) && (
                        <p className="text-muted-foreground line-clamp-2">{a.note || a.public_description}</p>
                      )}
                      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        <CalendarClock className="h-3 w-3" />
                        {fmt(a.marked_as_done_time || a.due_date || a.pipedrive_add_time) || '—'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Sem atividades para este deal.</p>
            )}
          </div>

          {/* Histórico: tickets anteriores da conta */}
          <div className="grid gap-2">
            <Label className="text-xs">Tickets anteriores desta conta</Label>
            {previousTickets.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum outro ticket.</p>
            ) : (
              <div className="space-y-1.5">
                {previousTickets.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 rounded-md border border-border/60 p-2 text-xs">
                    <span className="truncate">{t.title}</span>
                    <Badge variant="outline" className="shrink-0 text-[10px]">{SUPPORT_STATUS_LABEL[t.status]}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          {!readOnly && (
            <>
              <Separator />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">
                  Criado {fmt(ticket.created_at)}
                  {dirty && ' · alterações não salvas'}
                </span>
                <Button variant="ghost" size="sm" className="text-destructive" onClick={handleDelete} disabled={deleteTicket.isPending}>
                  <Trash2 className="mr-1.5 h-4 w-4" /> Excluir
                </Button>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
