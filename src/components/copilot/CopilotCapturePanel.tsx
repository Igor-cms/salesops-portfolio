import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  useCopilotCaptures,
  useCaptureSuggestion,
  searchDealsForMatch,
  CopilotCapture,
} from '@/hooks/useCopilotCaptures';
import { resolveSuggestion } from '@/hooks/useCopilotSuggest';
import { CopilotCommitDialog } from '@/components/copilot/CopilotCommitDialog';
import { CopilotQueueItem, CopilotDeal } from '@/hooks/useCopilotQueue';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import {
  ClipboardPaste,
  Image as ImageIcon,
  Loader2,
  Copy,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Search,
  Sparkles,
} from 'lucide-react';

// Painel de capturas (Fluxos 2 e 3): cola a conversa, segue trabalhando a
// fila, e o resultado aparece aqui quando a IA termina — nada bloqueia a UI.

const CHANNELS = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'email', label: 'E-mail' },
  { value: 'other', label: 'Outro' },
];

const STATUS_META: Record<CopilotCapture['status'], { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  pending: { label: 'Na fila', variant: 'secondary' },
  processing: { label: 'Analisando...', variant: 'secondary' },
  ready: { label: 'Pronta', variant: 'default' },
  needs_match: { label: 'Confirmar deal', variant: 'outline' },
  error: { label: 'Erro', variant: 'destructive' },
};

function captureTitle(capture: CopilotCapture) {
  const name = capture.extracted?.contact_name;
  const company = capture.extracted?.company_name;
  if (name || company) return [name, company].filter(Boolean).join(' — ');
  return (capture.raw_text || '').slice(0, 60) || (capture.source === 'image' ? 'Print' : 'Captura');
}

