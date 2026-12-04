import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Check, X, Loader2, Clock, UserCheck } from "lucide-react";

interface PendingUser {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
  is_approved: boolean;
}

interface Client {
  id: string;
  name: string;
}

interface PendingApprovalsListProps {
  onApprovalComplete?: () => void;
}

function errorMessage(error: unknown): string | undefined {
  if (error instanceof Error) return error.message;
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return undefined;
}

export function PendingApprovalsList({ onApprovalComplete }: PendingApprovalsListProps) {
  const [pendingUsers, setPendingUsers] = useState<PendingUser[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [processingUserId, setProcessingUserId] = useState<string | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<Record<string, string>>({});
  const [selectedClients, setSelectedClients] = useState<Record<string, string[]>>({});

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const { data: profilesData, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, created_at, is_approved")
        .eq("is_approved", false)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setPendingUsers(profilesData || []);

      const { data: clientsData } = await supabase
        .from("clients")
        .select("id, name")
        .eq("is_active", true)
        .order("name");

      setClients(clientsData || []);
    } catch (error) {
      console.error("Error fetching pending users:", error);
      toast.error("Erro ao carregar usuários pendentes");
    } finally {
      setIsLoading(false);
    }
  };

  const handleApprove = async (userId: string) => {
    const role = selectedRoles[userId] || "sales_rep";
    const clientIds = selectedClients[userId] || [];

    if (clientIds.length === 0) {
      toast.error("Selecione pelo menos um cliente para o usuário");
      return;
    }

    setProcessingUserId(userId);
    try {
      const { data: updatedProfile, error: profileError } = await supabase
        .from("profiles")
        .update({
          is_approved: true,
          approved_at: new Date().toISOString(),
        })
        .eq("id", userId)
        .select("id");

      if (profileError) throw profileError;
      if (!updatedProfile || updatedProfile.length === 0) {
        throw new Error("Sem permissão para aprovar este usuário (RLS).");
      }

      const { error: roleError } = await supabase
        .from("user_roles")
        .insert({ user_id: userId, role: role as "manager" | "sales_rep" });

      if (roleError && roleError.code !== "23505") throw roleError;

      const assignmentResults = await Promise.all(
        clientIds.map((clientId) =>
          supabase
            .from("client_user_assignments")
            .upsert(
              { user_id: userId, client_id: clientId },
              { onConflict: "client_id,user_id", ignoreDuplicates: true }
            )
        )
      );
      const assignmentError = assignmentResults.find((r) => r.error)?.error;
      if (assignmentError) throw assignmentError;

      toast.success("Usuário aprovado com sucesso");
      fetchData();
      onApprovalComplete?.();
    } catch (error: unknown) {
      console.error("Error approving user:", error);
      toast.error(errorMessage(error) || "Erro ao aprovar usuário");
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleReject = async (userId: string) => {
    if (!confirm("Tem certeza que deseja rejeitar este usuário? Isso removerá a conta.")) {
      return;
    }

    setProcessingUserId(userId);
    try {
      const { error, count } = await supabase
        .from("profiles")
        .delete()
        .eq("id", userId)
        .select();

      if (error) {
        console.error("Delete error details:", error);
        throw new Error(error.message || "Falha ao deletar perfil");
      }

      toast.success("Usuário rejeitado com sucesso");
      fetchData();
      onApprovalComplete?.();
    } catch (error: unknown) {
      console.error("Error rejecting user:", error);
      toast.error(errorMessage(error) || "Erro ao rejeitar usuário. Verifique suas permissões.");
    } finally {
      setProcessingUserId(null);
    }
  };

  const toggleClientSelection = (userId: string, clientId: string) => {
    setSelectedClients((prev) => {
      const current = prev[userId] || [];
      if (current.includes(clientId)) {
        return { ...prev, [userId]: current.filter((id) => id !== clientId) };
      } else {
        return { ...prev, [userId]: [...current, clientId] };
      }
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (pendingUsers.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <UserCheck className="h-12 w-12 mx-auto mb-3 opacity-30" />
        <p>Nenhum usuário aguardando aprovação</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {pendingUsers.map((user) => (
        <div key={user.id} className="border rounded-lg p-4 space-y-4 bg-card">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">{user.full_name || "Sem nome"}</p>
              <p className="text-sm text-muted-foreground">{user.email}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Cadastrado em{" "}
                {format(new Date(user.created_at), "dd/MM/yyyy 'às' HH:mm", {
                  locale: ptBR,
                })}
              </p>
            </div>
            <Badge variant="outline" className="text-amber-600 border-amber-500/50">
              <Clock className="h-3 w-3 mr-1" />
              Pendente
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Papel</label>
              <Select
                value={selectedRoles[user.id] || "sales_rep"}
                onValueChange={(v) =>
                  setSelectedRoles((prev) => ({ ...prev, [user.id]: v }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sales_rep">Sales Rep</SelectItem>
                  <SelectItem value="manager">Manager</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Clientes com Acesso</label>
              <div className="flex flex-wrap gap-1.5">
                {clients.map((client) => (
                  <Badge
                    key={client.id}
                    variant={
                      (selectedClients[user.id] || []).includes(client.id)
                        ? "default"
                        : "outline"
                    }
                    className="cursor-pointer transition-colors"
                    onClick={() => toggleClientSelection(user.id, client.id)}
                  >
                    {client.name}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <div className="flex gap-2 pt-2 border-t">
            <Button
              size="sm"
              onClick={() => handleApprove(user.id)}
              disabled={
                processingUserId === user.id ||
                (selectedClients[user.id] || []).length === 0
              }
            >
              {processingUserId === user.id ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : (
                <Check className="h-4 w-4 mr-1" />
              )}
              Aprovar
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => handleReject(user.id)}
              disabled={processingUserId === user.id}
            >
              <X className="h-4 w-4 mr-1" />
              Rejeitar
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
