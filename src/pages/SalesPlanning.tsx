import { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { useClient, ALL_CLIENTS_ID } from '@/contexts/ClientContext';
import { PipelineSelector } from '@/components/sales-planning/shared/PipelineSelector';
import { RateWindowSelector } from '@/components/sales-planning/shared/RateWindowSelector';
import { FunnelStagesView } from '@/components/sales-planning/funnel/FunnelStagesView';
import { CohortsTab } from '@/components/sales-planning/cohorts/CohortsTab';
import { AccountsTab } from '@/components/sales-planning/accounts/AccountsTab';
import { TodayTab } from '@/components/sales-planning/today/TodayTab';
import { DashboardTab } from '@/components/sales-planning/dashboard/DashboardTab';
import { NextMonthPlanner } from '@/components/sales-planning/planner/NextMonthPlanner';
import { useClientPipelines } from '@/hooks/sales-planning/useClientPipelines';
import type { RateWindow } from '@/hooks/sales-planning/useCalculatedRates';

export default function SalesPlanning() {
  const { selectedClient } = useClient();
  const clientId = selectedClient && selectedClient.id !== ALL_CLIENTS_ID ? selectedClient.id : null;
  const { data: pipelines = [] } = useClientPipelines(clientId);
  const [pipelineId, setPipelineId] = useState<string | null>(null);
  const [window, setWindow] = useState<RateWindow>('90d');
  const [tab, setTab] = useState('dashboard');

  // Auto-select first pipeline
  useEffect(() => {
    if (!pipelineId && pipelines.length > 0) {
      setPipelineId(pipelines[0].pipedrive_id);
    }
  }, [pipelines, pipelineId]);

  // Reset on client change
  useEffect(() => {
    setPipelineId(null);
  }, [clientId]);

  if (!clientId) {
    return (
      <AppLayout>
        <Card>
          <CardContent className="py-16 text-center text-muted-foreground">
            <p className="font-medium">Selecione um cliente específico para usar o Planejamento de Vendas.</p>
            <p className="text-xs mt-2">Esta página não funciona com a visão "All Clients".</p>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-2xl font-bold">Planejamento de Vendas</h1>
            <p className="text-sm text-muted-foreground">
              Estruturar metas a partir do funil real · taxas esperadas vs realizadas · safras
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PipelineSelector clientId={clientId} value={pipelineId} onChange={setPipelineId} />
            <RateWindowSelector value={window} onChange={setWindow} />
          </div>
        </div>

        {!pipelineId ? (
          <Card>
            <CardContent className="py-16 text-center text-muted-foreground">
              <p>Selecione um pipeline.</p>
            </CardContent>
          </Card>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
              <TabsTrigger value="planner">Estruturar meta</TabsTrigger>
              <TabsTrigger value="funnel">Funil</TabsTrigger>
              <TabsTrigger value="cohorts">Safras</TabsTrigger>
              <TabsTrigger value="accounts">Contas</TabsTrigger>
              <TabsTrigger value="today">Hoje</TabsTrigger>
            </TabsList>
            <TabsContent value="dashboard" className="mt-4">
              <DashboardTab clientId={clientId} pipelineId={pipelineId} />
            </TabsContent>
            <TabsContent value="planner" className="mt-4">
              <NextMonthPlanner
                clientId={clientId}
                pipelineId={pipelineId}
                window={window}
                currency={selectedClient?.currency ?? null}
              />
            </TabsContent>
            <TabsContent value="funnel" className="mt-4">
              <FunnelStagesView clientId={clientId} pipelineId={pipelineId} window={window} />
            </TabsContent>
            <TabsContent value="cohorts" className="mt-4">
              <CohortsTab clientId={clientId} pipelineId={pipelineId} />
            </TabsContent>
            <TabsContent value="accounts" className="mt-4">
              <AccountsTab clientId={clientId} pipelineId={pipelineId} />
            </TabsContent>
            <TabsContent value="today" className="mt-4">
              <TodayTab clientId={clientId} pipelineId={pipelineId} />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </AppLayout>
  );
}
