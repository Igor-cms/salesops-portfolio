import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  Award,
  Users,
  TrendingUp,
  Target,
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Loader2,
  PencilLine,
  Receipt,
} from 'lucide-react';
import { format, subMonths, addMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useCommissionData } from '@/hooks/useCommissionData';
import { useCommissionConfirmations } from '@/hooks/useCommissionConfirmations';
import { isLegacyCommissionMonth } from '@/lib/commissionCheck';
import {
  applyOverride,
  useCommissionOverrides,
  type CommissionParts,
} from '@/hooks/useCommissionOverrides';
import { LeadsDetailTable } from '@/components/commissions/LeadsDetailTable';
import { MeetingsDetailTable } from '@/components/commissions/MeetingsDetailTable';
import { DealsDetailTable } from '@/components/commissions/DealsDetailTable';

/** Valor fixo da pessoa (a mesma coluna que a ficha e o contrato usam). */
type FixedValues = Record<string, number | null>;

/**
 * Grade das linhas de pagamento, igual para quem tem e para quem não tem
 * comissão: é o que mantém leads, reuniões, total e botões alinhados em coluna
 * de uma pessoa para a outra. Quem não tem um dado deixa a célula vazia em vez
 * de encolher a linha.
 *
 * Colunas: nome | L | R | V | comissão | fixo | total | 2 vistos | copiar |
 * comprovante. A seta de expansão vem depois, do próprio AccordionTrigger.
 *
 * Abaixo de lg vira uma linha que quebra: a tela é estreita demais para 11
 * colunas e alinhamento não vale um scroll horizontal.
 */
const ROW_GRID =
  'flex w-full flex-wrap items-center justify-end gap-2 pr-2 ' +
  'lg:grid lg:grid-cols-[minmax(9rem,1fr)_6.5rem_6.5rem_6.5rem_7rem_12.5rem_11rem_1.25rem_1.25rem_1.75rem_1.75rem] lg:flex-nowrap';

