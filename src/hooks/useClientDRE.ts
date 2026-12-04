import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { format, endOfMonth, parseISO } from 'date-fns';
import { useExchangeRates } from '@/hooks/useExchangeRates';
import {
  computeCommissions,
  computeUserTotal,
  normalizeRule,
  normalizeIsActive,
  TZ_OFFSET,
  type RawCommissionData,
  type UserCommissionSummary,
} from '@/hooks/useCommissionData';

/**
 * DRE por cliente (business unit). Cada cliente vira uma unidade de negócio com
 * receita própria menos custo de pessoal alocado, comissões, impostos rateados e
 * despesas diretas. O que não é atribuível a nenhum cliente cai no bucket "overhead".
 *
 * Reconciliação: soma(resultado dos clientes) + resultado do overhead == DRE global.
 */

export interface DREAllocatedPerson {
  userId: string;
  userName: string;
  percent: number;
  cost: number;
}

export interface ClientDRELine {
  clientId: string | null; // null = overhead / estrutura
  clientName: string;
  revenue: number;
  personnelCost: number;
  commissions: number;
  taxes: number;
  directExpenses: number;
  totalCost: number;
  result: number;
  margin: number; // % sobre a receita do cliente
  people: DREAllocatedPerson[];
}

export interface ClientDREData {
  clients: ClientDRELine[];
  overhead: ClientDRELine;
  company: {
    revenue: number;
    totalCost: number;
    result: number;
    margin: number;
  };
}

const OVERHEAD_LABEL = 'Estrutura / Overhead';

// Escolhe, para cada chave, a linha com maior effective_from <= período.
function latestEffective<T extends { effective_from?: string | null }>(
  rows: T[],
  keyOf: (r: T) => string,
  periodEnd: string,
): Map<string, T> {
  const map = new Map<string, T>();
  for (const r of rows) {
    const eff = r.effective_from || '0001-01-01';
    if (eff > periodEnd) continue;
    const key = keyOf(r);
    const cur = map.get(key);
    if (!cur || (cur.effective_from || '0001-01-01') < eff) map.set(key, r);
  }
  return map;
}

