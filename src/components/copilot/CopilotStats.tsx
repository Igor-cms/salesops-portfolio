import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { BarChart3 } from 'lucide-react';

// RF11 — eficácia das sugestões (visão do manager): quanto a IA está sendo
// usada e quanto do que ela escreve sai sem edição. Últimos 30 dias.

interface StatsRow {
  user_id: string;
  status: string;
}

export function CopilotStats({ clientId }: { clientId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['copilot-stats', clientId],
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const { data: rows, error } = await (supabase as any)
        .from('copilot_suggestions')
        .select('user_id, status')
        .eq('client_id', clientId)
        .gte('created_at', since);
      if (error) throw error;

      const userIds = [...new Set((rows as StatsRow[]).map(r => r.user_id))];
      const nameById = new Map<string, string>();
      if (userIds.length > 0) {
        const { data: profiles } = await (supabase as any)
          .from('profiles')
          .select('id, full_name, email')
          .in('id', userIds);
        for (const p of profiles || []) nameById.set(p.id, p.full_name || p.email);
      }

      const byUser = new Map<string, { name: string; total: number; accepted: number; edited: number; dismissed: number }>();
      for (const r of rows as StatsRow[]) {
        const entry = byUser.get(r.user_id) || {
          name: nameById.get(r.user_id) || '—',
          total: 0, accepted: 0, edited: 0, dismissed: 0,
        };
        entry.total++;
        if (r.status === 'accepted') entry.accepted++;
        if (r.status === 'edited_accepted') entry.edited++;
        if (r.status === 'dismissed') entry.dismissed++;
        byUser.set(r.user_id, entry);
      }

      const total = (rows as StatsRow[]).length;
      const used = (rows as StatsRow[]).filter(r => r.status === 'accepted' || r.status === 'edited_accepted').length;
      return { total, used, users: [...byUser.values()].sort((a, b) => b.total - a.total) };
    },
  });

  if (isLoading) return <Skeleton className="h-28 w-full" />;
  if (!data || data.total === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <BarChart3 className="h-4 w-4" />
          Sugestões (30 dias)
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
        <p className="text-xs text-muted-foreground">
          {data.total} geradas · {data.used} usadas ({Math.round((data.used / data.total) * 100)}%)
        </p>
        <div className="space-y-1">
          {data.users.map(u => (
            <div key={u.name} className="flex items-center justify-between text-xs">
              <span className="truncate">{u.name}</span>
              <span className="text-muted-foreground shrink-0">
                {u.total} · {u.accepted} direto · {u.edited} editadas
              </span>
            </div>
          ))}
        </div>
        <Link
          to="/copiloto/qualidade"
          className="text-xs text-primary hover:underline inline-block"
        >
          Ver painel de qualidade →
        </Link>
      </CardContent>
    </Card>
  );
}
