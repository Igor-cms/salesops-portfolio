import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Plus, FileText, FileCheck, Receipt, Users, Building2, 
  Download, Trash2, Eye, Calendar, Search, File, ClipboardList, CreditCard
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import {
  FinancialDocumentUploadDialog,
  isFinancialDocumentType,
  type FinancialDocumentType,
} from './FinancialDocumentUploadDialog';
import { DocumentRequirementsPanel } from './DocumentRequirementsPanel';
import { format, parseISO, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Input } from '@/components/ui/input';
import { DriveSyncCard } from '@/components/financial/DriveSyncCard';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { getErrorMessage, type FinancialDatabase } from './financialDatabase';

interface FinancialDocument {
  id: string;
  type: 'nota_fiscal' | 'contrato_trabalho' | 'invoice' | 'recibo' | 'outros' | 'comprovante_pagamento';
  name: string;
  description: string | null;
  /** Nulo quando o documento é um link (ver external_url). */
  file_path: string | null;
  /** URL externa, quando o comprovante é link em vez de arquivo. */
  external_url?: string | null;
  file_type: string | null;
  file_size: number | null;
  reference_month: string | null;
  user_id: string | null;
  client_id: string | null;
  created_by: string | null;
  created_at: string;
  profile?: { full_name: string | null } | null;
  client?: { name: string } | null;
}

interface DocumentRequirement {
  id: string;
  entity_type: 'client' | 'employee';
  document_type: string;
  frequency: 'monthly' | 'once';
  is_active: boolean;
}

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  /** Vem do banco como texto ('true'/'false') e às vezes nulo. */
  is_active?: string | boolean | null;
  created_at?: string | null;
  /** Telefone informado pela própria pessoa no cadastro. */
  phone?: string | null;
}

interface ContractDraftSummary {
  profile_id: string;
  data_inicio: string | null;
  contract_type: string | null;
  telefone: string | null;
  pj_data_abertura: string | null;
}

interface UserRoleRow {
  user_id: string;
  role: string;
}

// contract_drafts e profiles.phone ainda não estão no types.ts gerado.
const db = supabase as unknown as FinancialDatabase;

/** Nulo conta como ativo — mesma regra da ficha da pessoa. */
const isActiveProfile = (p: Profile) => p.is_active !== false && p.is_active !== 'false';

interface Client {
  id: string;
  name: string;
}

const TYPE_LABELS: Record<string, string> = {
  nota_fiscal: 'Nota Fiscal',
  contrato_trabalho: 'Contrato Trabalhista',
  comprovante_pagamento: 'Comprovante de Pagamento',
  invoice: 'Invoice',
  recibo: 'Recibo',
  outros: 'Outros',
};

const TYPE_ICONS: Record<string, typeof FileText> = {
  nota_fiscal: Receipt,
  contrato_trabalho: FileCheck,
  comprovante_pagamento: CreditCard,
  invoice: FileText,
  recibo: File,
  outros: File,
};