// Diálogo da sugestão pronta (Fluxo 2, passo 5): revisar, copiar, confirmar.
function CaptureSuggestionDialog({
  capture,
  clientId,
  onOpenChange,
}: {
  capture: CopilotCapture;
  clientId: string;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: suggestion, isLoading } = useCaptureSuggestion(capture.id);
  const [message, setMessage] = useState('');
  const [commitOpen, setCommitOpen] = useState(false);
  const [dealItem, setDealItem] = useState<CopilotQueueItem | null>(null);

  useEffect(() => {
    if (suggestion?.suggested_message) setMessage(suggestion.suggested_message);
  }, [suggestion?.suggested_message]);

  // Monta o item p/ reusar o CopilotCommitDialog (sem atividade: só agenda a próxima)
  useEffect(() => {
    if (!capture.matched_deal_pipedrive_id) return;
    (supabase as any)
      .from('pipedrive_deals')
      .select('id, pipedrive_id, title, stage_id, person_pipedrive_id, org_pipedrive_id, next_activity_date, pipedrive_update_time, amount, currency, expected_close_date, owner_name')
      .eq('client_id', clientId)
      .eq('pipedrive_id', capture.matched_deal_pipedrive_id)
      .maybeSingle()
      .then(({ data }: { data: CopilotDeal | null }) => {
        if (data) {
          setDealItem({
            key: `capture-${capture.id}`,
            bucket: 'no_activity',
            activity: null,
            deal: data,
            personName: capture.extracted?.contact_name || null,
            orgName: capture.extracted?.company_name || null,
            stageName: null,
            pipelineId: null,
            pipelineName: null,
          });
        }
      });
  }, [capture.id, capture.matched_deal_pipedrive_id, clientId]);

  const handleCopy = () => {
    navigator.clipboard.writeText(message);
    toast.success('Mensagem copiada!');
    if (suggestion) {
      resolveSuggestion(
        suggestion.id,
        message === suggestion.suggested_message ? 'accepted' : 'edited_accepted',
        message,
      );
    }
  };

  return (
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5" />
              {captureTitle(capture)}
            </DialogTitle>
            {dealItem?.deal?.title && (
              <DialogDescription>Deal: {dealItem.deal.title}</DialogDescription>
            )}
          </DialogHeader>
          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : !suggestion ? (
            <p className="text-sm text-muted-foreground">Sugestão não encontrada para esta captura.</p>
          ) : (
            <div className="space-y-3">
              {suggestion.situation_summary && (
                <p className="text-xs text-muted-foreground">{suggestion.situation_summary}</p>
              )}
              <Textarea value={message} onChange={e => setMessage(e.target.value)} rows={8} className="text-sm" />
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={handleCopy}>
                  <Copy className="h-3.5 w-3.5 mr-2" />
                  Copiar mensagem
                </Button>
                {dealItem && (
                  <Button size="sm" variant="secondary" onClick={() => setCommitOpen(true)}>
                    <CheckCircle2 className="h-3.5 w-3.5 mr-2" />
                    Agendar próxima
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {dealItem && suggestion && (
        <CopilotCommitDialog
          open={commitOpen}
          onOpenChange={setCommitOpen}
          clientId={clientId}
          item={dealItem}
          suggestion={{
            id: suggestion.id,
            situation_summary: suggestion.situation_summary || '',
            suggested_message: suggestion.suggested_message || '',
            message_channel: 'other',
            next_activity: suggestion.next_activity,
            suggested_stage_id: suggestion.suggested_stage_id ?? null,
          }}
          draftMessage={message}
          onCommitted={() => onOpenChange(false)}
        />
      )}
    </>
  );
}

// Diálogo de desambiguação (needs_match): candidatos da IA + busca livre.
function CaptureMatchDialog({
  capture,
  clientId,
  onMatch,
  onOpenChange,
}: {
  capture: CopilotCapture;
  clientId: string;
  onMatch: (dealPipedriveId: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [term, setTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<{ deal_pipedrive_id: string; label: string }[]>([]);

  const allCandidates = (capture.extracted?.candidates || []).filter(c => c.deal_pipedrive_id);
  // O melhor palpite vira uma confirmação de um clique; o resto fica embaixo.
  const suggestedId = capture.extracted?.suggested_deal_pipedrive_id ?? null;
  const suggested = suggestedId
    ? allCandidates.find(c => c.deal_pipedrive_id === suggestedId) ?? allCandidates[0] ?? null
    : allCandidates[0] ?? null;
  const candidates = allCandidates.filter(c => c.deal_pipedrive_id !== suggested?.deal_pipedrive_id);

  const handleSearch = async () => {
    if (!term.trim()) return;
    setSearching(true);
    try {
      setResults(await searchDealsForMatch(clientId, term));
    } finally {
      setSearching(false);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>De quem é esta conversa?</DialogTitle>
          <DialogDescription>
            {capture.extracted?.conversation_summary || 'Não consegui identificar o deal com certeza — escolha abaixo.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {suggested && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Provavelmente é este</p>
              <div className="rounded-lg border-2 border-primary/40 bg-primary/5 p-3">
                <p className="text-sm font-semibold">{suggested.deal_title || suggested.deal_pipedrive_id}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[suggested.person_name, suggested.org_name].filter(Boolean).join(' · ') || 'Sem contato vinculado'}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {capture.extracted?.suggested_reason || (suggested.source ? `Casou por ${suggested.source}` : 'Melhor palpite')}
                </p>
                <Button
                  size="sm"
                  className="mt-2.5 w-full"
                  onClick={() => onMatch(suggested.deal_pipedrive_id!)}
                >
                  Confirmar este deal
                </Button>
              </div>
            </div>
          )}
          {candidates.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                {suggested ? 'Outras possibilidades' : 'Candidatos encontrados'}
              </p>
              {candidates.map((c, i) => (
                <Button
                  key={i}
                  variant="outline"
                  className="w-full justify-start h-auto py-2"
                  onClick={() => onMatch(c.deal_pipedrive_id!)}
                >
                  <div className="text-left">
                    <p className="text-sm">{c.deal_title || c.deal_pipedrive_id}</p>
                    <p className="text-xs text-muted-foreground">
                      {[c.person_name, c.org_name, c.source].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </Button>
              ))}
            </div>
          )}
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Buscar deal (pessoa ou título)</p>
            <div className="flex gap-2">
              <Input
                value={term}
                onChange={e => setTerm(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSearch()}
                placeholder="Ex.: Kevin, Selva Coffee..."
              />
              <Button variant="secondary" size="icon" onClick={handleSearch} disabled={searching}>
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              </Button>
            </div>
            {results.map(r => (
              <Button
                key={r.deal_pipedrive_id}
                variant="ghost"
                className="w-full justify-start"
                onClick={() => onMatch(r.deal_pipedrive_id)}
              >
                {r.label}
              </Button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CopilotCapturePanel({
  clientId,
  onOpenReadyCapture,
}: {
  clientId: string;
  // v2: captura pronta abre no CENTRO da página (experiência CRM), não em dialog
  onOpenReadyCapture?: (capture: CopilotCapture) => void;
}) {
  const { captures, isLoading, ingest, ingestImage, manualMatch } = useCopilotCaptures(clientId);
  const [text, setText] = useState('');
  const [channel, setChannel] = useState('whatsapp');
  const [openCapture, setOpenCapture] = useState<CopilotCapture | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleIngest = async () => {
    if (!text.trim()) return;
    try {
      await ingest.mutateAsync({ rawText: text, channel });
      setText('');
      toast.success('Analisando a conversa — siga trabalhando, o resultado aparece aqui.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao enviar captura');
    }
  };

  const handleImage = async (file: File | null | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    setUploading(true);
    try {
      await ingestImage(file, channel);
      toast.success('Print recebido — analisando em background.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao enviar print');
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const item = Array.from(e.clipboardData.items).find(i => i.type.startsWith('image/'));
    if (item) {
      e.preventDefault();
      handleImage(item.getAsFile());
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleImage(e.dataTransfer.files?.[0]);
  };

  const handleManualMatch = async (capture: CopilotCapture, dealPipedriveId: string) => {
    setOpenCapture(null);
    try {
      await manualMatch.mutateAsync({ captureId: capture.id, dealPipedriveId });
      toast.success('Deal confirmado — gerando a sugestão...');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao confirmar deal');
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <ClipboardPaste className="h-4 w-4" />
          Capturar conversa
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Select value={channel} onValueChange={setChannel}>
          <SelectTrigger className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CHANNELS.map(c => (
              <SelectItem key={c.value} value={c.value}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={dragOver ? 'rounded-md ring-2 ring-primary' : undefined}
        >
          <Textarea
            value={text}
            onChange={e => setText(e.target.value)}
            onPaste={handlePaste}
            placeholder="Cole aqui a conversa OU um print (Ctrl+V) — WhatsApp, Instagram, e-mail..."
            rows={4}
            className="text-sm"
          />
        </div>
        <div className="flex gap-2">
          <Button size="sm" className="flex-1" onClick={handleIngest} disabled={ingest.isPending || uploading || !text.trim()}>
            {ingest.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />}
            Analisar conversa
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={uploading || ingest.isPending}
            onClick={() => {
              const input = document.createElement('input');
              input.type = 'file';
              input.accept = 'image/*';
              input.onchange = () => handleImage(input.files?.[0]);
              input.click();
            }}
            title="Enviar print"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
          </Button>
        </div>

        <div className="space-y-1.5 pt-1">
          {isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : captures.length === 0 ? (
            <p className="text-xs text-muted-foreground">Nenhuma captura ainda.</p>
          ) : (
            captures.map(capture => {
              const meta = STATUS_META[capture.status];
              const clickable = capture.status === 'ready' || capture.status === 'needs_match';
              return (
                <button
                  key={capture.id}
                  disabled={!clickable}
                  onClick={() => {
                    if (capture.status === 'ready' && onOpenReadyCapture) onOpenReadyCapture(capture);
                    else setOpenCapture(capture);
                  }}
                  className="w-full text-left rounded-md border border-border px-2.5 py-2 hover:bg-accent/50 disabled:opacity-70 disabled:cursor-default transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium truncate">{captureTitle(capture)}</p>
                    <Badge variant={meta.variant} className="shrink-0 text-[10px] px-1.5 py-0 h-4">
                      {capture.status === 'processing' && <Loader2 className="h-2.5 w-2.5 mr-1 animate-spin" />}
                      {capture.status === 'needs_match' && <HelpCircle className="h-2.5 w-2.5 mr-1" />}
                      {capture.status === 'error' && <AlertTriangle className="h-2.5 w-2.5 mr-1" />}
                      {meta.label}
                    </Badge>
                  </div>
                  {capture.status === 'error' && capture.error_message && (
                    <p className="text-[11px] text-destructive mt-0.5 truncate">{capture.error_message}</p>
                  )}
                </button>
              );
            })
          )}
        </div>
      </CardContent>

      {openCapture?.status === 'ready' && (
        <CaptureSuggestionDialog
          capture={openCapture}
          clientId={clientId}
          onOpenChange={open => !open && setOpenCapture(null)}
        />
      )}
      {openCapture?.status === 'needs_match' && (
        <CaptureMatchDialog
          capture={openCapture}
          clientId={clientId}
          onMatch={dealId => handleManualMatch(openCapture, dealId)}
          onOpenChange={open => !open && setOpenCapture(null)}
        />
      )}
    </Card>
  );
}
