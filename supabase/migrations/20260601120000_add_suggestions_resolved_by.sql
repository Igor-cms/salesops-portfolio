-- Track who resolved (marked done) a suggestion and when, so completed
-- suggestions can be credited as activities to the resolver in the
-- Performance dashboard.
ALTER TABLE public.suggestions
  ADD COLUMN IF NOT EXISTS resolved_by uuid,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

-- Index to speed up per-resolver/period aggregation in the dashboard.
CREATE INDEX IF NOT EXISTS idx_suggestions_resolved_by_at
  ON public.suggestions (resolved_by, resolved_at);
