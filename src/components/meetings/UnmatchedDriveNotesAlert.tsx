// Aviso de notas do Gemini que ficaram no Drive sem entrar no sistema.
//
// O drive-meeting-sync descobre a conta procurando o nome dela dentro do título
// do evento. Quando ninguém digita o nome da conta ali, a nota é descartada — e
// isso acontecia em SILÊNCIO: o motivo só existia no retorno da função, que roda
// em cron. Havia conteúdo de reunião no Drive que o sistema nunca mostrava, sem
// ninguém ter como descobrir o porquê.
//
// Este aviso existe para transformar essa perda invisível em algo acionável:
// quem vê sabe qual arquivo ficou de fora e o que fazer (renomear o evento
// incluindo o nome da conta, ou dispensar se for reunião que não interessa).
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ChevronDown, ChevronRight, ExternalLink, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';

// This newer table uses a narrow local boundary and validated query rows.
interface NotaNaoAssociada {
  drive_file_id: string;
  file_name: string;
  parsed_title: string | null;
  occurred_at: string | null;
  drive_email: string | null;
  web_view_link: string | null;
}

interface DriveNotesResult {
  data: unknown;
  error: unknown;
}

interface DriveNotesReadQuery extends PromiseLike<DriveNotesResult> {
  is(column: 'dismissed_at', value: null): DriveNotesReadQuery;
  order(column: 'occurred_at', options: { ascending: boolean }): DriveNotesReadQuery;
  limit(count: number): DriveNotesReadQuery;
}

interface DriveNotesWriteQuery extends PromiseLike<DriveNotesResult> {
  eq(column: 'drive_file_id', value: string): DriveNotesWriteQuery;
}

interface DriveNotesTable {
  select(columns: string): DriveNotesReadQuery;
  update(values: { dismissed_at: string }): DriveNotesWriteQuery;
}

interface DriveNotesDatabase {
  from(table: 'drive_notes_unmatched'): DriveNotesTable;
}

const db = supabase as unknown as DriveNotesDatabase;

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNotaNaoAssociada(value: unknown): value is NotaNaoAssociada {
  return typeof value === 'object' && value !== null
    && 'drive_file_id' in value && typeof value.drive_file_id === 'string'
    && 'file_name' in value && typeof value.file_name === 'string'
    && 'parsed_title' in value && isNullableString(value.parsed_title)
    && 'occurred_at' in value && isNullableString(value.occurred_at)
    && 'drive_email' in value && isNullableString(value.drive_email)
    && 'web_view_link' in value && isNullableString(value.web_view_link);
}

export function UnmatchedDriveNotesAlert() {
  const [aberto, setAberto] = useState(false);
  const queryClient = useQueryClient();

  const { data: notas = [] } = useQuery({
    queryKey: ['drive-notes-unmatched'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<NotaNaoAssociada[]> => {
      const { data, error } = await db
        .from('drive_notes_unmatched')
        .select('drive_file_id, file_name, parsed_title, occurred_at, drive_email, web_view_link')
        .is('dismissed_at', null)
        .order('occurred_at', { ascending: false })
        .limit(20);
      // Aviso é acessório: se a consulta falhar, a tela segue sem ele.
      if (error) return [];
      return Array.isArray(data) ? data.filter(isNotaNaoAssociada) : [];
    },
  });

  const dispensar = useMutation({
    mutationFn: async (driveFileId: string) => {
      await db
        .from('drive_notes_unmatched')
        .update({ dismissed_at: new Date().toISOString() })
        .eq('drive_file_id', driveFileId);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['drive-notes-unmatched'] }),
  });

  if (notas.length === 0) return null;

  const dia = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

  return (
    <Alert className="border-amber-500/40 bg-amber-500/5">
      <AlertTriangle className="h-4 w-4 text-amber-600" />
      <AlertTitle className="flex items-center gap-2">
        {notas.length === 1
          ? '1 nota do Drive não foi associada a nenhuma conta'
          : `${notas.length} notas do Drive não foram associadas a nenhuma conta`}
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground hover:text-foreground"
        >
          {aberto ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          {aberto ? 'ocultar' : 'ver quais'}
        </button>
      </AlertTitle>
      <AlertDescription className="text-xs">
        O título da reunião precisa conter o nome da conta (ex.:{' '}
        <span className="font-medium">Cliente A &lt;&gt; Empresa Exemplo</span>) para a nota entrar no
        sistema. Renomeie o evento no Google Agenda e a nota entra no próximo sync.
        {aberto && (
          <div className="mt-2 space-y-1 border-t border-amber-500/20 pt-2">
            {notas.map((n) => (
              <div key={n.drive_file_id} className="flex items-center gap-2">
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {dia(n.occurred_at)}
                </span>
                <span className="flex-1 truncate" title={n.file_name}>
                  {n.parsed_title || n.file_name}
                </span>
                {n.web_view_link && (
                  <a
                    href={n.web_view_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                    title="Abrir no Drive"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 shrink-0"
                  title="Dispensar este aviso"
                  onClick={() => dispensar.mutate(n.drive_file_id)}
                  disabled={dispensar.isPending}
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}
