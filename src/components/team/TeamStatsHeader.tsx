import { Clock, Users, Briefcase, Building2, CalendarCheck, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type TeamView = 'pending' | 'all' | 'client' | 'companies' | 'meetings' | 'assignments';

interface TeamStatsHeaderProps {
  pendingCount: number;
  membersCount: number;
  clientsCount: number;
  companiesCount: number;
  meetingsCount: number;
  activeView: TeamView;
  onViewChange: (view: TeamView) => void;
  isOwner: boolean;
}

export function TeamStatsHeader({
  pendingCount,
  membersCount,
  clientsCount,
  companiesCount,
  meetingsCount,
  activeView,
  onViewChange,
  isOwner,
}: TeamStatsHeaderProps) {
  const stats = [
    {
      id: 'pending' as const,
      label: 'Pendentes',
      value: pendingCount,
      icon: Clock,
      show: isOwner,
      alert: pendingCount > 0,
    },
    {
      id: 'all' as const,
      label: 'Membros',
      value: membersCount,
      icon: Users,
      show: true,
      alert: false,
    },
    {
      id: 'client' as const,
      label: 'Clientes',
      value: clientsCount,
      icon: Briefcase,
      show: true,
      alert: false,
    },
    {
      id: 'companies' as const,
      label: 'Empresas',
      value: companiesCount,
      icon: Building2,
      show: true,
      alert: false,
    },
    {
      id: 'meetings' as const,
      label: 'Reuniões',
      value: meetingsCount,
      icon: CalendarCheck,
      show: true,
      alert: false,
    },
    {
      id: 'assignments' as const,
      label: 'Atribuições',
      value: null,
      icon: Link2,
      show: true,
      alert: false,
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
      {stats
        .filter((s) => s.show)
        .map((stat) => (
          <button
            key={stat.id}
            onClick={() => onViewChange(stat.id)}
            className={cn(
              "flex flex-col items-start p-4 rounded-lg border transition-all text-left",
              activeView === stat.id
                ? "bg-primary/10 border-primary/30 ring-1 ring-primary/20"
                : "bg-card hover:bg-muted/50 border-border",
              stat.alert && activeView !== stat.id && "border-amber-500/50 bg-amber-500/5"
            )}
          >
            <div className="flex items-center gap-2 mb-1">
              <stat.icon
                className={cn(
                  "h-4 w-4",
                  activeView === stat.id
                    ? "text-primary"
                    : stat.alert
                    ? "text-amber-500"
                    : "text-muted-foreground"
                )}
              />
              <span
                className={cn(
                  "text-xs font-medium",
                  activeView === stat.id
                    ? "text-primary"
                    : stat.alert
                    ? "text-amber-600"
                    : "text-muted-foreground"
                )}
              >
                {stat.label}
              </span>
              {stat.alert && (
                <span className="flex h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
              )}
            </div>
            {stat.value !== null && (
              <span
                className={cn(
                  "text-2xl font-bold",
                  activeView === stat.id ? "text-primary" : "text-foreground"
                )}
              >
                {stat.value}
              </span>
            )}
          </button>
        ))}
    </div>
  );
}
