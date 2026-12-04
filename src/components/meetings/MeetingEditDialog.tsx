import { useState, useEffect, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarIcon, Plus, X, Loader2, Users, AlertTriangle, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useBookableUsers } from '@/hooks/useBookableUsers';
import { supabase } from '@/integrations/supabase/client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface MeetingEditData {
  guestName: string;
  guestEmail: string;
  guestCompany: string;
  scheduledAt: string;
  additionalGuests: string[];
  timezone: string;
  performerUserId?: string;
}

interface MeetingEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meeting: {
    id: string;
    guest_name: string | null;
    guest_email: string | null;
    guest_company: string | null;
    scheduled_at: string;
    timezone: string;
    additional_guests?: string[];
    scheduled_by_user_id?: string;
    performer_user_id?: string;
  } | null;
  onSave: (meetingId: string, data: MeetingEditData) => Promise<void>;
  isSaving?: boolean;
}

const TIME_SLOTS = [
  '08:00', '08:30', '09:00', '09:30', '10:00', '10:30',
  '11:00', '11:30', '12:00', '12:30', '13:00', '13:30',
  '14:00', '14:30', '15:00', '15:30', '16:00', '16:30',
  '17:00', '17:30', '18:00', '18:30', '19:00', '19:30',
];

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isValidEmail = (email: string) => emailRegex.test(email.trim().toLowerCase());

