// Confirmação da comissão do mês anterior, logo depois do check-out.
//
// Mesma ideia do alerta de nota fiscal: aparece no único momento do dia em que
// a pessoa passa por aqui de qualquer jeito, e não dá para descartar no Esc ou
// no clique fora — só pelos botões.
//
// Janela: do dia 1 ao 5º dia útil do mês, ou até a pessoa responder. Passou a
// janela, some — a cobrança vira assunto do gestor, não um popup eterno.
import { useEffect, useMemo, useState } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { format, subMonths, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useCommissionData } from '@/hooks/useCommissionData';
import { applyOverride, type CommissionOverride } from '@/hooks/useCommissionOverrides';

interface CommissionQueryResult {
  data: Record<string, unknown> | null;
  error: { message: string } | null;
}

interface CommissionQuery {
  select(columns: string): CommissionQuery;
  eq(column: string, value: string): CommissionQuery;
  maybeSingle(): PromiseLike<CommissionQueryResult>;
  upsert(
    values: Record<string, unknown>,
    options: { onConflict: string },
  ): PromiseLike<Pick<CommissionQueryResult, "error">>;
}

// These tables are not yet represented in the generated database types.
const db = supabase as unknown as { from: (table: string) => CommissionQuery };

interface Props {
  userId: string;
  /** Chamado quando a pessoa responde ou quando não há o que perguntar. */
  onClose: () => void;
}

const brl = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

/** Texto do input para número: aceita "1.234,56" e "1234.56". */
const parseValor = (s: string): number => {
  const n = Number(s.replace(/\./g, '').replace(',', '.').trim());
  return Number.isFinite(n) ? n : 0;
};

