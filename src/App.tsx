import { lazy, Suspense, useEffect, useState } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ClientProvider } from "@/contexts/ClientContext";
import { ViewAsProvider } from "@/contexts/ViewAsContext";
import { Loader2 } from "lucide-react";

// Eager: auth/landing routes (needed for first paint)
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import NotFound from "./pages/NotFound";
import PendingApproval from "./pages/PendingApproval";

// Lazy: everything else (code-split per route to shrink initial bundle)
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Clients = lazy(() => import("./pages/Clients"));
const Tasks = lazy(() => import("./pages/Tasks"));
const Planning = lazy(() => import("./pages/Planning"));
const Team = lazy(() => import("./pages/Team"));
const Chat = lazy(() => import("./pages/Chat"));
const Pipeline = lazy(() => import("./pages/Pipeline"));
const Commissions = lazy(() => import("./pages/Commissions"));
const Settings = lazy(() => import("./pages/Settings"));
const Calendar = lazy(() => import("./pages/Calendar"));
const Goals = lazy(() => import("./pages/Goals"));
const CheckinLogs = lazy(() => import("./pages/CheckinLogs"));
const DailyMeeting = lazy(() => import("./pages/DailyMeeting"));
const MyImpediments = lazy(() => import("./pages/MyImpediments"));
const WeeklyReview = lazy(() => import("./pages/WeeklyReview"));
const SalesCanvas = lazy(() => import("./pages/SalesCanvas"));
const Copilot = lazy(() => import("./pages/Copilot"));
const CopilotQuality = lazy(() => import("./pages/CopilotQuality"));
const CopilotPrompts = lazy(() => import("./pages/CopilotPrompts"));
// Rota /pdi mantida: há links salvos e a página Team navega para /pdi/:id.
const PDI = lazy(() => import("./pages/PersonalArea"));
const Documents = lazy(() => import("./pages/Documents"));
const Financial = lazy(() => import("./pages/Financial"));
const Meetings = lazy(() => import("./pages/Meetings"));
const MeetingMetrics = lazy(() => import("./pages/MeetingMetrics"));
const MeetingNotes = lazy(() => import("./pages/MeetingNotes"));
const Sales = lazy(() => import("./pages/Sales"));
const SalesPresentation = lazy(() => import("./pages/SalesPresentation"));
const SalesPlanning = lazy(() => import("./pages/SalesPlanning"));
const AccountPortal = lazy(() => import("./pages/AccountPortal"));
const ProjectsHub = lazy(() => import("./pages/ProjectsHub"));
const SupportKanban = lazy(() => import("./pages/SupportKanban"));

// Cache padrão: voltar a uma página reusa o que já foi carregado (2 min) em vez
// de refazer todas as queries, e trocar de aba/janela não dispara refetch.
// Mutations continuam atualizando na hora via invalidateQueries.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

function getLovablePreviewSearch() {
  const source = new URLSearchParams(window.location.search);
  const preserved = new URLSearchParams();
  source.forEach((value, key) => {
    if (key.startsWith("__lovable_")) preserved.set(key, value);
  });
  const search = preserved.toString();
  if (search) return `?${search}`;

  return (window as Window & { __salesopsLovablePreviewSearch?: string }).__salesopsLovablePreviewSearch
    || sessionStorage.getItem('salesops:lovable-preview-search')
    || "";
}

function isLovablePreview() {
  return Boolean(getLovablePreviewSearch());
}

function authPathWithRedirect(pathname: string, search: string, hash: string) {
  const previewSearch = getLovablePreviewSearch();
  const authParams = new URLSearchParams(previewSearch.startsWith('?') ? previewSearch.slice(1) : previewSearch);
  authParams.set('redirectTo', `${pathname}${search}${hash}`);
  return `/auth?${authParams.toString()}`;
}

function RouteFallback() {
  const location = useLocation();
  const [shouldRedirect, setShouldRedirect] = useState(false);

  useEffect(() => {
    if (location.pathname === '/auth' || location.pathname === '/reset-password') {
      setShouldRedirect(false);
      return;
    }

    const timeoutId = window.setTimeout(() => setShouldRedirect(true), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [location.pathname]);

  if (shouldRedirect) {
    return <Navigate to={authPathWithRedirect(location.pathname, location.search, location.hash)} replace />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background dark">
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Carregando...</p>
      </div>
    </div>
  );
}

function useAuthLoadingTimeout(isLoading: boolean, timeoutMs = 3000) {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setTimedOut(false);
      return;
    }

    const timeoutId = window.setTimeout(() => setTimedOut(true), timeoutMs);
    return () => window.clearTimeout(timeoutId);
  }, [isLoading, timeoutMs]);

  return timedOut;
}

function ProtectedRoute({ children, allowClient = false }: { children: React.ReactNode; allowClient?: boolean }) {
  const { user, isLoading, isApproved, isClient, isManager, isSalesRep } = useAuth();
  const location = useLocation();
  const authTimedOut = useAuthLoadingTimeout(isLoading);

  if (isLoading && !authTimedOut) {
    return <RouteFallback />;
  }

  if (!user) {
    if (isLovablePreview()) return <Auth />;
    return <Navigate to={authPathWithRedirect(location.pathname, location.search, location.hash)} replace />;
  }

  if (!isApproved) {
    if (isLovablePreview()) return <PendingApproval />;
    return <Navigate to={`/pending-approval${getLovablePreviewSearch()}`} replace />;
  }

  // Cliente externo (roasteria) só pode ver o Painel da Conta. Qualquer outra
  // rota interna o redireciona para /painel.
  const isExternalClient = isClient && !isManager && !isSalesRep;
  if (isExternalClient && !allowClient) {
    return <Navigate to={`/painel${getLovablePreviewSearch()}`} replace />;
  }

  return <>{children}</>;
}

function PendingRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading, isApproved } = useAuth();
  const authTimedOut = useAuthLoadingTimeout(isLoading);

  if (isLoading && !authTimedOut) {
    return <RouteFallback />;
  }

  if (!user) {
    return <Navigate to={authPathWithRedirect(window.location.pathname, window.location.search, window.location.hash)} replace />;
  }

  if (isApproved) {
    if (isLovablePreview()) return <Dashboard />;
    return <Navigate to={`/${getLovablePreviewSearch()}`} replace />;
  }

  return <>{children}</>;
}

function AuthRoute() {
  const { user, isLoading, isApproved } = useAuth();
  const authTimedOut = useAuthLoadingTimeout(isLoading);

  if (isLoading && !authTimedOut) {
    return <RouteFallback />;
  }

  if (isLovablePreview() && user) {
    return isApproved ? <Dashboard /> : <PendingApproval />;
  }

  return <Auth />;
}

function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/auth" element={<AuthRoute />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/clients" element={<ProtectedRoute><Clients /></ProtectedRoute>} />
        <Route path="/tasks" element={<ProtectedRoute><Tasks /></ProtectedRoute>} />
        <Route path="/planning" element={<ProtectedRoute><Planning /></ProtectedRoute>} />
        <Route path="/team" element={<ProtectedRoute><Team /></ProtectedRoute>} />
        <Route path="/chat" element={<ProtectedRoute><Chat /></ProtectedRoute>} />
        <Route path="/pipeline" element={<ProtectedRoute><Pipeline /></ProtectedRoute>} />
        <Route path="/copiloto" element={<ProtectedRoute><Copilot /></ProtectedRoute>} />
        <Route path="/copiloto/qualidade" element={<ProtectedRoute><CopilotQuality /></ProtectedRoute>} />
        <Route path="/copiloto/prompts" element={<ProtectedRoute><CopilotPrompts /></ProtectedRoute>} />
        <Route path="/commissions" element={<ProtectedRoute><Commissions /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="/calendar" element={<ProtectedRoute><Calendar /></ProtectedRoute>} />
        <Route path="/goals" element={<ProtectedRoute><Goals /></ProtectedRoute>} />
        <Route path="/checkin-logs" element={<ProtectedRoute><CheckinLogs /></ProtectedRoute>} />
        <Route path="/daily-meeting" element={<ProtectedRoute><DailyMeeting /></ProtectedRoute>} />
        <Route path="/my-impediments" element={<ProtectedRoute><MyImpediments /></ProtectedRoute>} />
        <Route path="/weekly-review" element={<ProtectedRoute><WeeklyReview /></ProtectedRoute>} />
        <Route path="/sales-canvas" element={<ProtectedRoute><SalesCanvas /></ProtectedRoute>} />
        {/* Estratégia Anual aposentada (docs/simplificacao-navegacao.md) */}
        <Route path="/annual-strategy" element={<Navigate to="/meeting-metrics" replace />} />
        <Route path="/pdi/:userId?" element={<ProtectedRoute><PDI /></ProtectedRoute>} />
        <Route path="/documents" element={<ProtectedRoute><Documents /></ProtectedRoute>} />
        <Route path="/financial" element={<ProtectedRoute><Financial /></ProtectedRoute>} />
        <Route path="/meetings" element={<ProtectedRoute><Meetings /></ProtectedRoute>} />
        <Route path="/meeting-metrics" element={<ProtectedRoute><MeetingMetrics /></ProtectedRoute>} />
        <Route path="/meeting-notes" element={<ProtectedRoute><MeetingNotes /></ProtectedRoute>} />
        <Route path="/sales" element={<ProtectedRoute><Sales /></ProtectedRoute>} />
        <Route path="/pending-approval" element={<PendingRoute><PendingApproval /></PendingRoute>} />
        <Route path="/sales-presentation" element={<ProtectedRoute><SalesPresentation /></ProtectedRoute>} />
        {/* Execução Estratégica aposentada — metas agora nas Métricas (Fase 2) */}
        <Route path="/strategy-execution" element={<Navigate to="/meeting-metrics" replace />} />
        <Route path="/sales-planning" element={<ProtectedRoute><SalesPlanning /></ProtectedRoute>} />
        <Route path="/painel" element={<ProtectedRoute allowClient><AccountPortal /></ProtectedRoute>} />
        {/* Radar de iniciativas internas; a página redireciona quem não é developer. */}
        <Route path="/projetos" element={<ProtectedRoute><ProjectsHub /></ProtectedRoute>} />
        <Route path="/suporte" element={<ProtectedRoute><SupportKanban /></ProtectedRoute>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <ViewAsProvider>
        <AuthProvider>
          <ClientProvider>
            <TooltipProvider>
              <div className="dark">
                <Toaster />
                <Sonner />
                <AppRoutes />
              </div>
            </TooltipProvider>
          </ClientProvider>
        </AuthProvider>
      </ViewAsProvider>
    </BrowserRouter>
  </QueryClientProvider>
);

export default App;
