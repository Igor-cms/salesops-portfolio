import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface BrandVoiceExample {
  channel: 'instagram' | 'whatsapp' | 'email' | 'other';
  text: string;
}

export interface LearnedRule {
  rule: string;
  source_suggestion_id?: string;
  created_at?: string;
}

export interface BrandVoice {
  client_id: string;
  tone: string | null;
  voice_description: string | null;
  dos: string[];
  donts: string[];
  example_messages: BrandVoiceExample[];
  language: string;
  learned_rules: LearnedRule[];
  // Nome com que a conta assina, independente de quem está operando. Na
  // Northstar a Casey opera e as mensagens saem como Alex. null = não assinar.
  sender_name: string | null;
}

export function useBrandVoice(clientId: string | null | undefined) {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['brand-voice', clientId],
    enabled: !!clientId,
    queryFn: async (): Promise<BrandVoice | null> => {
      const { data, error } = await (supabase as any)
        .from('client_brand_voice')
        .select('client_id, tone, voice_description, dos, donts, example_messages, language, learned_rules, sender_name')
        .eq('client_id', clientId as string)
        .maybeSingle();
      if (error) throw error;
      return (data as BrandVoice) ?? null;
    },
  });

  const save = useMutation({
    mutationFn: async (patch: Partial<BrandVoice>) => {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await (supabase as any)
        .from('client_brand_voice')
        .upsert(
          {
            client_id: clientId,
            ...patch,
            updated_by: auth.user?.id ?? null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'client_id' },
        );
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['brand-voice', clientId] }),
  });

  return { brandVoice: query.data ?? null, isLoading: query.isLoading, save };
}
