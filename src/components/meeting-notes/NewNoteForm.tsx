import { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { CreateNoteInput, MeetingNoteSource } from '@/hooks/useMeetingNotes';

interface NewNoteFormProps {
  clients: Array<{ id: string; name: string }>;
  defaultClientId?: string;
  isProcessing: boolean;
  onSubmit: (input: CreateNoteInput) => void;
}

function isMeetingNoteSource(value: string): value is MeetingNoteSource {
  return value === 'google_meet' || value === 'manual_note' || value === 'phone_call';
}

export default function NewNoteForm({ clients, defaultClientId, isProcessing, onSubmit }: NewNoteFormProps) {
  const [clientId, setClientId] = useState(defaultClientId || '');
  const [source, setSource] = useState<MeetingNoteSource>('manual_note');
  const [title, setTitle] = useState('');
  const [guestCompany, setGuestCompany] = useState('');
  const [rawText, setRawText] = useState('');

  const canSubmit = clientId && rawText.trim().length > 10 && !isProcessing;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({ clientId, source, title: title.trim(), guestCompany: guestCompany.trim(), rawText: rawText.trim() });
    setTitle('');
    setGuestCompany('');
    setRawText('');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Sparkles className="h-5 w-5 text-primary" />
          Nova nota de reunião
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Cliente</Label>
            <Select value={clientId} onValueChange={setClientId}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione o cliente" />
              </SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Origem</Label>
            <Select value={source} onValueChange={(value) => {
              if (isMeetingNoteSource(value)) setSource(value);
            }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="manual_note">Conversa / Anotação</SelectItem>
                <SelectItem value="phone_call">Telefone</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Título <span className="text-muted-foreground">(opcional)</span></Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Follow-up proposta" />
          </div>
          <div className="space-y-1.5">
            <Label>Empresa / conta <span className="text-muted-foreground">(opcional)</span></Label>
            <Input value={guestCompany} onChange={(e) => setGuestCompany(e.target.value)} placeholder="Nome da empresa do cliente" />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Texto da conversa</Label>
          <Textarea
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Cole aqui a transcrição ou descreva a conversa que acabaram de ter…"
            rows={8}
            className="resize-y"
          />
        </div>

        <div className="flex justify-end">
          <Button onClick={handleSubmit} disabled={!canSubmit} className="gap-2">
            {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isProcessing ? 'Processando…' : 'Gerar resumo & atividades'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
