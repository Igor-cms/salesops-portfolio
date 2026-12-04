import { useState, useEffect } from "react";
import { format, parseISO, isPast } from "date-fns";
import { toZonedTime, fromZonedTime } from "date-fns-tz";
import { ptBR } from "date-fns/locale";
import { Calendar as CalendarIcon, CalendarClock, Clock, Trash2, X, UserX, Save, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { normalizeAdditionalGuests } from "@/lib/meetings";
import { toast } from "sonner";

interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
  meetingId?: string;
  guestName?: string;
  guestEmail?: string;
  guestCompany?: string;
}

interface EventEditDialogProps {
  event: CalendarEvent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timezone: string;
  userTimezone: string;
  onEventUpdated: () => void;
}

interface MeetingData {
  id: string;
  guest_name: string | null;
  guest_email: string | null;
  guest_company: string | null;
  scheduled_at: string;
  duration_minutes: number;
  timezone: string;
  notes: string | null;
  additional_guests: string[];
  status: string;
}

const TIME_SLOTS = Array.from({ length: 24 * 2 }, (_, i) => {
  const hour = Math.floor(i / 2);
  const minute = i % 2 === 0 ? "00" : "30";
  return `${hour.toString().padStart(2, "0")}:${minute}`;
});

const DURATION_OPTIONS = [
  { value: "15", label: "15 min" },
  { value: "30", label: "30 min" },
  { value: "45", label: "45 min" },
  { value: "60", label: "60 min" },
];

