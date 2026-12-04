import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Calendar, TrendingUp, UserPlus, Users } from 'lucide-react';
import {
  computeUserTotal,
  type CommissionRule,
  type UserCommissionSummary,
} from '@/hooks/useCommissionData';
import { LeadsDetailTable } from './LeadsDetailTable';
import { MeetingsDetailTable } from './MeetingsDetailTable';
import { DealsDetailTable } from './DealsDetailTable';
import {
  breakdownByCurrency,
  formatCurrency,
  formatOriginalCurrency,
} from './commissionFormat';

export type BreakdownKind = 'total' | 'leads' | 'meetings' | 'deals';
export type BreakdownScope = 'personal' | 'team';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: BreakdownKind;
  scope: BreakdownScope;
  myCommission: UserCommissionSummary | null;
  userCommissions: UserCommissionSummary[];
  rules: CommissionRule[];
  exchangeRates: Record<string, number>;
  clientNames: Record<string, string>;
  monthLabel: string;
}

const KIND_TITLE: Record<BreakdownKind, string> = {
  total: 'Como a comissão total foi calculada',
  leads: 'Como a comissão de leads foi calculada',
  meetings: 'Como a comissão de reuniões foi calculada',
  deals: 'Como a comissão de vendas foi calculada',
};

function ruleSummary(rule: CommissionRule | undefined, activity: 'lead' | 'meeting' | 'deal'): string {
  if (!rule) return 'Sem regra ativa aplicável';
  if (rule.rule_type === 'activity') {
    const perWhat = activity === 'lead' ? 'por lead' : 'por reunião';
    return `${formatCurrency(rule.fixed_amount || 0)} ${perWhat}`;
  }
  if (rule.rule_type === 'percentage') {
    return `${rule.percentage}% sobre o valor convertido de cada venda${rule.product_type ? ` (${rule.product_type})` : ''}`;
  }
  if (rule.rule_type === 'percentage_revenue_total') {
    return `Bônus: ${rule.percentage}% sobre o revenue total da equipe${rule.product_type ? ` (${rule.product_type})` : ''}`;
  }
  return rule.rule_type;
}

function findGlobalRule(rules: CommissionRule[], activity: 'lead' | 'meeting' | 'deal'): CommissionRule | undefined {
  // Best-effort summary rule for the dialog header — shows the "global" default.
  return rules
    .filter(r => r.is_active)
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
    .find(r => r.activity_type === activity && r.scope === 'global');
}

function UserInitial({ name }: { name: string }) {
  return (
    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
      <span className="text-xs font-medium text-primary">{name.substring(0, 2).toUpperCase()}</span>
    </div>
  );
}

