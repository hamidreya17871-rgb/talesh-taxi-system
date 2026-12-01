-- Keep system administrators able to populate the taxi-line assignment selectors.
-- This is read-only access; writes remain guarded by the dedicated assignment RPC.
DROP POLICY IF EXISTS staff_select_drivers ON public.drivers;
CREATE POLICY staff_select_drivers ON public.drivers
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND COALESCE(p.is_disciplinary_committee, false) = true
      )
    )
  );

DROP POLICY IF EXISTS staff_select_vehicles ON public.vehicles;
CREATE POLICY staff_select_vehicles ON public.vehicles
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager','admin')
    OR (
      public.current_app_role() = 'expert'
      AND NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND COALESCE(p.is_disciplinary_committee, false) = true
      )
    )
  );
