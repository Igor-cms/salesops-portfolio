import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface ClientLink {
  id: string;
  client_id: string;
  title: string;
  url: string;
  description: string | null;
}

interface ClientLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  link: ClientLink | null;
  onSave: (link: Partial<ClientLink>) => void;
}

export function ClientLinkDialog({ open, onOpenChange, link, onSave }: ClientLinkDialogProps) {
  const [formData, setFormData] = useState({
    title: "",
    url: "",
    description: "",
  });

  useEffect(() => {
    if (link) {
      setFormData({
        title: link.title || "",
        url: link.url || "",
        description: link.description || "",
      });
    } else {
      setFormData({
        title: "",
        url: "",
        description: "",
      });
    }
  }, [link, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{link ? "Editar Link" : "Adicionar Link"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Título *</Label>
            <Input
              id="title"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Ex: Drive, Planilha de resultados, Site..."
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="url">URL *</Label>
            <Input
              id="url"
              type="url"
              value={formData.url}
              onChange={(e) => setFormData({ ...formData, url: e.target.value })}
              placeholder="https://..."
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Observações</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Informações adicionais..."
              rows={3}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
