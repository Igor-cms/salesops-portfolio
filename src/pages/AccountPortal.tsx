import { useState } from 'react';
import ClientPortalLayout from '@/components/layout/ClientPortalLayout';
import { useClient } from '@/contexts/ClientContext';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Eye, EyeOff, LayoutGrid } from 'lucide-react';
import { useClientPortalSections } from '@/hooks/useAccountPortal';
import PortalLayoutEditor from '@/components/account-portal/PortalLayoutEditor';
import PortalStrategyFocusSection from '@/components/account-portal/PortalStrategyFocusSection';
import PortalRevenueTargetSection from '@/components/account-portal/PortalRevenueTargetSection';
import PortalWinsGapsSection from '@/components/account-portal/PortalWinsGapsSection';
import PortalOrdersSection from '@/components/account-portal/PortalOrdersSection';
import PortalPlanSection from '@/components/account-portal/PortalPlanSection';
import PortalMetricsSection from '@/components/account-portal/PortalMetricsSection';
import PortalWeeklyLeadsSection from '@/components/account-portal/PortalWeeklyLeadsSection';
import PortalMeetingsChartSection from '@/components/account-portal/PortalMeetingsChartSection';
import PortalFunnelSection from '@/components/account-portal/PortalFunnelSection';
import PortalLastMeetingSection from '@/components/account-portal/PortalLastMeetingSection';
import PortalMeetingHistorySection from '@/components/account-portal/PortalMeetingHistorySection';
import PortalCommercialSection from '@/components/account-portal/PortalCommercialSection';
import PortalOffersSection from '@/components/account-portal/PortalOffersSection';
import PortalAgreementsSection from '@/components/account-portal/PortalAgreementsSection';
import PortalSupportSection from '@/components/account-portal/PortalSupportSection';

/**
 * Account Portal (client-facing) — single curated page shared between SalesOps and
 * the client (roaster). The page is in English for the end client.
 *
 * A ORDEM e a VISIBILIDADE dos blocos vêm de client_portal_sections (registry em
 * src/lib/accountPortalSections.ts): a equipe arrasta/esconde no "Layout do
 * portal" e o cliente passa a ver exatamente isso. Blocos escondidos somem para
 * o cliente; para a equipe, aparecem esmaecidos com a tarja "escondido do
 * cliente" — fora do preview.
 *
 * A equipe (isStaff) ganha controles de edição. "Ver como cliente" força o modo
 * cliente (effectiveStaff=false): some toda edição, os blocos escondidos somem
 * de fato e cada seção mostra o que o cliente externo veria.
 */
