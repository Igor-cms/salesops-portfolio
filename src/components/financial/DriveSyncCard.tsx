// Estado do espelho de documentos no Google Drive.
//
// Painel de leitura: a fila é processada de dez em dez minutos no servidor, e
// o que falha é retentado sozinho. Sem esta tela um erro (token revogado,
// pasta renomeada) ficaria só no log de uma edge function que ninguém abre.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AlertCircle, Check, Clock, HardDrive, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { type FinancialDatabase } from './financialDatabase';

// Tabela nova, ainda fora do types.ts gerado.
const db = supabase as unknown as FinancialDatabase;

interface DriveStatus {
  conectado: boolean;
  google_email: string | null;
}

export function DriveSyncCard() {
  const [conectando, setConectando] = useState(false);

  const { data: status, isLoading } = useQuery<DriveStatus>({
    queryKey: ['drive-sync-status'],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('drive-documents-oauth', {
        body: { action: 'get_status' },
      });
      if (error) throw error;
      return data as DriveStatus;
    },
  });

  // Contagem da fila: o que ainda não subiu e o que falhou.
  const { data: fila } = useQuery<{ pendentes: number; erros: number }>({
    queryKey: ['drive-outbox-count'],
    queryFn: async () => {
      const [pend, err] = await Promise.all([
        db.from<{ id: string }>('drive_document_outbox').select('id', { count: 'exact', head: true })
          .eq('status', 'pending'),
        db.from<{ id: string }>('drive_document_outbox').select('id', { count: 'exact', head: true })
          .eq('status', 'error'),
      ]);
      return { pendentes: pend.count ?? 0, erros: err.count ?? 0 };
    },
    // A fila anda sozinha no servidor, então o número muda sem a tela saber.
    // Um minuto é folgado o bastante para não pesar e curto o bastante para
    // ninguém ficar olhando um "3 na fila" que já não existe.
    refetchInterval: 60_000,
  });

  const conectar = async () => {
    setConectando(true);
    try {
      const { data, error } = await supabase.functions.invoke('drive-documents-oauth', {
        body: { action: 'initiate_auth', redirect_url: window.location.href },
      });
      if (error) throw error;
      // Vai para a tela do Google e volta pela própria edge function. A senha
      // é digitada lá, no domínio do Google — nunca passa por aqui.
      window.location.href = data.auth_url;
    } catch (err) {
      console.error('Erro ao iniciar conexão com o Drive:', err);
      toast.error('Não foi possível abrir a autorização do Google');
      setConectando(false);
    }
  };

  if (isLoading) return null;

  const conectado = !!status?.conectado;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-lg ${
              conectado ? 'bg-primary/10' : 'bg-muted'
            }`}
          >
            <HardDrive
              className={`h-5 w-5 ${conectado ? 'text-primary' : 'text-muted-foreground'}`}
            />
          </div>
          <div>
            <p className="font-medium">Espelho no Google Drive</p>
            <p className="text-xs text-muted-foreground">
              {conectado
                ? `Contratos, notas fiscais e comprovantes vão para ${status?.google_email ?? 'o Drive'} automaticamente.`
                : 'Não conectado — os documentos ficam só na plataforma.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {conectado && (fila?.erros ?? 0) > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge variant="outline" className="gap-1 border-destructive/50 text-destructive">
                  <AlertCircle className="h-3.5 w-3.5" />
                  {fila!.erros} com erro
                </Badge>
              </TooltipTrigger>
              <TooltipContent>
                Documentos que não subiram. O sistema tenta de novo sozinho.
              </TooltipContent>
            </Tooltip>
          )}
          {conectado && (fila?.pendentes ?? 0) > 0 && (
            <Badge variant="outline" className="gap-1">
              <Clock className="h-3.5 w-3.5" />
              {fila!.pendentes} na fila
            </Badge>
          )}
          {conectado && (fila?.pendentes ?? 0) === 0 && (fila?.erros ?? 0) === 0 && (
            <Badge variant="outline" className="gap-1 text-primary">
              <Check className="h-3.5 w-3.5" />
              Em dia
            </Badge>
          )}

          {/* Conectado, não há botão: o envio é automático e o que falha é
              retentado sozinho. Um botão aqui só serviria para alguém achar
              que precisa apertar algo. */}
          {!conectado && (
            <Button size="sm" onClick={conectar} disabled={conectando}>
              {conectando && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Conectar Google Drive
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
