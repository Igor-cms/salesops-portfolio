// Ficha administrativa da pessoa (Financeiro › Documentos).
//
// Aba "Ficha": o que a plataforma sabe + os dados administrativos que o
// contrato consome (vínculo, área, CNPJ, endereço, valor, entrada).
// Aba "Documentos": uma linha por mês desde a entrada, com as duas pontas do
// ciclo lado a lado — a nota fiscal que a pessoa emite e o comprovante do
// pagamento que a empresa fez. O admin anexa e substitui ali mesmo.
//
// Persistido em contract_drafts (1 linha por profile_id), a mesma origem que
// o "Gerar contrato" lê.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  Save,
  Upload,
  XCircle,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  ROLE_LABELS,
  TYPE_LABELS,
  type ContractRole,
  type ContractType,
} from '@/lib/contracts/contractTemplates';
import {
  isComprovanteRequired,
  isMonthlyDocLate,
  isNfLate,
  monthlyDocDueDate,
  nfDueDate,
  nfMonthsSince,
} from '@/lib/nfMonths';
import { DocumentViewerDialog, type ViewerDoc } from './DocumentViewerDialog';
import { toWhatsAppNumber } from '@/lib/whatsapp';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { type FinancialDatabase } from './financialDatabase';

// contract_drafts ainda não está no types.ts gerado.
const db = supabase as unknown as FinancialDatabase;

interface EmployeeProfileRow {
  id: string;
  full_name: string | null;
  email: string;
  birthday: string | null;
  is_active: boolean | string | null;
  created_at: string | null;
  sales_function: string | null;
  phone: string | null;
}

interface EmployeeContractDraft {
  data_inicio: string | null;
  nome_completo: string | null;
  role: string | null;
  contract_type: string | null;
  contratada_nome: string | null;
  contratada_cnpj: string | null;
  contratada_endereco: string | null;
  telefone: string | null;
  valor_mensal: number | string | null;
  cidade_assinatura: string | null;
  pj_apos_entrada: boolean | null;
  pj_data_abertura: string | null;
}

interface EmployeeFinancialDocument {
  id: string;
  name: string;
  type: string;
  reference_month: string | null;
  file_path: string | null;
  external_url?: string | null;
}

export interface EmployeeProfileTarget {
  id: string;
  full_name: string | null;
  email: string;
}

interface Props {
  target: EmployeeProfileTarget | null;
  onOpenChange: (open: boolean) => void;
  /** Chamado quando um documento é anexado ou substituído aqui dentro, para a
   *  lista do Financeiro (que busca na mão, sem react-query) se atualizar. */
  onDocumentsChanged?: () => void;
}

/** Os dois documentos que o modal controla mês a mês. */
type MonthDocType = 'nota_fiscal' | 'comprovante_pagamento';
/** Contrato e seguro não pertencem a uma competência: entram sem mês. */
type UploadDocType = MonthDocType | 'contrato_trabalho' | 'seguro_estagio';
/** Chaves de `busyCell` para os uploads que não são de nenhum mês. */
const CONTRATO_CELL = 'contrato:contrato_trabalho';
const SEGURO_CELL = 'contrato:seguro_estagio';

/** Rótulo por tipo de documento. Um lugar só, usado na lista e nos avisos. */
const DOC_TYPE_LABELS: Record<string, string> = {
  contrato_trabalho: 'Contrato',
  comprovante_pagamento: 'Comprovante',
  nota_fiscal: 'Nota fiscal',
  seguro_estagio: 'Seguro do estágio',
};

const DOC_ACCEPT = '.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx';
const DOC_MAX_MB = 20;

const ROLE_BADGE: Record<string, string> = {
  owner: 'Owner',
  manager: 'Manager',
  developer: 'Developer',
  sales_rep: 'Sales Rep',
  client: 'Cliente externo',
};

// SDR/AE define as metas da pessoa na Reunião Diária. Developer não tem
// função comercial, então o campo nem aparece na ficha dele.
const SALES_FUNCTION_LABEL: Record<string, string> = { sdr: 'SDR', ae: 'AE' };

/** 'yyyy-MM-dd' → 'dd/mm/aaaa'. */
const isoToBr = (iso?: string | null) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
/** 'dd/mm/aaaa' → 'yyyy-MM-dd'; null quando incompleto. */
const brToIso = (br: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const maskDate = (value: string) => {
  const d = value.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};

function ReadField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm">{children || <span className="text-muted-foreground">—</span>}</div>
    </div>
  );
}

/** Uma célula do mês: o documento já anexado (abrir / substituir) ou o botão
 *  que anexa pela primeira vez. */
