import { useState, useMemo } from "react";
import { toZonedTime, fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { format, addMinutes, startOfDay, isSameDay, addDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { 
  Globe, 
  Clock, 
  Plus, 
  X, 
  Calendar as CalendarIcon, 
  MapPin,
  Search,
  ChevronRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { TIMEZONES, TIMEZONE_REGIONS, TimezoneInfo, getTimezoneOffset } from "@/lib/timezones";

interface TimezoneComparerProps {
  onSelectTime?: (time: string, timezone: string, date: Date) => void;
}

type TimeStatus = "working" | "transition" | "sleeping";

interface LocationTime {
  timezone: TimezoneInfo;
  time: string;
  hour: number;
  date: Date;
  dayDiff: -1 | 0 | 1;
  offset: string;
  hourDiff: number;
  status: TimeStatus;
}

const getTimeStatus = (hour: number): TimeStatus => {
  if (hour >= 9 && hour < 17) return "working";
  if ((hour >= 7 && hour < 9) || (hour >= 17 && hour < 20)) return "transition";
  return "sleeping";
};

const getStatusColor = (status: TimeStatus): string => {
  switch (status) {
    case "working":
      return "bg-green-500";
    case "transition":
      return "bg-yellow-500";
    case "sleeping":
      return "bg-red-500";
  }
};

const getStatusBadge = (status: TimeStatus): { bg: string; text: string; label: string } => {
  switch (status) {
    case "working":
      return { bg: "bg-green-500/10", text: "text-green-600", label: "Horário comercial" };
    case "transition":
      return { bg: "bg-yellow-500/10", text: "text-yellow-600", label: "Transição" };
    case "sleeping":
      return { bg: "bg-red-500/10", text: "text-red-600", label: "Fora do expediente" };
  }
};

const getDayLabel = (dayDiff: -1 | 0 | 1): string | null => {
  switch (dayDiff) {
    case -1:
      return "Ontem";
    case 1:
      return "Amanhã";
    default:
      return null;
  }
};

export function TimezoneComparer({ onSelectTime }: TimezoneComparerProps) {
  // Default to São Paulo as reference
  const defaultTimezone = TIMEZONES.find(tz => tz.value === "America/Sao_Paulo") || TIMEZONES[0];
  
  const [selectedLocations, setSelectedLocations] = useState<TimezoneInfo[]>([defaultTimezone]);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [baseMinutes, setBaseMinutes] = useState<number>(9 * 60); // Start at 09:00
  const [isAddingLocation, setIsAddingLocation] = useState(false);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  const referenceTimezone = selectedLocations[0];

  // Calculate time in each timezone
  const locationTimes = useMemo((): LocationTime[] => {
    if (!referenceTimezone) return [];

    return selectedLocations.map((tz, index) => {
      // Create base datetime in reference timezone
      const baseDate = startOfDay(selectedDate);
      const baseDateTime = addMinutes(baseDate, baseMinutes);
      
      // Convert from reference timezone to UTC, then to target timezone
      const utcDateTime = fromZonedTime(baseDateTime, referenceTimezone.value);
      const targetDateTime = toZonedTime(utcDateTime, tz.value);
      
      const hour = targetDateTime.getHours();
      const time = format(targetDateTime, "HH:mm");
      
      // Calculate day difference
      const refDateInTarget = toZonedTime(utcDateTime, tz.value);
      const refStartOfDay = startOfDay(toZonedTime(selectedDate, tz.value));
      let dayDiff: -1 | 0 | 1 = 0;
      
      if (!isSameDay(refDateInTarget, refStartOfDay)) {
        const diffMs = refDateInTarget.getTime() - refStartOfDay.getTime();
        dayDiff = diffMs > 0 ? 1 : -1;
      }
      
      // Calculate hour difference from reference
      const refTime = toZonedTime(utcDateTime, referenceTimezone.value);
      const hourDiff = index === 0 ? 0 : Math.round((targetDateTime.getTime() - refTime.getTime()) / (1000 * 60 * 60));
      
      // Get current UTC offset for this date (handles DST)
      const offset = getTimezoneOffset(tz.value, utcDateTime);
      
      return {
        timezone: tz,
        time,
        hour,
        date: targetDateTime,
        dayDiff,
        offset,
        hourDiff,
        status: getTimeStatus(hour)
      };
    });
  }, [selectedLocations, selectedDate, baseMinutes, referenceTimezone]);

  // Find ideal time range where all are in working or transition hours
  const idealTimeRange = useMemo(() => {
    if (selectedLocations.length < 2) return null;

    let startMinute = -1;
    let endMinute = -1;

    // Check each 15-minute slot
    for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
      const allAcceptable = selectedLocations.every(tz => {
        const baseDate = startOfDay(selectedDate);
        const baseDateTime = addMinutes(baseDate, minutes);
        const utcDateTime = fromZonedTime(baseDateTime, referenceTimezone.value);
        const targetDateTime = toZonedTime(utcDateTime, tz.value);
        const hour = targetDateTime.getHours();
        const status = getTimeStatus(hour);
        return status === "working" || status === "transition";
      });

      if (allAcceptable) {
        if (startMinute === -1) startMinute = minutes;
        endMinute = minutes;
      } else if (startMinute !== -1 && endMinute !== -1 && endMinute - startMinute >= 60) {
        // Found a valid range of at least 1 hour
        break;
      } else if (startMinute !== -1) {
        // Reset if range is too short
        startMinute = -1;
        endMinute = -1;
      }
    }

    if (startMinute === -1 || endMinute === -1 || endMinute - startMinute < 60) {
      return null;
    }

    const startTime = `${String(Math.floor(startMinute / 60)).padStart(2, "0")}:${String(startMinute % 60).padStart(2, "0")}`;
    const endTime = `${String(Math.floor(endMinute / 60)).padStart(2, "0")}:${String(endMinute % 60).padStart(2, "0")}`;
    
    return { startTime, endTime, startMinute, endMinute };
  }, [selectedLocations, selectedDate, referenceTimezone]);

  const addLocation = (tz: TimezoneInfo) => {
    if (selectedLocations.length >= 4) return;
    if (selectedLocations.some(l => l.value === tz.value)) return;
    setSelectedLocations([...selectedLocations, tz]);
    setIsAddingLocation(false);
  };

  const removeLocation = (index: number) => {
    if (index === 0 && selectedLocations.length === 1) return; // Keep at least one
    setSelectedLocations(selectedLocations.filter((_, i) => i !== index));
  };

  const handleSliderChange = (value: number[]) => {
    setBaseMinutes(value[0]);
  };

  const handleUseInSchedule = () => {
    if (!referenceTimezone || !onSelectTime) return;
    const hours = Math.floor(baseMinutes / 60);
    const mins = baseMinutes % 60;
    const time = `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
    onSelectTime(time, referenceTimezone.value, selectedDate);
  };

  const formatSliderTime = (minutes: number): string => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  };

  const availableTimezones = TIMEZONES.filter(
    tz => !selectedLocations.some(l => l.value === tz.value)
  );

  return (
    <div className="h-full flex flex-col gap-4">
      {/* Header with date picker and add button */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Globe className="h-5 w-5" />
            Comparar Fusos Horários
          </h2>
          
          <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2">
                <CalendarIcon className="h-4 w-4" />
                {format(selectedDate, "dd MMM yyyy", { locale: ptBR })}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={selectedDate}
                onSelect={(date) => {
                  if (date) {
                    setSelectedDate(date);
                    setIsDatePickerOpen(false);
                  }
                }}
                locale={ptBR}
              />
            </PopoverContent>
          </Popover>
        </div>

        <Popover open={isAddingLocation} onOpenChange={setIsAddingLocation}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              disabled={selectedLocations.length >= 4}
              className="gap-2"
            >
              <Plus className="h-4 w-4" />
              Adicionar Local
              {selectedLocations.length >= 4 && (
                <Badge variant="secondary" className="ml-1 text-[10px]">
                  Máx 4
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80 p-0" align="end">
            <Command>
              <CommandInput placeholder="Buscar cidade ou país..." />
              <CommandList onWheel={(e) => e.stopPropagation()}>
                <CommandEmpty>Nenhum resultado encontrado.</CommandEmpty>
                {TIMEZONE_REGIONS.map(region => {
                  const regionTimezones = availableTimezones.filter(tz => tz.region === region);
                  if (regionTimezones.length === 0) return null;
                  
                  return (
                    <CommandGroup key={region} heading={region}>
                      {regionTimezones.map(tz => (
                        <CommandItem
                          key={tz.value}
                          value={`${tz.label} ${tz.country}`}
                          onSelect={() => addLocation(tz)}
                          className="cursor-pointer"
                        >
                          <MapPin className="h-4 w-4 mr-2 text-muted-foreground" />
                          <span>{tz.label}</span>
                          <span className="ml-auto text-xs text-muted-foreground">
                            {tz.country}
                          </span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  );
                })}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {/* Location cards */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        {locationTimes.map((loc, index) => {
          const statusBadge = getStatusBadge(loc.status);
          const dayLabel = getDayLabel(loc.dayDiff);
          
          return (
            <Card 
              key={loc.timezone.value} 
              className={cn(
                "relative transition-all",
                index === 0 && "ring-2 ring-primary/20 bg-primary/5"
              )}
            >
              {index !== 0 && selectedLocations.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-2 right-2 h-6 w-6 text-muted-foreground hover:text-destructive"
                  onClick={() => removeLocation(index)}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
              
              <CardHeader className="pb-2 pt-3 px-4">
                <div className="flex items-start justify-between pr-6">
                  <div>
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      {loc.timezone.label.split(" (")[0]}
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {loc.timezone.country}
                    </p>
                  </div>
                  {index === 0 && (
                    <Badge variant="secondary" className="text-[10px] shrink-0">
                      Referência
                    </Badge>
                  )}
                </div>
              </CardHeader>
              
              <CardContent className="px-4 pb-3 space-y-3">
                {/* Time display */}
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums">
                    {loc.time}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {loc.timezone.abbr}
                  </span>
                  {dayLabel && (
                    <Badge variant="outline" className="text-[10px]">
                      {dayLabel}
                    </Badge>
                  )}
                </div>
                
                {/* UTC offset and hour diff */}
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{loc.offset}</span>
                  {index !== 0 && (
                    <span>
                      {loc.hourDiff > 0 ? `+${loc.hourDiff}h` : loc.hourDiff < 0 ? `${loc.hourDiff}h` : "Mesmo horário"}
                    </span>
                  )}
                </div>
                
                {/* Status badge */}
                <Badge 
                  variant="secondary" 
                  className={cn("text-[10px]", statusBadge.bg, statusBadge.text)}
                >
                  <span className={cn("w-2 h-2 rounded-full mr-1.5", getStatusColor(loc.status))} />
                  {statusBadge.label}
                </Badge>
                
                {/* Day progress bar */}
                <div className="relative h-1.5 bg-muted rounded-full overflow-hidden">
                  <div 
                    className={cn(
                      "absolute h-full transition-all rounded-full",
                      getStatusColor(loc.status)
                    )}
                    style={{ 
                      width: `${(loc.hour / 24) * 100}%`
                    }}
                  />
                  <div 
                    className="absolute w-0.5 h-full bg-foreground"
                    style={{ left: `${(loc.hour / 24) * 100}%` }}
                  />
                </div>
                
                {/* Date */}
                <p className="text-xs text-muted-foreground">
                  {format(loc.date, "EEEE, dd 'de' MMMM", { locale: ptBR })}
                </p>
              </CardContent>
            </Card>
          );
        })}
        
        {/* Empty state card for adding */}
        {selectedLocations.length < 4 && (
          <Card 
            className="border-dashed cursor-pointer hover:border-primary/50 transition-colors flex items-center justify-center min-h-[200px]"
            onClick={() => setIsAddingLocation(true)}
          >
            <div className="text-center text-muted-foreground">
              <Plus className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">Adicionar local</p>
            </div>
          </Card>
        )}
      </div>

      {/* Time slider */}
      <Card className="mt-auto">
        <CardContent className="pt-4 pb-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium flex items-center gap-2">
                <Clock className="h-4 w-4" />
                Ajustar horário base ({referenceTimezone?.label.split(" (")[0] || ""})
              </Label>
              <span className="text-lg font-mono font-bold">
                {formatSliderTime(baseMinutes)}
              </span>
            </div>
            
            <div className="px-1">
              <Slider
                value={[baseMinutes]}
                min={0}
                max={24 * 60 - 15}
                step={15}
                onValueChange={handleSliderChange}
                className="w-full"
              />
              <div className="flex justify-between text-xs text-muted-foreground mt-1">
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>23:45</span>
              </div>
            </div>

            {/* Ideal time suggestion */}
            {idealTimeRange && (
              <div className="flex items-center gap-2 p-2 bg-green-500/10 rounded-md">
                <Badge variant="secondary" className="bg-green-500/20 text-green-600">
                  <Clock className="h-3 w-3 mr-1" />
                  Horário ideal
                </Badge>
                <span className="text-sm text-green-600">
                  {idealTimeRange.startTime} - {idealTimeRange.endTime} ({referenceTimezone?.abbr})
                </span>
                <span className="text-xs text-muted-foreground">
                  Todos em expediente
                </span>
              </div>
            )}

            {/* Action button */}
            {onSelectTime && (
              <Button 
                onClick={handleUseInSchedule}
                className="w-full gap-2"
              >
                <CalendarIcon className="h-4 w-4" />
                Usar {formatSliderTime(baseMinutes)} {referenceTimezone?.abbr} no Agendamento
                <ChevronRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// Label component inline since we're using it locally
function Label({ className, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn("text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70", className)} {...props}>
      {children}
    </label>
  );
}