export default function AccountPortal() {
  const { selectedClient, isLoading } = useClient();
  const { isManager, isSalesRep } = useAuth();
  const isStaff = isManager || isSalesRep;
  const [previewAsClient, setPreviewAsClient] = useState(false);
  const [editingLayout, setEditingLayout] = useState(false);
  const effectiveStaff = isStaff && !previewAsClient;

  const { sections, setVisible, reorder } = useClientPortalSections(selectedClient?.id);

  if (isLoading) {
    return (
      <ClientPortalLayout>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </ClientPortalLayout>
    );
  }

  if (!selectedClient) {
    return (
      <ClientPortalLayout>
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            No account available for this user.
          </CardContent>
        </Card>
      </ClientPortalLayout>
    );
  }

  const clientId = selectedClient.id;
  const currency = selectedClient.currency;

  // Cada bloco da página, por key do registry. Renderizado na ordem configurada.
  const renderSection = (key: string) => {
    switch (key) {
      case 'account_header':
        return (
          <div className="flex items-center gap-4">
            {selectedClient.logo_url ? (
              <img
                src={selectedClient.logo_url}
                alt={selectedClient.name}
                className="w-14 h-14 rounded-xl object-cover"
              />
            ) : (
              <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center">
                <span className="text-xl font-bold text-primary">{selectedClient.name.charAt(0)}</span>
              </div>
            )}
            <div>
              <h1 className="text-2xl font-bold">{selectedClient.name}</h1>
              <p className="text-sm text-muted-foreground">
                {[selectedClient.country, selectedClient.currency].filter(Boolean).join(' · ') ||
                  'Account overview'}
              </p>
            </div>
          </div>
        );
      case 'strategy_focus':
        return <PortalStrategyFocusSection clientId={clientId} isStaff={effectiveStaff} />;
      case 'revenue_target':
        return <PortalRevenueTargetSection clientId={clientId} currency={currency} isStaff={effectiveStaff} />;
      case 'wins_gaps':
        return <PortalWinsGapsSection clientId={clientId} isStaff={effectiveStaff} />;
      case 'orders_list':
        return <PortalOrdersSection clientId={clientId} currency={currency} isStaff={effectiveStaff} />;
      case 'plan_next':
        return <PortalPlanSection clientId={clientId} isStaff={effectiveStaff} />;
      case 'metrics':
        return <PortalMetricsSection clientId={clientId} currency={currency} isStaff={effectiveStaff} />;
      case 'weekly_leads':
        return <PortalWeeklyLeadsSection clientId={clientId} />;
      case 'meetings_chart':
        return <PortalMeetingsChartSection clientId={clientId} />;
      case 'funnel':
        return <PortalFunnelSection clientId={clientId} currency={currency} />;
      case 'last_meeting':
        return <PortalLastMeetingSection clientId={clientId} isStaff={effectiveStaff} />;
      case 'meeting_history':
        return <PortalMeetingHistorySection clientId={clientId} isStaff={effectiveStaff} />;
      case 'agreements':
        return <PortalAgreementsSection clientId={clientId} isStaff={effectiveStaff} />;
      case 'commercial':
        return <PortalCommercialSection clientId={clientId} currency={currency} isStaff={effectiveStaff} />;
      case 'offers':
        return <PortalOffersSection clientId={clientId} isStaff={effectiveStaff} />;
      case 'support':
        return <PortalSupportSection clientId={clientId} isStaff={effectiveStaff} />;
      default:
        return null;
    }
  };

  // Cliente (e preview) veem só o que está visível; a equipe vê tudo, com os
  // escondidos marcados, para saber o que está fora do ar sem trocar de tela.
  const visibleSections = effectiveStaff ? sections : sections.filter((s) => s.visible);

  return (
    <ClientPortalLayout>
      {/* Barra da equipe: editar layout + ver como cliente */}
      {isStaff && (
        <div
          className={
            previewAsClient
              ? 'flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2'
              : 'flex items-center justify-end gap-2'
          }
        >
          {previewAsClient && (
            <p className="flex items-center gap-2 text-sm text-amber-300">
              <Eye className="h-4 w-4" />
              Você está vendo o portal exatamente como o cliente vê (modo leitura).
            </p>
          )}
          {!previewAsClient && (
            <Button
              variant={editingLayout ? 'default' : 'outline'}
              size="sm"
              onClick={() => setEditingLayout((e) => !e)}
              className="gap-2 shrink-0"
            >
              <LayoutGrid className="h-4 w-4" />
              {editingLayout ? 'Concluir layout' : 'Editar layout'}
            </Button>
          )}
          <Button
            variant={previewAsClient ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setPreviewAsClient((p) => !p);
              setEditingLayout(false);
            }}
            className="gap-2 shrink-0"
          >
            {previewAsClient ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {previewAsClient ? 'Sair do preview' : 'Ver como cliente'}
          </Button>
        </div>
      )}

      {editingLayout && effectiveStaff && (
        <PortalLayoutEditor
          sections={sections}
          onToggle={(key, visible) => setVisible.mutate({ key, visible })}
          onReorder={(ordered) => reorder.mutate(ordered)}
        />
      )}

      {visibleSections.map((s) => {
        const content = renderSection(s.key);
        if (!content) return null;
        // Para a equipe, bloco escondido aparece esmaecido e etiquetado.
        if (effectiveStaff && !s.visible) {
          return (
            <div key={s.key} className="relative rounded-lg border border-dashed p-3 opacity-60">
              <span className="absolute -top-2 left-3 rounded bg-background px-1.5 text-[10px] font-medium text-muted-foreground">
                escondido do cliente
              </span>
              {content}
            </div>
          );
        }
        return <div key={s.key}>{content}</div>;
      })}
    </ClientPortalLayout>
  );
}
