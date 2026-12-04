import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';

interface Props {
  clientId: string;
}

// Tipos de atividade considerados "reunião" e seus rótulos/cores (como o Pipedrive).
const TYPES = [
  { key: 'call', label: 'Call', color: '#3b9fe0' },
  { key: 'meeting', label: 'Meeting', color: '#7fd4cf' },
  { key: 'no_show_meeting', label: 'No show meeting', color: '#6b7a1e' },
] as const;

type ActivityType = (typeof TYPES)[number]['key'];
type ActivityCounts = Record<ActivityType, number>;

function isActivityType(value: string): value is ActivityType {
  return TYPES.some(({ key }) => key === value);
}

/**
 * Block — meetings done vs. to do (this year), stacked by activity type.
 * Reads an aggregated, security-definer RPC (portal_meeting_activities) because
 * the raw pipedrive_activities table is denied to the external client.
 */
export default function PortalMeetingsChartSection({ clientId }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ['portal-meeting-activities', clientId],
    enabled: !!clientId,
    queryFn: async () => {
      const { data: rows, error } = await supabase.rpc('portal_meeting_activities', {
        _client_id: clientId,
      });
      if (error) throw error;

      const empty = (): ActivityCounts => ({ call: 0, meeting: 0, no_show_meeting: 0 });
      const done = empty();
      const todo = empty();
      for (const r of rows ?? []) {
        const target = r.done ? done : todo;
        if (isActivityType(r.type)) target[r.type] = r.n;
      }
      return [
        { bucket: 'Done', ...done },
        { bucket: 'To do', ...todo },
      ];
    },
  });

  const hasData = (data ?? []).some((d) => TYPES.some((t) => d[t.key] > 0));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Meetings</CardTitle>
        <p className="text-xs text-muted-foreground">
          Meetings we've held and the ones still scheduled — this year.
        </p>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-lg" />
        ) : !hasData ? (
          <p className="py-16 text-center text-sm text-muted-foreground">No meeting activity yet.</p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data ?? []} margin={{ top: 12, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="bucket" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: 'hsl(var(--popover))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: 'hsl(var(--foreground))' }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {TYPES.map((t) => (
                  <Bar key={t.key} dataKey={t.key} name={t.label} stackId="a" fill={t.color} radius={[0, 0, 0, 0]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