export function CommissionConfirmDialog({ userId, onClose }: Props) {
  const referenceMonth = useMemo(() => startOfMonth(subMonths(new Date(), 1)), []);
  const { userCommissions, isLoading } = useCommissionData(referenceMonth, userId);
  const [fixo, setFixo] = useState<number | null>(null);
  const [fixoLoaded, setFixoLoaded] = useState(false);
  /** Parcelas ajustadas à mão pelo Financeiro, quando existem. */
  const [override, setOverride] = useState<CommissionOverride | null>(null);
  const [mode, setMode] = useState<'ask' | 'contest'>('ask');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [corr, setCorr] = useState({ leads: '', meetings: '', deals: '', fixo: '' });

  const mine = userCommissions.find((uc) => uc.userId === userId) ?? null;
  // Os ajustes do Financeiro entram parcela a parcela: é o valor que vai ser
  // pago, e é ele que a pessoa confirma — não o cálculo bruto das regras.
  const parcelas = applyOverride(
    {
      leads: mine?.leads.value ?? 0,
      meetings: mine?.meetings.value ?? 0,
      deals: mine ? mine.deals.commission + mine.deals.revenueTotalBonus : 0,
    },
    override,
  );
  const comissao = parcelas.total;
  const vendas = parcelas.deals;
  const total = comissao + (fixo ?? 0);

  useEffect(() => {
    let cancelado = false;
    void Promise.all([
      supabase
        .from('contract_drafts')
        .select('valor_mensal')
        .eq('profile_id', userId)
        .maybeSingle(),
      db
        .from('commission_overrides')
        .select('profile_id, valor_leads, valor_meetings, valor_deals, motivo')
        .eq('profile_id', userId)
        .eq('reference_month', format(referenceMonth, 'yyyy-MM-dd'))
        .maybeSingle(),
    ]).then(([fichaRes, overrideRes]) => {
      if (cancelado) return;
      setFixo(fichaRes.data?.valor_mensal == null ? null : Number(fichaRes.data.valor_mensal));
      const o = overrideRes.data;
      setOverride(
        o
          ? {
              profile_id: typeof o.profile_id === "string" ? o.profile_id : userId,
              valor_leads: o.valor_leads == null ? null : Number(o.valor_leads),
              valor_meetings: o.valor_meetings == null ? null : Number(o.valor_meetings),
              valor_deals: o.valor_deals == null ? null : Number(o.valor_deals),
              motivo: typeof o.motivo === "string" ? o.motivo : null,
            }
          : null,
      );
      setFixoLoaded(true);
    });
    return () => {
      cancelado = true;
    };
  }, [userId, referenceMonth]);

  // Sem comissão no mês passado não há o que confirmar — o pessoal de tech, por
  // exemplo, faz check-out e nunca vê este modal.
  useEffect(() => {
    if (!isLoading && fixoLoaded && comissao <= 0) onClose();
  }, [isLoading, fixoLoaded, comissao, onClose]);

  // Os campos da contestação já vêm preenchidos com o que o sistema calculou:
  // a pessoa corrige o que está errado em vez de digitar tudo de novo.
  const openContest = () => {
    setCorr({
      leads: String(parcelas.leads).replace('.', ','),
      meetings: String(parcelas.meetings).replace('.', ','),
      deals: String(parcelas.deals).replace('.', ','),
      fixo: String(fixo ?? 0).replace('.', ','),
    });
    setMode('contest');
  };

  const salvar = async (status: 'correto' | 'contestado') => {
    setSaving(true);
    try {
      const { error } = await db.from('commission_confirmations').upsert(
        {
          profile_id: userId,
          reference_month: format(referenceMonth, 'yyyy-MM-dd'),
          employee_status: status,
          employee_confirmed_at: new Date().toISOString(),
          employee_note: status === 'contestado' ? note.trim() || null : null,
          employee_corrections:
            status === 'contestado'
              ? {
                  leads: parseValor(corr.leads),
                  meetings: parseValor(corr.meetings),
                  deals: parseValor(corr.deals),
                  fixo: parseValor(corr.fixo),
                }
              : null,
        } satisfies Record<string, unknown>,
        { onConflict: 'profile_id,reference_month' },
      );
      if (error) throw error;
      toast.success(
        status === 'correto' ? 'Comissão confirmada' : 'Contestação registrada',
      );
      onClose();
    } catch (err) {
      console.error('Erro ao registrar confirmação de comissão:', err);
      toast.error('Não foi possível registrar a resposta');
    } finally {
      setSaving(false);
    }
  };

  const carregando = isLoading || !fixoLoaded;
  const mesLabel = format(referenceMonth, "MMMM 'de' yyyy", { locale: ptBR });

  return (
    <AlertDialog open>
      <AlertDialogContent
        onEscapeKeyDown={(e) => e.preventDefault()}
        className="max-w-lg"
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="first-letter:uppercase">
            Sua comissão de {mesLabel}
          </AlertDialogTitle>
          <AlertDialogDescription>
            Confira os valores abaixo e diga se está tudo certo. É o que vai para o pagamento.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {carregando ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : mode === 'ask' ? (
          <div className="divide-y rounded-lg border text-sm">
            {/* As parcelas já vêm com o ajuste do Financeiro aplicado, então a
                soma continua fechando com o total logo abaixo. */}
            <Linha label="Leads" value={brl(parcelas.leads)} />
            <Linha label="Reuniões" value={brl(parcelas.meetings)} />
            <Linha label="Vendas" value={brl(parcelas.deals)} />
            <Linha
              label="Valor fixo"
              value={fixo == null ? 'não configurado' : brl(fixo)}
              muted={fixo == null}
            />
            <Linha label="Total" value={brl(total)} strong />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Informe os valores que você considera corretos.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Campo
                id="corr-leads"
                label="Leads (R$)"
                value={corr.leads}
                onChange={(v) => setCorr((p) => ({ ...p, leads: v }))}
              />
              <Campo
                id="corr-meetings"
                label="Reuniões (R$)"
                value={corr.meetings}
                onChange={(v) => setCorr((p) => ({ ...p, meetings: v }))}
              />
              <Campo
                id="corr-deals"
                label="Vendas (R$)"
                value={corr.deals}
                onChange={(v) => setCorr((p) => ({ ...p, deals: v }))}
              />
              <Campo
                id="corr-fixo"
                label="Valor fixo (R$)"
                value={corr.fixo}
                onChange={(v) => setCorr((p) => ({ ...p, fixo: v }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="corr-note">O que está errado?</Label>
              <Textarea
                id="corr-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: faltaram 3 leads validados do cliente X"
                rows={3}
              />
            </div>
          </div>
        )}

        <AlertDialogFooter>
          {mode === 'ask' ? (
            <>
              <Button variant="outline" onClick={openContest} disabled={carregando || saving}>
                <XCircle className="mr-1 h-4 w-4" />
                Está errado
              </Button>
              <Button onClick={() => salvar('correto')} disabled={carregando || saving}>
                {saving ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-1 h-4 w-4" />
                )}
                Está correto
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setMode('ask')} disabled={saving}>
                Voltar
              </Button>
              <Button onClick={() => salvar('contestado')} disabled={saving}>
                {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                Enviar correção
              </Button>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Linha({
  label,
  value,
  strong,
  muted,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between px-3 py-2">
      <span className={strong ? 'font-medium' : 'text-muted-foreground'}>{label}</span>
      <span
        className={
          strong ? 'font-semibold text-primary' : muted ? 'text-destructive' : 'font-medium'
        }
      >
        {value}
      </span>
    </div>
  );
}

function Campo({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" />
    </div>
  );
}
