-- Managers and system administrators must both be able to read recycled letters.
-- Experts continue to see active letters only. This aligns read access with the
-- archive/restore RPCs, which already authorize both manager and admin.
-- No letter rows or stored files are modified.
DROP POLICY IF EXISTS staff_select_letters ON public.letters;
CREATE POLICY staff_select_letters ON public.letters
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() IN ('manager', 'admin')
    OR (
      deleted_at IS NULL
      AND public.current_app_role() = 'expert'
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND (p.is_secretariat_expert OR NOT COALESCE(p.is_disciplinary_committee, false))
      )
    )
  );
