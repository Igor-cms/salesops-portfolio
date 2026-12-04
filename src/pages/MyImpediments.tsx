// Meus Impedimentos — impedimentos cujo responsável (owner_user_id) é o
// usuário logado. Ele vê os abertos, registra COMO resolveu e marca como
// resolvido; a pessoa travada (user_id) recebe uma notificação.

import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Flag, Check, Clock } from 'lucide-react';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface ImpedimentRow {
  id: string;
  client_id: string;
  user_id: string;
  description: string;
  owner_name: string;
  owner_user_id: string | null;
  due_date: string | null;
  opened_at: string;
  resolved_at: string | null;
  resolution_note: string | null;
}

function ageLabel(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'aberto hoje';
  return days === 1 ? 'aberto há 1 dia' : `aberto há ${days} dias`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });
}

export default function MyImpediments() {
  const { user, effectiveIsOwner } = useAuth();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['my-impediments', user?.id, effectiveIsOwner],
    enabled: !!user?.id,
    queryFn: async () => {
      // Owner (ex.: demo-owner) vê TODOS os impedimentos, com o dono de cada um;
      // demais veem só os seus (owner_user_id = eu).
      let qb = supabase
        .from('impediments')
        .select(
          'id, client_id, user_id, description, owner_name, owner_user_id, due_date, opened_at, resolved_at, resolution_note',
        )
        .order('opened_at', { ascending: true });
      if (!effectiveIsOwner) qb = qb.eq('owner_user_id', user!.id);
      const { data: rows, error } = await qb;
      if (error) throw new Error(error.message);
      const list = (rows ?? []) as ImpedimentRow[];

      // Nomes: pessoa travada (user_id) e conta (client_id).
      const userIds = [...new Set(list.map((r) => r.user_id))];
      const clientIds = [...new Set(list.map((r) => r.client_id))];
      const [{ data: profiles }, { data: clients }] = await Promise.all([
        userIds.length
          ? supabase.from('profiles').select('id, full_name, email').in('id', userIds)
          : Promise.resolve({ data: [] as { id: string; full_name: string | null; email: string }[] }),
        clientIds.length
          ? supabase.from('clients').select('id, name').in('id', clientIds)
          : Promise.resolve({ data: [] as { id: string; name: string }[] }),
      ]);
      const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name || p.email]));
      const clientById = new Map((clients ?? []).map((c) => [c.id, c.name]));
      return list.map((r) => ({
        ...r,
        blockedName: nameById.get(r.user_id) ?? 'Pessoa',
        clientName: clientById.get(r.client_id) ?? '',
      }));
    },
  });

  const items = data ?? [];
  const open = items.filter((i) => !i.resolved_at);
  const resolved = items.filter((i) => i.resolved_at);

  const resolve = useCallback(
    async (imp: (typeof items)[number]) => {
      const note = (notes[imp.id] ?? '').trim();
      if (!note) {
        toast.error('Descreva como o impedimento foi resolvido.');
        return;
      }
      setSavingId(imp.id);
      try {
        const { error } = await supabase
          .from('impediments')
          .update({
            resolved_at: new Date().toISOString(),
            resolved_by: user?.id ?? null,
            resolution_note: note,
          })
          .eq('id', imp.id);
        if (error) {
          toast.error(`Erro ao resolver: ${error.message}`);
          return;
        }
        // Notifica a pessoa que estava travada.
        await supabase.from('notifications').insert({
          user_id: imp.user_id,
          type: 'impediment_resolved',
          title: 'Seu impedimento foi resolvido',
          message: `${imp.description} — ${note}`,
          reference_id: imp.id,
          reference_type: 'impediment',
        } as never);
        toast.success('Impedimento resolvido');
        setNotes((n) => ({ ...n, [imp.id]: '' }));
        refetch();
      } finally {
        setSavingId(null);
      }
    },
    [notes, user?.id, refetch],
  );

  return (
    <AppLayout>
      <div className="mx-auto max-w-3xl p-5">
        <div className="mb-5">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Flag className="h-6 w-6" /> {effectiveIsOwner ? 'Impedimentos do time' : 'Meus impedimentos'}
          </h1>
          <p className="text-muted-foreground">
            {effectiveIsOwner
              ? 'Todos os impedimentos do time, com o dono de cada um. Registre como resolveu para fechar.'
              : 'Impedimentos sob sua responsabilidade. Registre como resolveu para fechar.'}
          </p>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Carregando…</p>
        ) : (
          <>
            {/* Abertos */}
            <section className="mb-8">
              <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                Abertos ({open.length})
              </h2>
              {open.length === 0 ? (
                <p className="rounded-xl border bg-card p-5 text-muted-foreground">
                  Nenhum impedimento aberto para você. 🎉
                </p>
              ) : (
                <div className="space-y-3">
                  {open.map((imp) => (
                    <div key={imp.id} className="rounded-xl border bg-card p-5">
                      <p className="text-lg font-medium">{imp.description}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                        <span>Trava: {imp.blockedName}{imp.clientName ? ` · ${imp.clientName}` : ''}</span>
                        {effectiveIsOwner && <span className="font-medium text-foreground">Dono: {imp.owner_name}</span>}
                        <span className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> {ageLabel(imp.opened_at)}
                        </span>
                        {imp.due_date && <span>prazo {fmtDate(imp.due_date)}</span>}
                      </p>
                      <Textarea
                        className="mt-3 resize-none"
                        rows={3}
                        placeholder="Como esse impedimento foi resolvido?"
                        value={notes[imp.id] ?? ''}
                        onChange={(e) => setNotes((n) => ({ ...n, [imp.id]: e.target.value }))}
                      />
                      <div className="mt-2 flex justify-end">
                        <Button
                          size="sm"
                          onClick={() => resolve(imp)}
                          disabled={savingId === imp.id || !(notes[imp.id] ?? '').trim()}
                        >
                          <Check className="mr-1 h-4 w-4" /> Marcar como resolvido
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Resolvidos */}
            {resolved.length > 0 && (
              <section>
                <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                  Resolvidos ({resolved.length})
                </h2>
                <div className="space-y-2">
                  {resolved.map((imp) => (
                    <div key={imp.id} className="rounded-xl border bg-muted/40 p-4">
                      <p className="font-medium line-through decoration-muted-foreground/40">
                        {imp.description}
                      </p>
                      <p className="mt-1 text-sm">
                        <span className="text-emerald-700">Resolvido</span>{' '}
                        <span className="text-muted-foreground">
                          em {fmtDate(imp.resolved_at)} · {imp.blockedName}
                          {imp.clientName ? ` · ${imp.clientName}` : ''}
                        </span>
                      </p>
                      {imp.resolution_note && (
                        <p className="mt-1 text-sm text-muted-foreground">→ {imp.resolution_note}</p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