/** Avatar + nome + subtítulo, na primeira coluna. */
function PersonCell({
  name,
  subtitle,
  muted,
}: {
  name: string;
  subtitle: string;
  muted?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          muted ? 'bg-muted' : 'bg-primary/10'
        }`}
      >
        <span className={`text-sm font-medium ${muted ? 'text-muted-foreground' : 'text-primary'}`}>
          {name.charAt(0).toUpperCase()}
        </span>
      </div>
      <div className="min-w-0 text-left">
        <p className="truncate font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
    </div>
  );
}

/** Visto de confirmação, só leitura: aqui é a tela de quem paga. */
function ConfirmationMark({
  label,
  state,
  detail,
}: {
  label: string;
  state: 'ok' | 'contestado' | 'pendente';
  detail?: string | null;
}) {
  const icon =
    state === 'ok' ? (
      <CheckCircle2 className="h-4 w-4 text-primary" />
    ) : state === 'contestado' ? (
      <AlertCircle className="h-4 w-4 text-destructive" />
    ) : (
      <Circle className="h-4 w-4 text-muted-foreground" />
    );
  const texto =
    state === 'ok'
      ? `${label}: confirmado`
      : state === 'contestado'
        ? `${label}: contestou${detail ? ` — ${detail}` : ''}`
        : `${label}: aguardando`;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex items-center">{icon}</span>
      </TooltipTrigger>
      <TooltipContent>{texto}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Valor fixo: mostra o valor ou o aviso de não configurado, e abre o editor.
 *
 * É um span com role="button" porque nas linhas de quem tem comissão isto vive
 * dentro do gatilho do accordion, que já é um <button> — botão dentro de botão
 * é HTML inválido. O mesmo componente serve as duas linhas.
 */
function FixedValueControl({
  fixo,
  onEdit,
  format,
}: {
  fixo: number | null;
  onEdit: () => void;
  format: (v: number) => string;
}) {
  const acionar = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    onEdit();
  };
  const porTeclado = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      acionar(e);
    }
  };

  if (fixo == null) {
    return (
      <span
        role="button"
        tabIndex={0}
        onClick={acionar}
        onKeyDown={porTeclado}
        className="flex items-center gap-1 rounded-md border border-destructive/50 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
      >
        <AlertCircle className="h-3.5 w-3.5" />
        Valor fixo não configurado
      </span>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="button" tabIndex={0} onClick={acionar} onKeyDown={porTeclado}>
          <Badge variant="outline" className="cursor-pointer">
            F: {format(fixo)}
          </Badge>
        </span>
      </TooltipTrigger>
      <TooltipContent>Valor fixo — clique para alterar</TooltipContent>
    </Tooltip>
  );
}

/**
 * Uma parcela da comissão (leads, reuniões ou vendas). Clicar abre o ajuste.
 *
 * Ajustada, a parcela fica âmbar com um lápis e o tooltip diz quanto as regras
 * calcularam. A comissão ao lado continua sendo a soma das três — é por isso
 * que o ajuste é aqui, e não no total.
 */
function CommissionPartControl({
  sigla,
  valor,
  calculado,
  onEdit,
  format,
}: {
  sigla: string;
  valor: number;
  calculado: number;
  onEdit: () => void;
  format: (v: number) => string;
}) {
  const ajustado = valor !== calculado;
  const acionar = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    onEdit();
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          onClick={acionar}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              acionar(e);
            }
          }}
        >
          <Badge
            variant="outline"
            className={
              ajustado
                ? 'cursor-pointer gap-1 border-amber-500/60 text-amber-500'
                : 'cursor-pointer'
            }
          >
            {ajustado && <PencilLine className="h-3 w-3" />}
            {sigla}: {format(valor)}
          </Badge>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {ajustado
          ? `Ajustado à mão. Pelas regras: ${format(calculado)}`
          : 'Clique para ajustar as parcelas da comissão'}
      </TooltipContent>
    </Tooltip>
  );
}

/** Texto do input para número: aceita "1.234,56" e "1234.56". */
const parseValor = (s: string): number =>
  Number(s.replace(/\./g, '').replace(',', '.').trim());

/** Campo de uma parcela no diálogo de ajuste, com o calculado ao lado. */
function PartField({
  id,
  label,
  value,
  calculado,
  autoFocus,
  onChange,
  onEnter,
  format,
}: {
  id: string;
  label: string;
  value: string;
  calculado: number;
  autoFocus?: boolean;
  onChange: (v: string) => void;
  onEnter: () => void;
  format: (v: number) => string;
}) {
  const digitado = parseValor(value);
  const mudou = Number.isFinite(digitado) && digitado !== calculado;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id}>{label} (R$)</Label>
        <span className={`text-xs ${mudou ? 'text-amber-500' : 'text-muted-foreground'}`}>
          regras: {format(calculado)}
        </span>
      </div>
      <Input
        id={id}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onEnter()}
        inputMode="decimal"
        placeholder="0,00"
      />
    </div>
  );
}

/** Atalho para anexar o comprovante do pagamento, no fim da linha. */
function ReceiptUploadControl({
  uploading,
  onPick,
}: {
  uploading: boolean;
  onPick: () => void;
}) {
  const acionar = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (!uploading) onPick();
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          aria-label="Anexar comprovante de pagamento"
          onClick={acionar}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              acionar(e);
            }
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md border hover:bg-accent"
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Receipt className="h-3.5 w-3.5" />
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent>Anexar comprovante de pagamento</TooltipContent>
    </Tooltip>
  );
}

function CopyTotalControl({ copied, onCopy }: { copied: boolean; onCopy: () => void }) {
  const acionar = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    onCopy();
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="button"
          tabIndex={0}
          aria-label="Copiar total"
          onClick={acionar}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              acionar(e);
            }
          }}
          className="flex h-7 w-7 items-center justify-center rounded-md border hover:bg-accent"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-primary" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent>Copiar total</TooltipContent>
    </Tooltip>
  );
}

export function CommissionDetailsTab() {
  const { effectiveUserId, user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);
  /** Pessoa cujo valor fixo está sendo editado no atalho, e o texto digitado. */
  const [editing, setEditing] = useState<{ userId: string; userName: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  /** Ajuste manual das parcelas da comissão em edição. */
  const [editingCommission, setEditingCommission] = useState<{
    userId: string;
    userName: string;
    calculado: CommissionParts;
  } | null>(null);
  const [commissionParts, setCommissionParts] = useState({ leads: '', meetings: '', deals: '' });
  const [commissionReason, setCommissionReason] = useState('');
  /** Pessoa para quem o seletor de arquivo foi aberto, e a que está subindo. */
  const [pendingReceiptUser, setPendingReceiptUser] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState<string | null>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);

  const {
    userCommissions,
    profiles,
    isLoading,
    clientNames,
  } = useCommissionData(selectedDate, effectiveUserId);

  // O valor fixo mora em contract_drafts.valor_mensal, de propósito: é o mesmo
  // campo da aba Ficha e do contrato gerado em Documentos. Preencher aqui vale
  // lá, e vice-versa — não existe uma segunda cópia do número.
  const { data: fixedValues = {} } = useQuery<FixedValues>({
    queryKey: ['commission-fixed-values'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contract_drafts')
        .select('profile_id, valor_mensal');
      if (error) throw error;
      const map: FixedValues = {};
      for (const row of data ?? []) {
        map[row.profile_id] = row.valor_mensal == null ? null : Number(row.valor_mensal);
      }
      return map;
    },
  });

  const { confirmations } = useCommissionConfirmations(selectedDate, user?.id);
  // Competência anterior a julho/2026: conferida fora da plataforma, aparece
  // resolvida em vez de cobrar um visto que ninguém vai dar.
  const mesLegado = isLegacyCommissionMonth(selectedDate);
  const { overrides, setOverride } = useCommissionOverrides(selectedDate, user?.id);

  // Fora da folha de pagamento:
  //   - contas de portal de cliente ('client'), que logam só para ver o próprio
  //     painel — e algumas têm deals atribuídos, então filtrar por "tem
  //     comissão" não bastaria;
  //   - o owner, que é a própria agência e não se paga por aqui.
  const { data: naoPagaveisIds = new Set<string>() } = useQuery<Set<string>>({
    queryKey: ['payment-excluded-ids'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_roles')
        .select('user_id')
        .in('role', ['client', 'owner']);
      if (error) throw error;
      return new Set((data ?? []).map((r) => r.user_id));
    },
  });

  // A aba é de PAGAMENTOS, não só de comissões: entra todo funcionário ativo,
  // mesmo quem só recebe o valor fixo (tech, por exemplo). Quem já saiu mas
  // teve comissão no mês continua na lista — o pagamento ainda é devido.
  const paymentRows = useMemo(() => {
    const comissoes = userCommissions.filter((uc) => !naoPagaveisIds.has(uc.userId));
    const comissaoPorId = new Map(comissoes.map((uc) => [uc.userId, uc]));
    const ativos = profiles.filter((p) => p.is_active && !naoPagaveisIds.has(p.id));

    // As três parcelas como as regras calcularam, e como ficam depois do
    // ajuste manual. A comissão é sempre a soma das parcelas em vigor.
    const parcelasDe = (uc: (typeof userCommissions)[number] | null) => ({
      leads: uc?.leads.value ?? 0,
      meetings: uc?.meetings.value ?? 0,
      deals: uc ? uc.deals.commission + uc.deals.revenueTotalBonus : 0,
    });

    const montar = (
      id: string,
      nome: string,
      uc: (typeof userCommissions)[number] | null,
    ) => {
      const fixo = fixedValues[id] ?? null;
      const calculado = parcelasDe(uc);
      const partes = applyOverride(calculado, overrides[id]);
      return {
        userId: id,
        userName: nome,
        uc,
        fixo,
        calculado,
        partes,
        comissao: partes.total,
        total: partes.total + (fixo ?? 0),
      };
    };

    const linhas = ativos.map((p) => {
      const uc = comissaoPorId.get(p.id) ?? null;
      return montar(p.id, uc?.userName ?? p.full_name ?? p.email.split('@')[0], uc);
    });

    const idsAtivos = new Set(ativos.map((p) => p.id));
    for (const uc of comissoes) {
      if (idsAtivos.has(uc.userId)) continue;
      linhas.push(montar(uc.userId, uc.userName, uc));
    }

    return linhas.sort((a, b) => b.total - a.total);
  }, [profiles, userCommissions, fixedValues, naoPagaveisIds, overrides]);

  const saveFixedValue = useMutation({
    mutationFn: async ({ userId, value }: { userId: string; value: number }) => {
      const { error } = await supabase.from('contract_drafts').upsert(
        {
          profile_id: userId,
          valor_mensal: value,
          updated_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'profile_id' },
      );
      if (error) throw error;
    },
    onSuccess: (_r, { userId }) => {
      // A ficha e o contrato leem as mesmas linhas: sem invalidar, quem abrisse
      // o modal da pessoa em seguida veria o valor antigo.
      queryClient.invalidateQueries({ queryKey: ['commission-fixed-values'] });
      queryClient.invalidateQueries({ queryKey: ['employee-profile', userId] });
      queryClient.invalidateQueries({ queryKey: ['contract-draft', userId] });
      setEditing(null);
      toast.success('Valor fixo salvo');
    },
    onError: (err) => {
      console.error('Erro ao salvar valor fixo:', err);
      toast.error('Não foi possível salvar o valor fixo');
    },
  });

  const openEditor = (userId: string, userName: string, current: number | null) => {
    setEditing({ userId, userName });
    setEditValue(current == null ? '' : String(current).replace('.', ','));
  };

  const handleSaveFixed = () => {
    if (!editing) return;
    const parsed = Number(editValue.replace(/\./g, '').replace(',', '.').trim());
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error('Informe um valor válido');
      return;
    }
    saveFixedValue.mutate({ userId: editing.userId, value: parsed });
  };

  /**
   * Anexa o comprovante do pagamento da pessoa na competência da tela.
   *
   * É o mesmo documento que aparece na aba Documentos dela: mesmo tipo, mesmo
   * bucket, mesma pasta por usuário. Não existe cópia paralela de comprovante.
   */
  const handleReceiptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permite reenviar o mesmo arquivo depois de um erro
    const userId = pendingReceiptUser;
    setPendingReceiptUser(null);
    if (!file || !userId) return;

    setUploadingReceipt(userId);
    try {
      const ext = file.name.includes('.')
        ? file.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '')
        : '';
      const filePath = `comprovante_pagamento/${userId}/${Date.now()}${ext ? `.${ext}` : ''}`;

      const { error: upErr } = await supabase.storage
        .from('financial-documents')
        .upload(filePath, file);
      if (upErr) throw upErr;

      const { error } = await supabase.from('financial_documents').insert({
        type: 'comprovante_pagamento',
        name: file.name,
        file_path: filePath,
        file_type: file.type || null,
        file_size: file.size,
        reference_month: format(selectedDate, 'yyyy-MM-01'),
        user_id: userId,
        created_by: user?.id ?? null,
      });
      if (error) throw error;

      queryClient.invalidateQueries({ queryKey: ['payment-receipts'] });
      queryClient.invalidateQueries({ queryKey: ['employee-profile', userId] });
      queryClient.invalidateQueries({ queryKey: ['my-documents', userId] });
      toast.success('Comprovante anexado');
    } catch (err) {
      console.error('Erro ao anexar comprovante:', err);
      toast.error('Não foi possível anexar o comprovante');
    } finally {
      setUploadingReceipt(null);
    }
  };

  const openCommissionEditor = (
    userId: string,
    userName: string,
    calculado: CommissionParts,
  ) => {
    const emVigor = applyOverride(calculado, overrides[userId]);
    setEditingCommission({ userId, userName, calculado });
    setCommissionParts({
      leads: String(emVigor.leads).replace('.', ','),
      meetings: String(emVigor.meetings).replace('.', ','),
      deals: String(emVigor.deals).replace('.', ','),
    });
    setCommissionReason(overrides[userId]?.motivo ?? '');
  };

  /** Soma do que está digitado no diálogo, para conferir antes de salvar. */
  const somaDigitada =
    parseValor(commissionParts.leads) +
    parseValor(commissionParts.meetings) +
    parseValor(commissionParts.deals);

  const saveCommission = (remover = false) => {
    if (!editingCommission) return;
    const { userId, calculado } = editingCommission;

    if (remover) {
      setOverride.mutate(
        { profileId: userId, leads: null, meetings: null, deals: null },
        {
          onSuccess: () => {
            setEditingCommission(null);
            toast.success('Ajustes removidos — valores voltaram ao calculado');
          },
          onError: () => toast.error('Não foi possível remover o ajuste'),
        },
      );
      return;
    }

    const parse = (s: string) => Number(s.replace(/\./g, '').replace(',', '.').trim());
    const digitado = {
      leads: parse(commissionParts.leads),
      meetings: parse(commissionParts.meetings),
      deals: parse(commissionParts.deals),
    };
    if (Object.values(digitado).some((v) => !Number.isFinite(v) || v < 0)) {
      toast.error('Informe valores válidos');
      return;
    }

    // Parcela igual ao cálculo volta a ser nula: assim ela acompanha as regras
    // se o cálculo mudar depois, em vez de congelar o número de hoje.
    const ouNulo = (v: number, calc: number) => (v === calc ? null : v);

    setOverride.mutate(
      {
        profileId: userId,
        leads: ouNulo(digitado.leads, calculado.leads),
        meetings: ouNulo(digitado.meetings, calculado.meetings),
        deals: ouNulo(digitado.deals, calculado.deals),
        motivo: commissionReason,
      },
      {
        onSuccess: () => {
          setEditingCommission(null);
          toast.success('Comissão ajustada');
        },
        onError: () => toast.error('Não foi possível salvar o ajuste'),
      },
    );
  };

  const pickReceipt = (userId: string) => {
    setPendingReceiptUser(userId);
    receiptInputRef.current?.click();
  };

  const handleCopyTotal = async (userId: string, total: number) => {
    // Copia só o número, no formato brasileiro: o destino é a planilha ou o
    // campo de valor do banco, onde o "R$" atrapalha.
    const text = total.toFixed(2).replace('.', ',');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUserId(userId);
      setTimeout(() => setCopiedUserId((prev) => (prev === userId ? null : prev)), 1500);
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  const handlePreviousMonth = () => setSelectedDate(subMonths(selectedDate, 1));
  const handleNextMonth = () => {
    const nextMonth = addMonths(selectedDate, 1);
    if (nextMonth <= new Date()) setSelectedDate(nextMonth);
  };
  const isCurrentMonth = () => {
    const now = new Date();
    return selectedDate.getMonth() === now.getMonth() && selectedDate.getFullYear() === now.getFullYear();
  };

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

  // Os cartões somam as MESMAS pessoas que a lista embaixo. Contar quem não
  // aparece deixaria o total sem explicação na própria tela.
  const comissoesPagaveis = paymentRows.map((r) => r.uc).filter(Boolean) as typeof userCommissions;

  const totalLeads = comissoesPagaveis.reduce((s, u) => s + u.leads.value, 0);
  const totalMeetings = comissoesPagaveis.reduce((s, u) => s + u.meetings.value, 0);
  // "Vendas" includes per-deal commissions PLUS the revenueTotalBonus pool
  const totalDeals = comissoesPagaveis.reduce((s, u) => s + u.deals.commission + u.deals.revenueTotalBonus, 0);
  const totalGeneral = comissoesPagaveis.reduce((s, u) => s + u.total, 0);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Um único input para a tabela toda: quem for anexar é decidido no
          clique, em pendingReceiptUser. */}
      <input
        ref={receiptInputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg"
        onChange={handleReceiptFile}
        className="hidden"
      />

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-background/60 backdrop-blur border">
          <Calendar className="h-5 w-5 text-foreground" />
          <span className="text-lg font-semibold text-foreground">
            {format(selectedDate, 'MMMM yyyy', { locale: ptBR })}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={handlePreviousMonth}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" onClick={handleNextMonth} disabled={isCurrentMonth()}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Leads</CardTitle>
            <Target className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalLeads)}</div>
            <p className="text-xs text-muted-foreground">
              {comissoesPagaveis.reduce((s, u) => s + u.leads.count, 0)} leads validados
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Reuniões</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalMeetings)}</div>
            <p className="text-xs text-muted-foreground">
              {comissoesPagaveis.reduce((s, u) => s + u.meetings.count, 0)} reuniões comissionadas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Vendas</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(totalDeals)}</div>
            <p className="text-xs text-muted-foreground">
              {comissoesPagaveis.reduce((s, u) => s + u.deals.count, 0)} deals fechados
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total de Comissões</CardTitle>
            <Award className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{formatCurrency(totalGeneral)}</div>
            <p className="text-xs text-muted-foreground">Leads + Reuniões + Vendas</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Detalhamento de Pagamentos</CardTitle>
          <CardDescription>
            Comissões idênticas à página de Comissões, somadas ao valor fixo de cada pessoa
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paymentRows.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Nenhum pagamento encontrado para este mês
            </div>
          ) : (
            <Accordion type="multiple" className="space-y-2">
              {paymentRows.map(({
                userId,
                userName,
                uc,
                fixo,
                calculado,
                partes,
                comissao,
                total: totalComFixo,
              }) => {
                const conf = confirmations[userId];

                // Sem comissão no mês, a linha não abre: não há detalhe para
                // mostrar. Fica o nome e o valor fixo, para o gestor copiar.
                if (!uc) {
                  return (
                    <div key={userId} className="flex items-center rounded-lg border px-4 py-4">
                      <div className={ROW_GRID}>
                        <PersonCell name={userName} subtitle="Sem comissão neste mês" muted />
                        {/* Colunas de comissão vazias: a grade é a mesma da
                            linha de quem recebe, para tudo ficar alinhado. */}
                        <div className="hidden lg:block" />
                        <div className="hidden lg:block" />
                        <div className="hidden lg:block" />
                        <div className="hidden lg:block" />
                        <div className="flex justify-end">
                          <FixedValueControl
                            fixo={fixo}
                            onEdit={() => openEditor(userId, userName, fixo)}
                            format={formatCurrency}
                          />
                        </div>
                        <div className="flex justify-end">
                          <Badge className="bg-primary text-sm font-semibold">
                            Total: {formatCurrency(totalComFixo)}
                          </Badge>
                        </div>
                        {/* Sem comissão, não há o que conferir: os dois vistos
                            não aparecem, mas as colunas continuam de pé. */}
                        <div className="hidden lg:block" />
                        <div className="hidden lg:block" />
                        <CopyTotalControl
                          copied={copiedUserId === userId}
                          onCopy={() => handleCopyTotal(userId, totalComFixo)}
                        />
                        <ReceiptUploadControl
                          uploading={uploadingReceipt === userId}
                          onPick={() => pickReceipt(userId)}
                        />
                      </div>
                      {/* Ocupa o lugar da seta de expansão das outras linhas,
                          fora da grade — é onde o AccordionTrigger põe a dele. */}
                      <div className="h-4 w-4 shrink-0" />
                    </div>
                  );
                }

                return (
                <AccordionItem key={uc.userId} value={uc.userId} className="border rounded-lg px-4">
                  <AccordionTrigger className="py-4 hover:no-underline [&>svg]:ml-0">
                    <div className={ROW_GRID}>
                      <PersonCell
                        name={uc.userName}
                        subtitle={`${uc.leads.count} leads • ${uc.meetings.count} reuniões • ${uc.deals.count} deals`}
                      />
                      <div className="hidden justify-end lg:flex">
                        <CommissionPartControl
                          sigla="L"
                          valor={partes.leads}
                          calculado={calculado.leads}
                          onEdit={() => openCommissionEditor(uc.userId, uc.userName, calculado)}
                          format={formatCurrency}
                        />
                      </div>
                      <div className="hidden justify-end lg:flex">
                        <CommissionPartControl
                          sigla="R"
                          valor={partes.meetings}
                          calculado={calculado.meetings}
                          onEdit={() => openCommissionEditor(uc.userId, uc.userName, calculado)}
                          format={formatCurrency}
                        />
                      </div>
                      <div className="hidden justify-end lg:flex">
                        <CommissionPartControl
                          sigla="V"
                          valor={partes.deals}
                          calculado={calculado.deals}
                          onEdit={() => openCommissionEditor(uc.userId, uc.userName, calculado)}
                          format={formatCurrency}
                        />
                      </div>
                      {/* A comissão não é editável: ela é a soma das três
                          parcelas acima. Quem muda é a parcela. */}
                      <div className="hidden justify-end lg:flex">
                        <Badge className="bg-primary">{formatCurrency(comissao)}</Badge>
                      </div>
                      <div className="flex justify-end">
                        <FixedValueControl
                          fixo={fixo}
                          onEdit={() => openEditor(uc.userId, uc.userName, fixo)}
                          format={formatCurrency}
                        />
                      </div>
                      <div className="flex justify-end">
                        <Badge className="bg-primary text-sm font-semibold">
                          Total: {formatCurrency(totalComFixo)}
                        </Badge>
                      </div>

                      {/* Os dois vistos: quem recebe e o gestor. Quem paga só
                          deveria soltar o dinheiro com os dois verdes. */}
                      <ConfirmationMark
                        label="Colaborador"
                        state={
                          mesLegado || conf?.employee_status === 'correto'
                            ? 'ok'
                            : conf?.employee_status === 'contestado'
                              ? 'contestado'
                              : 'pendente'
                        }
                        detail={mesLegado ? 'competência anterior à conferência' : conf?.employee_note}
                      />
                      <ConfirmationMark
                        label="Gestor"
                        state={mesLegado || conf?.manager_confirmed_at ? 'ok' : 'pendente'}
                      />
                      <CopyTotalControl
                        copied={copiedUserId === uc.userId}
                        onCopy={() => handleCopyTotal(uc.userId, totalComFixo)}
                      />
                      <ReceiptUploadControl
                        uploading={uploadingReceipt === uc.userId}
                        onPick={() => pickReceipt(uc.userId)}
                      />
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="pt-4">
                    <div className="space-y-4">
                      {uc.details.leadsList.length > 0 && (
                        <div>
                          <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                            <Target className="h-4 w-4" /> Leads Validados
                          </h4>
                          <div className="rounded-md border overflow-x-auto">
                            <LeadsDetailTable leads={uc.details.leadsList} showClient clientNames={clientNames} />
                          </div>
                        </div>
                      )}

                      {uc.details.meetingsList.length > 0 && (
                        <div>
                          <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                            <Users className="h-4 w-4" /> Reuniões
                          </h4>
                          <div className="rounded-md border overflow-x-auto">
                            <MeetingsDetailTable meetings={uc.details.meetingsList} />
                          </div>
                        </div>
                      )}

                      {uc.details.dealsList.length > 0 && (
                        <div>
                          <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                            <TrendingUp className="h-4 w-4" /> Vendas
                          </h4>
                          <div className="rounded-md border overflow-x-auto">
                            <DealsDetailTable
                              deals={uc.details.dealsList}
                              revenueTotalBonus={uc.deals.revenueTotalBonus}
                              showClient
                              clientNames={clientNames}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </AccordionContent>
                </AccordionItem>
                );
              })}
            </Accordion>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={editingCommission !== null}
        onOpenChange={(o) => !o && setEditingCommission(null)}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Ajustar comissão</DialogTitle>
            <DialogDescription>
              {editingCommission?.userName}. A comissão é a soma das três parcelas — por isso o
              ajuste é feito nelas, e não no total. O ajuste vale para o pagamento, para a página
              de Comissões da pessoa e para a conferência dela.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <PartField
              id="comissao-leads"
              label="Leads"
              autoFocus
              value={commissionParts.leads}
              calculado={editingCommission?.calculado.leads ?? 0}
              onChange={(v) => setCommissionParts((p) => ({ ...p, leads: v }))}
              onEnter={() => saveCommission()}
              format={formatCurrency}
            />
            <PartField
              id="comissao-meetings"
              label="Reuniões"
              value={commissionParts.meetings}
              calculado={editingCommission?.calculado.meetings ?? 0}
              onChange={(v) => setCommissionParts((p) => ({ ...p, meetings: v }))}
              onEnter={() => saveCommission()}
              format={formatCurrency}
            />
            <PartField
              id="comissao-deals"
              label="Vendas"
              value={commissionParts.deals}
              calculado={editingCommission?.calculado.deals ?? 0}
              onChange={(v) => setCommissionParts((p) => ({ ...p, deals: v }))}
              onEnter={() => saveCommission()}
              format={formatCurrency}
            />

            {/* Soma ao vivo do que está digitado: é o número que vai virar a
                comissão, e conferir antes de salvar evita o susto depois. */}
            <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              <span className="text-muted-foreground">Comissão (soma)</span>
              <span className="font-semibold text-primary">
                {formatCurrency(somaDigitada)}
              </span>
            </div>

            <div className="space-y-2">
              <Label htmlFor="comissao-motivo">Motivo (opcional)</Label>
              <Input
                id="comissao-motivo"
                value={commissionReason}
                onChange={(e) => setCommissionReason(e.target.value)}
                placeholder="Ex.: 3 leads validados fora do prazo"
              />
            </div>
          </div>
          <DialogFooter>
            {editingCommission && overrides[editingCommission.userId] && (
              <Button
                variant="ghost"
                className="mr-auto text-destructive"
                onClick={() => saveCommission(true)}
                disabled={setOverride.isPending}
              >
                Remover ajuste
              </Button>
            )}
            <Button variant="ghost" onClick={() => setEditingCommission(null)}>
              Cancelar
            </Button>
            <Button onClick={() => saveCommission()} disabled={setOverride.isPending}>
              {setOverride.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Valor fixo</DialogTitle>
            <DialogDescription>
              {editing?.userName}. É o mesmo valor da ficha da pessoa e do contrato — salvar aqui
              vale nos dois lugares.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="valor-fixo">Valor fixo (R$)</Label>
            <Input
              id="valor-fixo"
              autoFocus
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveFixed()}
              inputMode="decimal"
              placeholder="0,00"
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={handleSaveFixed} disabled={saveFixedValue.isPending}>
              {saveFixedValue.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
