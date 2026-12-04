export interface SupabaseEnvironment {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

export function getSupabaseConfig(env: SupabaseEnvironment) {
  const url = env.VITE_SUPABASE_URL?.trim();
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url) {
    throw new Error('Missing VITE_SUPABASE_URL. Copy .env.example to .env.local and configure the local Supabase URL.');
  }

  if (!publishableKey) {
    throw new Error('Missing VITE_SUPABASE_PUBLISHABLE_KEY. Set the publishable key printed by `npx supabase start`.');
  }

  return { url, publishableKey };
}