export function useClientDRE(month: string, year: string) {
  const [data, setData] = useState<ClientDREData | null>(null);
  const [loading, setLoading] = useState(true);
  const { rates } = useExchangeRates();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const startDate = `${year}-${month}-01`;
      const endDate = format(endOfMonth(parseISO(startDate)), 'yyyy-MM-dd');

      const fetchTable = async (table: string, filters?: Record<string, any>) => {
        let query = supabase.from(table as any).select('*');
        if (filters) {
          Object.entries(filters).forEach(([key, value]) => {
            if (key === 'gte') {
              Object.entries(value as any).forEach(([col, val]) => { query = query.gte(col, val as any); });
            } else if (key === 'lte') {
              Object.entries(value as any).forEach(([col, val]) => { query = query.lte(col, val as any); });
            } else {
              query = query.eq(key, value);
            }
          });
        }
        const result = await query;
        return (result.data || []) as any[];
      };

      const [
        transactions, personnel, taxes, allocations, clients,
        rulesData, profilesData, userRolesData, checkoutLogsData, meetingsData, dealsData,
      ] = await Promise.all([
        fetchTable('financial_transactions', { gte: { expected_date: startDate }, lte: { expected_date: endDate } }),
        fetchTable('personnel_costs'),
        fetchTable('taxes', { gte: { reference_month: startDate }, lte: { reference_month: endDate } }),
        fetchTable('personnel_client_allocations'),
        fetchTable('clients'),
        // Insumos de comissão (mesma base do resto do Financeiro).
        fetchTable('commission_rules', { is_active: true }),
        fetchTable('profiles', { is_approved: true }),
        fetchTable('user_roles'),
        fetchTable('daily_checkin_logs', { gte: { log_date: startDate }, lte: { log_date: endDate } }),
        fetchTable('meetings', {
          gte: { scheduled_at: `${startDate}T00:00:00${TZ_OFFSET}` },
          lte: { scheduled_at: `${endDate}T23:59:59${TZ_OFFSET}` },
        }),
        fetchTable('pipedrive_deals', { status: 'won', gte: { won_date: startDate }, lte: { won_date: endDate } }),
      ]);

      const clientName = (id: string | null): string => {
        if (!id) return OVERHEAD_LABEL;
        const c = clients.find((c: any) => c.id === id);
        return c?.name || 'Cliente';
      };
      const profileName = (id: string): string => {
        const p = profilesData.find((p: any) => p.id === id);
        return p?.full_name || p?.email || 'Pessoa';
      };

      // Acumuladores por cliente (chave '' = overhead).
      const revenue: Record<string, number> = {};
      const directExpenses: Record<string, number> = {};
      const personnelCost: Record<string, number> = {};
      const commissions: Record<string, number> = {};
      const taxesByClient: Record<string, number> = {};
      const peopleByClient: Record<string, DREAllocatedPerson[]> = {};
      const add = (bucket: Record<string, number>, key: string | null, v: number) => {
        const k = key || '';
        bucket[k] = (bucket[k] || 0) + v;
      };

      // 1) Receita e despesas diretas por cliente.
      for (const t of transactions) {
        if (t.status === 'cancelled') continue;
        const amount = Number(t.amount) || 0;
        if (t.type === 'income') add(revenue, t.client_id, amount);
        else if (t.type === 'expense') add(directExpenses, t.client_id, amount);
      }

      // 2) Custo de pessoal: custo mensal do usuário rateado pelo % alocado.
      const costByUser = latestEffective<any>(personnel, (r) => r.user_id, endDate);
      const userMonthlyCost = (userId: string): number => {
        const p = costByUser.get(userId);
        if (!p) return 0;
        return (Number(p.fixed_salary) || 0) + (Number(p.benefits) || 0) + (Number(p.other_fixed_costs) || 0);
      };
      // Alocações vigentes por (user, client).
      const allocLatest = latestEffective<any>(
        allocations, (r) => `${r.user_id}|${r.client_id}`, endDate,
      );
      // Agrupa alocações por usuário.
      const allocByUser: Record<string, { client_id: string; percent: number }[]> = {};
      allocLatest.forEach((a) => {
        const pct = Number(a.allocation_percent) || 0;
        if (pct <= 0) return;
        (allocByUser[a.user_id] ||= []).push({ client_id: a.client_id, percent: pct });
      });
      // Rateia o custo de cada pessoa que tem custo cadastrado.
      for (const userId of costByUser.keys()) {
        const monthly = userMonthlyCost(userId);
        if (monthly <= 0) continue;
        const allocs = allocByUser[userId] || [];
        let allocatedPct = 0;
        for (const a of allocs) {
          const pct = Math.min(a.percent, 100);
          allocatedPct += pct;
          const cost = monthly * (pct / 100);
          add(personnelCost, a.client_id, cost);
          (peopleByClient[a.client_id] ||= []).push({
            userId, userName: profileName(userId), percent: pct, cost,
          });
        }
        // % não-alocado vira overhead.
        const overheadPct = Math.max(0, 100 - allocatedPct);
        if (overheadPct > 0) {
          const cost = monthly * (overheadPct / 100);
          add(personnelCost, null, cost);
          (peopleByClient[''] ||= []).push({
            userId, userName: profileName(userId), percent: overheadPct, cost,
          });
        }
      }

      // 3) Comissões por cliente (a partir dos detalhes por atividade).
      const raw: RawCommissionData = {
        rules: (rulesData as any[]).map(normalizeRule),
        profiles: profilesData.map((p: any) => ({
          id: p.id, email: p.email, full_name: p.full_name, is_active: normalizeIsActive(p.is_active),
        })),
        userRoles: userRolesData,
        checkoutLogs: checkoutLogsData,
        meetings: meetingsData,
        deals: dealsData,
        clients,
      };
      const summaries: UserCommissionSummary[] = computeCommissions(raw, { ...rates });
      for (const uc of summaries) {
        const perClient: Record<string, number> = {};
        const push = (cid: string, v: number) => { perClient[cid || ''] = (perClient[cid || ''] || 0) + v; };
        uc.details.leadsList.forEach((d) => push(d.client_id, d.commission));
        uc.details.meetingsList.forEach((d) => push(d.client_id, d.commission));
        uc.details.dealsList.forEach((d) => push(d.client_id, d.commission));
        const baseSum = Object.values(perClient).reduce((s, v) => s + v, 0);
        // Bônus sobre receita total (nível usuário): rateia proporcional ao que já
        // foi atribuído por cliente; sem base atribuível, vai pro overhead.
        const bonus = uc.deals.revenueTotalBonus || 0;
        if (bonus > 0) {
          if (baseSum > 0) {
            Object.entries(perClient).forEach(([cid, v]) => push(cid, bonus * (v / baseSum)));
          } else {
            push('', bonus);
          }
        }
        Object.entries(perClient).forEach(([cid, v]) => add(commissions, cid || null, v));
      }

      // 4) Impostos fixos rateados. (Percentuais são taxas, não valores — ignorados,
      //    igual ao DRE global.) revenue→proporcional à receita; salary→ao pessoal;
      //    commission→às comissões; all/other→overhead.
      const totalRevenue = Object.values(revenue).reduce((s, v) => s + v, 0);
      const totalPersonnel = Object.values(personnelCost).reduce((s, v) => s + v, 0);
      const totalCommissions = Object.values(commissions).reduce((s, v) => s + v, 0);
      const clientKeys = new Set<string>([
        ...Object.keys(revenue), ...Object.keys(directExpenses),
        ...Object.keys(personnelCost), ...Object.keys(commissions),
      ]);
      const spread = (base: Record<string, number>, total: number, amount: number) => {
        if (total <= 0) { add(taxesByClient, null, amount); return; }
        for (const k of Object.keys(base)) add(taxesByClient, k || null, amount * (base[k] / total));
      };
      for (const tax of taxes) {
        if (tax.type !== 'fixed') continue;
        const value = Number(tax.value) || 0;
        if (value <= 0) continue;
        switch (tax.applies_to) {
          case 'revenue': spread(revenue, totalRevenue, value); break;
          case 'salary': spread(personnelCost, totalPersonnel, value); break;
          case 'commission': spread(commissions, totalCommissions, value); break;
          default: add(taxesByClient, null, value); // 'all' | 'other'
        }
      }

      // Monta as linhas.
      Object.keys(taxesByClient).forEach((k) => clientKeys.add(k));
      const buildLine = (key: string): ClientDRELine => {
        const clientId = key === '' ? null : key;
        const rev = revenue[key] || 0;
        const pers = personnelCost[key] || 0;
        const comm = commissions[key] || 0;
        const tax = taxesByClient[key] || 0;
        const exp = directExpenses[key] || 0;
        const totalCost = pers + comm + tax + exp;
        const result = rev - totalCost;
        return {
          clientId,
          clientName: clientName(clientId),
          revenue: rev,
          personnelCost: pers,
          commissions: comm,
          taxes: tax,
          directExpenses: exp,
          totalCost,
          result,
          margin: rev > 0 ? (result / rev) * 100 : 0,
          people: (peopleByClient[key] || []).sort((a, b) => b.cost - a.cost),
        };
      };

      const clientLines = [...clientKeys]
        .filter((k) => k !== '')
        .map(buildLine)
        .sort((a, b) => b.revenue - a.revenue);
      const overhead = buildLine('');

      const companyRevenue = clientLines.reduce((s, l) => s + l.revenue, 0) + overhead.revenue;
      const companyCost = clientLines.reduce((s, l) => s + l.totalCost, 0) + overhead.totalCost;
      const companyResult = companyRevenue - companyCost;

      setData({
        clients: clientLines,
        overhead,
        company: {
          revenue: companyRevenue,
          totalCost: companyCost,
          result: companyResult,
          margin: companyRevenue > 0 ? (companyResult / companyRevenue) * 100 : 0,
        },
      });
    } catch (err) {
      console.error('Erro ao calcular DRE por cliente:', err);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [month, year, rates]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { data, loading, refetch: fetchData };
}
