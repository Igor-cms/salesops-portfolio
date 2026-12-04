import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Lightbulb, ExternalLink, CheckCheck, CheckCircle2, ChevronRight, Send, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";

interface UnreadNotification {
  id: string;
  title: string;
  message: string | null;
  reference_id: string | null;
  created_at: string;
  type: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseUnreadNotification(value: unknown): UnreadNotification | null {
  if (!isRecord(value)) return null;
  const { id, title, message, reference_id, created_at, type } = value;
  if (
    typeof id !== "string"
    || typeof title !== "string"
    || typeof created_at !== "string"
    || typeof type !== "string"
    || (message !== null && typeof message !== "string")
    || (reference_id !== null && typeof reference_id !== "string")
  ) {
    return null;
  }
  return { id, title, message, reference_id, created_at, type };
}

export function SuggestionAlertPopup({ onOpenSuggestions }: { onOpenSuggestions?: () => void }) {
  const { user, roles, isOwner } = useAuth();
  const [open, setOpen] = useState(false);
  const [queue, setQueue] = useState<UnreadNotification[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [quickReply, setQuickReply] = useState("");
  const [isSending, setIsSending] = useState(false);

  const isDeveloper = roles.includes("developer");
  const canReceiveDevAlerts = isOwner || isDeveloper;

  const notificationTypes = useMemo(
    () => canReceiveDevAlerts
      ? ["suggestion", "suggestion_resolved", "suggestion_in_progress", "suggestion_response"]
      : ["suggestion_resolved", "suggestion_in_progress", "suggestion_response"],
    [canReceiveDevAlerts],
  );

  const fetchUnread = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from("notifications")
      .select("id, title, message, reference_id, created_at, type")
      .eq("user_id", user.id)
      .eq("is_read", false)
      .in("type", notificationTypes)
      .order("created_at", { ascending: false })
      .limit(20);

    if (data && data.length > 0) {
      setQueue(data);
      setCurrentIndex(0);
      setQuickReply("");
      setOpen(true);
    }
  }, [user, notificationTypes]);

