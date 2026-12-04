import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Info } from 'lucide-react';
import { PipedriveFunnel } from '@/components/meetings/PipedriveFunnel';
import { usePortalPipeline } from '@/hooks/useAccountPortal';

interface Props {
  clientId: string;
  currency?: string | null;
}

/**
 * Block D — "new client → won" funnel, reusing the internal PipedriveFunnel
 * (same win-rate and stage-to-stage conversion math), rendered in English.
 */
export default function PortalFunnelSection({ clientId, currency }: Props) {
  const { data: pipeline, isLoading } = usePortalPipeline(clientId);
  const [explain, setExplain] = useState(false);

  const fmtMoney = (v: number) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency ?? 'USD',
      maximumFractionDigits: 0,
    }).format(v);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Funnel: new client → won</CardTitle>
        <Button
          variant="ghost"
          size="sm"
          className="gap-2 text-muted-foreground"
          onClick={() => setExplain(true)}
        >
          <Info className="h-4 w-4" />
          How this works
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-lg" />
        ) : !pipeline?.pipelineId || pipeline.stages.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            The "New Clients" funnel isn't configured for this account.
          </p>
        ) : (
          <PipedriveFunnel
            clientId={clientId}
            pipelineId={pipeline.pipelineId}
            stages={pipeline.stages}
            fmtMoney={fmtMoney}
            en
            cohortByCreation
          />
        )}
      </CardContent>

      <Dialog open={explain} onOpenChange={setExplain}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <h3 className="text-lg font-semibold">How the funnel is calculated</h3>
          <div className="space-y-3 text-sm leading-relaxed">
            <p>
              This is a <strong>cohort funnel</strong>: it takes the new prospects{' '}
              <strong>created in the selected window</strong> for the "New Clients" pipeline, and shows
              how far that same group got. The first bar equals “New prospects” above; each next bar is
              how many of them <strong>reached that stage or beyond</strong>. A won deal counts as having
              passed through every stage.
            </p>
            <p>
              The "Base" stage (a lead repository, not a real step) and deals labeled "Reactivation" are
              excluded — exactly like the “New prospects” KPI.
            </p>
            <p>
              <strong>Win rate</strong> = deals won ÷ deals in the first stage. The arrows between bars
              show the conversion from one stage to the next.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
