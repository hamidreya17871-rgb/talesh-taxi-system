-- Ensure the public station view applies the querying user's RLS policies.
alter view public.citizen_taxi_stations set (security_invoker = true);