export function EventEditDialog({
  event,
  open,
  onOpenChange,
  timezone,
  userTimezone,
  onEventUpdated,
}: EventEditDialogProps) {
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isMarkingNoShow, setIsMarkingNoShow] = useState(false);
  const [isFetchingMeeting, setIsFetchingMeeting] = useState(false);

  // Editable fields
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestCompany, setGuestCompany] = useState("");
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [selectedTime, setSelectedTime] = useState("");
  const [duration, setDuration] = useState("30");
  const [notes, setNotes] = useState("");
  const [meetLink, setMeetLink] = useState("");

  // Original data for change detection
  const [originalData, setOriginalData] = useState<MeetingData | null>(null);

  // Fetch full meeting data when dialog opens
  useEffect(() => {
    if (!open || !event?.meetingId) {
      setOriginalData(null);
      return;
    }

    const fetchMeetingData = async () => {
      setIsFetchingMeeting(true);
      try {
        const { data, error } = await supabase
          .from("meetings")
          .select("id, guest_name, guest_email, guest_company, scheduled_at, duration_minutes, timezone, notes, additional_guests, status")
          .eq("id", event.meetingId!)
          .single();

        if (error || !data) {
          console.error("Error fetching meeting:", error);
          // Fallback to event data
          initFromEvent();
          return;
        }

        const meeting: MeetingData = {
          ...(data as unknown as MeetingData),
          additional_guests: normalizeAdditionalGuests((data as { additional_guests?: unknown }).additional_guests),
        };
        setOriginalData(meeting);

        // Extract meet link from notes
        const linkMatch = meeting.notes?.match(/Meet Link:\s*(https?:\/\/[^\s]+)/i);
        const extractedLink = linkMatch ? linkMatch[1] : "";
        setMeetLink(extractedLink);

        // Extract user notes (everything except the Meet Link line)
        const userNotes = meeting.notes
          ?.replace(/Meet Link:\s*https?:\/\/[^\s]+/i, "")
          .trim() || "";
        setNotes(userNotes);

        setGuestName(meeting.guest_name || "");
        setGuestEmail(meeting.guest_email || "");
        setGuestCompany(meeting.guest_company || "");
        setDuration(String(meeting.duration_minutes || 30));

        const zonedStart = toZonedTime(parseISO(meeting.scheduled_at), timezone);
        setSelectedDate(zonedStart);
        setSelectedTime(format(zonedStart, "HH:mm"));
      } catch (err) {
        console.error("Error fetching meeting data:", err);
        initFromEvent();
      } finally {
        setIsFetchingMeeting(false);
      }
    };

    const initFromEvent = () => {
      if (event) {
        const zonedStart = toZonedTime(parseISO(event.start), timezone);
        setSelectedDate(zonedStart);
        setSelectedTime(format(zonedStart, "HH:mm"));
        setGuestName(event.guestName || "");
        setGuestEmail(event.guestEmail || "");
        setGuestCompany(event.guestCompany || "");
        setDuration("30");
        setNotes("");
        setMeetLink("");
      }
    };

    fetchMeetingData();
  }, [open, event?.meetingId]);

  if (!event) return null;

  const zonedStart = toZonedTime(parseISO(event.start), timezone);
  const zonedEnd = toZonedTime(parseISO(event.end), timezone);
  const userZonedStart = toZonedTime(parseISO(event.start), userTimezone);

  const isOwnMeeting = !!event.meetingId;
  const meetingDate = parseISO(event.start);
  const isPastMeeting = isPast(meetingDate);

  const buildChangesDescription = (): string[] => {
    if (!originalData) return [];
    const changes: string[] = [];

    if (guestName !== (originalData.guest_name || ""))
      changes.push(`Nome: ${originalData.guest_name || "(vazio)"} → ${guestName || "(vazio)"}`);
    if (guestEmail !== (originalData.guest_email || ""))
      changes.push(`Email: ${originalData.guest_email || "(vazio)"} → ${guestEmail || "(vazio)"}`);
    if (guestCompany !== (originalData.guest_company || ""))
      changes.push(`Empresa: ${originalData.guest_company || "(vazio)"} → ${guestCompany || "(vazio)"}`);
    if (String(duration) !== String(originalData.duration_minutes || 30))
      changes.push(`Duração: ${originalData.duration_minutes}min → ${duration}min`);

    // Check date/time change
    if (selectedDate && selectedTime) {
      const newDateTimeStr = `${format(selectedDate, "yyyy-MM-dd")}T${selectedTime}:00`;
      const newScheduledAt = fromZonedTime(newDateTimeStr, timezone).toISOString();
      const origScheduledAt = originalData.scheduled_at;
      if (newScheduledAt !== origScheduledAt) {
        changes.push(`Horário reagendado`);
      }
    }

    // Check notes change
    const origUserNotes = originalData.notes
      ?.replace(/Meet Link:\s*https?:\/\/[^\s]+/i, "")
      .trim() || "";
    if (notes !== origUserNotes) {
      changes.push(`Observações atualizadas`);
    }

    return changes;
  };

  const handleSave = async () => {
    if (!event.meetingId) return;

    const changes = buildChangesDescription();
    if (changes.length === 0) {
      toast.info("Nenhuma alteração detectada");
      return;
    }

    try {
      setIsSaving(true);

      // Build new scheduled_at
      let newScheduledAt: string | undefined;
      if (selectedDate && selectedTime) {
        const dateTimeString = `${format(selectedDate, "yyyy-MM-dd")}T${selectedTime}:00`;
        newScheduledAt = fromZonedTime(dateTimeString, timezone).toISOString();
      }

      // Build full notes with meet link
      const fullNotes = meetLink
        ? `Meet Link: ${meetLink}${notes ? `\n${notes}` : ""}`
        : notes || undefined;

      const { data, error } = await supabase.functions.invoke("calendar-booking", {
        body: {
          action: "update_meeting_details",
          meetingId: event.meetingId,
          guestName: guestName || undefined,
          guestEmail: guestEmail || undefined,
          guestCompany: guestCompany || undefined,
          scheduledAt: newScheduledAt,
          durationMinutes: parseInt(duration),
          notes: fullNotes,
          timezone,
        },
      });

      if (error) throw error;

      if (data?.success) {
        // Log the changes in meeting_status_logs
        const currentStatus = originalData?.status || "scheduled";
        await supabase.from("meeting_status_logs").insert({
          meeting_id: event.meetingId,
          previous_status: currentStatus,
          new_status: currentStatus,
          changed_by_user_id: user?.id || null,
          reason: `Edição: ${changes.join("; ")}`,
        });

        toast.success("Reunião atualizada com sucesso!");
        if (data?.calendar_error) {
          toast.warning(`Aviso: ${data.calendar_error}`);
        }
        onOpenChange(false);
        onEventUpdated();
      } else {
        throw new Error(data?.error || "Erro ao atualizar reunião");
      }
    } catch (error) {
      console.error("Error saving meeting:", error);
      toast.error("Erro ao salvar alterações");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = async () => {
    if (!event.meetingId) {
      toast.error("Esta reunião não pode ser cancelada");
      return;
    }

    try {
      setIsCancelling(true);
      const { data, error } = await supabase.functions.invoke("calendar-booking", {
        body: {
          action: "cancel_meeting",
          meetingId: event.meetingId,
        },
      });

      if (error) throw error;
      if (data.success) {
        toast.success("Reunião cancelada com sucesso!");
        onOpenChange(false);
        onEventUpdated();
      } else {
        throw new Error(data.error || "Erro ao cancelar reunião");
      }
    } catch (error) {
      console.error("Error cancelling meeting:", error);
      toast.error("Erro ao cancelar reunião");
    } finally {
      setIsCancelling(false);
    }
  };

  const handleMarkNoShow = async () => {
    if (!event.meetingId) return;

    try {
      setIsMarkingNoShow(true);
      const { data: meetingData } = await supabase
        .from("meetings")
        .select("status")
        .eq("id", event.meetingId)
        .single();

      const previousStatus = meetingData?.status || "scheduled";

      const { error: updateError } = await supabase
        .from("meetings")
        .update({ status: "no_show" })
        .eq("id", event.meetingId);

      if (updateError) throw updateError;

      await supabase.from("meeting_status_logs").insert({
        meeting_id: event.meetingId,
        previous_status: previousStatus,
        new_status: "no_show",
        changed_by_user_id: user?.id || null,
        reason: "Prospect não compareceu à reunião",
      });

      toast.success("Reunião marcada como No Show. Comissão removida.");
      onOpenChange(false);
      onEventUpdated();
    } catch (error) {
      console.error("Error marking no-show:", error);
      toast.error("Erro ao marcar no-show");
    } finally {
      setIsMarkingNoShow(false);
    }
  };

  const anyActionLoading = isSaving || isCancelling || isMarkingNoShow || isLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarIcon className="h-5 w-5" />
            {isOwnMeeting ? "Editar Reunião" : event.title}
          </DialogTitle>
          <DialogDescription>
            {isOwnMeeting
              ? "Edite os detalhes da reunião. Alterações serão sincronizadas com o Google Calendar."
              : "Este evento não pode ser editado (evento externo)"}
          </DialogDescription>
        </DialogHeader>

        {isFetchingMeeting ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-4 py-4">
            {/* External event: read-only info */}
            {!isOwnMeeting && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">
                    {format(zonedStart, "HH:mm")} - {format(zonedEnd, "HH:mm")}
                  </span>
                  <span className="text-muted-foreground">({timezone})</span>
                </div>
                {timezone !== userTimezone && (
                  <div className="text-sm text-muted-foreground ml-6">
                    {format(userZonedStart, "HH:mm")} ({userTimezone})
                  </div>
                )}
                <div className="text-sm text-muted-foreground ml-6">
                  {format(zonedStart, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })}
                </div>
              </div>
            )}

            {/* Own meeting: editable form */}
            {isOwnMeeting && (
              <>
                {/* Guest info */}
                <div className="space-y-3">
                  <Label className="text-sm font-medium">Convidado</Label>
                  <div className="grid gap-2">
                    <Input
                      placeholder="Nome do convidado"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                    />
                    <Input
                      placeholder="Email do convidado"
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                    />
                    <Input
                      placeholder="Empresa"
                      value={guestCompany}
                      onChange={(e) => setGuestCompany(e.target.value)}
                    />
                  </div>
                </div>

                {/* Date & Time */}
                <div className="space-y-3">
                  <Label className="text-sm font-medium">Data e Horário</Label>
                  <div className="flex gap-2">
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            "flex-1 justify-start text-left font-normal",
                            !selectedDate && "text-muted-foreground"
                          )}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {selectedDate
                            ? format(selectedDate, "dd/MM/yyyy")
                            : "Selecionar data"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={selectedDate}
                          onSelect={setSelectedDate}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>

                    <Select value={selectedTime} onValueChange={setSelectedTime}>
                      <SelectTrigger className="w-28">
                        <SelectValue placeholder="Horário" />
                      </SelectTrigger>
                      <SelectContent>
                        {TIME_SLOTS.map((time) => (
                          <SelectItem key={time} value={time}>
                            {time}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {timezone !== userTimezone && selectedDate && selectedTime && (
                    <p className="text-xs text-muted-foreground">
                      Fuso: {timezone}
                    </p>
                  )}
                </div>

                {/* Duration */}
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Duração</Label>
                  <Select value={duration} onValueChange={setDuration}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DURATION_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Meet link (read-only) */}
                {meetLink && (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground">
                      Link da reunião
                    </Label>
                    <a
                      href={meetLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-primary underline break-all"
                    >
                      {meetLink}
                    </a>
                  </div>
                )}

                {/* Notes */}
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Observações</Label>
                  <Textarea
                    placeholder="Adicionar observações..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                  />
                </div>
              </>
            )}
          </div>
        )}

        <DialogFooter className="flex flex-wrap gap-2">
          {isOwnMeeting && (
            <>
              {isPastMeeting && (
                <Button
                  variant="outline"
                  onClick={handleMarkNoShow}
                  disabled={anyActionLoading}
                  className="border-destructive text-destructive hover:bg-destructive/10"
                >
                  {isMarkingNoShow ? (
                    "Marcando..."
                  ) : (
                    <>
                      <UserX className="h-4 w-4 mr-2" />
                      Marcar No Show
                    </>
                  )}
                </Button>
              )}
              <Button
                variant="destructive"
                onClick={handleCancel}
                disabled={anyActionLoading}
              >
                {isCancelling ? (
                  "Cancelando..."
                ) : (
                  <>
                    <Trash2 className="h-4 w-4 mr-2" />
                    Cancelar Reunião
                  </>
                )}
              </Button>
              <Button onClick={handleSave} disabled={anyActionLoading}>
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    Salvar Alterações
                  </>
                )}
              </Button>
            </>
          )}
          {!isOwnMeeting && (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              <X className="h-4 w-4 mr-2" />
              Fechar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
