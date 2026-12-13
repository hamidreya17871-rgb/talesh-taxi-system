DROP POLICY IF EXISTS driver_line_assignments_read_scope ON public.driver_line_assignments;

CREATE POLICY driver_line_assignments_read_scope
ON public.driver_line_assignments
FOR SELECT
TO authenticated
USING (
  current_app_role() IN ('admin', 'manager')
  OR (
    current_app_role() = 'expert'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = (SELECT auth.uid())
        AND p.role = 'expert'
        AND p.is_active = true
        AND p.approval_status = 'approved'
        AND (
          NOT COALESCE(p.is_disciplinary_committee, false)
          OR COALESCE(p.is_secretariat_expert, false)
          OR COALESCE(p.is_line_station_expert, false)
          OR COALESCE(p.is_organization_inspector, false)
          OR COALESCE(p.is_license_expert, false)
        )
    )
  )
  OR driver_id = current_driver_id()
);
