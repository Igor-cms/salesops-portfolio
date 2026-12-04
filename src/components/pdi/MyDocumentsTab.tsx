// Documentos da própria pessoa (Área Pessoal › Documentos).
//
// O que a pessoa pode fazer aqui:
//   - nota fiscal: ENVIAR o mês pendente (só PJ). Depois de enviada, vira
//     leitura — sem editar nem remover;
//   - contrato e comprovantes: só visualizar.
// As permissões vêm do RLS (migration 20260805190000): o usuário tem SELECT do
// que é dele e INSERT apenas de nota_fiscal; nada de UPDATE/DELETE.
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CheckCircle2, Clock, ExternalLink, FileText, Loader2, Receipt, Upload, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { comprovanteMonths, isMonthlyDocLate, isNfLate, nfMonthsSince } from '@/lib/nfMonths';
import { NF_ACCEPT, uploadNotaFiscal } from '@/lib/notaFiscalUpload';

interface ContractDraft {
  contract_type: string | null;
  data_inicio: string | null;
  pj_data_abertura: unknown;
}

interface FinancialDocument {
  id: string;
  name: string;
  type: string;
  reference_month: string | null;
  file_path: string | null;
  external_url: string | null;
  created_at: string;
}

interface ContractDraftFilters {
  eq(column: 'profile_id', value: string): ContractDraftFilters;
  maybeSingle(): PromiseLike<{
    data: ContractDraft | null;
    error: { message: string } | null;
  }>;
}

interface FinancialDocumentFilters {
  eq(column: 'user_id', value: string): FinancialDocumentFilters;
  order(
    column: 'reference_month',
    options: { ascending: false },
  ): PromiseLike<{
    data: FinancialDocument[] | null;
    error: { message: string } | null;
  }>;
}

interface DocumentsQueryClient {
  from(table: 'contract_drafts'): {
    select(columns: 'contract_type, data_inicio, pj_data_abertura'): ContractDraftFilters;
  };
  from(table: 'financial_documents'): {
    select(columns: 'id, name, type, reference_month, file_path, external_url, created_at'): FinancialDocumentFilters;
  };
}

const documentsDb = supabase as unknown as DocumentsQueryClient;


interface Props {
  userId: string;
}

/** Abre o arquivo por URL assinada. window.open ANTES do await, senão o
 *  bloqueador de popup barra a aba.
 *
 *  Comprovante pode ser link em vez de arquivo: aí não há nada para assinar e
 *  a URL já é o destino. */
async function openDocument(filePath: string | null, externalUrl?: string | null) {
  if (externalUrl) {
    window.open(externalUrl, '_blank', 'noopener');
    return;
  }
  if (!filePath) {
    toast.error('Documento sem arquivo nem link');
    return;
  }
  const tab = window.open('', '_blank');
  try {
    const { data, error } = await supabase.storage
      .from('financial-documents')
      .createSignedUrl(filePath, 60 * 5);
    if (error || !data) throw error ?? new Error('Falha ao gerar link');
    if (tab) tab.location.href = data.signedUrl;
  } catch (err) {
    tab?.close();
    console.error('Erro ao abrir documento:', err);
    toast.error('Não foi possível abrir o documento');
  }
}

