import { useState, useEffect, useCallback } from "react";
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
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import {
  ClipboardCheck,
  Plus,
  Trash2,
  Pencil,
  CheckCircle2,
  Circle,
  Loader2,
  FileText,
  Clock,
  ArrowUpDown,
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { checkinString, isCheckinJsonRecord, parseCheckinJsonRecords } from "./checkinJson";

interface CheckinEditedChange {
  title?: string;
  from?: string;
  to?: string;
  done?: boolean;
  field?: string;
  start_time?: string;
  end_time?: string;
}

interface CheckinEditedData {
  editor_name?: string;
  log_date?: string;
  client_name?: string;
  changes: {
    added: CheckinEditedChange[];
    removed: CheckinEditedChange[];
    renamed: CheckinEditedChange[];
    status_changed: CheckinEditedChange[];
    text_changes: CheckinEditedChange[];
    time_changes: CheckinEditedChange[];
    reordered: boolean;
  };
  snapshot: CheckinEditedChange[];
}

interface CheckinEditedNotification {
  id: string;
  title: string;
  message: string | null;
  created_at: string;
  data: CheckinEditedData | null;
}

function parseChange(value: unknown): CheckinEditedChange | null {
  if (!isCheckinJsonRecord(value)) return null;
  return {
    title: checkinString(value.title),
    from: checkinString(value.from),
    to: checkinString(value.to),
    done: value.done === true,
    field: checkinString(value.field),
    start_time: checkinString(value.start_time),
    end_time: checkinString(value.end_time),
  };
}

function parseChanges(value: unknown): CheckinEditedChange[] {
  return parseCheckinJsonRecords(value)
    .map(parseChange)
    .filter((change): change is CheckinEditedChange => change !== null);
}

function parseNotificationData(value: unknown): CheckinEditedData | null {
  if (!isCheckinJsonRecord(value)) return null;
  const rawChanges = isCheckinJsonRecord(value.changes) ? value.changes : {};
  return {
    editor_name: checkinString(value.editor_name),
    log_date: checkinString(value.log_date),
    client_name: checkinString(value.client_name),
    changes: {
      added: parseChanges(rawChanges.added),
      removed: parseChanges(rawChanges.removed),
      renamed: parseChanges(rawChanges.renamed),
      status_changed: parseChanges(rawChanges.status_changed),
      text_changes: parseChanges(rawChanges.text_changes),
      time_changes: parseChanges(rawChanges.time_changes),
      reordered: rawChanges.reordered === true,
    },
    snapshot: parseChanges(value.snapshot),
  };
}

function parseNotification(value: unknown): CheckinEditedNotification | null {
  if (!isCheckinJsonRecord(value)) return null;
  const id = checkinString(value.id);
  const title = checkinString(value.title);
  const created_at = checkinString(value.created_at);
  if (!id || !title || !created_at) return null;
  return {
    id,
    title,
    message: typeof value.message === "string" ? value.message : null,
    created_at,
    data: parseNotificationData(value.data),
  };
}

/**
 * Blocking, screen-locking alert shown to the OWNER of a check-in when someone
 * else edits their dev task list. It appears immediately via realtime when the
 * owner is logged in, and surfaces pending (unread) notifications on next login.
 * The only action is "Confirmar que li", which marks the notification read.
 * The same notification rows also drive the existing bell (NotificationBell).
 */
export function CheckinEditedAlert() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [queue, setQueue] = useState<CheckinEditedNotification[]>([]);
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);

  const fetchUnread = useCallback(async () => {
    if (!user) return;
    // Select * so the query keeps working even if the optional `data` column
    // has not been added yet (migration not applied). data is read defensively.
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_read", false)
      .eq("type", "checkin_edited")
      .order("created_at", { ascending: false })
      .limit(50);

    if (data && data.length > 0) {
      setQueue(data.map(parseNotification).filter((notification): notification is CheckinEditedNotification => notification !== null));
      setIndex(0);
      setOpen(true);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    // Slight defer so it doesn't compete with first paint after login.
    const timer = setTimeout(fetchUnread, 1500);
    return () => clearTimeout(timer);
  }, [user, fetchUnread]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel("checkin-edited-alert")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (!isCheckinJsonRecord(payload.new) || payload.new.type !== "checkin_edited") return;
          const n = parseNotification(payload.new);
          if (!n) return;
          setQueue((prev) => {
            if (prev.some((p) => p.id === n.id)) return prev;
            return [
              {
                id: n.id,
                title: n.title,
                message: n.message,
                created_at: n.created_at,
                data: n.data,
              },
              ...prev,
            ];
          });
          setIndex(0);
          setOpen(true);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  const current = queue[index];

  const handleConfirm = async () => {
    if (!current) return;
    setConfirming(true);
    try {
      await supabase.from("notifications").update({ is_read: true }).eq("id", current.id);
    } catch (e) {
      console.error("Failed to mark check-in edit notification as read:", e);
    } finally {
      setConfirming(false);
    }
    if (index < queue.length - 1) {
      setIndex((i) => i + 1);
    } else {
      setOpen(false);
      setQueue([]);
      setIndex(0);
    }
  };

  if (!current) return null;

  const d = current.data;
  const changes = d?.changes;
  const added = changes?.added ?? [];
  const removed = changes?.removed ?? [];
  const renamed = changes?.renamed ?? [];
  const statusChanged = changes?.status_changed ?? [];
  const textChanges = changes?.text_changes ?? [];
  const timeChanges = changes?.time_changes ?? [];
  const reordered = changes?.reordered ?? false;
  const snapshot = d?.snapshot ?? [];
  const totalChanges =
    added.length + removed.length + renamed.length + statusChanged.length +
    textChanges.length + timeChanges.length + (reordered ? 1 : 0);

  return (
    <AlertDialog open={open}>
      <AlertDialogContent
        className="sm:max-w-[540px] max-h-[85vh] overflow-y-auto"
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <ClipboardCheck className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <AlertDialogTitle className="text-base">Seu check-in foi atualizado</AlertDialogTitle>
              {queue.length > 1 && (
                <Badge variant="secondary" className="mt-1 text-xs">
                  {index + 1} de {queue.length} não lidas
                </Badge>
              )}
            </div>
          </div>
          <AlertDialogDescription className="pt-2 text-left">
            {d.editor_name ? (
              <>
                <span className="font-medium text-foreground">{d.editor_name}</span> atualizou seu check-in
              </>
            ) : (
              "Seu check-in foi atualizado"
            )}
            {d.log_date && (
              <> do dia {format(new Date(d.log_date + "T12:00:00"), "dd 'de' MMMM", { locale: ptBR })}</>
            )}
            {d.client_name && <> · {d.client_name}</>}. Confira o que mudou:
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-4">
          {/* What changed */}
          <div className="space-y-1.5">
            {added.map((t, i) => (
              <ChangeRow
                key={"a" + i}
                icon={<Plus className="h-3.5 w-3.5 text-green-600" />}
                label="Adicionada"
                text={t.title}
              />
            ))}
            {removed.map((t, i) => (
              <ChangeRow
                key={"r" + i}
                icon={<Trash2 className="h-3.5 w-3.5 text-destructive" />}
                label="Removida"
                text={<span className="line-through text-muted-foreground">{t.title}</span>}
              />
            ))}
            {renamed.map((t, i) => (
              <ChangeRow
                key={"e" + i}
                icon={<Pencil className="h-3.5 w-3.5 text-blue-600" />}
                label="Editada"
                text={
                  <>
                    <span className="line-through text-muted-foreground">{t.from}</span>
                    {" → "}
                    <span>{t.to}</span>
                  </>
                }
              />
            ))}
            {statusChanged.map((t, i) => (
              <ChangeRow
                key={"s" + i}
                icon={
                  t.done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 text-muted-foreground" />
                  )
                }
                label={t.done ? "Concluída" : "Reaberta"}
                text={t.title}
              />
            ))}
            {timeChanges.map((t, i) => (
              <ChangeRow
                key={"h" + i}
                icon={<Clock className="h-3.5 w-3.5 text-indigo-600" />}
                label="Horário"
                text={
                  <>
                    {t.title}:{" "}
                    <span className="line-through text-muted-foreground tabular-nums">{t.from}</span>
                    {" → "}
                    <span className="tabular-nums">{t.to}</span>
                  </>
                }
              />
            ))}
            {reordered && (
              <ChangeRow
                icon={<ArrowUpDown className="h-3.5 w-3.5 text-purple-600" />}
                label="Prioridade"
                text="Ordem das tarefas alterada (ver versão atualizada abaixo)"
              />
            )}
            {textChanges.map((t, i) => (
              <div key={"t" + i} className="flex items-start gap-2 text-sm">
                <span className="shrink-0 mt-0.5">
                  <FileText className="h-3.5 w-3.5 text-amber-600" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium">{t.field}</p>
                  {t.from ? (
                    <p className="line-through text-muted-foreground break-words">{t.from}</p>
                  ) : (
                    <p className="italic text-muted-foreground">(vazio)</p>
                  )}
                  <p className="break-words">{t.to || <span className="italic text-muted-foreground">(removido)</span>}</p>
                </div>
                <Badge variant="outline" className="ml-auto text-[10px] shrink-0">
                  Atualizado
                </Badge>
              </div>
            ))}
            {totalChanges === 0 && current.message && (
              <p className="text-sm text-muted-foreground">{current.message}</p>
            )}
          </div>

          {/* Updated version of the check-in */}
          {snapshot.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                Versão atualizada
              </p>
              <div className="rounded-lg border divide-y bg-muted/20">
                {snapshot.map((t, i) => (
                  <div key={i} className="flex items-center gap-2 p-2 text-sm">
                    {t.done ? (
                      <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    ) : (
                      <Circle className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                    {(t.start_time || t.end_time) && (
                      <span className="rounded bg-muted px-1 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground shrink-0">
                        {String(t.start_time || "--:--").slice(0, 5)}–{String(t.end_time || "--:--").slice(0, 5)}
                      </span>
                    )}
                    <span className={t.done ? "line-through text-muted-foreground" : ""}>{t.title}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              handleConfirm();
            }}
            disabled={confirming}
          >
            {confirming && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Confirmar que li
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ChangeRow({
  icon,
  label,
  text,
}: {
  icon: React.ReactNode;
  label: string;
  text: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="shrink-0">{icon}</span>
      <span className="flex-1 min-w-0 break-words">{text}</span>
      <Badge variant="outline" className="ml-auto text-[10px] shrink-0">
        {label}
      </Badge>
    </div>
  );
}