export default function MeetingEditDialog({
  open,
  onOpenChange,
  meeting,
  onSave,
  isSaving = false,
}: MeetingEditDialogProps) {
  const { bookableUsers, isLoading: isLoadingReps } = useBookableUsers();
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestCompany, setGuestCompany] = useState('');
  const [selectedDate, setSelectedDate] = useState<Date | undefined>();
  const [selectedTime, setSelectedTime] = useState('');
  const [additionalGuests, setAdditionalGuests] = useState<string[]>([]);
  const [newGuestEmail, setNewGuestEmail] = useState('');
  const [selectedRepId, setSelectedRepId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Availability check state
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);
  const [busySlotDetected, setBusySlotDetected] = useState(false);
  const [busySlotOverridden, setBusySlotOverridden] = useState(false);

  // Só quem tem o Google Calendar conectado pode receber a reunião — sem
  // calendário o convite do vendedor não é criado. O vendedor ATUAL é mantido
  // na lista mesmo desconectado, senão o Select ficaria sem rótulo ao editar
  // reuniões antigas (e trocaria o vendedor sem querer ao salvar).
  const selectableReps = useMemo(() => {
    const currentRepId = (meeting as any)?.performer_user_id;
    return bookableUsers.filter(
      (rep) => rep.is_calendar_connected || rep.id === currentRepId,
    );
  }, [bookableUsers, meeting]);

  // Reset form when meeting changes
  useEffect(() => {
    if (meeting && open) {
      setGuestName(meeting.guest_name || '');
      setGuestEmail(meeting.guest_email || '');
      setGuestCompany(meeting.guest_company || '');
      setAdditionalGuests(meeting.additional_guests || []);
      setSelectedRepId((meeting as any).performer_user_id || '');
      setNewGuestEmail('');
      setErrors({});
      setBusySlotDetected(false);
      setBusySlotOverridden(false);

      const scheduledDate = new Date(meeting.scheduled_at);
      setSelectedDate(scheduledDate);
      setSelectedTime(format(scheduledDate, 'HH:mm'));
    }
  }, [meeting, open]);

  // Check availability when rep, date or time changes
  const checkAvailability = useCallback(async (repId: string, date: Date, time: string) => {
    if (!repId || !date || !time || !meeting) return;

    // Skip check if nothing changed from original
    const originalRepId = meeting.scheduled_by_user_id || '';
    const originalDate = format(new Date(meeting.scheduled_at), 'yyyy-MM-dd');
    const originalTime = format(new Date(meeting.scheduled_at), 'HH:mm');
    const newDate = format(date, 'yyyy-MM-dd');

    // If rep didn't change and date/time didn't change, no need to check
    if (repId === originalRepId && newDate === originalDate && time === originalTime) {
      setBusySlotDetected(false);
      setBusySlotOverridden(false);
      return;
    }

    setIsCheckingAvailability(true);
    setBusySlotDetected(false);
    setBusySlotOverridden(false);

    try {
      const dateStr = format(date, 'yyyy-MM-dd');
      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: {
          action: 'check_availability',
          performerUserId: repId,
          date: dateStr,
          timezone: meeting.timezone,
        },
      });

      if (error) {
        console.error('Error checking availability:', error);
        return;
      }

      const availableSlots: string[] = data?.availableSlots || [];
      const isRealAvailability = data?.is_real_availability === true;

      // Only enforce check if we have real calendar data
      // availableSlots come as "YYYY-MM-DDThh:mm:00", time is "hh:mm"
      const isSlotAvailable = availableSlots.some(slot => {
        const slotTime = slot.includes('T') ? slot.split('T')[1]?.substring(0, 5) : slot;
        return slotTime === time;
      });

      if (isRealAvailability && !isSlotAvailable) {
        setBusySlotDetected(true);
      } else {
        setBusySlotDetected(false);
      }
    } catch (err) {
      console.error('Availability check failed:', err);
    } finally {
      setIsCheckingAvailability(false);
    }
  }, [meeting]);

  // Trigger availability check when rep, date or time changes
  useEffect(() => {
    if (!open || !meeting || !selectedRepId || !selectedDate || !selectedTime) return;

    const timer = setTimeout(() => {
      checkAvailability(selectedRepId, selectedDate, selectedTime);
    }, 300); // debounce

    return () => clearTimeout(timer);
  }, [selectedRepId, selectedDate, selectedTime, open, meeting, checkAvailability]);

  const handleAddGuest = () => {
    const email = newGuestEmail.trim().toLowerCase();
    
    if (!email) return;
    
    if (!isValidEmail(email)) {
      toast.error('Email inválido');
      return;
    }
    
    if (email === guestEmail.toLowerCase()) {
      toast.error('Este é o email do convidado principal');
      return;
    }
    
    if (additionalGuests.includes(email)) {
      toast.error('Este email já foi adicionado');
      return;
    }
    
    setAdditionalGuests([...additionalGuests, email]);
    setNewGuestEmail('');
  };

  const handleRemoveGuest = (email: string) => {
    setAdditionalGuests(additionalGuests.filter(g => g !== email));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddGuest();
    }
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!guestName.trim()) {
      newErrors.guestName = 'Nome é obrigatório';
    }

    if (!guestEmail.trim()) {
      newErrors.guestEmail = 'Email é obrigatório';
    } else if (!isValidEmail(guestEmail)) {
      newErrors.guestEmail = 'Email inválido';
    }

    if (!guestCompany.trim()) {
      newErrors.guestCompany = 'Empresa é obrigatória';
    }

    if (!selectedDate) {
      newErrors.date = 'Data é obrigatória';
    } else {
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      if (selectedDate < now) {
        newErrors.date = 'Data não pode ser no passado';
      }
    }

    if (!selectedTime) {
      newErrors.time = 'Horário é obrigatório';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async () => {
    if (!validate() || !meeting || !selectedDate) return;

    // Block if busy slot detected and not overridden
    if (busySlotDetected && !busySlotOverridden) {
      toast.error('Por favor, confirme que deseja agendar em um horário já ocupado');
      return;
    }

    // Build the scheduled_at ISO string
    const [hours, minutes] = selectedTime.split(':');
    const scheduledDate = new Date(selectedDate);
    scheduledDate.setHours(parseInt(hours), parseInt(minutes), 0, 0);

    try {
      await onSave(meeting.id, {
        guestName: guestName.trim(),
        guestEmail: guestEmail.trim().toLowerCase(),
        guestCompany: guestCompany.trim(),
        scheduledAt: scheduledDate.toISOString(),
        additionalGuests,
        timezone: meeting.timezone,
        performerUserId: selectedRepId || undefined,
      });
      onOpenChange(false);
    } catch (error) {
      // Error handling is done in the parent component
    }
  };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar Reunião</DialogTitle>
          <DialogDescription>
            Altere os dados do convidado, data/horário ou adicione mais participantes.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Guest Name */}
          <div className="space-y-2">
            <Label htmlFor="guestName">Nome do Convidado *</Label>
            <Input
              id="guestName"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Nome do convidado"
              className={errors.guestName ? 'border-destructive' : ''}
            />
            {errors.guestName && (
              <p className="text-sm text-destructive">{errors.guestName}</p>
            )}
          </div>

          {/* Guest Email */}
          <div className="space-y-2">
            <Label htmlFor="guestEmail">Email do Convidado *</Label>
            <Input
              id="guestEmail"
              type="email"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
              placeholder="email@empresa.com"
              className={errors.guestEmail ? 'border-destructive' : ''}
            />
            {errors.guestEmail && (
              <p className="text-sm text-destructive">{errors.guestEmail}</p>
            )}
          </div>

          {/* Guest Company */}
          <div className="space-y-2">
            <Label htmlFor="guestCompany">Empresa *</Label>
            <Input
              id="guestCompany"
              value={guestCompany}
              onChange={(e) => setGuestCompany(e.target.value)}
              placeholder="Nome da empresa"
              className={errors.guestCompany ? 'border-destructive' : ''}
            />
            {errors.guestCompany && (
              <p className="text-sm text-destructive">{errors.guestCompany}</p>
            )}
          </div>

          {/* Date and Time */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Data *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !selectedDate && 'text-muted-foreground',
                      errors.date && 'border-destructive'
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {selectedDate ? format(selectedDate, 'dd/MM/yyyy', { locale: ptBR }) : 'Selecione'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={setSelectedDate}
                    disabled={(date) => date < today}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              {errors.date && (
                <p className="text-sm text-destructive">{errors.date}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Horário *</Label>
              <Select value={selectedTime} onValueChange={setSelectedTime}>
                <SelectTrigger className={errors.time ? 'border-destructive' : ''}>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {TIME_SLOTS.map((time) => (
                    <SelectItem key={time} value={time}>
                      {time}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.time && (
                <p className="text-sm text-destructive">{errors.time}</p>
              )}
            </div>
          </div>

          {/* Vendedor da Reunião */}
          <div className="space-y-2">
            <Label>Vendedor da Reunião</Label>
            <Select value={selectedRepId} onValueChange={setSelectedRepId}>
              <SelectTrigger>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-muted-foreground" />
                  <SelectValue placeholder={isLoadingReps ? 'Carregando...' : 'Selecione o vendedor'} />
                </div>
              </SelectTrigger>
              <SelectContent>
                {selectableReps.map((rep) => (
                  <SelectItem key={rep.id} value={rep.id}>
                    {rep.full_name}
                    {!rep.is_calendar_connected && ' (sem calendário)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isCheckingAvailability && (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                Verificando disponibilidade...
              </p>
            )}
          </div>

          {/* Busy Slot Warning */}
          {busySlotDetected && (
            <Alert className="border-amber-500 bg-amber-50 dark:bg-amber-950/30">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <AlertDescription className="space-y-2">
                <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
                  O vendedor selecionado já tem compromisso neste horário.
                </p>
                <Button
                  variant={busySlotOverridden ? 'outline' : 'secondary'}
                  size="sm"
                  onClick={() => setBusySlotOverridden(true)}
                  className={cn(
                    'w-full text-xs',
                    !busySlotOverridden && 'border-amber-500 bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-900 dark:text-amber-200 dark:hover:bg-amber-800'
                  )}
                >
                  {busySlotOverridden ? (
                    <>
                      <Check className="h-3 w-3 mr-1" />
                      Confirmado - agendar mesmo assim
                    </>
                  ) : (
                    'Agendar mesmo assim'
                  )}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label>Convidados Adicionais</Label>
            <div className="flex gap-2">
              <Input
                value={newGuestEmail}
                onChange={(e) => setNewGuestEmail(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="email@exemplo.com"
                type="email"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={handleAddGuest}
                disabled={!newGuestEmail.trim()}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Pressione Enter ou clique em + para adicionar
            </p>

            {additionalGuests.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {additionalGuests.map((email) => (
                  <Badge
                    key={email}
                    variant="secondary"
                    className="flex items-center gap-1 pr-1"
                  >
                    {email}
                    <button
                      type="button"
                      onClick={() => handleRemoveGuest(email)}
                      className="ml-1 hover:bg-muted rounded-full p-0.5"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleSave}
            disabled={isSaving || isCheckingAvailability || (busySlotDetected && !busySlotOverridden)}
          >
            {isSaving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Salvando...
              </>
            ) : (
              'Salvar Alterações'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
