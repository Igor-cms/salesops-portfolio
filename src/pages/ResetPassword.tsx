import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Lock, CheckCircle, TrendingUp, Users, Target, MessageSquare, AlertTriangle } from 'lucide-react';
import { z } from 'zod';

const passwordSchema = z.string().min(6, 'A senha deve ter pelo menos 6 caracteres');

export default function ResetPassword() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isValidToken, setIsValidToken] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  // Get custom token from URL
  const customToken = searchParams.get('token');

  useEffect(() => {
    const validateToken = async () => {
      // If we have a custom token, validate it via our edge function
      if (customToken) {
        console.log('Validating custom token...');
        try {
          const { data, error } = await supabase.functions.invoke('validate-reset-token', {
            body: { token: customToken }
          });

          if (error) {
            console.error('Error validating token:', error);
            setTokenError('Erro ao validar o link. Tente novamente.');
            setIsLoading(false);
            return;
          }

          if (data.valid) {
            setIsValidToken(true);
            setUserEmail(data.email);
          } else {
            setTokenError(data.error || 'Link inválido ou expirado.');
          }
        } catch (err) {
          console.error('Error calling validate function:', err);
          setTokenError('Erro de conexão. Tente novamente.');
        }
        setIsLoading(false);
        return;
      }

      // Fallback: check for Supabase session (legacy flow)
      const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
        console.log('Auth event:', event);
        
        if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
          setIsValidToken(true);
          setIsLoading(false);
        }
      });

      // Check current session
      const checkSession = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          setIsValidToken(true);
        }
        setIsLoading(false);
      };

      const timeout = setTimeout(checkSession, 1000);

      return () => {
        subscription.unsubscribe();
        clearTimeout(timeout);
      };
    };

    validateToken();
  }, [customToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate password
    try {
      passwordSchema.parse(password);
    } catch (err) {
      if (err instanceof z.ZodError) {
        toast({
          title: 'Erro de Validação',
          description: err.errors[0].message,
          variant: 'destructive',
        });
        return;
      }
    }

    // Check if passwords match
    if (password !== confirmPassword) {
      toast({
        title: 'Erro de Validação',
        description: 'As senhas não coincidem.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);

    // If using custom token, call our edge function
    if (customToken) {
      try {
        const { data, error } = await supabase.functions.invoke('reset-password-with-token', {
          body: { token: customToken, password }
        });

        if (error || !data.success) {
          console.error('Error resetting password:', error || data.error);
          toast({
            title: 'Erro',
            description: data?.error || 'Não foi possível atualizar a senha. O link pode ter expirado.',
            variant: 'destructive',
          });
          setIsSubmitting(false);
          return;
        }

        setIsSuccess(true);
        toast({
          title: 'Senha Atualizada!',
          description: 'Sua senha foi redefinida com sucesso.',
        });
        
        // Redirect to login after a short delay
        setTimeout(() => {
          navigate('/auth');
        }, 2000);
      } catch (err) {
        console.error('Error calling reset function:', err);
        toast({
          title: 'Erro',
          description: 'Erro de conexão. Tente novamente.',
          variant: 'destructive',
        });
      }
      setIsSubmitting(false);
      return;
    }

    // Fallback: legacy Supabase flow
    const { error } = await supabase.auth.updateUser({ password });

    setIsSubmitting(false);

    if (error) {
      console.error('Error updating password:', error);
      toast({
        title: 'Erro',
        description: error.message || 'Não foi possível atualizar a senha. Tente novamente.',
        variant: 'destructive',
      });
    } else {
      setIsSuccess(true);
      toast({
        title: 'Senha Atualizada!',
        description: 'Sua senha foi redefinida com sucesso.',
      });
      
      setTimeout(() => {
        navigate('/');
      }, 2000);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background dark">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex dark">
      {/* Left side - Branding */}
      <div className="hidden lg:flex lg:w-1/2 bg-sidebar p-12 flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-lg font-bold text-primary-foreground">Tr</span>
            </div>
            <h1 className="text-3xl font-bold text-sidebar-foreground">
              SalesOps
            </h1>
          </div>
          <p className="mt-2 text-sidebar-foreground/70">
            Your complete sales management platform
          </p>
        </div>

        <div className="space-y-8">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-lg bg-sidebar-accent">
              <TrendingUp className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold text-sidebar-foreground">Track Performance</h3>
              <p className="text-sm text-sidebar-foreground/70">
                Monitor revenue, KPIs, and targets in real-time
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="p-3 rounded-lg bg-sidebar-accent">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold text-sidebar-foreground">Manage Teams</h3>
              <p className="text-sm text-sidebar-foreground/70">
                Assign reps, set expectations, and track commissions
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="p-3 rounded-lg bg-sidebar-accent">
              <Target className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold text-sidebar-foreground">Monthly Planning</h3>
              <p className="text-sm text-sidebar-foreground/70">
                Set goals, define strategy, and execute with precision
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="p-3 rounded-lg bg-sidebar-accent">
              <MessageSquare className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h3 className="font-semibold text-sidebar-foreground">AI Assistant</h3>
              <p className="text-sm text-sidebar-foreground/70">
                Get insights and guidance from your data
              </p>
            </div>
          </div>
        </div>

        <p className="text-sm text-sidebar-foreground/50">
          © 2024 SalesOps. All rights reserved.
        </p>
      </div>

      {/* Right side - Reset Password form */}
      <div className="flex-1 flex items-center justify-center p-8 bg-background">
        <Card className="w-full max-w-md border-border bg-card">
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 p-3 rounded-full bg-primary/10 w-fit">
              {isSuccess ? (
                <CheckCircle className="h-8 w-8 text-green-500" />
              ) : tokenError ? (
                <AlertTriangle className="h-8 w-8 text-amber-500" />
              ) : (
                <Lock className="h-8 w-8 text-primary" />
              )}
            </div>
            <CardTitle className="text-2xl font-bold text-foreground">
              {isSuccess ? 'Senha Atualizada!' : tokenError ? 'Link Inválido' : 'Redefinir Senha'}
            </CardTitle>
            <CardDescription className="text-muted-foreground">
              {isSuccess 
                ? 'Você será redirecionado para o login em instantes...'
                : tokenError
                ? tokenError
                : userEmail 
                ? `Definindo nova senha para ${userEmail}`
                : 'Digite sua nova senha abaixo'
              }
            </CardDescription>
          </CardHeader>
          <CardContent>
            {tokenError ? (
              <div className="text-center space-y-4">
                <p className="text-sm text-muted-foreground">
                  O link pode ter expirado ou já foi utilizado. Solicite um novo link ao administrador.
                </p>
                <Button 
                  variant="outline" 
                  onClick={() => navigate('/auth')}
                  className="w-full"
                >
                  Voltar para Login
                </Button>
              </div>
            ) : !isValidToken && !isSuccess ? (
              <div className="text-center space-y-4">
                <p className="text-muted-foreground">
                  Link de recuperação inválido ou expirado.
                </p>
                <Button 
                  variant="outline" 
                  onClick={() => navigate('/auth')}
                  className="w-full"
                >
                  Voltar para Login
                </Button>
              </div>
            ) : !isSuccess ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="password">Nova Senha</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    className="bg-background"
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirmar Senha</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={6}
                    className="bg-background"
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Atualizando...
                    </>
                  ) : (
                    'Definir Nova Senha'
                  )}
                </Button>
              </form>
            ) : (
              <div className="text-center">
                <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
