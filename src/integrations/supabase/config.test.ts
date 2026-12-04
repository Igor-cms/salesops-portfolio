import { describe, expect, it } from 'vitest';
import { getSupabaseConfig } from './config';

describe('getSupabaseConfig', () => {
  it('returns trimmed local connection settings', () => {
    expect(
      getSupabaseConfig({
        VITE_SUPABASE_URL: ' http://127.0.0.1:54321 ',
        VITE_SUPABASE_PUBLISHABLE_KEY: ' local-publishable-key ',
      }),
    ).toEqual({
      url: 'http://127.0.0.1:54321',
      publishableKey: 'local-publishable-key',
    });
  });

  it('fails with an actionable message when a setting is missing', () => {
    expect(() => getSupabaseConfig({})).toThrow('Missing VITE_SUPABASE_URL');
    expect(() =>
      getSupabaseConfig({ VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }),
    ).toThrow('Missing VITE_SUPABASE_PUBLISHABLE_KEY');
  });
});
