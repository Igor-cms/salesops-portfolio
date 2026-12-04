import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Plus, FileX } from "lucide-react";
import { DocumentCard } from "./DocumentCard";
import { DocumentUploadDialog } from "./DocumentUploadDialog";
import { DocumentEditDialog } from "./DocumentEditDialog";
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

interface ClientDocument {
  id: string;
  client_id: string;
  name: string;
  description: string | null;
  file_path: string;
  file_type: string | null;
  file_size: number | null;
  category: string | null;
}

interface DocumentsListProps {
  clientId: string;
}

export function DocumentsList({ clientId }: DocumentsListProps) {
  const { isManager, isOwner } = useAuth();
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [documentToEdit, setDocumentToEdit] = useState<ClientDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [documentToDelete, setDocumentToDelete] = useState<ClientDocument | null>(null);

  const canManage = isManager || isOwner;

  useEffect(() => {
    fetchDocuments();
  }, [clientId]);

  const fetchDocuments = async () => {
    try {
      const { data, error } = await supabase
        .from("client_documents")
        .select("*")
        .eq("client_id", clientId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setDocuments(data || []);
    } catch (error) {
      console.error("Error fetching documents:", error);
      toast.error("Erro ao carregar documentos");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDocument = async (filePath: string) => {
    // Abre a aba imediatamente no gesto do clique para evitar bloqueio de pop-up
    const newWindow = window.open("", "_blank");

    const { data, error } = await supabase.storage
      .from("client-documents")
      .createSignedUrl(filePath, 3600);

    if (error || !data?.signedUrl) {
      newWindow?.close();
      toast.error("Erro ao gerar link do documento");
      return;
    }
    if (newWindow) {
      newWindow.location.href = data.signedUrl;
    }
  };

  const handleUpload = async (file: File, name: string, description: string, category: string) => {
    setUploading(true);
    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${clientId}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("client-documents")
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { error: dbError } = await supabase
        .from("client_documents")
        .insert({
          client_id: clientId,
          name,
          description: description || null,
          file_path: fileName,
          file_type: file.type,
          file_size: file.size,
          category: category || null,
        });

      if (dbError) throw dbError;

      toast.success("Documento adicionado!");
      setUploadDialogOpen(false);
      fetchDocuments();
    } catch (error) {
      console.error("Error uploading document:", error);
      toast.error("Erro ao fazer upload do documento");
    } finally {
      setUploading(false);
    }
  };

  const handleEditClick = (doc: ClientDocument) => {
    setDocumentToEdit(doc);
    setEditDialogOpen(true);
  };

  const handleEditSave = async (name: string, newFile: File | null) => {
    if (!documentToEdit) return;
    setSaving(true);
    const oldFilePath = documentToEdit.file_path;
    try {
      let filePath = documentToEdit.file_path;
      let fileType = documentToEdit.file_type;
      let fileSize = documentToEdit.file_size;

      if (newFile) {
        // Sobe o novo arquivo primeiro (em um caminho novo) para não perder o antigo se algo falhar
        const fileExt = newFile.name.split(".").pop();
        const fileName = `${clientId}/${Date.now()}.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from("client-documents")
          .upload(fileName, newFile);
        if (uploadError) throw uploadError;

        filePath = fileName;
        fileType = newFile.type;
        fileSize = newFile.size;
      }

      const { error: dbError } = await supabase
        .from("client_documents")
        .update({ name, file_path: filePath, file_type: fileType, file_size: fileSize })
        .eq("id", documentToEdit.id);

      if (dbError) throw dbError;

      // Só remove o arquivo antigo depois que tudo deu certo (best-effort)
      if (newFile && filePath !== oldFilePath) {
        const { error: removeError } = await supabase.storage
          .from("client-documents")
          .remove([oldFilePath]);
        if (removeError) {
          console.warn("Não foi possível remover o arquivo antigo:", removeError);
        }
      }

      toast.success("Documento atualizado!");
      setEditDialogOpen(false);
      setDocumentToEdit(null);
      fetchDocuments();
    } catch (error) {
      console.error("Error updating document:", error);
      const message = error instanceof Error ? error.message : "Erro desconhecido";
      toast.error(`Erro ao atualizar documento: ${message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = (doc: ClientDocument) => {
    setDocumentToDelete(doc);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!documentToDelete) return;

    try {
      // Delete from storage
      const { error: storageError } = await supabase.storage
        .from("client-documents")
        .remove([documentToDelete.file_path]);

      if (storageError) {
        console.error("Storage delete error:", storageError);
      }

      // Delete from database
      const { error: dbError } = await supabase
        .from("client_documents")
        .delete()
        .eq("id", documentToDelete.id);

      if (dbError) throw dbError;

      toast.success("Documento removido!");
      setDeleteDialogOpen(false);
      setDocumentToDelete(null);
      fetchDocuments();
    } catch (error) {
      console.error("Error deleting document:", error);
      toast.error("Erro ao remover documento");
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-9 w-32" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Documentos</h2>
          {canManage && (
            <Button onClick={() => setUploadDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-1" />
              Adicionar Documento
            </Button>
          )}
        </div>

        {documents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center border rounded-lg bg-muted/20">
            <FileX className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="font-medium text-muted-foreground mb-1">Nenhum documento</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Adicione documentos para manter tudo organizado
            </p>
            {canManage && (
              <Button variant="outline" onClick={() => setUploadDialogOpen(true)}>
                <Plus className="h-4 w-4 mr-1" />
                Adicionar Documento
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {documents.map((doc) => (
              <DocumentCard
                key={doc.id}
                document={doc}
                onOpen={() => handleOpenDocument(doc.file_path)}
                onEdit={() => handleEditClick(doc)}
                onDelete={() => handleDeleteClick(doc)}
                canDelete={canManage}
              />
            ))}
          </div>
        )}
      </div>

      <DocumentUploadDialog
        open={uploadDialogOpen}
        onOpenChange={setUploadDialogOpen}
        onUpload={handleUpload}
        uploading={uploading}
      />

      <DocumentEditDialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        onSave={handleEditSave}
        saving={saving}
        document={documentToEdit}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover documento?</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja remover "{documentToDelete?.name}"? 
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleDeleteConfirm} 
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
