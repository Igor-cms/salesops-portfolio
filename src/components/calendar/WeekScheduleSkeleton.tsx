import { Skeleton } from "@/components/ui/skeleton";
import { format, addDays, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface WeekScheduleSkeletonProps {
  selectedDate: Date;
  onWeekChange: (direction: 'prev' | 'next') => void;
}

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]; // Business hours for skeleton
const HOUR_HEIGHT = 48;

export function WeekScheduleSkeleton({ selectedDate, onWeekChange }: WeekScheduleSkeletonProps) {
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  return (
    <div className="flex flex-col h-full border rounded-lg overflow-hidden bg-background">
      {/* Week navigation header */}
      <div className="flex items-center justify-between p-2 border-b bg-muted/30 flex-shrink-0">
        <Button variant="ghost" size="sm" onClick={() => onWeekChange('prev')}>
          <ChevronLeft className="h-5 w-5" />
        </Button>
        <div className="text-center">
          <span className="text-sm font-medium text-foreground">
            {format(weekStart, "d 'de' MMMM", { locale: ptBR })} - {format(addDays(weekStart, 6), "d 'de' MMMM, yyyy", { locale: ptBR })}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onWeekChange('next')}>
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      {/* Day headers */}
      <div className="flex border-b flex-shrink-0">
        <div className="w-12 flex-shrink-0 border-r bg-muted/30" />
        {weekDays.map((day, index) => (
          <div
            key={index}
            className="flex-1 py-2 text-center border-r last:border-r-0"
          >
            <div className="text-xs text-muted-foreground uppercase">
              {format(day, 'EEE', { locale: ptBR })}
            </div>
            <div className="text-base font-semibold">
              {format(day, 'd')}
            </div>
          </div>
        ))}
      </div>

      {/* Skeleton grid */}
      <div className="flex-1 overflow-hidden">
        <div className="flex h-full">
          {/* Time labels skeleton */}
          <div className="w-12 flex-shrink-0 border-r bg-muted/30 relative">
            {HOURS.map(hour => (
              <div 
                key={hour} 
                className="absolute left-0 right-0 text-[10px] text-muted-foreground flex items-start justify-end pr-1"
                style={{ top: `${(hour - 8) * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
              >
                {`${hour.toString().padStart(2, '0')}:00`}
              </div>
            ))}
          </div>
          
          {/* Day columns with skeleton events */}
          {weekDays.map((_, dayIndex) => (
            <div 
              key={dayIndex}
              className="flex-1 relative border-r last:border-r-0"
            >
              {/* Random skeleton events */}
              {dayIndex % 2 === 0 && (
                <Skeleton 
                  className="absolute left-0.5 right-0.5 rounded opacity-40"
                  style={{ 
                    top: `${(2 + dayIndex * 0.5) * HOUR_HEIGHT}px`, 
                    height: `${HOUR_HEIGHT}px` 
                  }} 
                />
              )}
              {dayIndex % 3 === 0 && (
                <Skeleton 
                  className="absolute left-0.5 right-0.5 rounded opacity-40"
                  style={{ 
                    top: `${(5 + dayIndex * 0.3) * HOUR_HEIGHT}px`, 
                    height: `${HOUR_HEIGHT * 0.5}px` 
                  }} 
                />
              )}
              {dayIndex === 2 && (
                <Skeleton 
                  className="absolute left-0.5 right-0.5 rounded opacity-40"
                  style={{ 
                    top: `${7 * HOUR_HEIGHT}px`, 
                    height: `${HOUR_HEIGHT * 1.5}px` 
                  }} 
                />
              )}
              {dayIndex === 4 && (
                <Skeleton 
                  className="absolute left-0.5 right-0.5 rounded opacity-40"
                  style={{ 
                    top: `${3 * HOUR_HEIGHT}px`, 
                    height: `${HOUR_HEIGHT}px` 
                  }} 
                />
              )}
              
              {/* Hour lines */}
              {HOURS.map((hour) => (
                <div 
                  key={hour}
                  className="absolute left-0 right-0 border-b border-border/20"
                  style={{ top: `${(hour - 8) * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
