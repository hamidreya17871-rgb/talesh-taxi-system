-- Restore least-privilege view execution; the citizen portal now fetches active lines separately.
-- Public station rows remain visible through the existing anon SELECT grants and active-row RLS policies.
ALTER VIEW public.citizen_taxi_stations SET (security_invoker = true);
