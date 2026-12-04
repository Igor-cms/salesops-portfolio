ALTER TABLE public.planning_hypotheses
  ADD COLUMN test_date date,
  ADD COLUMN expected_result text,
  ADD COLUMN actions_if_validated text;