import { Navigate } from 'react-router-dom';
import { useUrlTab } from '@/hooks/useUrlState';
import AppLayout from '@/components/layout/AppLayout';
import { useAuth } from '@/contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Users, FileText, Receipt, BarChart3, Calculator, Award, Building2 } from 'lucide-react';
import { PersonnelCostsTab } from '@/components/financial/PersonnelCostsTab';
import { ClientDRETab } from '@/components/financial/ClientDRETab';
import { TaxesTab } from '@/components/financial/TaxesTab';
import { TransactionsTab } from '@/components/financial/TransactionsTab';
import { FinancialDocumentsTab } from '@/components/financial/FinancialDocumentsTab';
import { ReportsTab } from '@/components/financial/ReportsTab';
import { CommissionDetailsTab } from '@/components/financial/CommissionDetailsTab';

export default function Financial() {
  const { effectiveIsOwner, isLoading } = useAuth();
  const [activeTab, setActiveTab] = useUrlTab('personnel');

  // Financeiro é exclusivo do owner — custos, folha, impostos e DRE por cliente.
  const hasAccess = effectiveIsOwner;

  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      </AppLayout>
    );
  }

  if (!hasAccess) {
    return <Navigate to="/" replace />;
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground">Financeiro</h1>
          <p className="text-muted-foreground">Gestão financeira completa</p>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid w-full grid-cols-7 lg:w-auto lg:inline-flex">
            <TabsTrigger value="clients" className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              <span className="hidden sm:inline">DRE por Cliente</span>
            </TabsTrigger>
            <TabsTrigger value="personnel" className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Pessoal</span>
            </TabsTrigger>
            <TabsTrigger value="commissions" className="flex items-center gap-2">
              <Award className="h-4 w-4" />
              {/* O valor da aba segue 'commissions' de propósito: é o que vai
                  para a URL e está em links já compartilhados. */}
              <span className="hidden sm:inline">Pagamentos</span>
            </TabsTrigger>
            <TabsTrigger value="taxes" className="flex items-center gap-2">
              <Calculator className="h-4 w-4" />
              <span className="hidden sm:inline">Impostos</span>
            </TabsTrigger>
            <TabsTrigger value="transactions" className="flex items-center gap-2">
              <Receipt className="h-4 w-4" />
              <span className="hidden sm:inline">Transações</span>
            </TabsTrigger>
            <TabsTrigger value="documents" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              <span className="hidden sm:inline">Documentos</span>
            </TabsTrigger>
            <TabsTrigger value="reports" className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4" />
              <span className="hidden sm:inline">Relatórios</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="clients">
            <ClientDRETab />
          </TabsContent>

          <TabsContent value="personnel">
            <PersonnelCostsTab />
          </TabsContent>

          <TabsContent value="commissions">
            <CommissionDetailsTab />
          </TabsContent>

          <TabsContent value="taxes">
            <TaxesTab />
          </TabsContent>

          <TabsContent value="transactions">
            <TransactionsTab />
          </TabsContent>

          <TabsContent value="documents">
            <FinancialDocumentsTab />
          </TabsContent>

          <TabsContent value="reports">
            <ReportsTab />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