export function FinancialDocumentsTab() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<FinancialDocument[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [clientAccountIds, setClientAccountIds] = useState<Set<string>>(new Set());
  const [ownerAccountIds, setOwnerAccountIds] = useState<Set<string>>(new Set());
  const [entryDates, setEntryDates] = useState<Record<string, string | null>>({});
  const [pjOpenDates, setPjOpenDates] = useState<Record<string, string | null>>({});
  const [phones, setPhones] = useState<Record<string, string | null>>({});
  // Vínculo por pessoa: nota fiscal só é assunto de quem é PJ.
  const [contractTypes, setContractTypes] = useState<Record<string, string | null>>({});
  const [clients, setClients] = useState<Client[]>([]);
  const [requirements, setRequirements] = useState<DocumentRequirement[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [docToDelete, setDocToDelete] = useState<FinancialDocument | null>(null);
  const [activeDocType, setActiveDocType] = useState('visao_geral');
  const [searchTerm, setSearchTerm] = useState('');
  
  // Pre-fill state for upload dialog
  const [uploadPrefill, setUploadPrefill] = useState<{
    type: string;
    entityType: 'client' | 'employee';
    entityId: string;
    month: Date;
  } | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  // `silent` recarrega sem passar pelo spinner. Sem isso, a aba inteira vira
  // um spinner por um instante, o painel de pendências desmonta e leva junto o
  // estado de qual ficha está aberta — o modal simplesmente sumia da tela
  // quando o admin anexava um documento por dentro dele.
  const fetchData = async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true);
    try {
      // Fetch documents with related data
      const { data: docsData, error: docsError } = await supabase
        .from('financial_documents')
        .select('*')
        .order('created_at', { ascending: false });

      if (docsError) throw docsError;
      setDocuments((docsData || []) as FinancialDocument[]);

      // Fetch profiles for the dialog
      // Via `db`: profiles.phone é coluna nova e ainda não está no types.ts
      // gerado, o que faria o select inteiro falhar na checagem de tipos.
      const { data: profilesData, error: profilesError } = await db
        .from<Profile>('profiles')
        .select('id, full_name, email, is_active, created_at, phone')
        .eq('is_approved', true)
        .order('full_name');

      if (profilesError) throw profilesError;
      setProfiles(profilesData || []);

      // Data de entrada: é ela que diz quais competências de NF são esperadas.
      // A ficha manda; sem ela, cai no created_at do perfil — mesma regra que a
      // ficha da pessoa já aplica.
      const { data: draftsData } = await db
        .from<ContractDraftSummary>('contract_drafts')
        .select('profile_id, data_inicio, contract_type, telefone, pj_data_abertura');

      const entradas: Record<string, string | null> = {};
      for (const p of profilesData || []) {
        entradas[p.id] = p.created_at ? String(p.created_at).slice(0, 10) : null;
      }
      const vinculos: Record<string, string | null> = {};
      // Base é o telefone que a pessoa informou no cadastro; o do Financeiro
      // sobrescreve, por ser o que foi conferido por quem cobra.
      const telefones: Record<string, string | null> = {};
      for (const p of profilesData || []) {
        telefones[p.id] = p.phone ?? null;
      }
      // Abertura do PJ: só a nota fiscal usa. Contrato e comprovante continuam
      // ancorados na entrada.
      const aberturasPj: Record<string, string | null> = {};
      for (const d of draftsData || []) {
        if (d.data_inicio) entradas[d.profile_id] = String(d.data_inicio).slice(0, 10);
        vinculos[d.profile_id] = d.contract_type ?? null;
        if (d.telefone) telefones[d.profile_id] = d.telefone;
        aberturasPj[d.profile_id] = d.pj_data_abertura
          ? String(d.pj_data_abertura).slice(0, 10)
          : null;
      }
      setPjOpenDates(aberturasPj);
      setEntryDates(entradas);
      setContractTypes(vinculos);
      setPhones(telefones);

      // Conta de portal de cliente é marcada pela role 'client' em user_roles
      // (criada pela edge function create-client-portal-user). É o que separa
      // um cliente de alguém do time — no perfil os dois são iguais.
      // Owner entra na mesma busca: o dono não entrega documento para a própria
      // empresa, então não faz sentido cobrá-lo no painel de pendências.
      const { data: roleRows, error: roleError } = await db
        .from<UserRoleRow>('user_roles')
        .select('user_id, role')
        .in('role', ['client', 'owner']);

      if (roleError) throw roleError;
      const rows = roleRows || [];
      setClientAccountIds(new Set(rows.filter((r) => r.role === 'client').map((r) => r.user_id)));
      setOwnerAccountIds(new Set(rows.filter((r) => r.role === 'owner').map((r) => r.user_id)));

      // Fetch clients for the dialog
      const { data: clientsData, error: clientsError } = await db
        .from<Client>('clients')
        .select('id, name')
        .eq('is_active', true)
        .order('name');

      if (clientsError) throw clientsError;
      setClients(clientsData || []);

      // Fetch document requirements
      const { data: requirementsData, error: requirementsError } = await db
        .from<DocumentRequirement>('document_requirements')
        .select('*')
        .eq('is_active', true);

      if (requirementsError) throw requirementsError;
      setRequirements(requirementsData || []);

    } catch (error: unknown) {
      toast({
        title: 'Erro ao carregar dados',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = (doc: FinancialDocument) => {
    setDocToDelete(doc);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!docToDelete) return;

    try {
      // Delete from storage. Link não tem arquivo no bucket.
      if (docToDelete.file_path) {
        const { error: storageError } = await supabase.storage
          .from('financial-documents')
          .remove([docToDelete.file_path]);

        if (storageError) {
          console.error('Storage delete error:', storageError);
        }
      }

      // Delete from database
      const { error: dbError } = await supabase
        .from('financial_documents')
        .delete()
        .eq('id', docToDelete.id);

      if (dbError) throw dbError;

      toast({
        title: 'Sucesso',
        description: 'Documento excluído com sucesso.',
      });

      fetchData();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao excluir',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setDeleteDialogOpen(false);
      setDocToDelete(null);
    }
  };

  const handleDownload = async (doc: FinancialDocument) => {
    // Link não tem arquivo para baixar; abrir é o equivalente mais próximo.
    if (doc.external_url) {
      window.open(doc.external_url, '_blank', 'noopener');
      return;
    }
    try {
      const { data, error } = await supabase.storage
        .from('financial-documents')
        .download(doc.file_path!);

      if (error) throw error;

      // Create download link
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error: unknown) {
      toast({
        title: 'Erro ao baixar',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const handleView = async (doc: FinancialDocument) => {
    // Comprovante pode ser link em vez de arquivo: aí não há o que assinar.
    if (doc.external_url) {
      window.open(doc.external_url, '_blank', 'noopener');
      return;
    }
    try {
      const { data, error } = await supabase.storage
        .from('financial-documents')
        .createSignedUrl(doc.file_path!, 60 * 5); // 5 minutes

      if (error) throw error;

      window.open(data.signedUrl, '_blank');
    } catch (error: unknown) {
      toast({
        title: 'Erro ao visualizar',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    }
  };

  const formatFileSize = (bytes: number | null) => {
    if (!bytes) return '-';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Quem o painel de pendências cobra: só gente do time que ainda está aqui.
  // Fora conta de cliente e fora owner — o dono não entrega documento para a
  // própria empresa.
  // `profiles` continua completo de propósito — getProfileName resolve o dono
  // de documento antigo, e o nome sumiria da listagem ao desligar a pessoa.
  const employeeProfiles = useMemo(
    () =>
      profiles.filter(
        (p) => !clientAccountIds.has(p.id) && !ownerAccountIds.has(p.id) && isActiveProfile(p),
      ),
    [profiles, clientAccountIds, ownerAccountIds],
  );

  const getProfileName = (userId: string | null) => {
    if (!userId) return null;
    const profile = profiles.find(p => p.id === userId);
    return profile?.full_name || profile?.email || null;
  };

  const getClientName = (clientId: string | null) => {
    if (!clientId) return null;
    const client = clients.find(c => c.id === clientId);
    return client?.name || null;
  };

  // Filter documents (skip for 'visao_geral' tab)
  const filteredDocuments = documents.filter(doc => {
    if (activeDocType === 'visao_geral') return false;
    const matchesType = activeDocType === 'outros' 
      ? (doc.type === 'outros' || doc.type === 'recibo')
      : doc.type === activeDocType;
    const matchesSearch = searchTerm === '' || 
      doc.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (doc.description && doc.description.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesType && matchesSearch;
  });

  // Count by type
  const countByType = (type: string) => {
    if (type === 'outros') {
      return documents.filter(d => d.type === 'outros' || d.type === 'recibo').length;
    }
    return documents.filter(d => d.type === type).length;
  };

  // Handle upload from requirements panel
  const handleUploadFromRequirements = (params: {
    type: string;
    entityType: 'client' | 'employee';
    entityId: string;
    month: Date;
  }) => {
    setUploadPrefill(params);
    setDialogOpen(true);
  };

  // Reset prefill when dialog closes
  const handleDialogOpenChange = (open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setUploadPrefill(null);
    }
  };

  const defaultUploadTypeCandidate =
    uploadPrefill?.type || (activeDocType === 'visao_geral' ? 'nota_fiscal' : activeDocType);
  const defaultUploadType: FinancialDocumentType = isFinancialDocumentType(defaultUploadTypeCandidate)
    ? defaultUploadTypeCandidate
    : 'nota_fiscal';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  const DocumentCard = ({ doc }: { doc: FinancialDocument }) => {
    const Icon = TYPE_ICONS[doc.type] || File;
    
    return (
      <Card className="hover:border-primary/50 transition-colors">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-primary/10">
              <Icon className="h-6 w-6 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="font-medium truncate">{doc.name}</h4>
              {doc.description && (
                <p className="text-sm text-muted-foreground truncate">{doc.description}</p>
              )}
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <Badge variant="outline" className="text-xs">
                  {formatFileSize(doc.file_size)}
                </Badge>
                {doc.reference_month && (
                  <Badge variant="secondary" className="text-xs">
                    <Calendar className="h-3 w-3 mr-1" />
                    {format(parseISO(doc.reference_month), 'MMM/yyyy', { locale: ptBR })}
                  </Badge>
                )}
                {doc.user_id && (
                  <Badge variant="secondary" className="text-xs">
                    <Users className="h-3 w-3 mr-1" />
                    {getProfileName(doc.user_id)}
                  </Badge>
                )}
                {doc.client_id && (
                  <Badge variant="secondary" className="text-xs">
                    <Building2 className="h-3 w-3 mr-1" />
                    {getClientName(doc.client_id)}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Enviado em {format(parseISO(doc.created_at), 'dd/MM/yyyy HH:mm', { locale: ptBR })}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => handleView(doc)} title="Visualizar">
                <Eye className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleDownload(doc)} title="Baixar">
                <Download className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleDelete(doc)} title="Excluir">
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <DriveSyncCard />

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total de Documentos</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{documents.length}</div>
            <p className="text-xs text-muted-foreground">Todos os tipos</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Notas Fiscais</CardTitle>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{countByType('nota_fiscal')}</div>
            <p className="text-xs text-muted-foreground">Documentos fiscais</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Contratos</CardTitle>
            <FileCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{countByType('contrato_trabalho')}</div>
            <p className="text-xs text-muted-foreground">Contratos trabalhistas</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Invoices</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{countByType('invoice')}</div>
            <p className="text-xs text-muted-foreground">Faturas de clientes</p>
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle>Documentos Financeiros</CardTitle>
              <CardDescription>
                Notas fiscais, contratos e invoices
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 w-48"
                />
              </div>
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Enviar
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs value={activeDocType} onValueChange={setActiveDocType}>
            <TabsList className="mb-4 flex-wrap">
              <TabsTrigger value="visao_geral" className="gap-2">
                <ClipboardList className="h-4 w-4" />
                <span className="hidden sm:inline">Visão Geral</span>
              </TabsTrigger>
              <TabsTrigger value="nota_fiscal" className="gap-2">
                <Receipt className="h-4 w-4" />
                <span className="hidden sm:inline">Notas Fiscais</span>
                <Badge variant="secondary" className="ml-1">{countByType('nota_fiscal')}</Badge>
              </TabsTrigger>
              <TabsTrigger value="contrato_trabalho" className="gap-2">
                <FileCheck className="h-4 w-4" />
                <span className="hidden sm:inline">Contratos</span>
                <Badge variant="secondary" className="ml-1">{countByType('contrato_trabalho')}</Badge>
              </TabsTrigger>
              <TabsTrigger value="comprovante_pagamento" className="gap-2">
                <CreditCard className="h-4 w-4" />
                <span className="hidden sm:inline">Comprovantes</span>
                <Badge variant="secondary" className="ml-1">{countByType('comprovante_pagamento')}</Badge>
              </TabsTrigger>
              <TabsTrigger value="invoice" className="gap-2">
                <FileText className="h-4 w-4" />
                <span className="hidden sm:inline">Invoices</span>
                <Badge variant="secondary" className="ml-1">{countByType('invoice')}</Badge>
              </TabsTrigger>
              <TabsTrigger value="outros" className="gap-2">
                <File className="h-4 w-4" />
                <span className="hidden sm:inline">Outros</span>
                <Badge variant="secondary" className="ml-1">{countByType('outros')}</Badge>
              </TabsTrigger>
            </TabsList>

            {/* Visão Geral: a situação de cada cliente e funcionário, entregue
                e faltante lado a lado. As outras abas são por TIPO de
                documento; esta é o outro eixo, por pessoa. Chamava-se
                "Pendentes", o que descrevia menos da metade do que mostra. */}
            <TabsContent value="visao_geral">
              <DocumentRequirementsPanel
                documents={documents}
                profiles={employeeProfiles}
                entryDates={entryDates}
                pjOpenDates={pjOpenDates}
                phones={phones}
                contractTypes={contractTypes}
                clients={clients}
                requirements={requirements}
                onViewDocument={(doc) => handleView(doc as FinancialDocument)}
                onUploadClick={handleUploadFromRequirements}
                onDocumentsChanged={() => fetchData({ silent: true })}
              />
            </TabsContent>

            {['nota_fiscal', 'contrato_trabalho', 'comprovante_pagamento', 'invoice', 'outros'].map((type) => (
              <TabsContent key={type} value={type}>
                {filteredDocuments.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>Nenhum documento encontrado</p>
                    <Button variant="outline" className="mt-4" onClick={() => setDialogOpen(true)}>
                      <Plus className="h-4 w-4 mr-2" />
                      Enviar primeiro documento
                    </Button>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {filteredDocuments.map((doc) => (
                      <DocumentCard key={doc.id} doc={doc} />
                    ))}
                  </div>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </CardContent>
      </Card>

      {/* Dialogs */}
      <FinancialDocumentUploadDialog
        open={dialogOpen}
        onOpenChange={handleDialogOpenChange}
        profiles={profiles}
        clients={clients}
        defaultType={defaultUploadType}
        onSuccess={fetchData}
        prefillEntityType={uploadPrefill?.entityType}
        prefillEntityId={uploadPrefill?.entityId}
        prefillMonth={uploadPrefill?.month}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Documento</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir "{docToDelete?.name}"? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
