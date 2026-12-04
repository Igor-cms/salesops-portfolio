// Anel de progresso: o coração visual da gamificação da página Projetos.
// Enche a cada checkbox marcado; a cor acompanha a saúde (ritmo vs prazo).
import type { ProjectHealth } from '@/lib/projectProgress';

const COR: Record<ProjectHealth, string> = {
  verde: 'stroke-emerald-500',
  ambar: 'stroke-amber-500',
  vermelho: 'stroke-red-500',
  neutro: 'stroke-muted-foreground/50',
};

export function ProgressRing({
  progress,
  health,
  size = 44,
}: {
  progress: number; // 0..100
  health: ProjectHealth;
  size?: number;
}) {
  const stroke = size >= 40 ? 4 : 3;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = (Math.min(100, Math.max(0, progress)) / 100) * c;

  return (
    <svg width={size} height={size} className="-rotate-90" aria-label={`${progress}% concluído`}>
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" strokeWidth={stroke} className="stroke-muted"
      />
      <circle
        cx={size / 2} cy={size / 2} r={r}
        fill="none" strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${filled} ${c - filled}`}
        className={`${COR[health]} transition-all duration-500`}
      />
      <text
        x="50%" y="50%"
        className="rotate-90 fill-foreground text-[10px] font-semibold"
        textAnchor="middle" dominantBaseline="central"
        transform={`rotate(90 ${size / 2} ${size / 2})`}
      >
        {progress}%
      </text>
    </svg>
  );
}
