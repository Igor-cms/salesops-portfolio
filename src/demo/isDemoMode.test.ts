import { describe, expect, it } from "vitest";
import { shouldUseDemoMode } from "./isDemoMode";

describe("shouldUseDemoMode", () => {
  it("uses the offline demo when no Supabase configuration is present", () => {
    expect(shouldUseDemoMode("", {})).toBe(true);
  });

  it("uses the full application when both Supabase values are configured", () => {
    expect(
      shouldUseDemoMode("", {
        VITE_SUPABASE_URL: "http://127.0.0.1:54321",
        VITE_SUPABASE_PUBLISHABLE_KEY: "local-publishable-key",
      }),
    ).toBe(false);
  });

  it("allows explicitly opening the demo even when Supabase is configured", () => {
    expect(
      shouldUseDemoMode("?demo=1", {
        VITE_SUPABASE_URL: "http://127.0.0.1:54321",
        VITE_SUPABASE_PUBLISHABLE_KEY: "local-publishable-key",
      }),
    ).toBe(true);
  });
});
