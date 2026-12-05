-- Dedicated specialist capability for taxi lines and stations.
-- Existing staff roles and all operational records remain unchanged.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_line_station_expert boolean NOT NULL DEFAULT false;

GRANT UPDATE (is_line_station_expert) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS taxi_lines_staff_update ON public.taxi_lines;
CREATE POLICY taxi_lines_staff_update ON public.taxi_lines
  FOR UPDATE TO authenticated
  USING (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  )
  WITH CHECK (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  );

DROP POLICY IF EXISTS taxi_stations_staff_update ON public.taxi_stations;
CREATE POLICY taxi_stations_staff_update ON public.taxi_stations
  FOR UPDATE TO authenticated
  USING (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  )
  WITH CHECK (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  );

DROP POLICY IF EXISTS driver_line_assignments_read_scope ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_read_scope ON public.driver_line_assignments
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
    OR driver_id = public.current_driver_id()
  );

DROP POLICY IF EXISTS driver_line_assignments_staff_insert ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_staff_insert ON public.driver_line_assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  );

DROP POLICY IF EXISTS driver_line_assignments_staff_update ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_staff_update ON public.driver_line_assignments
  FOR UPDATE TO authenticated
  USING (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  )
  WITH CHECK (
    public.current_app_role() IN ('admin','manager')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert' AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_line_station_expert = true
        AND p.is_disciplinary_committee = false
    )
  );
