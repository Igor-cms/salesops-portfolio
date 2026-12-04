import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/layout/AppLayout';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { LeadsDetailTable } from '@/components/commissions/LeadsDetailTable';
import { MeetingsDetailTable } from '@/components/commissions/MeetingsDetailTable';
import { DealsDetailTable } from '@/components/commissions/DealsDetailTable';
import {
  CommissionBreakdownDialog,
  type BreakdownKind,
  type BreakdownScope,
} from '@/components/commissions/CommissionBreakdownDialog';
import {
  formatCurrency as formatCurrencyLib,
  formatOriginalCurrency,
  breakdownByCurrency,
} from '@/components/commissions/commissionFormat';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import StatsCard from '@/components/dashboard/StatsCard';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import {
  DollarSign,
  TrendingUp,
  AlertCircle,
  Award,
  Plus,
  Trash2,
  Settings,
  Users,
  Loader2,
  Calendar,
  UserPlus,
  Building2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Globe,
  User,
  Pencil,
  UserX,
  UserCheck,
  Check,
  PencilLine,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { format, subMonths, addMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';

import { useCommissionData, type CommissionRule, type UserCommissionSummary } from '@/hooks/useCommissionData';
import { useCommissionConfirmations } from '@/hooks/useCommissionConfirmations';
import { applyOverride, useCommissionOverrides } from '@/hooks/useCommissionOverrides';
import {
  canEmployeeConfirm,
  isCommissionMonthClosed,
  isLegacyCommissionMonth,
} from '@/lib/commissionCheck';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object'
    && error !== null
    && 'message' in error
    && typeof error.message === 'string'
  ) {
    return error.message;
  }
  return 'Erro desconhecido';
}

/**
 * Valor que pode ter sido ajustado à mão pelo Financeiro.
 *
 * Ajustado, fica âmbar com um lápis pequeno e o tooltip diz quanto as regras
 * calcularam — o número deixa de bater com a contagem de leads ou reuniões
 * logo abaixo, e a sinalização é o que explica a diferença.
 */