export function CommissionBreakdownDialog({
  open,
  onOpenChange,
  kind,
  scope,
  myCommission,
  userCommissions,
  rules,
  exchangeRates,
  clientNames,
  monthLabel,
}: Props) {
  const users = scope === 'team'
    ? [...userCommissions].sort((a, b) => b.total - a.total)
    : (myCommission ? [myCommission] : []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{KIND_TITLE[kind]}</DialogTitle>
          <DialogDescription>
            {scope === 'team' ? 'Equipe' : 'Visão pessoal'} · {monthLabel}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto -mx-6 px-6">
          <div className="space-y-6 pb-2">
            {kind === 'total' && <TotalBody users={users} scope={scope} rules={rules} exchangeRates={exchangeRates} clientNames={clientNames} />}
            {kind === 'leads' && <LeadsBody users={users} scope={scope} rules={rules} clientNames={clientNames} />}
            {kind === 'meetings' && <MeetingsBody users={users} scope={scope} rules={rules} />}
            {kind === 'deals' && <DealsBody users={users} scope={scope} rules={rules} exchangeRates={exchangeRates} clientNames={clientNames} />}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Total ----------

function TotalBody({
  users,
  scope,
  rules,
  exchangeRates,
  clientNames,
}: {
  users: UserCommissionSummary[];
  scope: BreakdownScope;
  rules: CommissionRule[];
  exchangeRates: Record<string, number>;
  clientNames: Record<string, string>;
}) {
  if (users.length === 0) {
    return <EmptyState text="Nenhuma comissão no período." />;
  }

  const totals = users.reduce(
    (acc, u) => {
      acc.leads += u.leads.value;
      acc.meetings += u.meetings.value;
      acc.deals += u.deals.commission + u.deals.revenueTotalBonus;
      acc.grand += computeUserTotal(u);
      return acc;
    },
    { leads: 0, meetings: 0, deals: 0, grand: 0 },
  );

  return (
    <>
      <div className="rounded-lg border p-4 space-y-2 bg-muted/20">
        <p className="text-sm font-semibold">Parcelas que compõem o total</p>
        <Row label="Leads" value={formatCurrency(totals.leads)} icon={<UserPlus className="h-4 w-4 text-primary" />} />
        <Row label="Reuniões" value={formatCurrency(totals.meetings)} icon={<Calendar className="h-4 w-4 text-accent" />} />
        <Row label="Vendas (inclui bônus)" value={formatCurrency(totals.deals)} icon={<TrendingUp className="h-4 w-4 text-warning" />} />
        <Separator />
        <Row label="Total" value={formatCurrency(totals.grand)} emphasis />
      </div>

      {scope === 'team' && (
        <TeamSummaryTable users={users} />
      )}

      <div className="space-y-3">
        <p className="text-sm font-semibold">Detalhamento por parcela</p>
        <Accordion type="multiple" className="space-y-2">
          <AccordionItem value="leads" className="border rounded-lg px-4">
            <AccordionTrigger className="hover:no-underline">
              <div className="flex items-center gap-3">
                <UserPlus className="h-5 w-5 text-primary" />
                <span>Leads</span>
                <Badge variant="secondary">{formatCurrency(totals.leads)}</Badge>
              </div>
            </AccordionTrigger>
            <AccordionContent>
              <LeadsBody users={users} scope={scope} rules={rules} clientNames={clientNames} embedded />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="meetings" className="border rounded-lg px-4">
            <AccordionTrigger className="hover:no-underline">
              <div className="flex items-center gap-3">
                <Calendar className="h-5 w-5 text-accent" />
                <span>Reuniões</span>
                <Badge variant="secondary">{formatCurrency(totals.meetings)}</Badge>
              </div>
            </AccordionTrigger>
            <AccordionContent>
              <MeetingsBody users={users} scope={scope} rules={rules} embedded />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="deals" className="border rounded-lg px-4">
            <AccordionTrigger className="hover:no-underline">
              <div className="flex items-center gap-3">
                <TrendingUp className="h-5 w-5 text-warning" />
                <span>Vendas</span>
                <Badge variant="secondary">{formatCurrency(totals.deals)}</Badge>
              </div>
            </AccordionTrigger>
            <AccordionContent>
              <DealsBody users={users} scope={scope} rules={rules} exchangeRates={exchangeRates} clientNames={clientNames} embedded />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </>
  );
}

function TeamSummaryTable({ users }: { users: UserCommissionSummary[] }) {
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Colaborador</TableHead>
            <TableHead className="text-right">Leads</TableHead>
            <TableHead className="text-right">Reuniões</TableHead>
            <TableHead className="text-right">Vendas</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map(uc => (
            <TableRow key={uc.userId}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <UserInitial name={uc.userName} />
                  <div>
                    <p className="font-medium">
                      {uc.userName}
                      {!uc.isActive && (
                        <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário inativo — comissão referente a atividades anteriores à desativação">
                          Inativo
                        </Badge>
                      )}
                      {uc.isActive && !uc.isCommissionableRole && (
                        <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário fora do programa de comissão (sem role manager ou sales_rep)">
                          Fora do programa
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">{uc.userEmail}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-right">{formatCurrency(uc.leads.value)}</TableCell>
              <TableCell className="text-right">{formatCurrency(uc.meetings.value)}</TableCell>
              <TableCell className="text-right">
                {formatCurrency(uc.deals.commission + uc.deals.revenueTotalBonus)}
              </TableCell>
              <TableCell className="text-right">
                <Badge className="bg-success/10 text-success border-success/20 font-semibold">
                  {formatCurrency(uc.total)}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// ---------- Leads ----------

function LeadsBody({
  users,
  scope,
  rules,
  clientNames,
  embedded = false,
}: {
  users: UserCommissionSummary[];
  scope: BreakdownScope;
  rules: CommissionRule[];
  clientNames: Record<string, string>;
  embedded?: boolean;
}) {
  const flatUsers = users.filter(u => u.details.leadsList.length > 0);
  if (flatUsers.length === 0) {
    return <EmptyState text="Nenhum lead registrado no período." />;
  }
  const globalRule = findGlobalRule(rules, 'lead');

  return (
    <div className="space-y-4">
      {!embedded && (
        <RuleHeader
          label="Regra padrão de leads"
          text={ruleSummary(globalRule, 'lead')}
          note="Cada pessoa pode ter uma regra específica (por usuário ou role). As exceções não geram comissão."
        />
      )}

      {scope === 'personal' ? (
        <LeadsDetailTable
          leads={flatUsers[0].details.leadsList}
          showClient
          clientNames={clientNames}
        />
      ) : (
        <Accordion type="multiple" className="space-y-2">
          {flatUsers.map(uc => (
            <AccordionItem key={uc.userId} value={uc.userId} className="border rounded-lg px-4">
              <AccordionTrigger className="hover:no-underline">
                <div className="flex items-center justify-between w-full pr-4">
                  <div className="flex items-center gap-3">
                    <UserInitial name={uc.userName} />
                    <div className="text-left">
                      <p className="font-medium">
                        {uc.userName}
                        {!uc.isActive && (
                          <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário inativo — comissão referente a atividades anteriores à desativação">
                            Inativo
                          </Badge>
                        )}
                        {uc.isActive && !uc.isCommissionableRole && (
                          <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário fora do programa de comissão (sem role manager ou sales_rep)">
                            Fora do programa
                          </Badge>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">{uc.leads.count} leads</p>
                    </div>
                  </div>
                  <Badge variant="secondary">{formatCurrency(uc.leads.value)}</Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                <LeadsDetailTable leads={uc.details.leadsList} showClient clientNames={clientNames} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}

// ---------- Meetings ----------

function MeetingsBody({
  users,
  scope,
  rules,
  embedded = false,
}: {
  users: UserCommissionSummary[];
  scope: BreakdownScope;
  rules: CommissionRule[];
  embedded?: boolean;
}) {
  const flatUsers = users.filter(u => u.details.meetingsList.length > 0);
  if (flatUsers.length === 0) {
    return <EmptyState text="Nenhuma reunião registrada no período." />;
  }
  const globalRule = findGlobalRule(rules, 'meeting');

  return (
    <div className="space-y-4">
      {!embedded && (
        <RuleHeader
          label="Regra padrão de reuniões"
          text={ruleSummary(globalRule, 'meeting')}
          note="Reuniões com status No Show, Remarcada, Cancelada ou Vendedor faltou não geram comissão."
        />
      )}

      {scope === 'personal' ? (
        <MeetingsDetailTable meetings={flatUsers[0].details.meetingsList} />
      ) : (
        <Accordion type="multiple" className="space-y-2">
          {flatUsers.map(uc => (
            <AccordionItem key={uc.userId} value={uc.userId} className="border rounded-lg px-4">
              <AccordionTrigger className="hover:no-underline">
                <div className="flex items-center justify-between w-full pr-4">
                  <div className="flex items-center gap-3">
                    <UserInitial name={uc.userName} />
                    <div className="text-left">
                      <p className="font-medium">
                        {uc.userName}
                        {!uc.isActive && (
                          <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário inativo — comissão referente a atividades anteriores à desativação">
                            Inativo
                          </Badge>
                        )}
                        {uc.isActive && !uc.isCommissionableRole && (
                          <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário fora do programa de comissão (sem role manager ou sales_rep)">
                            Fora do programa
                          </Badge>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">{uc.meetings.count} reuniões computadas</p>
                    </div>
                  </div>
                  <Badge variant="secondary">{formatCurrency(uc.meetings.value)}</Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                <MeetingsDetailTable meetings={uc.details.meetingsList} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}

// ---------- Deals ----------

function DealsBody({
  users,
  scope,
  rules,
  exchangeRates,
  clientNames,
  embedded = false,
}: {
  users: UserCommissionSummary[];
  scope: BreakdownScope;
  rules: CommissionRule[];
  exchangeRates: Record<string, number>;
  clientNames: Record<string, string>;
  embedded?: boolean;
}) {
  const flatUsers = users.filter(u => u.details.dealsList.length > 0 || u.deals.revenueTotalBonus > 0);
  if (flatUsers.length === 0) {
    return <EmptyState text="Nenhuma venda registrada no período." />;
  }
  const globalRule = findGlobalRule(rules, 'deal');
  const revenueBonusRule = rules.find(r => r.rule_type === 'percentage_revenue_total' && r.is_active);

  const allDeals = flatUsers.flatMap(u => u.details.dealsList);
  const aggregatedByCurrency = breakdownByCurrency(allDeals);

  return (
    <div className="space-y-4">
      {!embedded && (
        <>
          <RuleHeader
            label="Regra padrão de vendas"
            text={ruleSummary(globalRule, 'deal')}
            note={`Valores em moeda estrangeira são convertidos para BRL usando as taxas do mês: EUR ${exchangeRates.EUR?.toFixed(2)} · USD ${exchangeRates.USD?.toFixed(2)}.`}
          />
          {revenueBonusRule && (
            <RuleHeader
              label="Bônus sobre receita total"
              text={ruleSummary(revenueBonusRule, 'deal')}
              note="Cada pessoa elegível recebe este percentual sobre o revenue total da equipe no período."
            />
          )}
        </>
      )}

      {Object.keys(aggregatedByCurrency).length > 0 && (
        <div className="rounded-lg border p-4 space-y-1 bg-muted/20">
          <p className="text-sm font-semibold mb-1">Composição por moeda</p>
          {Object.entries(aggregatedByCurrency).map(([currency, data]) => (
            <div key={currency} className="flex items-center justify-between text-xs">
              <span>
                {data.count} deal(s) em {currency} · valor original {formatOriginalCurrency(data.totalOriginal, currency)}
              </span>
              <span className="text-success font-medium">{formatCurrency(data.commission)}</span>
            </div>
          ))}
        </div>
      )}

      {scope === 'personal' ? (
        <DealsDetailTable
          deals={flatUsers[0].details.dealsList}
          revenueTotalBonus={flatUsers[0].deals.revenueTotalBonus}
          showClient
          clientNames={clientNames}
        />
      ) : (
        <Accordion type="multiple" className="space-y-2">
          {flatUsers.map(uc => (
            <AccordionItem key={uc.userId} value={uc.userId} className="border rounded-lg px-4">
              <AccordionTrigger className="hover:no-underline">
                <div className="flex items-center justify-between w-full pr-4">
                  <div className="flex items-center gap-3">
                    <UserInitial name={uc.userName} />
                    <div className="text-left">
                      <p className="font-medium">
                        {uc.userName}
                        {!uc.isActive && (
                          <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário inativo — comissão referente a atividades anteriores à desativação">
                            Inativo
                          </Badge>
                        )}
                        {uc.isActive && !uc.isCommissionableRole && (
                          <Badge variant="outline" className="ml-2 text-[10px] py-0 px-1.5 text-muted-foreground" title="Usuário fora do programa de comissão (sem role manager ou sales_rep)">
                            Fora do programa
                          </Badge>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {uc.deals.count} deals · revenue {formatCurrency(uc.deals.revenue)}
                      </p>
                    </div>
                  </div>
                  <Badge variant="secondary">
                    {formatCurrency(uc.deals.commission + uc.deals.revenueTotalBonus)}
                  </Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                <DealsDetailTable
                  deals={uc.details.dealsList}
                  revenueTotalBonus={uc.deals.revenueTotalBonus}
                  showClient
                  clientNames={clientNames}
                />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}

// ---------- Shared helpers ----------

function Row({
  label,
  value,
  icon,
  emphasis = false,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2 text-sm">
        {icon}
        <span className={emphasis ? 'font-semibold' : ''}>{label}</span>
      </div>
      <span className={emphasis ? 'font-bold' : 'font-medium'}>{value}</span>
    </div>
  );
}

function RuleHeader({ label, text, note }: { label: string; text: string; note?: string }) {
  return (
    <div className="rounded-lg border p-3 bg-muted/10">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-medium mt-1">{text}</p>
      {note && <p className="text-xs text-muted-foreground mt-1">{note}</p>}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="text-center py-8 text-muted-foreground">
      <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
      <p className="text-sm">{text}</p>
    </div>
  );
}
