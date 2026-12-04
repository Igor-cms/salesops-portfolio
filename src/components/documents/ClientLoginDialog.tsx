import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface ClientLogin {
  id: string;
  client_id: string;
  platform_name: string;
  login_url: string | null;
  username: string | null;
  password_hint: string | null;
  notes: string | null;
}

interface ClientLoginDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  login: ClientLogin | null;
  onSave: (login: Partial<ClientLogin>) => void;
}

export function ClientLoginDialog({ open, onOpenChange, login, onSave }: ClientLoginDialogProps) {
  const [formData, setFormData] = useState({
    platform_name: "",
    login_url: "",
    username: "",
    password_hint: "",
    notes: "",
  });

  useEffect(() => {
    if (login) {
      setFormData({
        platform_name: login.platform_name || "",
        login_url: login.login_url || "",
        username: login.username || "",
        password_hint: login.password_hint || "",
        notes: login.notes || "",
      });
    } else {
      setFormData({
        platform_name: "",
        login_url: "",
        username: "",
        password_hint: "",
        notes: "",
      });
    }
  }, [login, open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{login ? "Editar Login" : "Adicionar Login"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="platform_name">Plataforma *</Label>
            <Input
              id="platform_name"
              value={formData.platform_name}
              onChange={(e) => setFormData({ ...formData, platform_name: e.target.value })}
              placeholder="Ex: Pipedrive, HubSpot, Google Ads..."
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="login_url">URL de Login</Label>
            <Input
              id="login_url"
              type="url"
              value={formData.login_url}
              onChange={(e) => setFormData({ ...formData, login_url: e.target.value })}
              placeholder="https://..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="username">Usuário / Email</Label>
            <Input
              id="username"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              placeholder="usuario@email.com"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password_hint">Senha</Label>
            <Input
              id="password_hint"
              value={formData.password_hint}
              onChange={(e) => setFormData({ ...formData, password_hint: e.target.value })}
              placeholder="Senha de acesso..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Observações</Label>
            <Textarea
              id="notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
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
