-- Allow an issuer to remove only their own unsubmitted permit drafts.
-- Submitted, approved, and voided permits remain protected by the workflow.
DROP POLICY IF EXISTS issuer_delete_own_permit_drafts ON public.licenses;
CREATE POLICY issuer_delete_own_permit_drafts ON public.licenses
  FOR DELETE TO authenticated
  USING (
    permit_status IN ('draft', 'rejected')
    AND issued_by = auth.uid()
    AND (
      EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND p.role = 'admin'
          AND p.is_active
          AND p.approval_status = 'approved'
      )
      OR EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND p.role = 'expert'
          AND p.is_active
          AND p.approval_status = 'approved'
          AND p.is_license_expert
          AND NOT p.is_disciplinary_committee
      )
    )
  );
