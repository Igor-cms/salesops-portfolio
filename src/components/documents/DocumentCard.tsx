import { Button } from "@/components/ui/button";
import { FileText, FileSpreadsheet, FileImage, File, Trash2, Pencil } from "lucide-react";

interface DocumentCardProps {
  document: {
    id: string;
    name: string;
    description: string | null;
    file_type: string | null;
    file_size: number | null;
    category: string | null;
  };
  onOpen: () => void;
  /** Omitido onde não há edição (Knowledge Base): o lápis some junto. */
  onEdit?: () => void;
  onDelete: (id: string) => void;
  canDelete: boolean;
}

const getFileIcon = (fileType: string | null) => {
  if (!fileType) return File;
  
  if (fileType.includes("pdf")) return FileText;
  if (fileType.includes("sheet") || fileType.includes("excel") || fileType.includes("csv")) return FileSpreadsheet;
  if (fileType.includes("image")) return FileImage;
  if (fileType.includes("word") || fileType.includes("document")) return FileText;
  
  return File;
};

const getFileColor = (fileType: string | null) => {
  if (!fileType) return "text-muted-foreground";
  
  if (fileType.includes("pdf")) return "text-red-500";
  if (fileType.includes("sheet") || fileType.includes("excel") || fileType.includes("csv")) return "text-green-500";
  if (fileType.includes("image")) return "text-blue-500";
  if (fileType.includes("word") || fileType.includes("document")) return "text-blue-600";
  
  return "text-muted-foreground";
};

const getCategoryLabel = (category: string | null) => {
  const categories: Record<string, string> = {
    contrato: "Contrato",
    proposta: "Proposta",
    apresentacao: "Apresentação",
    manual: "Manual",
    relatorio: "Relatório",
    outros: "Outros",
  };
  return category ? categories[category] || category : null;
};

const formatFileSize = (bytes: number | null) => {
  if (!bytes) return "";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
};

export function DocumentCard({ document, onOpen, onEdit, onDelete, canDelete }: DocumentCardProps) {
  const FileIcon = getFileIcon(document.file_type);
  const iconColor = getFileColor(document.file_type);
  const categoryLabel = getCategoryLabel(document.category);

  return (
    <div
      className="group relative flex flex-col p-4 border rounded-lg bg-card hover:shadow-md transition-shadow cursor-pointer"
      onClick={onOpen}
    >
      <div className="flex items-start gap-3 mb-3">
        <div className={`p-2 rounded-lg bg-muted ${iconColor}`}>
          <FileIcon className="h-6 w-6" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-sm truncate" title={document.name}>
            {document.name}
          </h3>
          {categoryLabel && (
            <span className="inline-block text-xs bg-muted px-2 py-0.5 rounded mt-1">
              {categoryLabel}
            </span>
          )}
        </div>
      </div>

      {document.description && (
        <p className="text-xs text-muted-foreground line-clamp-2 mb-3">
          {document.description}
        </p>
      )}

      <div className="mt-auto flex items-center justify-between pt-2 border-t">
        <span className="text-xs text-muted-foreground">
          {formatFileSize(document.file_size)}
        </span>
        
        {canDelete && (
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {onEdit && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                onClick={(e) => { e.stopPropagation(); onEdit(); }}
                title="Editar documento"
              >
                <Pencil className="h-4 w-4" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive hover:text-destructive"
              onClick={(e) => { e.stopPropagation(); onDelete(document.id); }}
              title="Remover documento"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
