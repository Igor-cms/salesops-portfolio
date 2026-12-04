export interface DemoModeEnvironment {
  VITE_DEMO_MODE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

export function shouldUseDemoMode(search: string, env: DemoModeEnvironment): boolean {
  if (env.VITE_DEMO_MODE?.trim().toLowerCase() === "true") return true;
  if (new URLSearchParams(search).get("demo") === "1") return true;

  const hasSupabaseUrl = Boolean(env.VITE_SUPABASE_URL?.trim());
  const hasPublishableKey = Boolean(env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim());

  return !hasSupabaseUrl && !hasPublishableKey;
}
