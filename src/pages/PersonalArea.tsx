import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import AppLayout from "@/components/layout/AppLayout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlTab } from "@/hooks/useUrlState";
import { Button } from "@/components/ui/button";
import { Loader2, ArrowLeft, User, Users, FolderOpen, BookOpen } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { PDIOverview } from "@/components/pdi/PDIOverview";
import { DevelopmentPointsList } from "@/components/pdi/DevelopmentPointsList";
import { PDIAIInsights } from "@/components/pdi/PDIAIInsights";
import { OneOnOneMeetingsList } from "@/components/pdi/OneOnOneMeetingsList";
import { MyDocumentsTab } from "@/components/pdi/MyDocumentsTab";
import { KnowledgeBaseTab } from "@/components/knowledge/KnowledgeBaseTab";

interface PDI {
  id: string;
  user_id: string;
  year: number;
  career_goals: string | null;
  strengths: string | null;
  created_at: string;
  updated_at: string;
}

interface UserProfile {
  id: string;
  full_name: string | null;
  email: string;
}

export default function PDI() {
  const { userId } = useParams<{ userId?: string }>();
  const { user, effectiveIsManager, effectiveIsOwner, effectiveIsDeveloper, effectiveUserId } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [loading, setLoading] = useState(true);
  const [pdi, setPdi] = useState<PDI | null>(null);
  const [targetUser, setTargetUser] = useState<UserProfile | null>(null);
  // Aba de topo em `area`; a sub-aba do PDI continua em `tab`, para não
  // quebrar os links já salvos (/pdi?tab=one-on-one, por exemplo).
  const [activeArea, setActiveArea] = useUrlTab("pdi", "area");
  const [activeTab, setActiveTab] = useUrlTab("overview");

  const targetUserId = userId || effectiveUserId;
  const isViewingOwnPDI = targetUserId === effectiveUserId;
  // Documentos são da pessoa (NF, contrato, comprovante). Gestor abrindo o PDI
  // de um liderado vê só o PDI; quem cuida de documento é o administrativo.
  const showDocuments = isViewingOwnPDI || effectiveIsOwner;
  // Link salvo para ?area=documentos sem permissão cai no PDI, em vez de abrir
  // uma aba que não existe na barra.
  const areaAtiva = activeArea === 'documentos' && !showDocuments ? 'pdi' : activeArea;
  const canEdit = isViewingOwnPDI || effectiveIsManager || effectiveIsOwner || effectiveIsDeveloper;
  const currentYear = new Date().getFullYear();

  useEffect(() => {
    if (targetUserId) {
      fetchData();
    }
  }, [targetUserId]);

  const fetchData = async () => {
    if (!targetUserId) return;
    
    setLoading(true);
    try {
      // Fetch target user profile
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('id', targetUserId)
        .single();

      if (profileError) {
        console.error('Error fetching profile:', profileError);
        toast({
          title: "Erro ao carregar perfil",
          description: "Não foi possível encontrar o usuário.",
          variant: "destructive",
        });
        navigate('/team');
        return;
      }

      setTargetUser(profile);

      // Fetch or create PDI for current year
      let { data: existingPdi, error: pdiError } = await supabase
        .from('user_pdi')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('year', currentYear)
        .maybeSingle();

      if (pdiError) {
        console.error('Error fetching PDI:', pdiError);
      }

      if (!existingPdi && canEdit) {
        // Create PDI for this year
        const { data: newPdi, error: createError } = await supabase
          .from('user_pdi')
          .insert({
            user_id: targetUserId,
            year: currentYear,
          })
          .select()
          .single();

        if (createError) {
          console.error('Error creating PDI:', createError);
        } else {
          existingPdi = newPdi;
        }
      }

      setPdi(existingPdi);
    } catch (error) {
      console.error('Error in fetchData:', error);
    } finally {
      setLoading(false);
    }
  };

  const handlePdiUpdate = async (updates: Partial<PDI>) => {
    if (!pdi?.id) return;

    const { error } = await supabase
      .from('user_pdi')
      .update(updates)
      .eq('id', pdi.id);

    if (error) {
      console.error('Error updating PDI:', error);
      toast({
        title: "Erro ao atualizar",
        variant: "destructive",
      });
      return;
    }

    setPdi({ ...pdi, ...updates });
    toast({
      title: "PDI atualizado!",
    });
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-96">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            {!isViewingOwnPDI && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/team')}
                className="gap-2"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Button>
            )}
            <div>
              <div className="flex items-center gap-2">
                <User className="h-5 w-5 text-muted-foreground" />
                <h1 className="text-2xl font-bold text-foreground">
                  {isViewingOwnPDI ? 'Área Pessoal' : `PDI ${currentYear}`}
                </h1>
              </div>
              <p className="text-muted-foreground">
                {isViewingOwnPDI
                  ? 'Seu desenvolvimento e seus documentos'
                  : `Plano de ${targetUser?.full_name || targetUser?.email}`
                }
              </p>
            </div>
          </div>
        </div>

        {/* Abas da área: PDI e Knowledge Base para todos; Documentos só para a
            própria pessoa (ou o owner). A TabsList renderiza sempre — antes
            sumia inteira quando não havia Documentos, e a Knowledge Base é
            aberta a todo mundo, inclusive a gestor olhando o PDI de outro. */}
        <Tabs value={areaAtiva} onValueChange={setActiveArea}>
          <TabsList className="mb-4">
            <TabsTrigger value="pdi">PDI</TabsTrigger>
            <TabsTrigger value="knowledge" className="gap-1.5">
              <BookOpen className="h-4 w-4" />
              Knowledge Base
            </TabsTrigger>
            {showDocuments && (
              <TabsTrigger value="documentos" className="gap-1.5">
                <FolderOpen className="h-4 w-4" />
                Documentos
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="knowledge" className="mt-0">
            <KnowledgeBaseTab />
          </TabsContent>

          <TabsContent value="documentos" className="mt-0">
            {targetUserId && <MyDocumentsTab userId={targetUserId} />}
          </TabsContent>

          <TabsContent value="pdi" className="mt-0">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="overview">Visão Geral</TabsTrigger>
            <TabsTrigger value="development">Pontos de Desenvolvimento</TabsTrigger>
            <TabsTrigger value="one-on-one" className="gap-1.5">
              <Users className="h-4 w-4" />
              Encontros 1:1
            </TabsTrigger>
            <TabsTrigger value="insights">Análise AI</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-6">
            <PDIOverview
              pdi={pdi}
              canEdit={canEdit}
              onUpdate={handlePdiUpdate}
              targetUser={targetUser}
              currentUserId={user?.id || null}
              canAddFeedback={effectiveIsManager || effectiveIsOwner || effectiveIsDeveloper}
            />
          </TabsContent>

          <TabsContent value="development" className="mt-6">
            {pdi && (
              <DevelopmentPointsList
                pdiId={pdi.id}
                canEdit={canEdit}
              />
            )}
          </TabsContent>

          <TabsContent value="one-on-one" className="mt-6">
            {pdi && (
              <OneOnOneMeetingsList
                pdiId={pdi.id}
                canEdit={canEdit}
                currentUserId={user?.id || null}
              />
            )}
          </TabsContent>

          <TabsContent value="insights" className="mt-6">
            {pdi && targetUserId && (
              <PDIAIInsights
                pdiId={pdi.id}
                userId={targetUserId}
                canGenerate={canEdit}
              />
            )}
          </TabsContent>
        </Tabs>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}