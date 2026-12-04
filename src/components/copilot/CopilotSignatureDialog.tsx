// Assinatura de e-mail da pessoa NAQUELA conta. É por (usuário, conta) de
// propósito: o mesmo vendedor assina como Northstar numa conta e como Harbor
// em outra. O copilot-suggest lê isso e fecha o e-mail com o bloco exato.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, PenLine } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';

interface SignatureFilters {
  eq(column: 'client_id' | 'user_id', value: string): SignatureFilters;
  maybeSingle(): PromiseLike<{
    data: { signature: string | null } | null;
    error: { message: string } | null;
  }>;
}

interface SignatureTable {
  select(columns: 'signature'): SignatureFilters;
  upsert(
    values: { user_id: string; client_id: string; signature: string; updated_at: string },
    options: { onConflict: string },
  ): PromiseLike<{ error: { message: string } | null }>;
}

const signatureStore = supabase as unknown as {
  from(table: 'copilot_email_signatures'): SignatureTable;
};

export function CopilotSignatureDialog({
  clientId,
  clientName,
}: {
  clientId: string | null | undefined;
  clientName?: string;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const queryKey = ['copilot-signature', clientId, user?.id];

  const { data: signature = '' } = useQuery({
    queryKey,
    enabled: !!clientId && !!user?.id,
    queryFn: async (): Promise<string> => {
      if (!clientId || !user?.id) return '';
      const { data } = await signatureStore
        .from('copilot_email_signatures')
        .select('signature')
        .eq('client_id', clientId)
        .eq('user_id', user.id)
        .maybeSingle();
      return data?.signature ?? '';
    },
  });

  useEffect(() => setValue(signature), [signature, open]);

  const save = async () => {
    if (!clientId || !user?.id) return;
    setSaving(true);
    try {
      const { error } = await signatureStore.from('copilot_email_signatures').upsert(
        { user_id: user.id, client_id: clientId, signature: value, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,client_id' },
      );
      if (error) throw error;
      qc.invalidateQueries({ queryKey });
      toast.success('Assinatura salva');
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  if (!clientId) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <PenLine className="mr-2 h-4 w-4" />
          Assinatura
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sua assinatura de e-mail{clientName ? ` — ${clientName}` : ''}</DialogTitle>
          <DialogDescription>
            Vai no fim dos e-mails que o Copiloto escrever para esta conta, exatamente como você
            digitar aqui. Em Instagram e WhatsApp não é usada.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={value}
          onChange={e => setValue(e.target.value)}
          rows={6}
          placeholder={'Nome Sobrenome\nCargo — Empresa\n+55 11 90000-0000'}
          className="font-mono text-xs"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancelar</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