function ValorAjustavel({
  valor,
  calculado,
  format,
}: {
  valor: number;
  calculado: number;
  format: (v: number) => string;
}) {
  if (valor === calculado) {
    return <span className="font-medium">{format(valor)}</span>;
  }
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex items-center gap-1 font-medium text-amber-500">
            <PencilLine className="h-3 w-3" />
            {format(valor)}
          </span>
        </TooltipTrigger>
        <TooltipContent>Ajustado pelo Financeiro. Pelas regras: {format(calculado)}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export default function Commissions() {
  const { effectiveCanManageCommissions, effectiveIsManager, effectiveIsOwner, effectiveIsDeveloper, effectiveUserId } = useAuth();
  
  const canViewAllCommissions = effectiveIsOwner || effectiveIsManager || effectiveIsDeveloper;
  const { toast } = useToast();
  
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [breakdown, setBreakdown] = useState<{ kind: BreakdownKind; scope: BreakdownScope } | null>(null);

  // Confirmação do gestor: quem enxerga a Visão Geral é quem pode dar o visto.
  // O visto aparece na aba Comissões do Financeiro, para quem paga.
  const { confirmations, setManagerConfirmation, setEmployeeConfirmation } =
    useCommissionConfirmations(selectedDate, effectiveUserId);

  // Visto da própria pessoa: só depois que o mês fecha, e só a partir de
  // julho/2026 — antes disso é histórico, conferido fora da plataforma.
  const minhaConfirmacao = effectiveUserId ? confirmations[effectiveUserId] : undefined;
  const mesLegado = isLegacyCommissionMonth(selectedDate);
  const isCommissionMonthClosedNow = isCommissionMonthClosed(selectedDate);
  const podeConfirmar = canEmployeeConfirm(selectedDate);

  const {
    userCommissions,
    myCommission,
    isLoading,
    profiles,
    rules,
    exchangeRates,
    usedFallbackRates,
    clientNames,
    refetch,
  } = useCommissionData(selectedDate, effectiveUserId);

  // Ajuste manual do Financeiro: é o valor que vai ser pago, então é ele que
  // aparece aqui e é ele que a pessoa confirma.
  const { overrides } = useCommissionOverrides(selectedDate, effectiveUserId);
  const meuAjuste = effectiveUserId ? overrides[effectiveUserId] : undefined;
  const minhasParcelas = applyOverride(
    {
      leads: myCommission?.leads.value ?? 0,
      meetings: myCommission?.meetings.value ?? 0,
      deals: myCommission
        ? myCommission.deals.commission + myCommission.deals.revenueTotalBonus
        : 0,
    },
    meuAjuste,
  );
  const minhaComissaoTotal = minhasParcelas.total;

  // Users hidden from the team lists (Visão Geral / Equipe):
  //   - Inactive users (still receive commission for past activity, hidden from list)
  //   - Owner/Developer-only users (not part of the commission program)
  // In both cases they remain in totals and the breakdown popup so the math
  // stays internally consistent.
  const visibleUserCommissions = userCommissions.filter(uc => uc.isActive && uc.isCommissionableRole);

  const formatCurrency = (value: number, currency: string = 'BRL') => formatCurrencyLib(value, currency);

  // Sum of per-deal commissions grouped by original currency, aggregated across all users
  const getTotalCurrencyBreakdown = () => {
    const allDeals: UserCommissionSummary['details']['dealsList'] = [];
    userCommissions.forEach(uc => { allDeals.push(...uc.details.dealsList); });
    return breakdownByCurrency(allDeals);
  };

  const totalTeamRevenueTotalBonus = userCommissions.reduce((s, u) => s + u.deals.revenueTotalBonus, 0);

  // Rule management
  const [isRuleDialogOpen, setIsRuleDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<CommissionRule | null>(null);
  const EMPTY_RULE = {
    rule_type: 'activity',
    scope: 'global',
    activity_type: 'lead',
    fixed_amount: '',
    percentage: '',
    bonus_amount: '',
    bonus_threshold: '',
    target_user_ids: [] as string[],
    target_role: '',
    product_type: '',
    excluded_user_ids: [] as string[],
  };
  const [newRule, setNewRule] = useState(EMPTY_RULE);
  const [isSubmitting, setIsSubmitting] = useState(false);


  const handlePreviousMonth = () => setSelectedDate(subMonths(selectedDate, 1));
  const handleNextMonth = () => setSelectedDate(addMonths(selectedDate, 1));
  // Bloqueia avanço para meses futuros (sem dados ainda, evita confusão).
  const isAtCurrentMonth =
    selectedDate.getFullYear() === new Date().getFullYear() &&
    selectedDate.getMonth() === new Date().getMonth();



  const handleDeleteRule = async (ruleId: string) => {
    try {
      const { error } = await supabase
        .from('commission_rules')
        .update({ is_active: false })
        .eq('id', ruleId);

      if (error) throw error;

      toast({ title: 'Regra removida' });
      refetch();
    } catch (error: unknown) {
      toast({ title: 'Erro', description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  const handleEditRule = (rule: CommissionRule) => {
    const parseIds = (v: unknown): string[] => {
      if (Array.isArray(v)) return v.filter((id): id is string => typeof id === 'string');
      if (typeof v === 'string' && v.length > 0) {
        try {
          const parsed: unknown = JSON.parse(v);
          return Array.isArray(parsed)
            ? parsed.filter((id): id is string => typeof id === 'string')
            : [];
        } catch {
          return v.split(',').map((s) => s.trim()).filter(Boolean);
        }
      }
      return [];
    };
    const parsedTargets = parseIds(rule.target_user_ids);
    setEditingRule(rule);
    setNewRule({
      rule_type: rule.rule_type,
      scope: rule.scope || 'global',
      activity_type: rule.activity_type || 'lead',
      fixed_amount: rule.fixed_amount?.toString() || '',
      percentage: rule.percentage?.toString() || '',
      bonus_amount: rule.bonus_amount?.toString() || '',
      bonus_threshold: rule.bonus_threshold?.toString() || '',
      target_user_ids: parsedTargets.length > 0 ? parsedTargets : (rule.user_id ? [rule.user_id] : []),
      target_role: rule.target_role || '',
      product_type: rule.product_type || '',
      excluded_user_ids: parseIds(rule.excluded_user_ids),
    });
    setIsRuleDialogOpen(true);
  };

  const handleSaveRule = async () => {
    setIsSubmitting(true);
    try {
      const isActivityType = newRule.rule_type === 'activity';
      const isPercentageType = newRule.rule_type === 'percentage' || newRule.rule_type === 'percentage_revenue_total';
      const isBonusType = newRule.rule_type === 'bonus';

      // Per-deal percentage rules MUST be saved with activity_type='deal',
      // otherwise resolveRuleForUser('deal', ...) won't pick them up. See migration
      // 20260428120000 for the backfill of legacy rows that were saved with NULL.
      const resolvedActivityType =
        newRule.rule_type === 'activity' ? (newRule.activity_type || null)
        : newRule.rule_type === 'percentage' ? 'deal'
        : null; // percentage_revenue_total / bonus ignore activity_type

      const ruleData = {
        rule_type: newRule.rule_type,
        scope: newRule.scope,
        activity_type: resolvedActivityType,
        fixed_amount: isActivityType && newRule.fixed_amount ? newRule.fixed_amount : null,
        percentage: isPercentageType && newRule.percentage ? parseFloat(newRule.percentage) : null,
        bonus_amount: isBonusType && newRule.bonus_amount ? parseFloat(newRule.bonus_amount) : null,
        bonus_threshold: isBonusType && newRule.bonus_threshold ? parseFloat(newRule.bonus_threshold) : null,
        target_user_ids: newRule.scope === 'specific_user' && newRule.target_user_ids.length > 0
          ? JSON.stringify(newRule.target_user_ids)
          : null,
        user_id: null, // Deprecated, kept for backward compatibility
        target_role: newRule.scope === 'specific_role' && newRule.target_role ? newRule.target_role : null,
        product_type: newRule.product_type || null,
        excluded_user_ids: newRule.excluded_user_ids.length > 0 ? JSON.stringify(newRule.excluded_user_ids) : null,
        is_active: true,
      };

      if (editingRule) {
        // Update existing rule
        const { error } = await supabase
          .from('commission_rules')
          .update(ruleData)
          .eq('id', editingRule.id);

        if (error) throw error;
        toast({ title: 'Regra atualizada', description: 'Regra de comissão atualizada com sucesso.' });
      } else {
        // Create new rule
        const { error } = await supabase.from('commission_rules').insert(ruleData);
        if (error) throw error;
        toast({ title: 'Regra adicionada', description: 'Regra de comissão criada com sucesso.' });
      }

      setIsRuleDialogOpen(false);
      setEditingRule(null);
      setNewRule(EMPTY_RULE);
      refetch();
    } catch (error: unknown) {
      toast({ title: 'Erro', description: getErrorMessage(error), variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseRuleDialog = (open: boolean) => {
    if (!open) {
      setEditingRule(null);
      setNewRule(EMPTY_RULE);
    }
    setIsRuleDialogOpen(open);
  };

  const getRuleDescription = (rule: CommissionRule) => {
    if (rule.rule_type === 'activity') {
      const activityNames: Record<string, string> = {
        lead: 'Lead',
        meeting: 'Reunião',
        deal: 'Venda',
      };
      return `${formatCurrency(rule.fixed_amount || 0)} por ${activityNames[rule.activity_type || ''] || rule.activity_type}`;
    }
    if (rule.rule_type === 'percentage') {
      return `${rule.percentage}% por venda${rule.product_type ? ` (${rule.product_type})` : ''}`;
    }
    if (rule.rule_type === 'percentage_revenue_total') {
      return `${rule.percentage}% do revenue total (por pessoa)${rule.product_type ? ` (${rule.product_type})` : ''}`;
    }
    if (rule.rule_type === 'bonus') {
      return `${formatCurrency(rule.bonus_amount || 0)} bônus quando receita ≥ ${formatCurrency(rule.bonus_threshold || 0)}`;
    }
    return rule.rule_type;
  };

  const getRuleScopeLabel = (rule: CommissionRule) => {
    let label = '';
    if (rule.scope === 'global') {
      label = 'Geral';
    } else if (rule.scope === 'specific_role') {
      const roleLabels: Record<string, string> = {
        manager: 'Managers',
        sales_rep: 'Sales Reps',
        owner: 'Owners',
        developer: 'Developers',
      };
      label = roleLabels[rule.target_role || ''] || rule.target_role || 'Role';
    } else {
      // Support both new target_user_ids and legacy user_id
      const targetIds = rule.target_user_ids || (rule.user_id ? [rule.user_id] : []);
      if (targetIds.length === 1) {
        const targetUser = profiles.find(p => p.id === targetIds[0]);
        label = targetUser?.full_name || targetUser?.email || 'Específico';
      } else if (targetIds.length > 1) {
        label = `${targetIds.length} pessoas`;
      } else {
        label = 'Específico';
      }
    }
    
    // Add exceptions count if present
    if (rule.excluded_user_ids && rule.excluded_user_ids.length > 0) {
      label += ` (${rule.excluded_user_ids.length} exceção${rule.excluded_user_ids.length > 1 ? 'ões' : ''})`;
    }
    
    return label;
  };

  /**
   * Parcelas de cada pessoa já com o ajuste manual do Financeiro aplicado.
   *
   * A aba de Pagamentos é onde o ajuste é feito, mas o valor que vale é este —
   * então é ele que aparece aqui também, com o sinal de "ajustado" ao lado. Sem
   * isso, as duas telas mostrariam números diferentes para o mesmo pagamento.
   */
  const parcelasDe = (uc: UserCommissionSummary) =>
    applyOverride(
      {
        leads: uc.leads.value,
        meetings: uc.meetings.value,
        deals: uc.deals.commission + uc.deals.revenueTotalBonus,
      },
      overrides[uc.userId],
    );

  // Totals for team view
  const somaAjustada = (pegar: (p: ReturnType<typeof parcelasDe>) => number) =>
    userCommissions.reduce((sum, u) => sum + pegar(parcelasDe(u)), 0);

  const totalTeamLeads = somaAjustada((p) => p.leads);
  const totalTeamMeetings = somaAjustada((p) => p.meetings);
  // "Vendas" includes per-deal commissions PLUS the revenueTotalBonus pool
  const totalTeamDeals = somaAjustada((p) => p.deals);
  const totalTeamCommission = somaAjustada((p) => p.total);

  return (
    <AppLayout>
      <div className="space-y-6 animate-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Comissões</h1>
            <p className="text-muted-foreground mt-1">
              Acompanhe seus ganhos de comissão
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            {/* Month Selector */}
            <div className="flex items-center gap-2 bg-muted/50 rounded-lg p-1">
              <Button variant="ghost" size="icon" onClick={handlePreviousMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[140px] text-center font-medium capitalize text-foreground">
                {format(selectedDate, 'MMMM yyyy', { locale: ptBR })}
              </span>
              <Button variant="ghost" size="icon" onClick={handleNextMonth} disabled={isAtCurrentMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {/* Exchange rates — visible on every tab so users always know how foreign deals were converted */}
            <div className="flex flex-col items-end gap-1">
              <div className="flex gap-2">
                <Badge variant="outline" className="flex items-center gap-1 text-xs">
                  <Globe className="h-3 w-3" />
                  EUR: R$ {(exchangeRates.EUR ?? 0).toFixed(2).replace('.', ',')}
                </Badge>
                <Badge variant="outline" className="flex items-center gap-1 text-xs">
                  <Globe className="h-3 w-3" />
                  USD: R$ {(exchangeRates.USD ?? 0).toFixed(2).replace('.', ',')}
                </Badge>
              </div>
              {usedFallbackRates && (
                <span className="text-[10px] text-warning italic">
                  Taxas padrão (API indisponível) — valores em EUR/USD podem estar desatualizados
                </span>
              )}
            </div>
          </div>
        </div>

        <Tabs defaultValue="my-commissions" className="space-y-6">
          <TabsList>
            <TabsTrigger value="my-commissions">Minhas Comissões</TabsTrigger>
            {canViewAllCommissions && (
              <TabsTrigger value="overview">Visão Geral</TabsTrigger>
            )}
            {canViewAllCommissions && (
              <TabsTrigger value="team">Equipe</TabsTrigger>
            )}
            <TabsTrigger value="rules">Regras</TabsTrigger>
          </TabsList>

          {/* My Commissions Tab */}
          <TabsContent value="my-commissions" className="space-y-6">
            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-32" />)}
              </div>
            ) : (
              <>
                {/* Summary Cards */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                  <StatsCard
                    title="Comissão Total"
                    value={formatCurrency(minhaComissaoTotal)}
                    subtitle={
                      minhasParcelas.ajustado
                        ? `Ajustado pelo Financeiro${meuAjuste?.motivo ? ` — ${meuAjuste.motivo}` : ''}`
                        : 'Leads + Reuniões + Vendas'
                    }
                    icon={<DollarSign className="h-5 w-5 text-success" />}
                    variant="success"
                    onClick={() => setBreakdown({ kind: 'total', scope: 'personal' })}
                    clickHint="Ver detalhamento do total"
                  />
                  <StatsCard
                    title="Leads"
                    value={formatCurrency(minhasParcelas.leads)}
                    subtitle={`${myCommission?.leads.count || 0} prospecções`}
                    icon={<UserPlus className="h-5 w-5 text-primary" />}
                    variant="primary"
                    onClick={() => setBreakdown({ kind: 'leads', scope: 'personal' })}
                    clickHint="Ver leads que compõem o valor"
                  />
                  <StatsCard
                    title="Reuniões"
                    value={formatCurrency(minhasParcelas.meetings)}
                    subtitle={`${myCommission?.meetings.count || 0} reuniões marcadas`}
                    icon={<Calendar className="h-5 w-5 text-accent" />}
                    variant="accent"
                    onClick={() => setBreakdown({ kind: 'meetings', scope: 'personal' })}
                    clickHint="Ver reuniões que compõem o valor"
                  />
                  {(() => {
                    const dealsCommissionTotal = minhasParcelas.deals;
                    const bonus = myCommission?.deals.revenueTotalBonus || 0;
                    const dealsCount = myCommission?.deals.count || 0;
                    const revenue = myCommission?.deals.revenue || 0;
                    const subtitle = bonus > 0
                      ? `${dealsCount} deals (${formatCurrency(revenue)}) · inclui bônus ${formatCurrency(bonus)}`
                      : `${dealsCount} deals (${formatCurrency(revenue)})`;
                    return (
                      <StatsCard
                        title="Vendas"
                        value={formatCurrency(dealsCommissionTotal)}
                        subtitle={subtitle}
                        icon={<TrendingUp className="h-5 w-5 text-warning" />}
                        variant="warning"
                        onClick={() => setBreakdown({ kind: 'deals', scope: 'personal' })}
                        clickHint="Ver deals que compõem o valor"
                      />
                    );
                  })()}
                </div>

                {/* Visto da própria pessoa. É o MESMO registro que o modal
                    pós-check-out grava e que o Financeiro lê em Pagamentos:
                    confirmar aqui acende o visto lá e o modal não aparece. */}
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div>
                      <p className="font-medium">Conferência da comissão</p>
                      <p className="text-sm text-muted-foreground">
                        {mesLegado
                          ? 'Competência anterior ao início da conferência pela plataforma.'
                          : !isCommissionMonthClosedNow
                            ? 'A conferência abre quando o mês fechar — até lá os valores ainda mudam.'
                            : minhaConfirmacao?.employee_status === 'contestado'
                              ? 'Você marcou esta comissão como incorreta. O gestor foi avisado.'
                              : 'Confirme que os valores acima estão corretos.'}
                      </p>
                    </div>
                    {mesLegado ? (
                      <Badge variant="outline" className="text-muted-foreground">
                        <Check className="mr-1 h-3.5 w-3.5" />
                        Histórico
                      </Badge>
                    ) : minhaConfirmacao?.employee_status === 'contestado' ? (
                      <Badge variant="outline" className="border-destructive/50 text-destructive">
                        <UserX className="mr-1 h-3.5 w-3.5" />
                        Contestada
                      </Badge>
                    ) : (
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={minhaConfirmacao?.employee_status === 'correto'}
                          disabled={!podeConfirmar || setEmployeeConfirmation.isPending}
                          onCheckedChange={(checked) =>
                            effectiveUserId &&
                            setEmployeeConfirmation.mutate(
                              { profileId: effectiveUserId, confirmed: checked === true },
                              {
                                onError: () =>
                                  toast({
                                    title: 'Não foi possível salvar a confirmação',
                                    variant: 'destructive',
                                  }),
                              },
                            )
                          }
                          aria-label="Confirmo que minha comissão está correta"
                        />
                        Está correta
                      </label>
                    )}
                  </CardContent>
                </Card>

                {/* Details */}
                {myCommission && myCommission.total > 0 ? (
                  <Accordion type="multiple" className="space-y-4">
                    {myCommission.details.leadsList.length > 0 && (
                      <AccordionItem value="leads" className="border rounded-lg px-4">
                        <AccordionTrigger className="hover:no-underline">
                          <div className="flex items-center gap-3">
                            <UserPlus className="h-5 w-5 text-primary" />
                            <span>Leads ({myCommission.leads.count})</span>
                            <Badge variant="secondary">{formatCurrency(myCommission.leads.value)}</Badge>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent>
                          <LeadsDetailTable leads={myCommission.details.leadsList} />
                        </AccordionContent>
                      </AccordionItem>
                    )}

                    {myCommission.details.meetingsList.length > 0 && (
                      <AccordionItem value="meetings" className="border rounded-lg px-4">
                        <AccordionTrigger className="hover:no-underline">
                          <div className="flex items-center gap-3">
                            <Calendar className="h-5 w-5 text-accent" />
                            <span>Reuniões ({myCommission.meetings.count})</span>
                            <Badge variant="secondary">{formatCurrency(myCommission.meetings.value)}</Badge>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent>
                          <MeetingsDetailTable meetings={myCommission.details.meetingsList} />
                        </AccordionContent>
                      </AccordionItem>
                    )}

                    {myCommission.details.dealsList.length > 0 && (
                      <AccordionItem value="deals" className="border rounded-lg px-4">
                        <AccordionTrigger className="hover:no-underline">
                          <div className="flex items-center gap-3">
                            <TrendingUp className="h-5 w-5 text-warning" />
                            <span>Vendas ({myCommission.deals.count})</span>
                            <Badge variant="secondary">
                              {formatCurrency(myCommission.deals.commission + myCommission.deals.revenueTotalBonus)}
                            </Badge>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent>
                          <DealsDetailTable
                            deals={myCommission.details.dealsList}
                            revenueTotalBonus={myCommission.deals.revenueTotalBonus}
                          />
                        </AccordionContent>
                      </AccordionItem>
                    )}
                  </Accordion>
                ) : (
                  <Card>
                    <CardContent className="text-center py-12">
                      <DollarSign className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                      <h3 className="text-lg font-semibold mb-2">Nenhuma comissão este mês</h3>
                      <p className="text-muted-foreground">
                        Prospecte leads, marque reuniões e feche deals para ganhar comissões
                      </p>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </TabsContent>

          {/* Overview Tab - For Owner, Manager, Developer */}
          {canViewAllCommissions && (
            <TabsContent value="overview" className="space-y-6">
              {isLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                  {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-32" />)}
                </div>
              ) : (
                <Tabs defaultValue="simplified" className="space-y-6">
                  <TabsList>
                    <TabsTrigger value="simplified">Simplificada</TabsTrigger>
                    <TabsTrigger value="detailed">Detalhada</TabsTrigger>
                  </TabsList>

                  {/* Simplified View - Summary Table */}
                  <TabsContent value="simplified" className="space-y-6">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                      <StatsCard
                        title="Total Geral"
                        value={formatCurrency(totalTeamCommission)}
                        subtitle={`${visibleUserCommissions.length} colaboradores`}
                        icon={<DollarSign className="h-5 w-5 text-success" />}
                        variant="success"
                        onClick={() => setBreakdown({ kind: 'total', scope: 'team' })}
                        clickHint="Ver detalhamento do total"
                      />
                      <StatsCard
                        title="Leads"
                        value={formatCurrency(totalTeamLeads)}
                        subtitle={`${userCommissions.reduce((sum, u) => sum + u.leads.count, 0)} prospecções`}
                        icon={<UserPlus className="h-5 w-5 text-primary" />}
                        variant="primary"
                        onClick={() => setBreakdown({ kind: 'leads', scope: 'team' })}
                        clickHint="Ver leads da equipe"
                      />
                      <StatsCard
                        title="Reuniões"
                        value={formatCurrency(totalTeamMeetings)}
                        subtitle={`${userCommissions.reduce((sum, u) => sum + u.meetings.count, 0)} reuniões`}
                        icon={<Calendar className="h-5 w-5 text-accent" />}
                        variant="accent"
                        onClick={() => setBreakdown({ kind: 'meetings', scope: 'team' })}
                        clickHint="Ver reuniões da equipe"
                      />
                      <StatsCard
                        title="Vendas"
                        value={formatCurrency(totalTeamDeals)}
                        subtitle={`${userCommissions.reduce((sum, u) => sum + u.deals.count, 0)} deals`}
                        icon={<TrendingUp className="h-5 w-5 text-warning" />}
                        variant="warning"
                        onClick={() => setBreakdown({ kind: 'deals', scope: 'team' })}
                        clickHint="Ver deals da equipe"
                      />
                    </div>

                    {/* Summary Table */}
                    <Card>
                      <CardHeader>
                        <CardTitle>Resumo de Comissões</CardTitle>
                        <CardDescription>
                          Visão consolidada de {format(selectedDate, 'MMMM yyyy', { locale: ptBR })}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        {visibleUserCommissions.length === 0 ? (
                          <div className="text-center py-8 text-muted-foreground">
                            <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
                            <p>Nenhuma comissão encontrada neste período</p>
                          </div>
                        ) : (
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Colaborador</TableHead>
                                <TableHead className="text-right">Leads</TableHead>
                                <TableHead className="text-right">Reuniões</TableHead>
                                <TableHead className="text-right">Vendas</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                                <TableHead className="text-center">Confirmação</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {visibleUserCommissions
                                .map(uc => ({ uc, partes: parcelasDe(uc) }))
                                .sort((a, b) => b.partes.total - a.partes.total)
                                .map(({ uc, partes }) => {
                                const dealsTotal = partes.deals;
                                const perCurrency = breakdownByCurrency(uc.details.dealsList);
                                return (
                                  <TableRow key={uc.userId}>
                                    <TableCell>
                                      <div className="flex items-center gap-3">
                                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                                          <span className="text-xs font-medium text-primary">
                                            {uc.userName.substring(0, 2).toUpperCase()}
                                          </span>
                                        </div>
                                        <div>
                                          <p className="font-medium">{uc.userName}</p>
                                          <p className="text-xs text-muted-foreground">{uc.userEmail}</p>
                                        </div>
                                      </div>
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <div>
                                        <ValorAjustavel
                                          valor={partes.leads}
                                          calculado={uc.leads.value}
                                          format={formatCurrency}
                                        />
                                        <p className="text-xs text-muted-foreground">{uc.leads.count} leads</p>
                                      </div>
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <div>
                                        <ValorAjustavel
                                          valor={partes.meetings}
                                          calculado={uc.meetings.value}
                                          format={formatCurrency}
                                        />
                                        <p className="text-xs text-muted-foreground">{uc.meetings.count} reuniões</p>
                                      </div>
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <TooltipProvider>
                                        <Tooltip>
                                          <TooltipTrigger asChild>
                                            <div className="cursor-help">
                                              <ValorAjustavel
                                                valor={partes.deals}
                                                calculado={uc.deals.commission + uc.deals.revenueTotalBonus}
                                                format={formatCurrency}
                                              />
                                              <p className="text-xs text-muted-foreground">{uc.deals.count} deals</p>
                                            </div>
                                          </TooltipTrigger>
                                          <TooltipContent side="top" className="max-w-xs">
                                            <p className="font-semibold mb-1">Composição das comissões:</p>
                                            {Object.entries(perCurrency).map(([currency, data]) => (
                                              <p key={currency} className="text-xs">
                                                {data.count} deal(s) em {currency} (orig. {formatOriginalCurrency(data.totalOriginal, currency)}): {formatCurrency(data.commission)}
                                              </p>
                                            ))}
                                            {uc.deals.revenueTotalBonus > 0 && (
                                              <p className="text-xs">
                                                Bônus (% receita total): {formatCurrency(uc.deals.revenueTotalBonus)}
                                              </p>
                                            )}
                                            <Separator className="my-1" />
                                            <p className="text-xs font-medium">Comissão total em BRL: {formatCurrency(dealsTotal)}</p>
                                          </TooltipContent>
                                        </Tooltip>
                                      </TooltipProvider>
                                    </TableCell>
                                    <TableCell className="text-right">
                                      {partes.total > 0 ? (
                                        <Badge className="bg-success/10 text-success border-success/20 font-semibold">
                                          {formatCurrency(partes.total)}
                                        </Badge>
                                      ) : (
                                        <Badge variant="outline" className="text-muted-foreground" title="Atividades registradas mas sem regra de comissão aplicável">
                                          Sem regra
                                        </Badge>
                                      )}
                                    </TableCell>
                                    <TableCell className="text-center">
                                      <div className="flex items-center justify-center gap-3">
                                        {/* Visto do colaborador: só leitura aqui,
                                            quem responde é a própria pessoa no
                                            modal pós-check-out. */}
                                        <TooltipProvider>
                                          <Tooltip>
                                            <TooltipTrigger asChild>
                                              <span className="flex items-center">
                                                {confirmations[uc.userId]?.employee_status === 'correto' ? (
                                                  <UserCheck className="h-4 w-4 text-success" />
                                                ) : confirmations[uc.userId]?.employee_status === 'contestado' ? (
                                                  <UserX className="h-4 w-4 text-destructive" />
                                                ) : (
                                                  <UserCheck className="h-4 w-4 text-muted-foreground/40" />
                                                )}
                                              </span>
                                            </TooltipTrigger>
                                            <TooltipContent>
                                              {confirmations[uc.userId]?.employee_status === 'correto'
                                                ? 'Colaborador confirmou'
                                                : confirmations[uc.userId]?.employee_status === 'contestado'
                                                  ? `Colaborador contestou${confirmations[uc.userId]?.employee_note ? ` — ${confirmations[uc.userId]?.employee_note}` : ''}`
                                                  : 'Colaborador ainda não confirmou'}
                                            </TooltipContent>
                                          </Tooltip>
                                        </TooltipProvider>

                                        <Checkbox
                                          checked={!!confirmations[uc.userId]?.manager_confirmed_at}
                                          onCheckedChange={(checked) =>
                                            setManagerConfirmation.mutate(
                                              { profileId: uc.userId, confirmed: checked === true },
                                              {
                                                onError: () =>
                                                  toast({
                                                    title: 'Não foi possível salvar a confirmação',
                                                    variant: 'destructive',
                                                  }),
                                              },
                                            )
                                          }
                                          aria-label="Confirmação do gestor"
                                        />
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                            <TableFooter>
                              <TableRow>
                                <TableCell className="font-bold">TOTAL</TableCell>
                                <TableCell className="text-right font-bold">{formatCurrency(totalTeamLeads)}</TableCell>
                                <TableCell className="text-right font-bold">{formatCurrency(totalTeamMeetings)}</TableCell>
                                <TableCell className="text-right font-bold">
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="cursor-help">{formatCurrency(totalTeamDeals)}</span>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" className="max-w-xs">
                                        <p className="font-semibold mb-1">Composição total das comissões:</p>
                                        {Object.entries(getTotalCurrencyBreakdown()).map(
                                          ([currency, data]) => (
                                            <p key={currency} className="text-xs">
                                              {data.count} deal(s) em {currency} (orig. {formatOriginalCurrency(data.totalOriginal, currency)}): {formatCurrency(data.commission)}
                                            </p>
                                          )
                                        )}
                                        {totalTeamRevenueTotalBonus > 0 && (
                                          <p className="text-xs">Bônus (% receita total): {formatCurrency(totalTeamRevenueTotalBonus)}</p>
                                        )}
                                        <Separator className="my-1" />
                                        <p className="text-xs font-medium">Comissão total em BRL: {formatCurrency(totalTeamDeals)}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                </TableCell>
                                <TableCell className="text-right">
                                  <Badge className="bg-success text-success-foreground font-bold">
                                    {formatCurrency(totalTeamCommission)}
                                  </Badge>
                                </TableCell>
                                <TableCell />
                              </TableRow>
                            </TableFooter>
                          </Table>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  {/* Detailed View - Accordion */}
                  <TabsContent value="detailed" className="space-y-6">
                    {visibleUserCommissions.length === 0 ? (
                      <Card>
                        <CardContent className="text-center py-12">
                          <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                          <h3 className="text-lg font-semibold mb-2">Nenhuma comissão este mês</h3>
                          <p className="text-muted-foreground">
                            Nenhum colaborador possui comissões neste período
                          </p>
                        </CardContent>
                      </Card>
                    ) : (
                      <Accordion type="multiple" className="space-y-4">
                        {visibleUserCommissions.sort((a, b) => b.total - a.total).map(uc => (
                          <AccordionItem key={uc.userId} value={uc.userId} className="border rounded-lg px-4">
                            <AccordionTrigger className="hover:no-underline">
                              <div className="flex items-center justify-between w-full pr-4">
                                <div className="flex items-center gap-3">
                                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                                    <span className="text-sm font-medium text-primary">
                                      {uc.userName.substring(0, 2).toUpperCase()}
                                    </span>
                                  </div>
                                  <div className="text-left">
                                    <p className="font-medium">{uc.userName}</p>
                                    <p className="text-xs text-muted-foreground">{uc.userEmail}</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-4 text-sm">
                                  <span className="text-muted-foreground">{uc.leads.count} leads</span>
                                  <span className="text-muted-foreground">{uc.meetings.count} reuniões</span>
                                  <span className="text-muted-foreground">{uc.deals.count} deals</span>
                                  {parcelasDe(uc).total > 0 ? (
                                    <Badge className="bg-success/10 text-success border-success/20 gap-1">
                                      {parcelasDe(uc).ajustado && <PencilLine className="h-3 w-3" />}
                                      {formatCurrency(parcelasDe(uc).total)}
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-muted-foreground" title="Atividades registradas mas sem regra de comissão aplicável">
                                      Sem regra
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent>
                              <div className="py-4 space-y-3">
                                {uc.deals.revenueTotalBonus > 0 && (
                                  <div className="flex items-center justify-between border rounded-lg p-3 bg-muted/30">
                                    <div className="flex items-center gap-2 text-sm">
                                      <Award className="h-4 w-4 text-success" />
                                      <span className="font-medium">Bônus sobre receita total</span>
                                    </div>
                                    <span className="text-success font-medium">{formatCurrency(uc.deals.revenueTotalBonus)}</span>
                                  </div>
                                )}
                                {(() => {
                                  const clientIdSet = new Set<string>();
                                  uc.details.leadsList.forEach(l => clientIdSet.add(l.client_id));
                                  uc.details.meetingsList.forEach(m => clientIdSet.add(m.client_id));
                                  uc.details.dealsList.forEach(d => clientIdSet.add(d.client_id));

                                  const clientGroups = Array.from(clientIdSet).map(cid => ({
                                    clientId: cid,
                                    clientName: clientNames[cid] || 'Sem cliente',
                                    leads: uc.details.leadsList.filter(l => l.client_id === cid),
                                    meetings: uc.details.meetingsList.filter(m => m.client_id === cid),
                                    deals: uc.details.dealsList.filter(d => d.client_id === cid),
                                  })).sort((a, b) => a.clientName.localeCompare(b.clientName));

                                  return (
                                    <Accordion type="multiple" className="space-y-2">
                                      {clientGroups.map(group => (
                                        <AccordionItem key={group.clientId} value={group.clientId} className="border rounded-lg px-3">
                                          <AccordionTrigger className="hover:no-underline py-3">
                                            <div className="flex items-center justify-between w-full pr-4">
                                              <div className="flex items-center gap-2">
                                                <Building2 className="h-4 w-4 text-muted-foreground" />
                                                <span className="font-medium text-sm">{group.clientName}</span>
                                              </div>
                                              <div className="flex items-center gap-2">
                                                {group.leads.length > 0 && (
                                                  <Badge variant="outline" className="text-xs">{group.leads.reduce((s, l) => s + l.count, 0)} leads</Badge>
                                                )}
                                                {group.meetings.length > 0 && (
                                                  <Badge variant="outline" className="text-xs">{group.meetings.length} reuniões</Badge>
                                                )}
                                                {group.deals.length > 0 && (
                                                  <Badge variant="outline" className="text-xs">{group.deals.length} deals</Badge>
                                                )}
                                              </div>
                                            </div>
                                          </AccordionTrigger>
                                          <AccordionContent>
                                            <div className="space-y-4 py-2">
                                              {group.leads.length > 0 && (
                                                <div className="border rounded-lg p-4">
                                                  <div className="flex items-center gap-2 mb-3">
                                                    <UserPlus className="h-4 w-4 text-primary" />
                                                    <span className="font-medium">Leads</span>
                                                  </div>
                                                  <LeadsDetailTable leads={group.leads} />
                                                </div>
                                              )}
                                              {group.meetings.length > 0 && (
                                                <div className="border rounded-lg p-4">
                                                  <div className="flex items-center gap-2 mb-3">
                                                    <Calendar className="h-4 w-4 text-accent" />
                                                    <span className="font-medium text-foreground">Reuniões</span>
                                                  </div>
                                                  <MeetingsDetailTable meetings={group.meetings} />
                                                </div>
                                              )}
                                              {group.deals.length > 0 && (
                                                <div className="border rounded-lg p-4">
                                                  <div className="flex items-center gap-2 mb-3">
                                                    <TrendingUp className="h-4 w-4 text-warning" />
                                                    <span className="font-medium text-foreground">Vendas</span>
                                                  </div>
                                                  <DealsDetailTable deals={group.deals} />
                                                </div>
                                              )}
                                            </div>
                                          </AccordionContent>
                                        </AccordionItem>
                                      ))}
                                    </Accordion>
                                  );
                                })()}
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        ))}
                      </Accordion>
                    )}
                  </TabsContent>
                </Tabs>
              )}
            </TabsContent>
          )}

          {/* Team Tab */}
          {canViewAllCommissions && (
            <TabsContent value="team" className="space-y-6">
              {isLoading ? (
                <Skeleton className="h-64" />
              ) : (
                <>
                  {/* Team Summary Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                    <StatsCard
                      title="Total Equipe"
                      value={formatCurrency(totalTeamCommission)}
                      subtitle={`${visibleUserCommissions.length} pessoas`}
                      icon={<Users className="h-5 w-5 text-success" />}
                      variant="success"
                      onClick={() => setBreakdown({ kind: 'total', scope: 'team' })}
                      clickHint="Ver detalhamento do total"
                    />
                    <StatsCard
                      title="Leads"
                      value={formatCurrency(totalTeamLeads)}
                      icon={<UserPlus className="h-5 w-5 text-primary" />}
                      variant="primary"
                      onClick={() => setBreakdown({ kind: 'leads', scope: 'team' })}
                      clickHint="Ver leads da equipe"
                    />
                    <StatsCard
                      title="Reuniões"
                      value={formatCurrency(totalTeamMeetings)}
                      icon={<Calendar className="h-5 w-5 text-accent" />}
                      variant="accent"
                      onClick={() => setBreakdown({ kind: 'meetings', scope: 'team' })}
                      clickHint="Ver reuniões da equipe"
                    />
                    <StatsCard
                      title="Vendas"
                      value={formatCurrency(totalTeamDeals)}
                      icon={<TrendingUp className="h-5 w-5 text-warning" />}
                      variant="warning"
                      onClick={() => setBreakdown({ kind: 'deals', scope: 'team' })}
                      clickHint="Ver deals da equipe"
                    />
                  </div>

                  {/* Team Breakdown */}
                  {visibleUserCommissions.length === 0 ? (
                    <Card>
                      <CardContent className="text-center py-12">
                        <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                        <h3 className="text-lg font-semibold mb-2">Nenhuma comissão este mês</h3>
                        <p className="text-muted-foreground">
                          Nenhum membro da equipe possui comissões neste período
                        </p>
                      </CardContent>
                    </Card>
                  ) : (
                    <Accordion type="multiple" className="space-y-4">
                      {visibleUserCommissions.sort((a, b) => b.total - a.total).map(uc => (
                        <AccordionItem key={uc.userId} value={uc.userId} className="border rounded-lg px-4">
                          <AccordionTrigger className="hover:no-underline">
                            <div className="flex items-center justify-between w-full pr-4">
                              <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                                  <span className="text-sm font-medium text-primary">
                                    {uc.userName.substring(0, 2).toUpperCase()}
                                  </span>
                                </div>
                                <div className="text-left">
                                  <p className="font-medium">{uc.userName}</p>
                                  <p className="text-xs text-muted-foreground">{uc.userEmail}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-4 text-sm">
                                <span className="text-muted-foreground">{uc.leads.count} leads</span>
                                <span className="text-muted-foreground">{uc.meetings.count} reuniões</span>
                                <span className="text-muted-foreground">{uc.deals.count} deals</span>
                                <Badge className="bg-success/10 text-success border-success/20 gap-1">
                                  {parcelasDe(uc).ajustado && <PencilLine className="h-3 w-3" />}
                                  {formatCurrency(parcelasDe(uc).total)}
                                </Badge>
                              </div>
                            </div>
                          </AccordionTrigger>
                          <AccordionContent>
                            <div className="grid grid-cols-3 gap-4 py-4">
                              <Card>
                                <CardContent className="pt-4">
                                  <div className="flex items-center gap-2 text-muted-foreground mb-1">
                                    <UserPlus className="h-4 w-4" />
                                    <span className="text-sm">Leads</span>
                                  </div>
                                  <p className="text-xl font-bold"><ValorAjustavel valor={parcelasDe(uc).leads} calculado={uc.leads.value} format={formatCurrency} /></p>
                                  <p className="text-xs text-muted-foreground">{uc.leads.count} prospecções</p>
                                </CardContent>
                              </Card>
                              <Card>
                                <CardContent className="pt-4">
                                  <div className="flex items-center gap-2 text-muted-foreground mb-1">
                                    <Calendar className="h-4 w-4" />
                                    <span className="text-sm">Reuniões</span>
                                  </div>
                                  <p className="text-xl font-bold"><ValorAjustavel valor={parcelasDe(uc).meetings} calculado={uc.meetings.value} format={formatCurrency} /></p>
                                  <p className="text-xs text-muted-foreground">{uc.meetings.count} reuniões</p>
                                </CardContent>
                              </Card>
                              <Card>
                                <CardContent className="pt-4">
                                  <div className="flex items-center gap-2 text-muted-foreground mb-1">
                                    <TrendingUp className="h-4 w-4" />
                                    <span className="text-sm">Vendas</span>
                                  </div>
                                  <p className="text-xl font-bold"><ValorAjustavel valor={parcelasDe(uc).deals} calculado={uc.deals.commission + uc.deals.revenueTotalBonus} format={formatCurrency} /></p>
                                  <p className="text-xs text-muted-foreground">
                                    {uc.deals.count} deals ({formatCurrency(uc.deals.revenue)})
                                    {uc.deals.revenueTotalBonus > 0 && ` · bônus ${formatCurrency(uc.deals.revenueTotalBonus)}`}
                                  </p>
                                </CardContent>
                              </Card>
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      ))}
                    </Accordion>
                  )}
                </>
              )}
            </TabsContent>
          )}

          {/* Rules Tab */}
          <TabsContent value="rules" className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Settings className="h-5 w-5" />
                      Regras de Comissão
                    </CardTitle>
                    <CardDescription>
                      {effectiveCanManageCommissions 
                        ? 'Gerencie as regras de comissão ativas' 
                        : 'Visualize as regras de comissão aplicáveis'}
                    </CardDescription>
                  </div>
                  {effectiveCanManageCommissions && (
                    <Dialog open={isRuleDialogOpen} onOpenChange={handleCloseRuleDialog}>
                      <DialogTrigger asChild>
                        <Button>
                          <Plus className="mr-2 h-4 w-4" />
                          Nova Regra
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-h-[85vh] flex flex-col">
                        <DialogHeader>
                          <DialogTitle>{editingRule ? 'Editar Regra de Comissão' : 'Adicionar Regra de Comissão'}</DialogTitle>
                          <DialogDescription>
                            {editingRule ? 'Modifique os valores da regra' : 'Crie uma nova regra de comissão'}
                          </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 mt-4 flex-1 min-h-0 overflow-y-auto -mx-6 px-6">
                          <div>
                            <Label>Tipo</Label>
                            <Select
                              value={newRule.rule_type}
                              onValueChange={(v) => setNewRule(prev => ({ ...prev, rule_type: v }))}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="activity">Valor Fixo por Atividade</SelectItem>
                                <SelectItem value="percentage">Percentual de Venda</SelectItem>
                                <SelectItem value="percentage_revenue_total">Percentual do Revenue Total</SelectItem>
                                <SelectItem value="bonus">Bônus por meta de receita</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div>
                            <Label>Escopo</Label>
                            <Select
                              value={newRule.scope}
                              onValueChange={(v) => setNewRule(prev => ({ ...prev, scope: v }))}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="global">
                                  <div className="flex items-center gap-2">
                                    <Globe className="h-4 w-4" />
                                    Geral (todos)
                                  </div>
                                </SelectItem>
                                <SelectItem value="specific_user">
                                  <div className="flex items-center gap-2">
                                    <User className="h-4 w-4" />
                                    Pessoa específica
                                  </div>
                                </SelectItem>
                                <SelectItem value="specific_role">
                                  <div className="flex items-center gap-2">
                                    <Users className="h-4 w-4" />
                                    Por Role
                                  </div>
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          {newRule.scope === 'specific_user' && (
                            <div>
                              <Label>Pessoas</Label>
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button variant="outline" className="w-full justify-between">
                                    {newRule.target_user_ids.length === 0 
                                      ? 'Selecione as pessoas' 
                                      : `${newRule.target_user_ids.length} pessoa(s) selecionada(s)`}
                                    <ChevronDown className="h-4 w-4 opacity-50" />
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-full p-2 bg-popover" align="start">
                                  <div className="space-y-2 max-h-60 overflow-y-auto">
                                    {[...profiles].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map(p => (
                                      <div key={p.id} className="flex items-center space-x-2">
                                        <Checkbox
                                          id={`target-user-${p.id}`}
                                          checked={newRule.target_user_ids.includes(p.id)}
                                          onCheckedChange={(checked) => {
                                            if (checked) {
                                              setNewRule(prev => ({
                                                ...prev,
                                                target_user_ids: [...prev.target_user_ids, p.id]
                                              }));
                                            } else {
                                              setNewRule(prev => ({
                                                ...prev,
                                                target_user_ids: prev.target_user_ids.filter(id => id !== p.id)
                                              }));
                                            }
                                          }}
                                        />
                                        <label htmlFor={`target-user-${p.id}`} className="text-sm cursor-pointer">
                                          {p.full_name || p.email}
                                        </label>
                                      </div>
                                    ))}
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </div>
                          )}

                          {newRule.scope === 'specific_role' && (
                            <div>
                              <Label>Role</Label>
                              <Select
                                value={newRule.target_role}
                                onValueChange={(v) => setNewRule(prev => ({ ...prev, target_role: v }))}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Selecione um role" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="manager">Manager</SelectItem>
                                  <SelectItem value="sales_rep">Sales Rep</SelectItem>
                                  <SelectItem value="owner">Owner</SelectItem>
                                  <SelectItem value="developer">Developer</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          )}

                          {newRule.rule_type === 'activity' && (
                            <>
                              <div>
                                <Label>Tipo de Atividade</Label>
                                <Select
                                  value={newRule.activity_type}
                                  onValueChange={(v) => setNewRule(prev => ({ ...prev, activity_type: v }))}
                                >
                                  <SelectTrigger>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="lead">Lead (prospecção)</SelectItem>
                                    <SelectItem value="meeting">Reunião</SelectItem>
                                    <SelectItem value="deal">Venda (valor fixo por deal fechado)</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div>
                                <Label>Valor (R$)</Label>
                                <Input
                                  type="number"
                                  value={newRule.fixed_amount}
                                  onChange={(e) => setNewRule(prev => ({ ...prev, fixed_amount: e.target.value }))}
                                  placeholder="Ex: 5"
                                />
                              </div>
                            </>
                          )}

                          {(newRule.rule_type === 'percentage' || newRule.rule_type === 'percentage_revenue_total') && (
                            <>
                              <div>
                                <Label>Percentual (%)</Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={newRule.percentage}
                                  onChange={(e) => setNewRule(prev => ({ ...prev, percentage: e.target.value }))}
                                  placeholder="Ex: 0.5"
                                />
                                {newRule.rule_type === 'percentage_revenue_total' && (
                                  <p className="text-xs text-muted-foreground mt-1">
                                    Cada pessoa elegível receberá este percentual do revenue total do mês
                                  </p>
                                )}
                              </div>
                              <div>
                                <Label>Tipo de Produto (opcional)</Label>
                                <Input
                                  value={newRule.product_type}
                                  onChange={(e) => setNewRule(prev => ({ ...prev, product_type: e.target.value }))}
                                  placeholder="Ex: new_client (deixe vazio para todos)"
                                />
                              </div>
                            </>
                          )}

                          {newRule.rule_type === 'bonus' && (
                            <>
                              <div>
                                <Label>Valor do Bônus (R$)</Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={newRule.bonus_amount}
                                  onChange={(e) => setNewRule(prev => ({ ...prev, bonus_amount: e.target.value }))}
                                  placeholder="Ex: 500"
                                />
                              </div>
                              <div>
                                <Label>Receita mínima para o bônus (R$)</Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={newRule.bonus_threshold}
                                  onChange={(e) => setNewRule(prev => ({ ...prev, bonus_threshold: e.target.value }))}
                                  placeholder="Ex: 10000"
                                />
                                <p className="text-xs text-muted-foreground mt-1">
                                  Bônus pago quando a receita do mês atingir esse limite. (Esta regra é gerenciada manualmente — ainda não é aplicada no cálculo automático.)
                                </p>
                              </div>
                            </>
                          )}

                          {/* Exceptions - show only for global and role scopes */}
                          {(newRule.scope === 'global' || newRule.scope === 'specific_role') && (
                            <div className="space-y-2">
                              <Label className="flex items-center gap-2">
                                <UserX className="h-4 w-4" />
                                Exceções (pessoas excluídas desta regra)
                              </Label>
                              <div className="border rounded-lg p-3 max-h-40 overflow-y-auto space-y-2">
                                {profiles.length === 0 ? (
                                  <p className="text-sm text-muted-foreground">Nenhuma pessoa disponível</p>
                                ) : (
                                  profiles.map(p => (
                                    <div key={p.id} className="flex items-center gap-2">
                                      <Checkbox
                                        id={`exclude-${p.id}`}
                                        checked={newRule.excluded_user_ids.includes(p.id)}
                                        onCheckedChange={(checked) => {
                                          setNewRule(prev => ({
                                            ...prev,
                                            excluded_user_ids: checked
                                              ? [...prev.excluded_user_ids, p.id]
                                              : prev.excluded_user_ids.filter(id => id !== p.id)
                                          }));
                                        }}
                                      />
                                      <label 
                                        htmlFor={`exclude-${p.id}`}
                                        className="text-sm cursor-pointer"
                                      >
                                        {p.full_name || p.email}
                                      </label>
                                    </div>
                                  ))
                                )}
                              </div>
                              {newRule.excluded_user_ids.length > 0 && (
                                <p className="text-xs text-muted-foreground">
                                  {newRule.excluded_user_ids.length} pessoa(s) excluída(s) desta regra
                                </p>
                              )}
                            </div>
                          )}

                          <Button onClick={handleSaveRule} className="w-full" disabled={isSubmitting}>
                            {isSubmitting ? (
                              <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                {editingRule ? 'Salvando...' : 'Adicionando...'}
                              </>
                            ) : (
                              editingRule ? 'Salvar Alterações' : 'Adicionar Regra'
                            )}
                          </Button>
                        </div>
                      </DialogContent>
                    </Dialog>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {rules.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Settings className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p>Nenhuma regra de comissão configurada</p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Tipo</TableHead>
                        <TableHead>Descrição</TableHead>
                        <TableHead>Escopo</TableHead>
                        <TableHead>Produto</TableHead>
                        <TableHead>Criada em</TableHead>
                        {effectiveCanManageCommissions && <TableHead className="text-right">Ações</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...rules].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()).map(rule => (
                        <TableRow key={rule.id}>
                          <TableCell>
                            <Badge variant={rule.rule_type === 'activity' ? 'default' : 'secondary'}>
                              {rule.rule_type === 'activity' ? 'Atividade' :
                               rule.rule_type === 'percentage' ? '% Venda' :
                               rule.rule_type === 'percentage_revenue_total' ? '% Revenue Total' :
                               rule.rule_type === 'bonus' ? 'Bônus' :
                               rule.rule_type}
                            </Badge>
                          </TableCell>
                          <TableCell>{getRuleDescription(rule)}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {rule.scope === 'global' ? (
                                <Globe className="h-4 w-4 text-muted-foreground" />
                              ) : rule.scope === 'specific_role' ? (
                                <Users className="h-4 w-4 text-muted-foreground" />
                              ) : (
                                <User className="h-4 w-4 text-muted-foreground" />
                              )}
                              {getRuleScopeLabel(rule)}
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {rule.product_type || '—'}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {rule.created_at ? format(new Date(rule.created_at), 'dd/MM/yy') : '—'}
                          </TableCell>
                          {effectiveCanManageCommissions && (
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleEditRule(rule)}
                                  className="text-muted-foreground hover:text-foreground"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDeleteRule(rule.id)}
                                  className="text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

      </div>

      <CommissionBreakdownDialog
        open={breakdown !== null}
        onOpenChange={(open) => { if (!open) setBreakdown(null); }}
        kind={breakdown?.kind ?? 'total'}
        scope={breakdown?.scope ?? 'personal'}
        myCommission={myCommission}
        userCommissions={userCommissions}
        rules={rules}
        exchangeRates={exchangeRates}
        clientNames={clientNames}
        monthLabel={format(selectedDate, 'MMMM yyyy', { locale: ptBR })}
      />
    </AppLayout>
  );
}
