import { format } from "date-fns";
import { cn } from "@/lib/utils";

interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay?: boolean;
}

interface DayScheduleViewProps {
  events: CalendarEvent[];
  selectedTime: string;
  onSelectTime: (time: string) => void;
  availableSlots: string[];
  isLoading?: boolean;
}

const HOURS = Array.from({ length: 10 }, (_, i) => i + 9); // 9 AM to 6 PM

export function DayScheduleView({ 
  events, 
  selectedTime, 
  onSelectTime, 
  availableSlots,
  isLoading 
}: DayScheduleViewProps) {
  
  const getEventStyle = (event: CalendarEvent) => {
    if (event.allDay) return null;
    
    const start = new Date(event.start);
    const end = new Date(event.end);
    const startHour = start.getHours() + start.getMinutes() / 60;
    const endHour = end.getHours() + end.getMinutes() / 60;
    
    // Only show events within business hours
    if (endHour < 9 || startHour > 18) return null;
    
    const clampedStart = Math.max(startHour, 9);
    const clampedEnd = Math.min(endHour, 18);
    
    const top = ((clampedStart - 9) / 9) * 100;
    const height = ((clampedEnd - clampedStart) / 9) * 100;
    
    return { top: `${top}%`, height: `${height}%` };
  };

  const formatSlotTime = (slot: string) => {
    const date = new Date(slot);
    return format(date, 'HH:mm');
  };

  const getSlotPosition = (slot: string) => {
    const date = new Date(slot);
    const hour = date.getHours() + date.getMinutes() / 60;
    return ((hour - 9) / 9) * 100;
  };

  if (isLoading) {
    return (
      <div className="h-[360px] flex items-center justify-center text-muted-foreground">
        Carregando calendário...
      </div>
    );
  }

  return (
    <div className="relative border rounded-lg overflow-hidden bg-background">
      {/* Time labels */}
      <div className="flex">
        <div className="w-14 flex-shrink-0 border-r bg-muted/30">
          {HOURS.map(hour => (
            <div 
              key={hour} 
              className="h-10 text-xs text-muted-foreground flex items-start justify-end pr-2 pt-0.5"
            >
              {`${hour.toString().padStart(2, '0')}:00`}
            </div>
          ))}
        </div>
        
        {/* Schedule area */}
        <div className="flex-1 relative" style={{ height: `${HOURS.length * 40}px` }}>
          {/* Hour grid lines */}
          {HOURS.map((hour, index) => (
            <div 
              key={hour}
              className="absolute left-0 right-0 border-b border-border/50"
              style={{ top: `${(index / HOURS.length) * 100}%`, height: `${100 / HOURS.length}%` }}
            />
          ))}
          
          {/* Existing events */}
          {events.filter(e => !e.allDay).map(event => {
            const style = getEventStyle(event);
            if (!style) return null;
            
            return (
              <div
                key={event.id}
                className="absolute left-1 right-1 bg-destructive/20 border-l-2 border-destructive rounded-r px-2 py-0.5 overflow-hidden"
                style={style}
              >
                <p className="text-xs font-medium text-destructive truncate">
                  {event.title}
                </p>
                <p className="text-[10px] text-destructive/70">
                  {format(new Date(event.start), 'HH:mm')} - {format(new Date(event.end), 'HH:mm')}
                </p>
              </div>
            );
          })}
          
          {/* Available slots as clickable buttons */}
          {availableSlots.map(slot => {
            const time = formatSlotTime(slot);
            const top = getSlotPosition(slot);
            
            return (
              <button
                key={slot}
                onClick={() => onSelectTime(time)}
                className={cn(
                  "absolute left-1 right-1 h-[18px] rounded text-xs font-medium transition-colors",
                  selectedTime === time 
                    ? "bg-primary text-primary-foreground"
                    : "bg-green-500/20 text-green-700 hover:bg-green-500/30 dark:text-green-400"
                )}
                style={{ top: `${top}%` }}
              >
                {time}
              </button>
            );
          })}
        </div>
      </div>
      
      {/* All day events */}
      {events.filter(e => e.allDay).length > 0 && (
        <div className="border-t p-2 bg-muted/30">
          <p className="text-xs text-muted-foreground mb-1">Dia inteiro:</p>
          {events.filter(e => e.allDay).map(event => (
            <div 
              key={event.id}
              className="text-xs bg-destructive/20 text-destructive px-2 py-1 rounded mb-1"
            >
              {event.title}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
