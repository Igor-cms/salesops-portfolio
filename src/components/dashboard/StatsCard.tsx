import { KeyboardEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { TrendingUp, TrendingDown, Minus, Info } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface StatsCardProps {
  title: string;
  value: string | number;
  /** Aceita JSX para destacar trechos (ex.: % da meta com semáforo). */
  subtitle?: ReactNode;
  subtitleTooltip?: string;
  icon?: ReactNode;
  trend?: {
    value: number;
    isPositive?: boolean;
  };
  trendLabel?: string;
  variant?: 'default' | 'primary' | 'accent' | 'success' | 'warning';
  className?: string;
  onClick?: () => void;
  clickHint?: string;
  footer?: ReactNode;
}

export default function StatsCard({
  title,
  value,
  subtitle,
  subtitleTooltip,
  icon,
  trend,
  trendLabel = 'vs esperado',
  variant = 'default',
  className,
  onClick,
  clickHint,
  footer,
}: StatsCardProps) {
  const variantStyles = {
    default: 'before:bg-border',
    primary: 'before:bg-primary',
    accent: 'before:bg-accent',
    success: 'before:bg-success',
    warning: 'before:bg-warning',
  };

  const isClickable = typeof onClick === 'function';
  const interactiveProps = isClickable
    ? {
        role: 'button' as const,
        tabIndex: 0,
        onClick,
        onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick?.();
          }
        },
        'aria-label': clickHint ? `${title}. ${clickHint}` : `${title}. Ver detalhes`,
      }
    : {};

  return (
    <div
      className={cn(
        'stat-card card-hover h-full flex flex-col',
        variantStyles[variant],
        isClickable &&
          'cursor-pointer transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
      {...interactiveProps}
    >
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold text-foreground">{value}</p>
          {subtitle && (
            <div className="flex items-center gap-1">
              <p className="text-xs text-muted-foreground">{subtitle}</p>
              {subtitleTooltip && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent className="max-w-[250px]">
                      <p className="text-xs">{subtitleTooltip}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
            </div>
          )}
        </div>
        {icon && (
          <div className="p-2 rounded-lg bg-muted">
            {icon}
          </div>
        )}
      </div>
      
      {trend && trend.value !== 0 && (
        <div className="mt-4 flex items-center gap-1">
          {trend.value > 0 ? (
            <TrendingUp className="h-4 w-4 text-success" />
          ) : trend.value < 0 ? (
            <TrendingDown className="h-4 w-4 text-destructive" />
          ) : (
            <Minus className="h-4 w-4 text-muted-foreground" />
          )}
          <span
            className={cn(
              'text-sm font-medium',
              trend.value > 0
                ? 'text-success'
                : trend.value < 0
                ? 'text-destructive'
                : 'text-muted-foreground'
            )}
          >
            {trend.value > 0 ? '+' : ''}{trend.value}%
          </span>
          <span className="text-xs text-muted-foreground">{trendLabel}</span>
        </div>
      )}

      {footer && (
        <div className="mt-3 border-t border-border pt-2" onClick={(e) => e.stopPropagation()}>
          {footer}
        </div>
      )}
    </div>
  );
}