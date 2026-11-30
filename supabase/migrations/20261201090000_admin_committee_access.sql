-- Give the single system administrator the committee-expert workspace as
-- an additional capability, without changing the manager's ordinary role.
-- The actor remains role='admin'; committee decisions keep the real actor ID.
CREATE OR REPLACE FUNCTION public.is_active_system_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = (SELECT auth.uid())
      AND p.role = 'admin'
      AND p.is_active = true
      AND p.approval_status = 'approved'
  );
$function$;

REVOKE ALL ON FUNCTION public.is_active_system_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_system_admin() TO authenticated;

DROP POLICY IF EXISTS disciplinary_committee_read_referred
  ON public.line_violation_reports;
CREATE POLICY disciplinary_committee_read_referred
  ON public.line_violation_reports
  FOR SELECT
  TO authenticated
  USING (
    status IN (
      'ارجاع به کمیته انضباطی',
      'رأی صادر شد - در انتظار تأیید مدیر',
      'تأیید نهایی رأی'
    )
    AND (
      EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert'
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND p.is_disciplinary_committee = true
      )
      OR public.is_active_system_admin()
    )
  );

DROP POLICY IF EXISTS disciplinary_committee_issue_verdict
  ON public.line_violation_reports;
CREATE POLICY disciplinary_committee_issue_verdict
  ON public.line_violation_reports
  FOR UPDATE
  TO authenticated
  USING (
    status = 'ارجاع به کمیته انضباطی'
    AND (
      EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.user_id = (SELECT auth.uid())
          AND p.role = 'expert'
          AND p.is_active = true
          AND p.approval_status = 'approved'
          AND p.is_disciplinary_committee = true
      )
      OR public.is_active_system_admin()
    )
  )
  WITH CHECK (
    status = 'رأی صادر شد - در انتظار تأیید مدیر'
    AND committee_decision IS NOT NULL
    AND length(trim(committee_decision)) >= 3
    AND committee_decided_by = (SELECT auth.uid())
    AND committee_decided_at IS NOT NULL
  );
