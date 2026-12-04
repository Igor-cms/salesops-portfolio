import { format, addDays, startOfWeek, isSameDay, parseISO } from "date-fns";
import { toZonedTime, fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { ptBR } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useRef, useEffect, memo } from "react";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface CalendarEvent {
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

export interface PendingMeeting {
  date: Date;
  time: string;
  guestName: string;
  guestCompany: string;
}

interface WeekScheduleViewProps {
  events: CalendarEvent[];
  selectedDate: Date;
  hasUserSelectedDay?: boolean;
  selectedTime: string;
  onSelectDate: (date: Date) => void;
  onSelectTime: (time: string) => void;
  availableSlots: string[];
  isLoading?: boolean;
  onWeekChange: (direction: 'prev' | 'next') => void;
  timezone: string;
  userTimezone?: string;
  pendingMeetings?: PendingMeeting[];
  onBusySlotSelected?: (isBusy: boolean) => void;
  onEventClick?: (event: CalendarEvent) => void;
  slotGranularity?: 15 | 30;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i); // 0 to 23
const HOUR_HEIGHT = 48; // pixels per hour

function WeekScheduleViewComponent({
  events,
  selectedDate,
  hasUserSelectedDay = false,
  selectedTime,
  onSelectDate,
  onSelectTime, 
  availableSlots,
  isLoading,
  onWeekChange,
  timezone,
  userTimezone,
  pendingMeetings = [],
  onBusySlotSelected,
  onEventClick,
  slotGranularity = 30,
}: WeekScheduleViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // Scroll to 8am on mount
  useEffect(() => {
    if (scrollRef.current) {
      const scrollTo = 8 * HOUR_HEIGHT;
      scrollRef.current.scrollTop = scrollTo;
    }
  }, []);

  // Get short timezone name
  const getShortTimezone = (tz: string) => {
    try {
      return new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'short' })
        .formatToParts(new Date())
        .find(part => part.type === 'timeZoneName')?.value || tz;
    } catch {
      return tz.split('/').pop() || tz;
    }
  };

  const showDualTimezone = userTimezone && userTimezone !== timezone;
  
  const getEventsForDay = (day: Date) => {
    return events.filter(event => {
      try {
        const eventDate = toZonedTime(parseISO(event.start), timezone);
        return isSameDay(eventDate, day);
      } catch {
        return false;
      }
    });
  };

  const getEventStyle = (event: CalendarEvent) => {
    if (event.allDay) return null;
    
    try {
      const start = toZonedTime(parseISO(event.start), timezone);
      const end = toZonedTime(parseISO(event.end), timezone);
      const startHour = start.getHours() + start.getMinutes() / 60;
      const endHour = end.getHours() + end.getMinutes() / 60;
      
      const top = startHour * HOUR_HEIGHT;
      const height = Math.max((endHour - startHour) * HOUR_HEIGHT, 20);
      
      return { top: `${top}px`, height: `${height}px` };
    } catch {
      return null;
    }
  };

  const isTimeSlotBusy = (day: Date, hour: number, minute: number, durationMin = 30) => {
    const slotStart = new Date(day);
    slotStart.setHours(hour, minute, 0, 0);
    const slotEnd = new Date(slotStart.getTime() + durationMin * 60 * 1000);
    
    return events.some(event => {
      if (event.allDay) return false;
      try {
        const eventStart = toZonedTime(parseISO(event.start), timezone);
        const eventEnd = toZonedTime(parseISO(event.end), timezone);
        return slotStart < eventEnd && slotEnd > eventStart;
      } catch {
        return false;
      }
    });
  };

  const handleTimeClick = (day: Date, hour: number, minute: number) => {
    const isBusy = isTimeSlotBusy(day, hour, minute);
    
    // Notify parent about busy slot status
    onBusySlotSelected?.(isBusy);
    
    onSelectDate(day);
    onSelectTime(`${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`);
  };

  const getSelectedTimePosition = (day: Date) => {
    if (!selectedTime || !isSameDay(day, selectedDate)) return null;
    const [hours, minutes] = selectedTime.split(':').map(Number);
    return (hours + minutes / 60) * HOUR_HEIGHT;
  };

  const getPendingMeetingsForDay = (day: Date) => {
    return pendingMeetings.filter(meeting => isSameDay(meeting.date, day));
  };

  const getPendingMeetingPosition = (time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    return (hours + minutes / 60) * HOUR_HEIGHT;
  };

  const formatTimeInUserTz = (time: string, day: Date) => {
    if (!showDualTimezone || !userTimezone) return null;
    try {
      const dateStr = format(day, 'yyyy-MM-dd');
      const dateTimeStr = `${dateStr}T${time}:00`;
      const utcDate = fromZonedTime(dateTimeStr, timezone);
      return formatInTimeZone(utcDate, userTimezone, 'HH:mm');
    } catch {
      return null;
    }
  };

  // Get tooltip content with dual timezone info
  const getDualTimezoneTooltip = (hour: number, minute: number, day: Date) => {
    const time = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
    const userTime = formatTimeInUserTz(time, day);
    
    if (!userTime || !showDualTimezone || !userTimezone) return null;
    
    return {
      selectedTime: time,
      selectedTz: getShortTimezone(timezone),
      userTime,
      userTz: getShortTimezone(userTimezone)
    };
  };

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center text-muted-foreground">
        Carregando calendário...
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full border rounded-lg overflow-hidden bg-background">
      {/* Week navigation header */}
      <div className="flex items-center justify-between p-2 border-b bg-muted/30 flex-shrink-0">
        <Button variant="ghost" size="sm" className="text-foreground" onClick={() => onWeekChange('prev')}>
          <ChevronLeft className="h-5 w-5" />
        </Button>
        <div className="text-center">
          <span className="text-sm font-medium text-foreground">
            {format(weekStart, "d 'de' MMMM", { locale: ptBR })} - {format(addDays(weekStart, 6), "d 'de' MMMM, yyyy", { locale: ptBR })}
          </span>
          {/* Dual timezone indicator */}
          <div className="text-xs text-muted-foreground">
            {getShortTimezone(timezone)}
            {showDualTimezone && (
              <span className="ml-2 text-primary/70">
                ({getShortTimezone(userTimezone!)})
              </span>
            )}
          </div>
        </div>
        <Button variant="ghost" size="sm" className="text-foreground" onClick={() => onWeekChange('next')}>
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {/* Day headers */}
      <div className="flex border-b flex-shrink-0">
        <div className="w-12 flex-shrink-0 border-r bg-muted/30" />
        {weekDays.map((day, index) => {
          const isSelected = hasUserSelectedDay && isSameDay(day, selectedDate);
          const isToday = isSameDay(day, new Date());
          const isPast = day < new Date() && !isToday;
          
          return (
            <div
              key={index}
              className={cn(
                "flex-1 py-2 text-center border-r last:border-r-0",
                isSelected && "bg-primary/10",
                isToday && !isSelected && "bg-accent/50",
                isPast && "opacity-50"
              )}
            >
              <div className="text-xs text-muted-foreground uppercase">
                {format(day, 'EEE', { locale: ptBR })}
              </div>
              <div className={cn(
                "text-base font-semibold",
                isSelected && "text-primary",
                isToday && !isSelected && "text-accent-foreground"
              )}>
                {format(day, 'd')}
              </div>
            </div>
          );
        })}
      </div>

      {/* Schedule grid */}
      <ScrollArea className="flex-1" ref={scrollRef}>
        <div className="flex" style={{ height: `${HOURS.length * HOUR_HEIGHT}px` }}>
          {/* Time labels */}
          <div className="w-12 flex-shrink-0 border-r bg-muted/30 relative">
            {HOURS.map(hour => (
              <div 
                key={hour} 
                className="absolute left-0 right-0 text-[10px] text-muted-foreground flex items-start justify-end pr-1"
                style={{ top: `${hour * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
              >
                {`${hour.toString().padStart(2, '0')}:00`}
              </div>
            ))}
          </div>
          
          {/* Day columns */}
          {weekDays.map((day, dayIndex) => {
            const dayEvents = getEventsForDay(day);
            const isSelected = hasUserSelectedDay && isSameDay(day, selectedDate);
            const isPast = day < new Date() && !isSameDay(day, new Date());
            const selectedPos = getSelectedTimePosition(day);
            
            return (
              <div 
                key={dayIndex}
                className={cn(
                  "flex-1 relative border-r last:border-r-0",
                  isSelected && "bg-primary/5"
                )}
              >
                {/* Hour grid lines and clickable areas */}
                {HOURS.map((hour) => {
                  const subSlots = slotGranularity === 15 ? 4 : 2;
                  const stepMin = 60 / subSlots;
                  return (
                    <div
                      key={hour}
                      className="absolute left-0 right-0 border-b border-border/30"
                      style={{ top: `${hour * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                    >
                      {Array.from({ length: subSlots }).map((_, idx) => {
                        const minute = Math.round(idx * stepMin);
                        const busy = isTimeSlotBusy(day, hour, minute, 30);
                        const tooltip = getDualTimezoneTooltip(hour, minute, day);
                        const heightPct = 100 / subSlots;
                        return (
                          <TooltipProvider key={idx} delayDuration={300}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div
                                  className={cn(
                                    "absolute inset-x-0 transition-colors cursor-pointer",
                                    idx > 0 && "border-t border-border/20",
                                    !isPast && !busy && "hover:bg-green-500/20",
                                    !isPast && busy && "hover:bg-amber-500/20",
                                    isPast && "cursor-not-allowed opacity-50"
                                  )}
                                  style={{ top: `${idx * heightPct}%`, height: `${heightPct}%` }}
                                  onClick={() => !isPast && handleTimeClick(day, hour, minute)}
                                />
                              </TooltipTrigger>
                              {tooltip && (
                                <TooltipContent side="left" className="text-xs">
                                  <div className="flex flex-col gap-0.5">
                                    <span className="font-medium">{tooltip.selectedTz}: {tooltip.selectedTime}</span>
                                    <span className="text-muted-foreground">{tooltip.userTz}: {tooltip.userTime}</span>
                                  </div>
                                </TooltipContent>
                              )}
                            </Tooltip>
                          </TooltipProvider>
                        );
                      })}
                    </div>
                  );
                })}
                
                {/* Events with hover card */}
                {dayEvents.filter(e => !e.allDay).map(event => {
                  const style = getEventStyle(event);
                  if (!style) return null;
                  
                  const start = toZonedTime(parseISO(event.start), timezone);
                  const end = toZonedTime(parseISO(event.end), timezone);
                  
                  // Get user timezone times if different
                  const userStart = userTimezone && userTimezone !== timezone
                    ? toZonedTime(parseISO(event.start), userTimezone)
                    : null;
                  
                  return (
                    <HoverCard key={event.id} openDelay={200} closeDelay={100}>
                      <HoverCardTrigger asChild>
                        <div
                          className="absolute left-0.5 right-0.5 bg-destructive/80 border-l-2 border-destructive rounded px-1 py-0.5 overflow-hidden z-20 shadow-sm cursor-pointer hover:bg-destructive/90 transition-colors"
                          style={style}
                          onClick={() => onEventClick?.(event)}
                        >
                          <p className="text-[10px] font-medium text-destructive-foreground truncate">
                            {format(start, 'HH:mm')} - {event.title}
                          </p>
                        </div>
                      </HoverCardTrigger>
                      <HoverCardContent className="w-64" side="right" align="start">
                        <div className="space-y-2">
                          <h4 className="font-semibold text-sm">{event.title}</h4>
                          <div className="text-xs space-y-1">
                            <p className="text-muted-foreground">
                              {format(start, "EEEE, d 'de' MMMM", { locale: ptBR })}
                            </p>
                            <p className="font-medium">
                              {format(start, 'HH:mm')} - {format(end, 'HH:mm')}
                              <span className="text-muted-foreground ml-1">
                                ({getShortTimezone(timezone)})
                              </span>
                            </p>
                            {userStart && (
                              <p className="text-primary/80">
                                {format(userStart, 'HH:mm')}
                                <span className="text-muted-foreground ml-1">
                                  ({getShortTimezone(userTimezone!)})
                                </span>
                              </p>
                            )}
                            {event.guestName && (
                              <div className="pt-1 border-t mt-1">
                                <p className="font-medium">{event.guestName}</p>
                                {event.guestCompany && (
                                  <p className="text-muted-foreground">{event.guestCompany}</p>
                                )}
                                {event.guestEmail && (
                                  <p className="text-muted-foreground">{event.guestEmail}</p>
                                )}
                              </div>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground italic">
                            Clique para {event.meetingId ? 'editar' : 'ver detalhes'}
                          </p>
                        </div>
                      </HoverCardContent>
                    </HoverCard>
                  );
                })}
                
                {/* Pending meetings */}
                {getPendingMeetingsForDay(day).map((meeting, idx) => (
                  <div
                    key={`pending-${idx}`}
                    className="absolute left-0.5 right-0.5 bg-orange-100 dark:bg-orange-900/30 border-l-2 border-orange-400 rounded px-1 py-0.5 overflow-hidden z-25 shadow-sm animate-pulse"
                    style={{ 
                      top: `${getPendingMeetingPosition(meeting.time)}px`,
                      height: `${0.5 * HOUR_HEIGHT}px`
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <Loader2 className="h-2.5 w-2.5 text-orange-600 dark:text-orange-400 animate-spin" />
                      <p className="text-[9px] font-medium text-orange-700 dark:text-orange-300 truncate">
                        Enviando convite...
                      </p>
                    </div>
                    <p className="text-[8px] text-orange-600 dark:text-orange-400 truncate">
                      {meeting.guestName} ({meeting.guestCompany})
                    </p>
                  </div>
                ))}

                {/* Selected time indicator with dual timezone */}
                {selectedPos !== null && (
                  <div
                    className="absolute left-0.5 right-0.5 h-6 bg-primary rounded flex items-center justify-center z-30 shadow-md"
                    style={{ top: `${selectedPos}px` }}
                  >
                    <span className="text-[11px] font-medium text-primary-foreground">
                      {selectedTime}
                      {showDualTimezone && userTimezone && (
                        <span className="opacity-70 ml-1">
                          ({getShortTimezone(userTimezone)}: {formatTimeInUserTz(selectedTime, day) || selectedTime})
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}

// Memoize to prevent re-renders when parent state (like guest form inputs) changes
export const WeekScheduleView = memo(WeekScheduleViewComponent);
