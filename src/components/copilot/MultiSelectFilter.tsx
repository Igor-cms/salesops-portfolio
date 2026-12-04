import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChevronDown } from 'lucide-react';

// Filtro multi-seleção compacto (trigger com contagem + popover de checkboxes).
// Selecionar nada = "todos". Cabe na coluna estreita da fila do Copiloto.
export interface MultiOption {
  value: string;
  label: string;
}

export function MultiSelectFilter({
  allLabel,
  options,
  selected,
  onChange,
}: {
  allLabel: string;
  options: MultiOption[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const label =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? options.find(o => o.value === selected[0])?.label || `1 selecionado`
        : `${selected.length} selecionados`;

  const toggle = (value: string) => {
    onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value]);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-7 w-full justify-between text-xs font-normal">
          <span className="truncate">{label}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1 max-h-64 overflow-y-auto" align="start">
        <button
          className="w-full text-left text-xs px-2 py-1.5 rounded hover:bg-accent/50 text-muted-foreground"
          onClick={() => onChange([])}
        >
          {allLabel}
        </button>
        {options.map(opt => (
          <label
            key={opt.value}
            className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-accent/50 cursor-pointer text-xs"
          >
            <Checkbox
              checked={selected.includes(opt.value)}
              onCheckedChange={() => toggle(opt.value)}
            />
            <span className="truncate">{opt.label}</span>
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}