  useEffect(() => {
    if (!user) return;
    // Defer popup queries to avoid contributing to login/dashboard load time.
    const timer = setTimeout(fetchUnread, 4000);
    return () => clearTimeout(timer);
  }, [user, fetchUnread]);

  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel("suggestion-alert-popup")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const newNotif = parseUnreadNotification(payload.new);
          if (newNotif && notificationTypes.includes(newNotif.type)) {
            setQueue((prev) => {
              return [newNotif, ...prev];
            });
            setCurrentIndex(0);
            setQuickReply("");
            setOpen(true);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, notificationTypes]);

  const current = queue[currentIndex];
  const isResolved = current?.type === "suggestion_resolved";
  const isInProgress = current?.type === "suggestion_in_progress";
  const isNewSuggestion = current?.type === "suggestion";
  const isResponse = current?.type === "suggestion_response";
  const canQuickReply = canReceiveDevAlerts && (isNewSuggestion || isResponse) && current?.reference_id;

  const markAsRead = async (id: string) => {
    await supabase.from("notifications").update({ is_read: true }).eq("id", id);
  };

  const handleDismiss = async () => {
    if (current) await markAsRead(current.id);
    if (currentIndex < queue.length - 1) {
      setCurrentIndex((i) => i + 1);
      setQuickReply("");
    } else {
      setOpen(false);
      setQueue([]);
      setQuickReply("");
    }
  };

  const handleMarkAllRead = async () => {
    const ids = queue.map((n) => n.id);
    if (ids.length > 0) {
      await supabase.from("notifications").update({ is_read: true }).in("id", ids);
    }
    setOpen(false);
    setQueue([]);
    setQuickReply("");
  };

  const handleOpenSuggestion = async () => {
    if (current) await markAsRead(current.id);
    setOpen(false);
    setQueue([]);
    setQuickReply("");
    onOpenSuggestions?.();
  };

  const handleSendQuickReply = async () => {
    if (!current?.reference_id || !quickReply.trim() || !user) return;

    setIsSending(true);
    try {
      const { error } = await supabase.from("suggestion_responses").insert({
        suggestion_id: current.reference_id,
        user_id: user.id,
        message: quickReply.trim(),
      });

      if (error) throw error;

      toast.success("Resposta enviada!");
      setQuickReply("");
      // Mark current notification as read and move to next
      await handleDismiss();
    } catch (error) {
      console.error("Error sending quick reply:", error);
      toast.error("Erro ao enviar resposta");
    } finally {
      setIsSending(false);
    }
  };

  if (!current) return null;

  const getPopupTitle = () => {
    if (isResolved) return "Sugestão Resolvida";
    if (isInProgress) return "Sugestão Em Andamento";
    if (isResponse) return "Nova Resposta na Sugestão";
    return "Nova Sugestão Recebida";
  };

  const getBorderColor = () => {
    if (isResolved) return "border-green-500/30";
    if (isInProgress) return "border-orange-500/30";
    if (isResponse) return "border-blue-500/30";
    return "border-primary/30";
  };

  const getIconBg = () => {
    if (isResolved) return "bg-green-500/10";
    if (isInProgress) return "bg-orange-500/10";
    if (isResponse) return "bg-blue-500/10";
    return "bg-accent";
  };

  const getIcon = () => {
    if (isResolved) return <CheckCircle2 className="h-5 w-5 text-green-500" />;
    if (isInProgress) return <Lightbulb className="h-5 w-5 text-orange-500" />;
    if (isResponse) return <Send className="h-5 w-5 text-blue-500" />;
    return <Lightbulb className="h-5 w-5 text-primary" />;
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent className={`sm:max-w-[480px] p-6 gap-5 ${getBorderColor()}`}>
        <AlertDialogHeader className="pb-0">
          <div className="flex items-center gap-3">
            <div className={`h-10 w-10 rounded-full flex items-center justify-center ${getIconBg()}`}>
              {getIcon()}
            </div>
            <div className="flex-1">
              <AlertDialogTitle className="text-base">
                {getPopupTitle()}
              </AlertDialogTitle>
              {queue.length > 1 && (
                <Badge variant="secondary" className="mt-1 text-xs">
                  {currentIndex + 1} de {queue.length} não lidas
                </Badge>
              )}
            </div>
          </div>
        </AlertDialogHeader>

        <div className="rounded-lg border bg-muted/30 p-4 space-y-2">
          <p className="text-sm font-semibold text-foreground">{current.title}</p>
          {current.message && (
            <p className="text-sm text-muted-foreground leading-relaxed">
              {current.message}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {format(new Date(current.created_at), "dd 'de' MMMM 'às' HH:mm", { locale: ptBR })}
          </p>
        </div>

        {/* Quick reply field for new suggestions and responses */}
        {canQuickReply && (
          <div className="space-y-2">
            <Textarea
              value={quickReply}
              onChange={(e) => setQuickReply(e.target.value)}
              placeholder="Escreva uma resposta rápida..."
              rows={2}
              className="text-sm"
            />
            <Button
              size="sm"
              onClick={handleSendQuickReply}
              disabled={!quickReply.trim() || isSending}
              className="gap-1"
            >
              {isSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Enviar Resposta
            </Button>
          </div>
        )}

        <AlertDialogFooter className="flex-col sm:flex-row gap-2 pt-2">
          <div className="flex gap-2 flex-1">
            {queue.length > 1 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleMarkAllRead}
                className="gap-1"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Marcar todas como lidas
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <AlertDialogCancel onClick={handleDismiss}>
              {queue.length > 1 && currentIndex < queue.length - 1 ? (
                <span className="flex items-center gap-1">
                  Próxima <ChevronRight className="h-3.5 w-3.5" />
                </span>
              ) : (
                "Fechar"
              )}
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleOpenSuggestion} className="gap-1">
              <ExternalLink className="h-3.5 w-3.5" />
              Ver Sugestão
            </AlertDialogAction>
          </div>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
