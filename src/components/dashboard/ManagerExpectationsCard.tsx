import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { MessageSquare, Calendar } from 'lucide-react';
import { format } from 'date-fns';

interface Expectation {
  id: string;
  message: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  client: {
    name: string;
  };
  from_user: {
    full_name: string | null;
    email: string;
  };
}

interface Props {
  clientId?: string;
}

export default function ManagerExpectationsCard({ clientId }: Props) {
  const { user } = useAuth();
  const [expectations, setExpectations] = useState<Expectation[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (user) {
      fetchExpectations();
    }
  }, [user, clientId]);

  const fetchExpectations = async () => {
    if (!user) return;

    setIsLoading(true);
    try {
      let query = supabase
        .from('manager_expectations')
        .select(`
          id,
          message,
          period_start,
          period_end,
          created_at,
          client_id,
          from_user_id
        `)
        .eq('to_user_id', user.id)
        .eq('is_active', true as any)
        .order('created_at', { ascending: false })
        .limit(5);

      if (clientId) {
        query = query.eq('client_id', clientId);
      }

      const { data, error } = await query;

      if (error) throw error;

      // Fetch related data
      if (data && data.length > 0) {
        const clientIds = [...new Set(data.map(e => e.client_id))];
        const fromUserIds = [...new Set(data.map(e => e.from_user_id))];

        const [{ data: clients }, { data: profiles }] = await Promise.all([
          supabase.from('clients').select('id, name').in('id', clientIds),
          supabase.from('profiles').select('id, full_name, email').in('id', fromUserIds),
        ]);

        const mappedExpectations = data.map(exp => ({
          ...exp,
          client: clients?.find(c => c.id === exp.client_id) || { name: 'Unknown' },
          from_user: profiles?.find(p => p.id === exp.from_user_id) || { full_name: null, email: 'Unknown' },
        }));

        setExpectations(mappedExpectations);
      } else {
        setExpectations([]);
      }
    } catch (error) {
      console.error('Error fetching expectations:', error);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return <Skeleton className="h-48" />;
  }

  if (expectations.length === 0) {
    return null; // Don't show the card if no expectations
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <MessageSquare className="h-5 w-5 text-primary" />
          Manager Expectations
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {expectations.map(exp => (
          <div key={exp.id} className="p-4 rounded-lg border bg-muted/30">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <Badge variant="outline" className="text-xs">
                {exp.client.name}
              </Badge>
              {exp.period_start && exp.period_end && (
                <Badge variant="secondary" className="text-xs flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {format(new Date(exp.period_start), 'MMM d')} - {format(new Date(exp.period_end), 'MMM d')}
                </Badge>
              )}
            </div>
            <p className="text-sm leading-relaxed">{exp.message}</p>
            <p className="text-xs text-muted-foreground mt-3">
              From {exp.from_user.full_name || exp.from_user.email} • {format(new Date(exp.created_at), 'MMM d, yyyy')}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}