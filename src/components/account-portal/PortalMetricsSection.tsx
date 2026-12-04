import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Settings2, Info } from 'lucide-react';
import {
  usePortalPipeline,
  useAccountPortalMetrics,
  useClientPortalKpis,
  type PortalKpiResolved,
} from '@/hooks/useAccountPortal';
import { formatKpiValue } from '@/lib/accountPortalKpis';

interface Props {
  clientId: string;
  currency?: string | null;
  isStaff: boolean;
}

/**
 * Block B — curated, editable meeting metrics.
 * The client sees only the KPIs marked visible; the team (isStaff) gets a popover
 * to toggle each KPI per account. Clicking a card explains how it's calculated.
 */
export default function PortalMetricsSection({ clientId, currency, isStaff }: Props) {
  const { data: pipeline } = usePortalPipeline(clientId);
  const { data: values, isLoading: metricsLoading } = useAccountPortalMetrics(
    clientId,
    pipeline?.pipelineId,
  );
  const { kpis, isLoading: kpisLoading, toggle } = useClientPortalKpis(clientId);
  const [selected, setSelected] = useState<PortalKpiResolved | null>(null);

  const visibleKpis = kpis.filter((k) => k.visible);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Meeting metrics</CardTitle>
        {isStaff && (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground">
                <Settings2 className="h-4 w-4" />
                Configure
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <p className="mb-1 text-sm font-medium">KPIs visible to the client</p>
              <p className="mb-3 text-xs text-muted-foreground">
                Only you (the SalesOps team) can see this configuration panel.
              </p>
              <div className="space-y-3 max-h-[320px] overflow-y-auto pr-1">
                {kpis.map((k) => (
                  <div key={k.key} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{k.label}</p>
                      <p className="text-xs text-muted-foreground">{k.description}</p>
                    </div>
                    <Switch
                      checked={k.visible}
                      onCheckedChange={(checked) => toggle.mutate({ key: k.key, visible: checked })}
                    />
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </CardHeader>
      <CardContent>
        {kpisLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
        ) : visibleKpis.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No KPIs configured for display.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {visibleKpis.map((k) => (
              <button
                key={k.key}
                type="button"
                onClick={() => setSelected(k)}
                className="rounded-lg border border-border bg-muted/20 p-3 text-left transition-colors hover:bg-muted/40 hover:border-primary/40"
                title="Click to see how this is calculated"
              >
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span className="truncate">{k.label}</span>
                  <Info className="h-3 w-3 shrink-0 opacity-60" />
                </div>
                <p className="mt-1 text-xl font-bold">
                  {metricsLoading ? (
                    <Skeleton className="h-6 w-16" />
                  ) : (
                    formatKpiValue(values?.[k.key], k.format, currency ?? 'USD')
                  )}
                </p>
              </button>
            ))}
          </div>
        )}
      </CardContent>

      {/* Explanation of how the selected metric is calculated */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          {selected && (
            <div className="space-y-3">
              <div>
                <p className="text-sm text-muted-foreground">{selected.label}</p>
                <p className="text-3xl font-bold">
                  {formatKpiValue(values?.[selected.key], selected.format, currency ?? 'USD')}
                </p>
              </div>
              <div className="rounded-md bg-muted/40 p-3">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  How it's calculated
                </p>
                <p className="text-sm leading-relaxed">{selected.howCalculated}</p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
