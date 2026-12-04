import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Link2, Plus, ChevronDown, ExternalLink, Copy, Edit2, Trash2 } from "lucide-react";
import { ClientLinkDialog } from "./ClientLinkDialog";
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

interface ClientLink {
  id: string;
  client_id: string;
  title: string;
  url: string;
  description: string | null;
}

interface ClientLinksListProps {
  clientId: string;
}

export function ClientLinksList({ clientId }: ClientLinksListProps) {
  const [links, setLinks] = useState<ClientLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLink, setEditingLink] = useState<ClientLink | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [linkToDelete, setLinkToDelete] = useState<ClientLink | null>(null);

  useEffect(() => {
    fetchLinks();
  }, [clientId]);

  const fetchLinks = async () => {
    try {
      const { data, error } = await supabase
        .from("client_links")
        .select("*")
        .eq("client_id", clientId)
        .order("title");

      if (error) throw error;
      setLinks(data || []);
    } catch (error) {
      console.error("Error fetching links:", error);
      toast.error("Erro ao carregar links");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveLink = async (linkData: Partial<ClientLink>) => {
    try {
      if (editingLink) {
        const updateData = {
          title: linkData.title,
          url: linkData.url,
          description: linkData.description || null,
        };

        const { data, error } = await supabase
          .from("client_links")
          .update(updateData)
          .eq("id", editingLink.id)
          .select("id")
          .single();

        if (error) throw error;

        // Check if update actually happened (RLS may block silently)
        if (!data) {
          toast.error("Sem permissão para editar este link");
          return;
        }

        toast.success("Link atualizado!");
      } else {
        const insertData = {
          title: linkData.title!,
          url: linkData.url!,
          description: linkData.description || null,
          client_id: clientId,
        };
        const { error } = await supabase
          .from("client_links")
          .insert([insertData]);

        if (error) throw error;
        toast.success("Link adicionado!");
      }
      await fetchLinks();
      setDialogOpen(false);
      setEditingLink(null);
    } catch (error) {
      console.error("Error saving link:", error);
      toast.error("Erro ao salvar link");
    }
  };

  const handleDeleteLink = async () => {
    if (!linkToDelete) return;

    try {
      const { error } = await supabase
        .from("client_links")
        .delete()
        .eq("id", linkToDelete.id);

      if (error) throw error;
      toast.success("Link removido!");
      setDeleteDialogOpen(false);
      setLinkToDelete(null);
      fetchLinks();
    } catch (error) {
      console.error("Error deleting link:", error);
      toast.error("Erro ao remover link");
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado!`);
  };

  const openAddDialog = () => {
    setEditingLink(null);
    setDialogOpen(true);
  };

  const openEditDialog = (link: ClientLink) => {
    setEditingLink(link);
    setDialogOpen(true);
  };

  const openDeleteDialog = (link: ClientLink) => {
    setLinkToDelete(link);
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
            <Link2 className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium text-foreground">Links</span>
            {links.length > 0 && (
              <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                {links.length}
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
                Adicionar Link
              </Button>
            </div>

            {links.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                Nenhum link cadastrado
              </p>
            ) : (
              <div className="space-y-2">
                {links.map((link) => (
                  <div
                    key={link.id}
                    className="flex items-center justify-between p-3 bg-muted/30 rounded-lg group"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-foreground">{link.title}</span>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="flex items-center gap-1 mt-1">
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-muted-foreground truncate hover:underline"
                        >
                          {link.url}
                        </a>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={() => copyToClipboard(link.url, "Link")}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                      {link.description && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {link.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => openEditDialog(link)}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        onClick={() => openDeleteDialog(link)}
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

      <ClientLinkDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        link={editingLink}
        onSave={handleSaveLink}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover link?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja remover o link "{linkToDelete?.title}"?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteLink} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
