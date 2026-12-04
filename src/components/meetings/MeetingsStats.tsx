import { Card, CardContent } from '@/components/ui/card';
import { Calendar, CheckCircle2, Clock, XCircle, RefreshCw, Building2 } from 'lucide-react';
import type { StatFilterKey } from './MeetingsStatDialog';

interface MeetingsStatsProps {
  total: number;
  completed: number;
  pending: number;
  noShow: number;
  salesRepMissed: number;
  rescheduled: number;
  uniqueCompanies: number;
  onCardClick?: (key: StatFilterKey) => void;
}

// Percentual que um status representa sobre o total de reuniões filtradas.
// `showPercent` fica desligado em Total (é a própria base) e Empresas (não é
// um status de reunião, então a proporção não faz sentido).
const formatShare = (value: number, total: number) =>
  total > 0 ? `${Math.round((value / total) * 100)}% do total` : '—';

export default function MeetingsStats({ total, completed, pending, noShow, salesRepMissed, rescheduled, uniqueCompanies, onCardClick }: MeetingsStatsProps) {
  const stats: { key: StatFilterKey; label: string; value: number; icon: typeof Calendar; color: string; bgColor: string; showPercent?: boolean }[] = [
    {
      key: 'total',
      label: 'Total',
      value: total,
      icon: Calendar,
      color: 'text-primary',
      bgColor: 'bg-primary/10',
    },
    {
      key: 'companies',
      label: 'Empresas',
      value: uniqueCompanies,
      icon: Building2,
      color: 'text-orange-500',
      bgColor: 'bg-orange-500/10',
    },
    {
      key: 'completed',
      label: 'Realizadas',
      value: completed,
      icon: CheckCircle2,
      color: 'text-green-500',
      bgColor: 'bg-green-500/10',
      showPercent: true,
    },
    {
      key: 'pending',
      label: 'Pendentes',
      value: pending,
      icon: Clock,
      color: 'text-yellow-500',
      bgColor: 'bg-yellow-500/10',
      showPercent: true,
    },
    {
      key: 'rescheduled',
      label: 'Remarcadas',
      value: rescheduled,
      icon: RefreshCw,
      color: 'text-blue-500',
      bgColor: 'bg-blue-500/10',
      showPercent: true,
    },
    {
      key: 'noShow',
      label: 'No Show',
      value: noShow,
      icon: XCircle,
      color: 'text-destructive',
      bgColor: 'bg-destructive/10',
      showPercent: true,
    },
    {
      key: 'salesRepMissed',
      label: 'Vendedor faltou',
      value: salesRepMissed,
      icon: XCircle,
      color: 'text-red-400',
      bgColor: 'bg-red-400/10',
      showPercent: true,
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-7 gap-4">
      {stats.map((stat) => (
        <Card
          key={stat.label}
          className="border-border/50 cursor-pointer transition-shadow hover:shadow-md active:scale-[0.97]"
          onClick={() => onCardClick?.(stat.key)}
        >
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg ${stat.bgColor}`}>
                <stat.icon className={`h-5 w-5 ${stat.color}`} />
              </div>
              <div>
                <p className="text-2xl font-bold">{stat.value}</p>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                {stat.showPercent && (
                  <p className={`text-xs font-medium ${stat.color}`}>{formatShare(stat.value, total)}</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
