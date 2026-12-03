-- System-wide admin has full control over all unsubmitted permit drafts.
-- Designated license experts remain limited to drafts they originally issued.
DROP POLICY IF EXISTS staff_update_licenses ON public.licenses;
CREATE POLICY staff_update_licenses ON public.licenses
  FOR UPDATE TO authenticated
  USING (
    permit_status IN ('draft','rejected')
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles admin_profile
        WHERE admin_profile.user_id = auth.uid()
          AND admin_profile.role = 'admin'
          AND admin_profile.is_active
          AND admin_profile.approval_status = 'approved'
      )
      OR (
        issued_by = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = auth.uid() AND p.role = 'expert'
            AND p.is_active AND p.approval_status = 'approved'
            AND p.is_license_expert AND NOT p.is_disciplinary_committee
        )
      )
    )
  )
  WITH CHECK (
    permit_status IN ('draft','rejected')
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles admin_profile
        WHERE admin_profile.user_id = auth.uid()
          AND admin_profile.role = 'admin'
          AND admin_profile.is_active
          AND admin_profile.approval_status = 'approved'
      )
      OR (
        issued_by = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = auth.uid() AND p.role = 'expert'
            AND p.is_active AND p.approval_status = 'approved'
            AND p.is_license_expert AND NOT p.is_disciplinary_committee
        )
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = public.licenses.vehicle_id
        AND v.driver_id = public.licenses.driver_id
    )
  );

DROP POLICY IF EXISTS issuer_delete_own_permit_drafts ON public.licenses;
CREATE POLICY issuer_delete_permit_drafts ON public.licenses
  FOR DELETE TO authenticated
  USING (
    permit_status IN ('draft','rejected')
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles admin_profile
        WHERE admin_profile.user_id = auth.uid()
          AND admin_profile.role = 'admin'
          AND admin_profile.is_active
          AND admin_profile.approval_status = 'approved'
      )
      OR (
        issued_by = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = auth.uid() AND p.role = 'expert'
            AND p.is_active AND p.approval_status = 'approved'
            AND p.is_license_expert AND NOT p.is_disciplinary_committee
        )
      )
    )
  );
