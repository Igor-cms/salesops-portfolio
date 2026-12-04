import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Key, Plus, ChevronDown, ExternalLink, Copy, Edit2, Trash2 } from "lucide-react";
import { ClientLoginDialog } from "./ClientLoginDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface ClientLogin {
  id: string;
  client_id: string;
  platform_name: string;
  login_url: string | null;
  username: string | null;
  password_hint: string | null;
  notes: string | null;
}

interface ClientLoginsListProps {
  clientId: string;
}

export function ClientLoginsList({ clientId }: ClientLoginsListProps) {
  const [logins, setLogins] = useState<ClientLogin[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLogin, setEditingLogin] = useState<ClientLogin | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [loginToDelete, setLoginToDelete] = useState<ClientLogin | null>(null);

  useEffect(() => {
    fetchLogins();
  }, [clientId]);

  const fetchLogins = async () => {
    try {
      const { data, error } = await supabase
        .from("client_logins")
        .select("*")
        .eq("client_id", clientId)
        .order("platform_name");

      if (error) throw error;
      setLogins(data || []);
    } catch (error) {
      console.error("Error fetching logins:", error);
      toast.error("Erro ao carregar logins");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveLogin = async (loginData: Partial<ClientLogin>) => {
    try {
      if (editingLogin) {
        // Normalize empty strings to null
        const updateData = {
          platform_name: loginData.platform_name,
          login_url: loginData.login_url || null,
          username: loginData.username || null,
          password_hint: loginData.password_hint || null,
          notes: loginData.notes || null,
        };

        const { data, error } = await supabase
          .from("client_logins")
          .update(updateData)
          .eq("id", editingLogin.id)
          .select("id")
          .single();

        if (error) throw error;
        
        // Check if update actually happened (RLS may block silently)
        if (!data) {
          toast.error("Sem permissão para editar este login");
          return;
        }
        
        toast.success("Login atualizado!");
      } else {
        const insertData = {
          platform_name: loginData.platform_name!,
          login_url: loginData.login_url || null,
          username: loginData.username || null,
          password_hint: loginData.password_hint || null,
          notes: loginData.notes || null,
          client_id: clientId,
        };
        const { error } = await supabase
          .from("client_logins")
          .insert([insertData]);

        if (error) throw error;
        toast.success("Login adicionado!");
      }
      await fetchLogins();
      setDialogOpen(false);
      setEditingLogin(null);
    } catch (error) {
      console.error("Error saving login:", error);
      toast.error("Erro ao salvar login");
    }
  };

  const handleDeleteLogin = async () => {
    if (!loginToDelete) return;

    try {
      const { error } = await supabase
        .from("client_logins")
        .delete()
        .eq("id", loginToDelete.id);

      if (error) throw error;
      toast.success("Login removido!");
      setDeleteDialogOpen(false);
      setLoginToDelete(null);
      fetchLogins();
    } catch (error) {
      console.error("Error deleting login:", error);
      toast.error("Erro ao remover login");
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado!`);
  };

  const openAddDialog = () => {
    setEditingLogin(null);
    setDialogOpen(true);
  };

  const openEditDialog = (login: ClientLogin) => {
    setEditingLogin(login);
    setDialogOpen(true);
  };

  const openDeleteDialog = (login: ClientLogin) => {
    setLoginToDelete(login);
    setDeleteDialogOpen(true);
  };

  if (loading) {
    return (
      <div className="border rounded-lg p-4">
        <Skeleton className="h-6 w-48 mb-4" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  return (
    <>
      <Collapsible open={isOpen} onOpenChange={setIsOpen} className="border rounded-lg">
        <CollapsibleTrigger className="flex items-center justify-between w-full p-4 hover:bg-muted/50 transition-colors">
          <div className="flex items-center gap-2">
            <Key className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium text-foreground">Logins e Acessos</span>
            {logins.length > 0 && (
              <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                {logins.length}
              </span>
            )}
          </div>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </CollapsibleTrigger>

        <CollapsibleContent className="border-t">
          <div className="p-4 space-y-3">
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={openAddDialog}>
                <Plus className="h-4 w-4 mr-1" />
                Adicionar Login
              </Button>
            </div>

            {logins.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                Nenhum login cadastrado
              </p>
            ) : (
              <div className="space-y-2">
                {logins.map((login) => (
                  <div
                    key={login.id}
                    className="flex items-center justify-between p-3 bg-muted/30 rounded-lg group"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-foreground">{login.platform_name}</span>
                        {login.login_url && (
                          <a
                            href={login.login_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      {login.username && (
                        <div className="flex items-center gap-1 mt-1">
                          <span className="text-xs text-muted-foreground truncate">
                            {login.username}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => copyToClipboard(login.username!, "Usuário")}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      )}
                      {login.password_hint && (
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="text-xs text-muted-foreground">
                            Senha: {login.password_hint}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => copyToClipboard(login.password_hint!, "Senha")}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => openEditDialog(login)}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => openDeleteDialog(login)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>

      <ClientLoginDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        login={editingLogin}
        onSave={handleSaveLogin}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover login?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja remover o login "{loginToDelete?.platform_name}"? 
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteLogin} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
