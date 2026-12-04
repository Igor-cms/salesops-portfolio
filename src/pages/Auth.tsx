import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { Loader2, TrendingUp, Users, Target, MessageSquare } from 'lucide-react';
import { z } from 'zod';

const emailSchema = z.string().email('Invalid email address');
const passwordSchema = z.string().min(6, 'Password must be at least 6 characters');

type SalesOpsWindow = Window & {
  __salesopsLovablePreviewSearch?: string;
  __lovableClearCacheAndReload?: () => void;
};

type NavigatorWithConnection = Navigator & {
  connection?: { effectiveType?: string };
};

function homeWithPreviewSearch() {
  const source = new URLSearchParams(window.location.search);
  const preserved = new URLSearchParams();
  source.forEach((value, key) => {
    if (key.startsWith('__lovable_')) preserved.set(key, value);
  });
  const search = preserved.toString();
  if (search) return `/?${search}`;

  const previewSearch = (window as SalesOpsWindow).__salesopsLovablePreviewSearch
    || sessionStorage.getItem('salesops:lovable-preview-search')
    || '';
  return `/${previewSearch}`;
}

function getSafeRedirect(searchParams: URLSearchParams) {
  const redirectTo = searchParams.get('redirectTo');
  if (
    redirectTo &&
    redirectTo.startsWith('/') &&
    !redirectTo.startsWith('//') &&
    !redirectTo.startsWith('/auth')
  ) {
    return redirectTo;
  }
  return homeWithPreviewSearch();
}

function isLovablePreview() {
  return Boolean((window as SalesOpsWindow).__salesopsLovablePreviewSearch || sessionStorage.getItem('salesops:lovable-preview-search'));
}

export default function Auth() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, signIn, signUp, isLoading } = useAuth();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [signupPhone, setSignupPhone] = useState('');

  useEffect(() => {
    if (user && !isLoading) {
      if (isLovablePreview()) return;
      navigate(getSafeRedirect(searchParams), { replace: true });
    }
  }, [user, isLoading, navigate, searchParams]);

  // Show explicit message if AuthContext flagged the account as deactivated
  useEffect(() => {
    try {
      if (sessionStorage.getItem('auth:deactivated') === '1') {
        sessionStorage.removeItem('auth:deactivated');
        toast({
          title: 'Conta desativada',
          description: 'Sua conta está desativada. Fale com o administrador.',
          variant: 'destructive',
        });
      }
    } catch {
      // Session storage can be unavailable in restricted browser contexts.
    }
  }, [toast]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      emailSchema.parse(loginEmail);
      passwordSchema.parse(loginPassword);
    } catch (err) {
      if (err instanceof z.ZodError) {
        toast({
          title: 'Validation Error',
          description: err.errors[0].message,
          variant: 'destructive',
        });
        return;
      }
    }

    setIsSubmitting(true);
    let error: Error | null = null;
    try {
      const result = await signIn(loginEmail, loginPassword);
      error = result.error;
    } catch (ex) {
      error = ex as Error;
    }
    setIsSubmitting(false);

    if (error) {
      const msg = (error.message || '').toLowerCase();
      const isFetchFailure =
        msg.includes('failed to fetch') ||
        msg.includes('networkerror') ||
        msg.includes('load failed');

      // Telemetry to help diagnose env-specific failures (SW / extension / network)
      console.error('[auth] signIn failed', {
        message: error.message,
        cause: (error as Error & { cause?: unknown }).cause,
        userAgent: navigator.userAgent,
        online: navigator.onLine,
        connection: (navigator as NavigatorWithConnection).connection?.effectiveType,
        url: window.location.href,
      });

      if (isFetchFailure) {
        const recoveryKey = 'auth:recoveryAttempted';
        const alreadyTried = sessionStorage.getItem(recoveryKey) === '1';
        if (!alreadyTried) {
          sessionStorage.setItem(recoveryKey, '1');
          toast({
            title: 'Erro de conexão',
            description: 'Limpando cache e tentando novamente…',
            variant: 'destructive',
          });
          // Auto-recover: clear caches/SW and reload once
          if (typeof (window as SalesOpsWindow).__lovableClearCacheAndReload === 'function') {
            (window as SalesOpsWindow).__lovableClearCacheAndReload?.();
          } else {
            window.location.reload();
          }
          return;
        }
        toast({
          title: 'Falha de rede',
          description:
            'Não foi possível conectar ao servidor. Verifique sua rede, desative extensões (AdBlock/antivírus) ou tente outro navegador.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Login Failed',
          description: error.message === 'Invalid login credentials'
            ? 'Invalid email or password. Please try again.'
            : error.message,
          variant: 'destructive',
        });
      }
    } else {
      try {
        sessionStorage.removeItem('auth:recoveryAttempted');
      } catch {
        // Session storage can be unavailable in restricted browser contexts.
      }
      toast({
        title: 'Welcome back!',
        description: 'You have successfully logged in.',
      });
      navigate(getSafeRedirect(searchParams), { replace: true });
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      emailSchema.parse(signupEmail);
      passwordSchema.parse(signupPassword);
      if (!signupName.trim()) {
        throw new Error('Please enter your full name');
      }
    } catch (err) {
      toast({
        title: 'Validation Error',
        description: err instanceof z.ZodError ? err.errors[0].message : (err as Error).message,
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    const { error } = await signUp(signupEmail, signupPassword, signupName, signupPhone);
    setIsSubmitting(false);

    if (error) {
      if (error.message.includes('already registered')) {
        toast({
          title: 'Account Exists',
          description: 'This email is already registered. Please login instead.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Signup Failed',
          description: error.message,
          variant: 'destructive',
        });
      }
    } else {
      toast({
        title: 'Account Created!',
        description: 'Welcome to Sales Agency Hub. Your account is ready.',
      });
      navigate(getSafeRedirect(searchParams), { replace: true });
    }
  };

  if (isLoading && user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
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

      {/* Right side - Auth forms */}
      <div className="flex-1 flex items-center justify-center p-8 bg-background">
        <Card className="w-full max-w-md border-border bg-card">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl font-bold text-foreground">Welcome</CardTitle>
            <CardDescription className="text-muted-foreground">
              Sign in to your account or create a new one
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="login" className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-6">
                <TabsTrigger value="login">Login</TabsTrigger>
                <TabsTrigger value="signup">Sign Up</TabsTrigger>
              </TabsList>

              <TabsContent value="login">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="login-email">Email</Label>
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="you@example.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      required
                      className="bg-background"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="login-password">Password</Label>
                    <Input
                      id="login-password"
                      type="password"
                      placeholder="••••••••"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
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
                        Signing in...
                      </>
                    ) : (
                      'Sign In'
                    )}
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signup">
                <form onSubmit={handleSignup} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="signup-name">Full Name</Label>
                    <Input
                      id="signup-name"
                      type="text"
                      placeholder="John Doe"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      required
                      className="bg-background"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signup-email">Email</Label>
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="you@example.com"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      required
                      className="bg-background"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signup-phone">
                      Telefone <span className="text-muted-foreground">(opcional)</span>
                    </Label>
                    <Input
                      id="signup-phone"
                      type="tel"
                      inputMode="tel"
                      placeholder="(31) 99999-9999"
                      value={signupPhone}
                      onChange={(e) => setSignupPhone(e.target.value)}
                      maxLength={25}
                      className="bg-background"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Usado para falar com você sobre documentos e contratos.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="signup-password">Password</Label>
                    <Input
                      id="signup-password"
                      type="password"
                      placeholder="••••••••"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      required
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
                        Creating account...
                      </>
                    ) : (
                      'Create Account'
                    )}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
