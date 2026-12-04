// Metas & Planejamento — o pedaço da Execução Estratégica que sobreviveu à
// simplificação (docs/simplificacao-navegacao.md, Fase 2): objetivo do mês,
// retro simples e a alocação de metas por pessoa, TUDO dentro das Métricas.
// As metas numéricas (receita/AOV/reuniões/funil) já são editadas inline nos
// próprios cards da página — aqui fica o restante.

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { PlanningGoalAllocation } from '@/components/goals/PlanningGoalAllocation';
import { toast } from 'sonner';
import { Target, ChevronDown, Save, Loader2, Plus } from 'lucide-react';

interface Props {
  clientId: string;
  clientName: string;
  currency: string | null;
  year: string;
  month: string;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function MetasPlanejamentoSection({ clientId, clientName, currency, year, month }: Props) {
  const { effectiveIsManager } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [objective, setObjective] = useState('');
  const [worked, setWorked] = useState('');
  const [didntWork, setDidntWork] = useState('');
  const [lessons, setLessons] = useState('');
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['metas-planejamento', clientId, year, month],
    queryFn: async () => {
      const [planningRes, teamRes] = await Promise.all([
        (supabase as any)
          .from('monthly_planning')
          .select('id, revenue_target, aov_target, main_objective, what_worked, what_didnt_work, lessons_learned')
          .eq('client_id', clientId)
          .eq('year', Number(year))
          .eq('month', Number(month))
          .maybeSingle(),
        (supabase as any)
          .from('client_user_assignments')
          .select('user_id, profiles:user_id (id, full_name, email)')
          .eq('client_id', clientId),
      ]);
      const teamMembers = (teamRes.data || [])
        .map((r: any) => r.profiles)
        .filter(Boolean)
        .map((p: any) => ({ id: p.id, full_name: p.full_name || p.email, email: p.email }));
      return { planning: planningRes.data ?? null, teamMembers };
    },
  });

  useEffect(() => {
    if (!data?.planning) return;
    setObjective(data.planning.main_objective ?? '');
    setWorked(data.planning.what_worked ?? '');
    setDidntWork(data.planning.what_didnt_work ?? '');
    setLessons(data.planning.lessons_learned ?? '');
  }, [data?.planning]);

  const createPlanning = async () => {
    setCreating(true);
    try {
      const { error } = await (supabase as any).from('monthly_planning').upsert(
        { client_id: clientId, year: Number(year), month: Number(month) },
        { onConflict: 'client_id,year,month' },
      );
      if (error) throw error;
      toast.success('Planejamento do mês criado — defina as metas nos cards acima.');
      refetch();
      qc.invalidateQueries({ queryKey: ['meeting-metrics-by-account'] });
    } catch {
      toast.error('Erro ao criar o planejamento');
    } finally {
      setCreating(false);
    }
  };

  const saveFields = async () => {
    if (!data?.planning) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any)
        .from('monthly_planning')
        .update({
          main_objective: objective.trim() || null,
          what_worked: worked.trim() || null,
          what_didnt_work: didntWork.trim() || null,
          lessons_learned: lessons.trim() || null,
        })
        .eq('id', data.planning.id);
      if (error) throw error;
      toast.success('Planejamento salvo');
      refetch();
    } catch {
      toast.error('Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const monthLabel = MONTHS[Number(month) - 1] || month;

  if (isLoading) return <Skeleton className="h-16 w-full" />;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card>
        <CollapsibleTrigger asChild>
          <CardHeader className="cursor-pointer select-none py-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Target className="h-5 w-5 text-primary" />
                <div>
                  <CardTitle className="text-base">Metas & Planejamento — {monthLabel} · {clientName}</CardTitle>
                  <CardDescription>
                    {data?.planning
                      ? data.planning.main_objective || 'Objetivo do mês, retro e alocação por pessoa'
                      : 'Planejamento do mês ainda não criado'}
                  </CardDescription>
                </div>
              </div>
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="space-y-5 pt-0">
            {!data?.planning ? (
              <div className="flex items-center gap-3">
                <p className="text-sm text-muted-foreground">
                  Crie o planejamento de {monthLabel} para registrar metas e alocar o time.
                </p>
                {effectiveIsManager && (
                  <Button size="sm" onClick={createPlanning} disabled={creating}>
                    {creating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                    Criar planejamento
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <p className="text-sm font-medium mb-1.5">Objetivo do mês</p>
                    <Textarea
                      value={objective}
                      onChange={e => setObjective(e.target.value)}
                      placeholder="O que precisa ser verdade no fim do mês?"
                      rows={2}
                      disabled={!effectiveIsManager}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium mb-1.5">Lições aprendidas</p>
                    <Textarea
                      value={lessons}
                      onChange={e => setLessons(e.target.value)}
                      placeholder="O que levamos para o próximo mês?"
                      rows={2}
                      disabled={!effectiveIsManager}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium mb-1.5">O que funcionou</p>
                    <Textarea
                      value={worked}
                      onChange={e => setWorked(e.target.value)}
                      rows={2}
                      disabled={!effectiveIsManager}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium mb-1.5">O que não funcionou</p>
                    <Textarea
                      value={didntWork}
                      onChange={e => setDidntWork(e.target.value)}
                      rows={2}
                      disabled={!effectiveIsManager}
                    />
                  </div>
                </div>
                {effectiveIsManager && (
                  <Button size="sm" onClick={saveFields} disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                    Salvar planejamento
                  </Button>
                )}

                {/* Alocação por pessoa (veio do Goals — mesma fonte user_goals) */}
                <PlanningGoalAllocation
                  clientId={clientId}
                  planning={data.planning}
                  teamMembers={data.teamMembers}
                  isManager={effectiveIsManager}
                  currency={currency || 'BRL'}
                  onRefresh={() => {
                    refetch();
                    qc.invalidateQueries({ queryKey: ['meeting-metrics-by-account'] });
                  }}
                />
              </>
            )}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
