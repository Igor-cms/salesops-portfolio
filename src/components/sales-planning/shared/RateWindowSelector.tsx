import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { RateWindow } from '@/hooks/sales-planning/useCalculatedRates';

interface Props {
  value: RateWindow;
  onChange: (v: RateWindow) => void;
}

export function RateWindowSelector({ value, onChange }: Props) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as RateWindow)}>
      <SelectTrigger className="w-[180px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="90d">Últimos 90 dias</SelectItem>
        <SelectItem value="180d">Últimos 180 dias</SelectItem>
        <SelectItem value="all">Desde sempre</SelectItem>
        <SelectItem value="last_4_cohorts">Últimas 4 safras</SelectItem>
      </SelectContent>
    </Select>
  );
}