function DocCell({
  doc,
  busy,
  emptyLabel,
  filledLabel,
  late,
  dueLabel,
  required = true,
  onOpen,
  onPick,
}: {
  doc: EmployeeFinancialDocument | null;
  busy: boolean;
  emptyLabel: string;
  filledLabel: string;
  late: boolean;
  dueLabel: string;
  /** Falso quando a competência é anterior ao início da cobrança do documento. */
  required?: boolean;
  onOpen: () => void;
  onPick: () => void;
}) {
  if (busy) {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Enviando
      </span>
    );
  }

  // Competência anterior ao início da cobrança: fica só o "ok", sem botão. Não
  // há o que anexar nem o que guardar desses meses, e um botão ali convidaria a
  // um envio que a empresa decidiu não registrar.
  if (!doc && !required) {
    return (
      <span className="flex shrink-0" title="Não cobrado nesta competência">
        <CheckCircle2 className="h-4 w-4 text-primary" />
      </span>
    );
  }

  if (!doc) {
    return (
      <div className="flex items-center gap-1.5">
        {/* O vermelho só entra quando atrasa de fato — antes disso a ficha
            pareceria irregular por algo que ninguém deve ainda. */}
        <span
          className="flex shrink-0"
          title={late ? 'Em atraso' : `No prazo — atrasa em ${dueLabel}`}
        >
          {late ? (
            <XCircle className="h-4 w-4 text-destructive" />
          ) : (
            <Clock className="h-4 w-4 text-muted-foreground" />
          )}
        </span>
        {/* Só o ícone: o rótulo se repetia em todas as linhas e o que ele dizia
            já está na coluna. A dica no hover mantém a informação. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7 shrink-0"
              onClick={onPick}
              aria-label={emptyLabel}
            >
              <Upload className="h-3.5 w-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{emptyLabel}</TooltipContent>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
      {/* Só o olho: o rótulo repetia em cada linha o que a coluna já diz. O
          nome do arquivo vai na dica, que é onde ele realmente importa. */}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0 text-primary"
            onClick={onOpen}
            aria-label={filledLabel}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs break-all">
          {filledLabel} — {doc.name}
        </TooltipContent>
      </Tooltip>
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0 text-muted-foreground"
        onClick={onPick}
        title="Substituir arquivo"
      >
        <RefreshCw className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

/** Linha de documento avulso — usada pelo contrato e pelo que sobra da grade. */
function DocListRow({
  doc,
  onOpen,
  onReplace,
}: {
  doc: EmployeeFinancialDocument;
  onOpen: () => void;
  onReplace?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <span className="min-w-0 text-sm">
        <span className="block truncate" title={doc.name}>
          {doc.name}
        </span>
        <span className="text-xs text-muted-foreground">
          {DOC_TYPE_LABELS[doc.type] ?? doc.type}
          {doc.reference_month
            ? ` · ${format(new Date(`${doc.reference_month}T12:00:00`), 'MMM/yyyy', { locale: ptBR })}`
            : ''}
        </span>
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onOpen}
          className="flex items-center gap-1 text-sm text-primary underline underline-offset-2"
        >
          Abrir
          <Eye className="h-3.5 w-3.5" />
        </button>
        {onReplace && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground"
            onClick={onReplace}
            title="Substituir arquivo"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function EmployeeProfileDialog({ target, onOpenChange, onDocumentsChanged }: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    nome_completo: '',
    role: '' as ContractRole | '',
    contract_type: '' as ContractType | '',
    contratada_nome: '',
    contratada_cnpj: '',
    contratada_endereco: '',
    telefone: '',
    valor_mensal: '',
    cidade_assinatura: '',
    // 'sim' | 'nao' | '' (não respondido). A data vai em texto BR, como a de
    // entrada; ficam no form para o controle de alteração pegá-las de graça.
    pj_apos_entrada: '',
    pj_data_abertura_br: '',
  });
  const [dataEntradaBr, setDataEntradaBr] = useState('');

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['employee-profile', target?.id],
    enabled: !!target?.id,
    queryFn: async () => {
      const [profileRes, rolesRes, draftRes, docsRes] = await Promise.all([
        // Via `db`: profiles.phone é coluna nova e ainda não está no types.ts
        // gerado, o que derrubaria a checagem do select inteiro.
        db
          .from<EmployeeProfileRow>('profiles')
          .select('id, full_name, email, birthday, is_active, created_at, sales_function, phone')
          .eq('id', target!.id)
          .maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', target!.id),
        db.from<EmployeeContractDraft>('contract_drafts').select('*').eq('profile_id', target!.id).maybeSingle(),
        supabase
          .from<EmployeeFinancialDocument>('financial_documents')
          .select('id, name, type, reference_month, file_path')
          .eq('user_id', target!.id)
          .order('reference_month', { ascending: false }),
      ]);
      return {
        profile: profileRes.data,
        roles: (rolesRes.data ?? []).map((r: { role: string }) => r.role),
        draft: draftRes.data,
        docs: docsRes.data ?? [],
      };
    },
  });

  // Data de entrada: a ficha manda; sem ela, cai no created_at do perfil (que
  // é a data do CADASTRO, não necessariamente a de entrada na empresa).
  const entradaIso: string | null =
    data?.draft?.data_inicio ??
    (data?.profile?.created_at ? String(data.profile.created_at).slice(0, 10) : null);

  // Preenche o formulário UMA VEZ por pessoa. Refazer isso a cada refetch
  // apagava edição não salva: anexar um documento invalida a query, e o que
  // voltava do banco sobrescrevia, por exemplo, o vínculo PJ recém-escolhido.
  const hydratedFor = useRef<string | null>(null);
  const baseline = useRef('');
  const snapshot = (f: typeof form, entrada: string) => JSON.stringify({ ...f, entrada });

  useEffect(() => {
    if (!target?.id) {
      hydratedFor.current = null; // fechou: a próxima abertura relê do banco
      return;
    }
    // isFetching, não isLoading: reabrir alguém logo após salvar entrega o
    // cache invalidado (isLoading já é false) e hidrataria com o valor antigo.
    if (isFetching || hydratedFor.current === target.id) return;
    hydratedFor.current = target.id;

    const d = data?.draft;
    const next: typeof form = {
      // Pré-preenche com o nome de usuário, mas salva separado: editar aqui
      // não altera o nome que aparece no resto da plataforma.
      nome_completo: d?.nome_completo ?? data?.profile?.full_name ?? '',
      role: (d?.role as ContractRole) ?? '',
      contract_type: (d?.contract_type as ContractType) ?? '',
      contratada_nome: d?.contratada_nome ?? '',
      contratada_cnpj: d?.contratada_cnpj ?? '',
      contratada_endereco: d?.contratada_endereco ?? '',
      // A ficha manda; sem ela, mostra o telefone que a própria pessoa
      // informou no cadastro, para o admin não redigitar o que já existe.
      telefone: d?.telefone ?? data?.profile?.phone ?? '',
      valor_mensal: d?.valor_mensal != null ? String(d.valor_mensal) : '',
      cidade_assinatura: d?.cidade_assinatura ?? '',
      // Ficha antiga não tem a resposta: uma data de abertura já gravada vale
      // como "sim", para não pedir de novo o que já foi informado.
      pj_apos_entrada:
        d?.pj_apos_entrada === true ? 'sim'
        : d?.pj_apos_entrada === false ? 'nao'
        : d?.pj_data_abertura ? 'sim'
        : '',
      pj_data_abertura_br: d?.pj_data_abertura ? isoToBr(String(d.pj_data_abertura)) : '',
    };
    const entrada = isoToBr(entradaIso);
    setForm(next);
    setDataEntradaBr(entrada);
    baseline.current = snapshot(next, entrada);
  }, [target?.id, isFetching, data?.draft, data?.profile, entradaIso]);

  const isDirty = snapshot(form, dataEntradaBr) !== baseline.current;

  // Sai do formulário, e não do que está salvo, para a grade de meses reagir
  // enquanto se digita — quem preenche a data vê na hora quais competências de
  // NF deixam de ser cobradas. Data incompleta vira null e não muda nada.
  const pjAberturaIso =
    form.pj_apos_entrada === 'sim' ? brToIso(form.pj_data_abertura_br) : null;

  // Uma linha por mês (regra compartilhada com a Área Pessoal: começa no mês
  // seguinte ao da entrada), com a NF e o comprovante daquele mês.
  const monthRows = useMemo(() => {
    const docs = data?.docs ?? [];
    const byMonth = (type: MonthDocType) =>
      new Map(
        docs
          .filter((d) => d.type === type && d.reference_month)
          .map((d) => [String(d.reference_month).slice(0, 7), d]),
      );
    const nfs = byMonth('nota_fiscal');
    const pagos = byMonth('comprovante_pagamento');

    // A grade continua começando na ENTRADA: o comprovante é devido desde o
    // primeiro mês, com CNPJ ou sem. Quem abriu o PJ depois tem menos meses de
    // NF, e é isso que `nfRequired` marca — filtrar a grade pelo PJ levaria
    // junto o comprovante dos meses anteriores.
    const nfKeys = new Set(
      nfMonthsSince(entradaIso, new Date(), pjAberturaIso).map((m) => m.key),
    );

    return nfMonthsSince(entradaIso).map((m) => ({
      key: m.key,
      label: format(m.date, "MMM 'de' yyyy", { locale: ptBR }),
      nfRequired: nfKeys.has(m.key),
      // Dois prazos na mesma linha, de propósito: a nota fiscal atrasa no dia
      // 11 do mês seguinte (o mês em curso não é cobrado enquanto corre), e o
      // comprovante no dia 10 da própria competência, como sempre foi.
      lateNf: isNfLate(m.key),
      dueLabelNf: format(nfDueDate(m.key), 'dd/MM/yyyy'),
      lateComprovante: isMonthlyDocLate(m.key),
      dueLabelComprovante: format(monthlyDocDueDate(m.key), 'dd/MM/yyyy'),
      // O comprovante só passa a ser cobrado a partir de agosto/2026; antes
      // disso a empresa não registrava, e cobrar retroativo só criaria
      // pendência que ninguém vai resolver.
      comprovanteRequired: isComprovanteRequired(m.key),
      nota_fiscal: nfs.get(m.key) ?? null,
      comprovante_pagamento: pagos.get(m.key) ?? null,
    }));
  }, [entradaIso, data?.docs, pjAberturaIso]);

  const isPj = form.contract_type === 'pj';
  // Só conta o que já venceu — o contador tem que bater com os X da tela.
  const missingNfs = monthRows.filter((m) => m.nfRequired && m.lateNf && !m.nota_fiscal).length;
  const missingPagos = monthRows.filter(
    (m) => m.lateComprovante && m.comprovanteRequired && !m.comprovante_pagamento,
  ).length;
  const pendentes = (isPj ? missingNfs : 0) + missingPagos;

  const contratos = useMemo(
    () => (data?.docs ?? []).filter((d) => d.type === 'contrato_trabalho'),
    [data?.docs],
  );

  // Seguro contra acidentes pessoais: obrigação de quem concede estágio
  // (art. 9º, IV, da Lei 11.788/2008). Só aparece para vínculo de estágio.
  const isEstagio = form.contract_type === 'estagio';
  const seguros = useMemo(
    () => (data?.docs ?? []).filter((d) => d.type === 'seguro_estagio'),
    [data?.docs],
  );

  // O que nem a grade nem as seções de contrato e seguro cobrem: documento sem
  // mês de outro tipo, ou competência fora da janela. Só aparece quando existe —
  // nada some da tela por causa da grade, mas também não polui quando vazio.
  const outrosDocs = useMemo(() => {
    const jaMostrados = new Set(
      [
        ...monthRows.flatMap((m) => [m.nota_fiscal?.id, m.comprovante_pagamento?.id]),
        ...contratos.map((d) => d.id),
        ...seguros.map((d) => d.id),
      ].filter(Boolean),
    );
    return (data?.docs ?? []).filter((d) => !jaMostrados.has(d.id));
  }, [monthRows, contratos, seguros, data?.docs]);

  // Abrir um documento não tira a pessoa da ficha: o arquivo aparece num modal
  // por cima, e o link assinado é gerado lá dentro.
  //
  // Comprovante que é link vai para aba nova, e não para o modal: extrato de
  // banco e recibo de plataforma de pagamento quase sempre recusam ser exibidos
  // embutidos, e o modal viraria tela branca.
  const [viewing, setViewing] = useState<ViewerDoc | null>(null);
  const openDocument = (doc: EmployeeFinancialDocument) => {
    if (doc.external_url) {
      window.open(doc.external_url, '_blank', 'noopener');
      return;
    }
    setViewing({ name: doc.name, filePath: doc.file_path });
  };

  // Um input de arquivo só para a aba toda; `pending` diz para qual célula o
  // arquivo escolhido vai, e se é anexo novo ou substituição. `monthKey` nulo é
  // o contrato, que não pertence a competência nenhuma.
  const pickRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{
    monthKey: string | null;
    type: UploadDocType;
    replacing: EmployeeFinancialDocument | null;
  } | null>(null);
  const [busyCell, setBusyCell] = useState<string | null>(null);

  const pickFile = (
    monthKey: string | null,
    type: UploadDocType,
    replacing: EmployeeFinancialDocument | null,
  ) => {
    setPending({ monthKey, type, replacing });
    pickRef.current?.click();
  };

  // Comprovante aceita arquivo OU link, então não abre o seletor direto: passa
  // por uma caixa que oferece os dois caminhos.
  const [linkTarget, setLinkTarget] = useState<{
    monthKey: string;
    replacing: EmployeeFinancialDocument | null;
  } | null>(null);
  const [linkValue, setLinkValue] = useState('');

  const pickComprovante = (monthKey: string, replacing: EmployeeFinancialDocument | null) => {
    setLinkValue(replacing?.external_url ?? '');
    setLinkTarget({ monthKey, replacing });
  };

  const saveComprovanteLink = async () => {
    if (!linkTarget || !target) return;
    const url = linkValue.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      toast.error('Informe uma URL começando com http:// ou https://');
      return;
    }

    const { monthKey, replacing } = linkTarget;
    setLinkTarget(null);
    setBusyCell(`${monthKey}:comprovante_pagamento`);
    try {
      // Via `db`: external_url ainda não está no types.ts gerado.
      if (replacing) {
        const { error } = await db
          .from('financial_documents')
          .update({ name: url, external_url: url, file_path: null, file_type: null, file_size: null })
          .eq('id', replacing.id);
        if (error) throw error;
        // Trocar arquivo por link deixaria o antigo órfão no bucket.
        if (replacing.file_path) {
          await supabase.storage.from('financial-documents').remove([replacing.file_path]);
        }
      } else {
        const { error } = await db.from('financial_documents').insert({
          type: 'comprovante_pagamento',
          name: url,
          external_url: url,
          file_path: null,
          reference_month: `${monthKey}-01`,
          user_id: target.id,
          created_by: user?.id ?? null,
        });
        if (error) throw error;
      }

      toast.success(replacing ? 'Comprovante substituído' : 'Comprovante anexado');
      queryClient.invalidateQueries({ queryKey: ['employee-profile', target.id] });
      queryClient.invalidateQueries({ queryKey: ['my-documents', target.id] });
      onDocumentsChanged?.();
    } catch (err) {
      console.error('Erro ao salvar link do comprovante:', err);
      toast.error('Não foi possível salvar o link', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyCell(null);
    }
  };

  const handlePickedFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite reescolher o mesmo arquivo depois de um erro
    const req = pending;
    setPending(null);
    if (!file || !req || !target) return;

    if (file.size > DOC_MAX_MB * 1024 * 1024) {
      toast.error(`Arquivo muito grande (máx. ${DOC_MAX_MB}MB)`);
      return;
    }

    const cell = req.monthKey
      ? `${req.monthKey}:${req.type}`
      : req.type === 'seguro_estagio'
        ? SEGURO_CELL
        : CONTRATO_CELL;
    setBusyCell(cell);
    try {
      const ext = file.name.includes('.')
        ? file.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '')
        : '';
      const filePath = `${req.type}/${target.id}/${Date.now()}${ext ? `.${ext}` : ''}`;

      const { error: upErr } = await supabase.storage
        .from('financial-documents')
        .upload(filePath, file);
      if (upErr) throw upErr;

      if (req.replacing) {
        // Via `db` e limpando external_url: se o que estava ali era um link, o
        // registro precisa deixar de ser link ao virar arquivo — a restrição do
        // banco não aceita os dois preenchidos.
        const { error } = await db
          .from('financial_documents')
          .update({
            name: file.name,
            file_path: filePath,
            external_url: null,
            file_type: file.type || null,
            file_size: file.size,
          })
          .eq('id', req.replacing.id);
        if (error) throw error;
        // O arquivo antigo não é mais referenciado por ninguém — sem isso o
        // bucket vira depósito de órfãos. Link não tem arquivo para remover.
        if (req.replacing.file_path) {
          await supabase.storage.from('financial-documents').remove([req.replacing.file_path]);
        }
      } else {
        const { error } = await supabase.from('financial_documents').insert({
          type: req.type,
          name: file.name,
          file_path: filePath,
          file_type: file.type || null,
          file_size: file.size,
          reference_month: req.monthKey ? `${req.monthKey}-01` : null,
          user_id: target.id,
          created_by: user?.id ?? null,
        });
        if (error) throw error;
      }

      const label = DOC_TYPE_LABELS[req.type] ?? 'Documento';
      toast.success(`${label} ${req.replacing ? 'substituído' : 'anexado'}`);
      queryClient.invalidateQueries({ queryKey: ['employee-profile', target.id] });
      queryClient.invalidateQueries({ queryKey: ['my-documents', target.id] });
      onDocumentsChanged?.();
    } catch (err) {
      console.error('Erro ao anexar documento:', err);
      toast.error('Não foi possível anexar o documento', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyCell(null);
    }
  };

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  /** Grava a ficha. Não fecha o modal — quem fecha é quem chama. */
  const persistFicha = async (profileId: string, f: typeof form, entrada: string) => {
    const valor = f.valor_mensal.replace(',', '.').trim();
    const { error } = await db.from('contract_drafts').upsert(
      {
        profile_id: profileId,
        nome_completo: f.nome_completo.trim() || null,
        role: f.role || null,
        contract_type: f.contract_type || null,
        contratada_nome: f.contratada_nome.trim() || null,
        contratada_cnpj: f.contratada_cnpj.trim() || null,
        contratada_endereco: f.contratada_endereco.trim() || null,
        telefone: f.telefone.trim() || null,
        valor_mensal: valor ? Number(valor) : null,
        data_inicio: brToIso(entrada),
        cidade_assinatura: f.cidade_assinatura.trim() || null,
        pj_apos_entrada:
          f.pj_apos_entrada === 'sim' ? true : f.pj_apos_entrada === 'nao' ? false : null,
        // "não" limpa a data: deixá-la gravada continuaria adiando a cobrança
        // de NF depois de alguém corrigir a resposta.
        pj_data_abertura:
          f.pj_apos_entrada === 'sim' ? brToIso(f.pj_data_abertura_br) : null,
        updated_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'profile_id' },
    );
    if (error) throw error;
    queryClient.invalidateQueries({ queryKey: ['employee-profile', profileId] });
    queryClient.invalidateQueries({ queryKey: ['contract-draft', profileId] });
    queryClient.invalidateQueries({ queryKey: ['my-documents', profileId] });
    // A lista atrás da ficha não usa react-query: ela carrega telefone, vínculo
    // e data de entrada uma vez, em estado comum. Sem este aviso, preencher o
    // telefone aqui e clicar em cobrar pelo WhatsApp na linha da pessoa dizia
    // "sem telefone cadastrado" — o número estava salvo, a tela é que ficou com
    // o mapa da carga da página.
    onDocumentsChanged?.();
  };

  // Botão de salvar: grava e fecha. Se falhar, o modal fica aberto — fechar no
  // erro jogaria fora o que a pessoa acabou de digitar.
  const handleSave = async () => {
    if (!target) return;
    setSaving(true);
    try {
      await persistFicha(target.id, form, dataEntradaBr);
      baseline.current = snapshot(form, dataEntradaBr);
      toast.success('Ficha salva');
      // Direto no onOpenChange do pai, e não no handler do Dialog: aquele
      // regravaria a ficha que acabou de ser salva aqui.
      onOpenChange(false);
    } catch (err) {
      console.error('Erro ao salvar ficha:', err);
      toast.error('Não foi possível salvar a ficha', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  // Fechar pelo X, por Esc ou clicando fora salva o que foi editado. Só o
  // "Cancelar" descarta — sem isso, sair do modal por qualquer caminho que não
  // fosse o botão jogava a edição fora em silêncio.
  const handleDialogOpenChange = (open: boolean) => {
    if (open) return;
    if (target && isDirty) {
      const { id } = target;
      const f = form;
      const entrada = dataEntradaBr;
      // Fire-and-forget: o modal fecha na hora e o componente pode desmontar,
      // então nada aqui depende de setState.
      persistFicha(id, f, entrada)
        .then(() => toast.success('Ficha salva'))
        .catch((err) => {
          console.error('Erro ao salvar ficha:', err);
          toast.error('Não foi possível salvar a ficha', {
            description: err instanceof Error ? err.message : undefined,
          });
        });
    }
    onOpenChange(false);
  };

  const profile = data?.profile;
  const isActive = profile?.is_active !== false && profile?.is_active !== 'false';
  const isDeveloper = (data?.roles ?? []).includes('developer');

  return (
    <>
    <Dialog open={target !== null} onOpenChange={handleDialogOpenChange}>
      {/* overflow-hidden + scroll interno encostado na borda: a barra fica no
          canto do dialog, como no resto da plataforma. */}
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden p-0 sm:max-w-2xl">
        <input
          ref={pickRef}
          type="file"
          accept={DOC_ACCEPT}
          onChange={handlePickedFile}
          className="hidden"
        />
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>{form.nome_completo || target?.full_name || target?.email}</DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-3 px-6 py-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <Tabs defaultValue="ficha" className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-6 mt-2 w-fit">
              <TabsTrigger value="ficha">Ficha</TabsTrigger>
              <TabsTrigger value="documentos" className="gap-1.5">
                Documentos
                {pendentes > 0 && (
                  <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">
                    {pendentes}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>

            {/* px-6 no container que rola: o anel de foco do Select não é
                cortado pelo overflow, e a barra fica na borda do dialog. */}
            <TabsContent value="ficha" className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <div className="space-y-5">
                <section className="space-y-3">
                  <p className="text-sm font-medium">Dados da plataforma</p>
                  <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
                    <ReadField label="Nome de usuário">{profile?.full_name}</ReadField>
                    <ReadField label="E-mail">{profile?.email}</ReadField>
                    <ReadField label="Status">
                      <Badge variant={isActive ? 'default' : 'secondary'}>
                        {isActive ? 'Ativo' : 'Desligado'}
                      </Badge>
                    </ReadField>
                    <ReadField label="Acesso">
                      <div className="flex flex-wrap gap-1">
                        {(data?.roles ?? []).map((r) => (
                          <Badge key={r} variant="outline">
                            {ROLE_BADGE[r] ?? r}
                          </Badge>
                        ))}
                      </div>
                    </ReadField>
                    {/* Developer não tem SDR/AE — o campo some da ficha dele
                        em vez de mostrar um "—" permanente. */}
                    {!isDeveloper && (
                      <ReadField label="Função comercial">
                        {profile?.sales_function
                          ? SALES_FUNCTION_LABEL[profile.sales_function] ?? profile.sales_function
                          : null}
                      </ReadField>
                    )}
                    <ReadField label="Aniversário">{profile?.birthday}</ReadField>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Nome de usuário, e-mail e acesso são editados na página Team.
                  </p>
                </section>

                <section className="space-y-3">
                  <p className="text-sm font-medium">Dados administrativos</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Nome completo</Label>
                      <Input
                        value={form.nome_completo}
                        onChange={set('nome_completo')}
                        placeholder="Nome completo para o contrato"
                      />
                      <p className="text-xs text-muted-foreground">
                        Vale só para a ficha e o contrato — não altera o nome de usuário.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Tipo de vínculo</Label>
                      <Select
                        value={form.contract_type || undefined}
                        onValueChange={(v) =>
                          setForm((p) => ({
                            ...p,
                            contract_type: v as ContractType,
                            // No estágio não há PJ contratada: a razão social que
                            // sobrasse aqui iria parar no lugar do nome do
                            // estagiário na hora de gerar o contrato.
                            contratada_nome: v === 'estagio' ? '' : p.contratada_nome,
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(TYPE_LABELS) as ContractType[]).map((t) => (
                            <SelectItem key={t} value={t}>
                              {TYPE_LABELS[t]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Área de atuação</Label>
                      <Select
                        value={form.role || undefined}
                        onValueChange={(v) => setForm((p) => ({ ...p, role: v as ContractRole }))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(ROLE_LABELS) as ContractRole[]).map((r) => (
                            <SelectItem key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Data de entrada</Label>
                      <Input
                        value={dataEntradaBr}
                        onChange={(e) => setDataEntradaBr(maskDate(e.target.value))}
                        placeholder="dd/mm/aaaa"
                        maxLength={10}
                      />
                      <p className="text-xs text-muted-foreground">
                        Base do contrato e dos comprovantes de pagamento.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Valor fixo (R$)</Label>
                      <Input
                        value={form.valor_mensal}
                        onChange={set('valor_mensal')}
                        inputMode="decimal"
                      />
                    </div>

                    {/* Só no PJ: quem é estagiário não tem CNPJ para abrir. */}
                    {isPj && (
                      <>
                        <div className="space-y-1.5">
                          <Label>PJ aberto depois da entrada?</Label>
                          <Select
                            value={form.pj_apos_entrada || undefined}
                            onValueChange={(v) =>
                              setForm((p) => ({
                                ...p,
                                pj_apos_entrada: v,
                                // Trocar para "não" apaga a data na hora: deixá-la
                                // na tela sugeriria que ainda vale para alguma coisa.
                                pj_data_abertura_br:
                                  v === 'sim' ? p.pj_data_abertura_br : '',
                              }))
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selecione" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="nao">Não</SelectItem>
                              <SelectItem value="sim">Sim</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {form.pj_apos_entrada === 'sim' && (
                          <div className="space-y-1.5">
                            <Label>Data de abertura do PJ</Label>
                            <Input
                              value={form.pj_data_abertura_br}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  pj_data_abertura_br: maskDate(e.target.value),
                                }))
                              }
                              placeholder="dd/mm/aaaa"
                              maxLength={10}
                            />
                            <p className="text-xs text-muted-foreground">
                              A cobrança de nota fiscal passa a começar neste mês.
                            </p>
                          </div>
                        )}
                      </>
                    )}
                    {/* Só faz sentido no PJ. No estágio o contrato usa o "Nome
                        completo" lá de cima como nome do estagiário. */}
                    {form.contract_type !== 'estagio' && (
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label>Nome / razão social</Label>
                        <Input
                          value={form.contratada_nome}
                          onChange={set('contratada_nome')}
                          placeholder="Razão social da PJ contratada"
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label>CNPJ / CPF</Label>
                      <Input
                        value={form.contratada_cnpj}
                        onChange={set('contratada_cnpj')}
                        maxLength={20}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Cidade da assinatura</Label>
                      <Input value={form.cidade_assinatura} onChange={set('cidade_assinatura')} />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Endereço completo</Label>
                      <Input
                        value={form.contratada_endereco}
                        onChange={set('contratada_endereco')}
                        placeholder="Rua, número, bairro, cidade/UF, CEP"
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label>Telefone (WhatsApp)</Label>
                      <Input
                        value={form.telefone}
                        onChange={set('telefone')}
                        inputMode="tel"
                        placeholder="(31) 99999-9999"
                        maxLength={25}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        {toWhatsAppNumber(form.telefone)
                          ? 'A cobrança de documentos abre direto na conversa desta pessoa.'
                          : 'Sem um número válido, a cobrança abre o WhatsApp sem destinatário.'}
                      </p>
                    </div>
                  </div>
                </section>
              </div>
            </TabsContent>

            <TabsContent
              value="documentos"
              className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4"
            >
              <div className="space-y-5">
                {/* Contrato primeiro: é o documento que rege todo o resto, e
                    quem abre a ficha costuma vir atrás dele. */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">Contrato</p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => pickFile(null, 'contrato_trabalho', null)}
                      disabled={busyCell === CONTRATO_CELL}
                    >
                      {busyCell === CONTRATO_CELL ? (
                        <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="mr-1 h-3.5 w-3.5" />
                      )}
                      Anexar contrato
                    </Button>
                  </div>
                  {contratos.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhum contrato enviado.
                    </p>
                  ) : (
                    <div className="divide-y rounded-lg border">
                      {contratos.map((d) => (
                        <DocListRow
                          key={d.id}
                          doc={d}
                          onOpen={() => openDocument(d)}
                          onReplace={() => pickFile(null, 'contrato_trabalho', d)}
                        />
                      ))}
                    </div>
                  )}
                </section>

                {/* Só para estágio: PJ não tem seguro a entregar, e a seção
                    vazia na ficha de todo mundo viraria ruído. */}
                {isEstagio && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">Seguro do estágio</p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => pickFile(null, 'seguro_estagio', null)}
                        disabled={busyCell === SEGURO_CELL}
                      >
                        {busyCell === SEGURO_CELL ? (
                          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="mr-1 h-3.5 w-3.5" />
                        )}
                        Anexar seguro
                      </Button>
                    </div>
                    {seguros.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Nenhuma apólice enviada. O seguro contra acidentes pessoais é exigido
                        pelo art. 9º, IV, da Lei 11.788/2008.
                      </p>
                    ) : (
                      <div className="divide-y rounded-lg border">
                        {seguros.map((d) => (
                          <DocListRow
                            key={d.id}
                            doc={d}
                            onOpen={() => openDocument(d)}
                            onReplace={() => pickFile(null, 'seguro_estagio', d)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}

                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">Mês a mês</p>
                    {monthRows.length > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {pendentes === 0
                          ? 'tudo em dia'
                          : `${pendentes} em atraso`}
                      </span>
                    )}
                  </div>

                  {!entradaIso ? (
                    <p className="text-sm text-muted-foreground">
                      Informe a data de entrada na aba Ficha para acompanhar os meses.
                    </p>
                  ) : monthRows.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      O primeiro mês a cobrar é o seguinte ao da entrada — ainda não chegou.
                    </p>
                  ) : (
                    <>
                      <div className="overflow-hidden rounded-lg border">
                        <div
                          className={`grid ${isPj ? 'grid-cols-[7rem_1fr_1fr]' : 'grid-cols-[7rem_1fr]'} gap-3 border-b bg-muted/40 px-3 py-1.5 text-[11px] uppercase tracking-wide text-muted-foreground`}
                        >
                          <span>Mês</span>
                          {isPj && <span>Nota fiscal</span>}
                          <span>Pagamento</span>
                        </div>
                        <div className="divide-y">
                          {monthRows.map((m) => (
                            <div
                              key={m.key}
                              className={`grid ${isPj ? 'grid-cols-[7rem_1fr_1fr]' : 'grid-cols-[7rem_1fr]'} items-center gap-3 px-3 py-2`}
                            >
                              {/* first-letter, não capitalize: `capitalize`
                                  maiúsculiza cada palavra ("Jul De 2026"). */}
                              <span className="text-sm first-letter:uppercase">{m.label}</span>
                              {isPj && (
                                // Mês anterior à abertura do PJ: sem CNPJ não
                                // havia como emitir. Fica um traço explicado, em
                                // vez de célula vazia — que passaria por bug — ou
                                // de um "Anexar NF" que cobra o impossível. Uma
                                // nota já anexada continua visível.
                                !m.nfRequired && !m.nota_fiscal ? (
                                  <span
                                    className="text-xs text-muted-foreground"
                                    title="Antes da abertura do PJ — nota fiscal não é cobrada neste mês"
                                  >
                                    —
                                  </span>
                                ) : (
                                  <DocCell
                                    doc={m.nota_fiscal}
                                    busy={busyCell === `${m.key}:nota_fiscal`}
                                    emptyLabel="Anexar NF"
                                    filledLabel="Ver NF"
                                    late={m.nfRequired && m.lateNf}
                                    dueLabel={m.dueLabelNf}
                                    onOpen={() => openDocument(m.nota_fiscal!)}
                                    onPick={() => pickFile(m.key, 'nota_fiscal', m.nota_fiscal)}
                                  />
                                )
                              )}
                              <DocCell
                                doc={m.comprovante_pagamento}
                                busy={busyCell === `${m.key}:comprovante_pagamento`}
                                emptyLabel="Marcar pago"
                                filledLabel="Ver comprovante"
                                late={m.lateComprovante}
                                dueLabel={m.dueLabelComprovante}
                                required={m.comprovanteRequired}
                                onOpen={() => openDocument(m.comprovante_pagamento!)}
                                onPick={() => pickComprovante(m.key, m.comprovante_pagamento)}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Anexar o comprovante é o que marca o mês como pago.
                        {!isPj &&
                          ' Nota fiscal mensal vale para vínculo PJ — ajuste o tipo de vínculo na aba Ficha se for o caso.'}
                      </p>
                    </>
                  )}
                </section>

                {/* Rede de segurança: documento que não é contrato nem cai na
                    grade continua visível, mas a seção some quando não há. */}
                {outrosDocs.length > 0 && (
                  <section className="space-y-2">
                    <p className="text-sm font-medium">Outros documentos</p>
                    <div className="divide-y rounded-lg border">
                      {outrosDocs.map((d) => (
                        <DocListRow key={d.id} doc={d} onOpen={() => openDocument(d)} />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </TabsContent>
          </Tabs>
        )}

        <div className="flex items-center justify-end gap-2 border-t px-6 py-4">
          <p className="mr-auto text-xs text-muted-foreground">
            {isDirty ? 'O que você editou é salvo ao fechar.' : ''}
          </p>
          {/* Descarta: é o único caminho que NÃO salva, por isso "Cancelar" e
              não "Fechar", e por isso chama onOpenChange direto, sem passar
              pelo handler que persiste. */}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button
            size="icon"
            onClick={handleSave}
            disabled={saving || isLoading}
            title="Salvar ficha"
            aria-label="Salvar ficha"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    <DocumentViewerDialog doc={viewing} onOpenChange={(open) => !open && setViewing(null)} />

    {/* Comprovante costuma ser link (extrato, recibo da plataforma de
        pagamento), não arquivo. Os dois caminhos convivem aqui. */}
    <Dialog open={linkTarget !== null} onOpenChange={(open) => !open && setLinkTarget(null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {linkTarget?.replacing ? 'Substituir comprovante' : 'Anexar comprovante'}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="comprovante-link">Link do comprovante</Label>
          <Input
            id="comprovante-link"
            value={linkValue}
            onChange={(e) => setLinkValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void saveComprovanteLink();
              }
            }}
            placeholder="https://..."
            autoFocus
          />
          <p className="text-xs text-muted-foreground">
            Cole o endereço do extrato ou do recibo. Ao clicar em ver, ele abre numa aba nova.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <Button
            variant="outline"
            onClick={() => {
              const alvo = linkTarget;
              setLinkTarget(null);
              if (alvo) pickFile(alvo.monthKey, 'comprovante_pagamento', alvo.replacing);
            }}
          >
            <Upload className="mr-1 h-4 w-4" />
            Enviar arquivo
          </Button>
          <Button onClick={() => void saveComprovanteLink()} disabled={!linkValue.trim()}>
            Salvar link
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
