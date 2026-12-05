-- Allow approved, active staff experts to view driver-to-line assignments.
-- Only managers and explicitly designated line/station experts can mutate assignments.
DROP POLICY IF EXISTS driver_line_assignments_read_scope ON public.driver_line_assignments;
CREATE POLICY driver_line_assignments_read_scope ON public.driver_line_assignments
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('admin','manager','expert')
    OR driver_id = public.current_driver_id()
  );
