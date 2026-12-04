import { cn } from '@/lib/utils';

interface Props {
  expected: number | null;
  calculated: number | null;
  className?: string;
}

function fmt(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${(v * 100).toFixed(1)}%`;
}

export function RateBadge({ expected, calculated, className }: Props) {
  let deltaColor = 'text-muted-foreground';
  let deltaText = '';
  if (expected != null && calculated != null) {
    const delta = calculated - expected;
    const pp = (delta * 100).toFixed(1);
    if (delta > 0.005) {
      deltaColor = 'text-emerald-500';
      deltaText = `+${pp}pp`;
    } else if (delta < -0.005) {
      deltaColor = 'text-destructive';
      deltaText = `${pp}pp`;
    } else {
      deltaColor = 'text-muted-foreground';
      deltaText = `${pp}pp`;
    }
  }

  return (
    <div className={cn('flex items-center gap-3 text-sm', className)}>
      <div className="flex flex-col leading-tight">
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Esperada</span>
        <span className="font-medium">{fmt(expected)}</span>
      </div>
      <div className="flex flex-col leading-tight">
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Realizada</span>
        <span className="font-medium">{fmt(calculated)}</span>
      </div>
      {deltaText && (
        <span className={cn('text-xs font-semibold', deltaColor)}>{deltaText}</span>
      )}
    </div>
  );
}
