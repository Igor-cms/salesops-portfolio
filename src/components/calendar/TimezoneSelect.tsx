import { useState, useMemo, useRef, useEffect } from "react";
import { format } from "date-fns";
import { toZonedTime } from "date-fns-tz";
import { Check, ChevronsUpDown, Search, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TIMEZONES, TIMEZONE_REGIONS, type TimezoneInfo } from "@/lib/timezones";


interface TimezoneSelectProps {
  value: string;
  onValueChange: (value: string) => void;
}

function getGmtOffset(timezone: string): string {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    timeZoneName: "shortOffset",
  });
  const parts = formatter.formatToParts(now);
  const offset = parts.find((p) => p.type === "timeZoneName")?.value || "";
  // Convert "GMT+5:30" or "GMT-3" or "GMT" to consistent format
  if (offset === "GMT") return "GMT+0";
  return offset;
}

function getCurrentTime(timezone: string): string {
  return format(toZonedTime(new Date(), timezone), "HH:mm");
}

function getCityName(label: string): string {
  return label.split(" (")[0];
}

export function TimezoneSelect({ value, onValueChange }: TimezoneSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Refresh time every minute
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!open) return;
    const interval = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(interval);
  }, [open]);

  // Focus search input when popover opens
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setSearch("");
    }
  }, [open]);

  const enrichedTimezones = useMemo(() => {
    return TIMEZONES.map((tz) => {
      const gmtOffset = getGmtOffset(tz.value);
      const currentTime = getCurrentTime(tz.value);
      const city = getCityName(tz.label);
      return { ...tz, gmtOffset, currentTime, city };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const filteredByRegion = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return enrichedTimezones;
    return enrichedTimezones.filter((tz) => {
      return (
        tz.city.toLowerCase().includes(q) ||
        tz.gmtOffset.toLowerCase().includes(q) ||
        tz.value.toLowerCase().includes(q) ||
        tz.country.toLowerCase().includes(q) ||
        tz.abbr.toLowerCase().includes(q)
      );
    });
  }, [enrichedTimezones, search]);

  const selectedTz = enrichedTimezones.find((tz) => tz.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full h-9 justify-between font-normal"
        >
          {selectedTz ? (
            <div className="flex items-center gap-2 truncate">
              <span className="truncate">{selectedTz.city}</span>
              <span className="text-xs text-muted-foreground font-mono">
                {selectedTz.currentTime}
              </span>
            </div>
          ) : (
            "Selecione..."
          )}
          <ChevronsUpDown className="ml-1 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0 overflow-hidden" align="start">
        {/* Search */}
        <div className="flex items-center gap-2 px-3 py-2.5 border-b">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            placeholder="Buscar cidade, GMT..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground min-w-0"
          />
        </div>

        <div
          className="h-[300px] overflow-y-auto overflow-x-hidden"
          onWheel={(e) => e.stopPropagation()}
        >
          {filteredByRegion.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                Nenhum fuso encontrado
              </div>
            ) : (
              TIMEZONE_REGIONS.map((region) => {
                const regionItems = filteredByRegion.filter(
                  (tz) => tz.region === region
                );
                if (regionItems.length === 0) return null;
                return (
                  <div key={region}>
                    {/* Region header */}
                    <div className="sticky top-0 z-10 bg-muted/80 backdrop-blur-sm px-3 py-1.5 border-b border-border/50">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        {region}
                      </span>
                    </div>
                    {/* Items */}
                    {regionItems.map((tz) => (
                      <button
                        key={tz.value}
                        onClick={() => {
                          onValueChange(tz.value);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex items-center w-full px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer",
                          value === tz.value && "bg-accent/50"
                        )}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-3.5 w-3.5 shrink-0",
                            value === tz.value ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <div className="flex items-center justify-between w-full min-w-0 gap-2">
                          <span className="truncate">
                            {tz.city}{" "}
                            <span className="text-muted-foreground text-xs">
                              ({tz.gmtOffset})
                            </span>
                          </span>
                          <span className="text-xs text-muted-foreground font-mono shrink-0">
                            {tz.currentTime}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                );
              })
            )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
