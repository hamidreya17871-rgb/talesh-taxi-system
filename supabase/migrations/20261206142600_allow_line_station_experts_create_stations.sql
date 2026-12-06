-- Let approved line/station specialists create stations on existing taxi lines.
-- Creating new lines remains restricted to managers and the system administrator.
DROP POLICY IF EXISTS taxi_stations_staff_insert ON public.taxi_stations;
CREATE POLICY taxi_stations_staff_insert ON public.taxi_stations
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() IN ('admin', 'manager')
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert'
        AND p.is_active = true
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  );
