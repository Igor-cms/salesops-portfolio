// @ts-nocheck
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertTriangle, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface PendingMeeting {
  id: string;
  guest_name: string | null;
  guest_company: string | null;
  scheduled_at: string;
  client_id: string | null;
}

interface PendingMeetingsGateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meetings: PendingMeeting[];
  onContinue: () => void;
}

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "completed", label: "Realizada" },
  { value: "no_show", label: "No-show" },
  { value: "rescheduled", label: "Remarcada" },
];

export function PendingMeetingsGateDialog({
  open,
  onOpenChange,
  meetings,
  onContinue,
}: PendingMeetingsGateDialogProps) {
  const [updates, setUpdates] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    const entries = Object.entries(updates).filter(([, v]) => !!v);
    if (entries.length === 0) {
      onContinue();
      return;
    }
    setIsSaving(true);
    try {
      for (const [meetingId, newStatus] of entries) {
        const { error } = await supabase
          .from("meetings")
          .update({ status: newStatus } as any)
          .eq("id", meetingId);
        if (error) throw error;
      }
      toast.success("Reuniões atualizadas");
      onContinue();
    } catch (err) {
      console.error("Error updating pending meetings:", err);
      toast.error("Erro ao atualizar reuniões");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-600">
            <AlertTriangle className="h-5 w-5" />
            Reuniões pendentes de atualização
          </DialogTitle>
          <DialogDescription>
            Você marcou estas reuniões e elas já passaram do horário há mais de
            30 minutos sem atualização. Atualize o status antes de concluir o
            check-out (você pode pular se quiser).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {meetings.map((m) => (
            <div
              key={m.id}
              className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="font-medium truncate">
                  {m.guest_company || m.guest_name || "Reunião"}
                </div>
                <div className="text-xs text-muted-foreground truncate">
                  {m.guest_name ? `${m.guest_name} · ` : ""}
                  {format(new Date(m.scheduled_at), "dd/MM/yyyy HH:mm", {
                    locale: ptBR,
                  })}
                </div>
              </div>
              <Select
                value={updates[m.id] || ""}
                onValueChange={(v) =>
                  setUpdates((prev) => ({ ...prev, [m.id]: v }))
                }
              >
                <SelectTrigger className="w-full sm:w-44">
                  <SelectValue placeholder="Atualizar status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="ghost"
            onClick={onContinue}
            disabled={isSaving}
          >
            Pular
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Salvar e continuar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
