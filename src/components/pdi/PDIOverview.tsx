import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Target, Star, Pencil, Save, X } from "lucide-react";
import { ManagerFeedbackSection } from "./ManagerFeedbackSection";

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

interface PDIOverviewProps {
  pdi: PDI | null;
  canEdit: boolean;
  onUpdate: (updates: Partial<PDI>) => Promise<void>;
  targetUser: UserProfile | null;
  currentUserId: string | null;
  canAddFeedback: boolean;
}

export function PDIOverview({ pdi, canEdit, onUpdate, targetUser, currentUserId, canAddFeedback }: PDIOverviewProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [careerGoals, setCareerGoals] = useState(pdi?.career_goals || "");
  const [strengths, setStrengths] = useState(pdi?.strengths || "");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await onUpdate({
      career_goals: careerGoals,
      strengths: strengths,
    });
    setSaving(false);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setCareerGoals(pdi?.career_goals || "");
    setStrengths(pdi?.strengths || "");
    setIsEditing(false);
  };

  return (
    <div className="space-y-6">
      {/* User Info Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5" />
            Informações do Colaborador
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label className="text-muted-foreground">Nome</Label>
              <p className="font-medium">{targetUser?.full_name || "Não informado"}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Email</Label>
              <p className="font-medium">{targetUser?.email}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Ano do PDI</Label>
              <p className="font-medium">{pdi?.year}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Última Atualização</Label>
              <p className="font-medium">
                {pdi?.updated_at 
                  ? new Date(pdi.updated_at).toLocaleDateString('pt-BR')
                  : "-"
                }
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Career Goals Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Target className="h-5 w-5" />
              Metas de Carreira
            </CardTitle>
            <CardDescription>
              Objetivos profissionais de longo prazo
            </CardDescription>
          </div>
          {canEdit && !isEditing && (
            <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
              <Pencil className="h-4 w-4 mr-2" />
              Editar
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {isEditing ? (
            <div className="space-y-4">
              <Textarea
                value={careerGoals}
                onChange={(e) => setCareerGoals(e.target.value)}
                placeholder="Descreva suas metas de carreira para este ano..."
                rows={4}
              />
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={handleCancel}>
                  <X className="h-4 w-4 mr-2" />
                  Cancelar
                </Button>
                <Button size="sm" onClick={handleSave} disabled={saving}>
                  <Save className="h-4 w-4 mr-2" />
                  Salvar
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-foreground whitespace-pre-wrap">
              {pdi?.career_goals || (
                <span className="text-muted-foreground italic">
                  Nenhuma meta de carreira definida ainda.
                </span>
              )}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Strengths Card */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Star className="h-5 w-5" />
              Pontos Fortes
            </CardTitle>
            <CardDescription>
              Habilidades e competências já desenvolvidas
            </CardDescription>
          </div>
          {canEdit && !isEditing && (
            <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
              <Pencil className="h-4 w-4 mr-2" />
              Editar
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {isEditing ? (
            <div className="space-y-4">
              <Textarea
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Liste os pontos fortes identificados..."
                rows={4}
              />
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={handleCancel}>
                  <X className="h-4 w-4 mr-2" />
                  Cancelar
                </Button>
                <Button size="sm" onClick={handleSave} disabled={saving}>
                  <Save className="h-4 w-4 mr-2" />
                  Salvar
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-foreground whitespace-pre-wrap">
              {pdi?.strengths || (
                <span className="text-muted-foreground italic">
                  Nenhum ponto forte registrado ainda.
                </span>
              )}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Manager Feedback Section */}
      {pdi?.id && (
        <ManagerFeedbackSection
          pdiId={pdi.id}
          currentUserId={currentUserId}
          canAddFeedback={canAddFeedback}
        />
      )}
    </div>
  );
}