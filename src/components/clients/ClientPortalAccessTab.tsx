import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, UserPlus, KeyRound, Eye, EyeOff } from 'lucide-react';

interface Props {
  clientId: string;
  clientName: string;
}

interface PortalUser {
  user_id: string;
  email: string | null;
  full_name: string | null;
}

/**
 * Aba "Acesso" do dialog de cada cliente: cria um login de portal (role
 * 'client') vinculado a este client_id, via edge function create-client-portal-user.
 * O cliente loga com email+senha e cai confinado no /painel.
 */
export default function ClientPortalAccessTab({ clientId, clientName }: Props) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Redefinição de senha de um acesso existente (dialog por usuário).
  const [resetTarget, setResetTarget] = useState<PortalUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetting, setResetting] = useState(false);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['client-portal-users', clientId],
    queryFn: async (): Promise<PortalUser[]> => {
      // Usuários atribuídos a este cliente que têm papel 'client'.
      const { data: assignments } = await supabase
        .from('client_user_assignments')
        .select('user_id')
        .eq('client_id', clientId);
      const ids = (assignments || []).map((assignment) => assignment.user_id);
      if (ids.length === 0) return [];

      const { data: clientRoles } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('role', 'client')
        .in('user_id', ids);
      const clientIds = new Set((clientRoles || []).map((role) => role.user_id));
      if (clientIds.size === 0) return [];

      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, email, full_name')
        .in('id', Array.from(clientIds));
      return (profiles || []).map((profile) => ({
        user_id: profile.id,
        email: profile.email,
        full_name: profile.full_name,
      }));
    },
  });

  const handleCreate = async () => {
    if (!email.trim() || !password) {
      toast({ title: 'Preencha email e senha', variant: 'destructive' });
      return;
    }
    if (password.length < 6) {
      toast({ title: 'A senha precisa ter ao menos 6 caracteres', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-client-portal-user', {
        body: { email: email.trim(), password, full_name: fullName.trim() || undefined, client_id: clientId },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast({ title: data?.message || 'Acesso criado.' });
      setEmail('');
      setPassword('');
      setFullName('');
      qc.invalidateQueries({ queryKey: ['client-portal-users', clientId] });
    } catch (error: unknown) {
      toast({
        title: 'Não foi possível criar o acesso',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    if (resetPassword.length < 6) {
      toast({ title: 'A senha precisa ter ao menos 6 caracteres', variant: 'destructive' });
      return;
    }
    setResetting(true);
    try {
      const { data, error } = await supabase.functions.invoke('reset-client-portal-password', {
        body: { user_id: resetTarget.user_id, client_id: clientId, password: resetPassword },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      toast({ title: data?.message || 'Senha redefinida.' });
      setResetTarget(null);
      setResetPassword('');
    } catch (error: unknown) {
      toast({
        title: 'Não foi possível redefinir a senha',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-muted/30 p-4">
        <div className="flex items-center gap-2 text-sm font-medium">
          <KeyRound className="h-4 w-4" />
          Criar acesso do cliente
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          O cliente entra com email e senha e vê só o Painel da Conta de <strong>{clientName}</strong>.
        </p>

        <div className="mt-4 space-y-3">
          <div className="space-y-1">
            <Label>Email do cliente</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contato@example.com"
              autoComplete="off"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Senha</Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="mín. 6 caracteres"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Nome (opcional)</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nome do contato" />
            </div>
          </div>
          <Button onClick={handleCreate} disabled={submitting} className="w-full gap-2">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            Criar acesso
          </Button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Acessos existentes</p>
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
          </div>
        ) : users.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum acesso de cliente criado ainda.</p>
        ) : (
          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.user_id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{u.email}</p>
                  {u.full_name && <p className="truncate text-xs text-muted-foreground">{u.full_name}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">cliente</Badge>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2 text-xs"
                    onClick={() => {
                      setResetTarget(u);
                      setResetPassword('');
                      setShowResetPassword(false);
                    }}
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Redefinir senha
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dialog de redefinição de senha do acesso selecionado */}
      <Dialog open={!!resetTarget} onOpenChange={(open) => !open && setResetTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Redefinir senha</DialogTitle>
            <DialogDescription>
              Define uma nova senha para <strong>{resetTarget?.email}</strong> no portal de{' '}
              {clientName}. A senha atual deixa de valer na hora.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label>Nova senha</Label>
            <div className="relative">
              <Input
                type={showResetPassword ? 'text' : 'password'}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="mín. 6 caracteres"
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                onClick={() => setShowResetPassword((s) => !s)}
              >
                {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetTarget(null)} disabled={resetting}>
              Cancelar
            </Button>
            <Button onClick={handleResetPassword} disabled={resetting || resetPassword.length < 6} className="gap-2">
              {resetting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Redefinir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