function DocRow({
  label,
  doc,
  late,
  action,
}: {
  label: string;
  doc: FinancialDocument | null;
  /** Fora do prazo. O prazo depende do documento: nota fiscal atrasa no dia 11
   *  do mês seguinte, comprovante no dia 10 da própria competência. Sem isto, o
   *  mês corrente aparecia em vermelho no dia 1º, como se já estivesse
   *  devendo. */
  late?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      {/* first-letter, não capitalize: `capitalize` maiúsculiza cada palavra e
          vira "Julho De 2026". */}
      <span className="flex min-w-0 items-center gap-2 text-sm first-letter:uppercase">
        {doc ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
        ) : late ? (
          <XCircle className="h-4 w-4 shrink-0 text-destructive" />
        ) : (
          <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <span className="truncate">{label}</span>
      </span>
      {doc ? (
        <button
          type="button"
          onClick={() => openDocument(doc.file_path, doc.external_url)}
          className="flex shrink-0 items-center gap-1 text-sm text-primary underline underline-offset-2"
        >
          Abrir
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      ) : (
        action ?? (
          <span className={`text-xs ${late ? 'text-destructive' : 'text-muted-foreground'}`}>
            {late ? 'em atraso' : 'no prazo'}
          </span>
        )
      )}
    </div>
  );
}

export function MyDocumentsTab({ userId }: Props) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingMonth, setUploadingMonth] = useState<string | null>(null);
  const [pendingMonth, setPendingMonth] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['my-documents', userId],
    enabled: !!userId,
    queryFn: async () => {
      const [draftRes, profileRes, docsRes] = await Promise.all([
        documentsDb
          .from('contract_drafts')
          .select('contract_type, data_inicio, pj_data_abertura')
          .eq('profile_id', userId)
          .maybeSingle(),
        supabase.from('profiles').select('created_at').eq('id', userId).maybeSingle(),
        documentsDb
          .from('financial_documents')
          .select('id, name, type, reference_month, file_path, external_url, created_at')
          .eq('user_id', userId)
          .order('reference_month', { ascending: false }),
      ]);
      return {
        draft: draftRes.data ?? null,
        profile: profileRes.data ?? null,
        docs: docsRes.data ?? [],
      };
    },
  });

  // Nota fiscal some só para quem é EXPLICITAMENTE estágio. Exigir
  // contract_type === 'pj' travava todo mundo cuja ficha o administrativo
  // ainda não preencheu — que hoje é quase todo mundo.
  const precisaNf = data?.draft?.contract_type !== 'estagio';
  // Mesma escada da ficha do Financeiro: sem data na ficha, vale o cadastro.
  // Sem isso o owner via os meses (ele já usava esse fallback) e a pessoa não.
  const entradaIso: string | null =
    data?.draft?.data_inicio ??
    (data?.profile?.created_at ? String(data.profile.created_at).slice(0, 10) : null);
  const fichaSemEntrada = !data?.draft?.data_inicio;
  const docs = data?.docs ?? [];

  const byMonth = (type: string) =>
    new Map(
      docs
        .filter((d) => d.type === type && d.reference_month)
        .map((d) => [String(d.reference_month).slice(0, 7), d]),
    );
  const nfByMonth = byMonth('nota_fiscal');
  const compByMonth = byMonth('comprovante_pagamento');
  // Quem abriu o CNPJ depois de entrar não deve nota dos meses em que não
  // tinha como emitir. Só a NF usa essa data — o comprovante continua contando
  // desde a entrada.
  const pjAberturaIso: string | null =
    typeof data?.draft?.pj_data_abertura === 'string'
      ? data.draft.pj_data_abertura.slice(0, 10)
      : null;
  const months = nfMonthsSince(entradaIso, new Date(), pjAberturaIso);
  // Atrasado = passou do dia 10 do mês SEGUINTE à competência. Só isso conta
  // como pendência: o mês corrente pode ser enviado durante o próprio mês e
  // ainda tem os dez primeiros dias do mês seguinte, então nunca aparece em
  // vermelho enquanto está correndo.
  const missing = months.filter((m) => !nfByMonth.has(m.key) && isNfLate(m.key)).length;

  // Comprovante começa em agosto/2026, quando a empresa passou a registrar —
  // não desde a entrada da pessoa. Listar competência antiga só encheria a tela
  // de pendência que ninguém vai resolver.
  // Comprovante mantém o prazo apertado: dia 10 da própria competência. Quem
  // anexa é o administrativo, e é o prazo curto que faz o setor perceber a
  // pendência ainda dentro do mês.
  const compMonths = comprovanteMonths(entradaIso);
  const compAtrasados = compMonths.filter(
    (m) => !compByMonth.has(m.key) && isMonthlyDocLate(m.key),
  ).length;

  const contrato = docs.find((d) => d.type === 'contrato_trabalho') ?? null;
  // Comprovante fora da janela (competência anterior a agosto/2026 ou sem mês)
  // ainda precisa aparecer — senão um comprovante real sumiria da tela.
  const compMonthKeys = new Set(compMonths.map((m) => m.key));
  const comprovantesFora = docs.filter(
    (d) =>
      d.type === 'comprovante_pagamento' &&
      !(d.reference_month && compMonthKeys.has(String(d.reference_month).slice(0, 7))),
  );

  const handlePick = (monthKey: string) => {
    setPendingMonth(monthKey);
    fileInputRef.current?.click();
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite reenviar o mesmo arquivo depois de um erro
    const monthKey = pendingMonth;
    setPendingMonth(null);
    if (!file || !monthKey) return;

    setUploadingMonth(monthKey);
    try {
      await uploadNotaFiscal(userId, monthKey, file);

      toast.success('Nota fiscal enviada');
      queryClient.invalidateQueries({ queryKey: ['my-documents', userId] });
    } catch (err) {
      console.error('Erro ao enviar nota fiscal:', err);
      toast.error('Não foi possível enviar a nota fiscal', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUploadingMonth(null);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept={NF_ACCEPT}
        onChange={handleFile}
        className="hidden"
      />

      {/* Contrato — leitura. Vem primeiro: é o documento que rege o resto. */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4" />
            Contrato
          </CardTitle>
        </CardHeader>
        <CardContent>
          {contrato ? (
            <div className="divide-y rounded-lg border">
              <DocRow label={contrato.name} doc={contrato} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhum contrato disponível ainda. O administrativo publica aqui quando estiver
              assinado.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Notas fiscais — o único bloco em que a pessoa envia algo. */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="h-4 w-4" />
              Notas fiscais
            </CardTitle>
            {precisaNf && months.length > 0 && (
              <Badge variant={missing > 0 ? 'destructive' : 'default'}>
                {missing > 0 ? `${missing} em atraso` : 'Em dia'}
              </Badge>
            )}
          </div>
          {precisaNf && months.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Uma nota por mês, a partir do mês seguinte à sua entrada. Depois de enviada, só o
              administrativo altera.
              {fichaSemEntrada &&
                ' Os meses saem da sua data de cadastro — se estiver errada, fale com o administrativo.'}
            </p>
          )}
        </CardHeader>
        <CardContent>
          {!precisaNf ? (
            <p className="text-sm text-muted-foreground">
              Nota fiscal mensal se aplica a quem tem vínculo PJ. Se isso não estiver certo, fale
              com o administrativo.
            </p>
          ) : months.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Sua primeira nota fiscal será solicitada no mês que vem.
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {months.map((m) => {
                const doc = nfByMonth.get(m.key) ?? null;
                const label = format(m.date, "MMMM 'de' yyyy", { locale: ptBR });
                return (
                  <DocRow
                    key={m.key}
                    label={label}
                    doc={doc}
                    late={isNfLate(m.key)}
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handlePick(m.key)}
                        disabled={uploadingMonth !== null}
                      >
                        {uploadingMonth === m.key ? (
                          <>
                            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                            Enviando
                          </>
                        ) : (
                          <>
                            <Upload className="mr-1 h-4 w-4" />
                            Enviar
                          </>
                        )}
                      </Button>
                    }
                  />
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Comprovantes de pagamento — mesmo mês a mês da nota fiscal, mas só
          leitura: quem anexa é o administrativo. */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="h-4 w-4" />
              Comprovantes de pagamento
            </CardTitle>
            {compMonths.length > 0 && (
              <Badge variant={compAtrasados > 0 ? 'destructive' : 'default'}>
                {compAtrasados > 0 ? `${compAtrasados} em atraso` : 'Em dia'}
              </Badge>
            )}
          </div>
          {compMonths.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Quem anexa é o administrativo. Se um mês passar do dia 10 sem comprovante, ele
              aparece em atraso aqui — fale com o administrativo.
            </p>
          )}
        </CardHeader>
        <CardContent>
          {compMonths.length === 0 && comprovantesFora.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum comprovante disponível ainda.</p>
          ) : (
            <div className="divide-y rounded-lg border">
              {compMonths.map((m) => (
                <DocRow
                  key={m.key}
                  label={format(m.date, "MMMM 'de' yyyy", { locale: ptBR })}
                  doc={compByMonth.get(m.key) ?? null}
                  late={isMonthlyDocLate(m.key)}
                />
              ))}
              {comprovantesFora.map((d) => (
                <DocRow
                  key={d.id}
                  label={
                    d.reference_month
                      ? format(new Date(`${d.reference_month}T12:00:00`), "MMMM 'de' yyyy", {
                          locale: ptBR,
                        })
                      : d.name
                  }
                  doc={d}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
