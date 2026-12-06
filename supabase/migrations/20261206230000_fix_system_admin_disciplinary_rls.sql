-- System administrators are mapped to the manager application role.
-- Use is_system_admin() for administrator-only RLS policies instead of comparing
-- current_app_role() to 'admin', which can never match that mapping.

DROP POLICY IF EXISTS system_admin_full_violation_access ON public.line_violation_reports;
CREATE POLICY system_admin_full_violation_access
ON public.line_violation_reports
FOR ALL TO authenticated
USING (public.is_system_admin())
WITH CHECK (public.is_system_admin());

DROP POLICY IF EXISTS committee_register_incoming_case ON public.line_violation_reports;
CREATE POLICY committee_register_incoming_case
ON public.line_violation_reports
FOR INSERT TO authenticated
WITH CHECK (
  report_source = 'ورود کمیته'
  AND reporter_user_id = auth.uid()
  AND reporter_driver_id IS NULL
  AND status = 'در انتظار دستور مدیر برای ارجاع'
  AND settlement_attempted_at IS NOT NULL
  AND length(trim(coalesce(settlement_note,''))) >= 5
  AND reviewed_by = auth.uid()
  AND reviewed_at IS NOT NULL
  AND (
    public.is_system_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert'
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  )
);

DROP POLICY IF EXISTS disciplinary_committee_read_referred ON public.line_violation_reports;
CREATE POLICY disciplinary_committee_read_referred
ON public.line_violation_reports
FOR SELECT TO authenticated
USING (
  public.is_system_admin()
  OR (
    status = ANY (ARRAY['ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی'])
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert'
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  )
);

DROP POLICY IF EXISTS committee_edit_case_drafts ON public.line_violation_reports;
CREATE POLICY committee_edit_case_drafts
ON public.line_violation_reports
FOR UPDATE TO authenticated
USING (
  public.is_system_admin()
  OR (
    status = 'ارجاع به کمیته انضباطی'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert'
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  )
)
WITH CHECK (
  public.is_system_admin()
  OR (
    status = 'ارجاع به کمیته انضباطی'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert'
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  )
);

DROP POLICY IF EXISTS disciplinary_committee_issue_verdict ON public.line_violation_reports;
CREATE POLICY disciplinary_committee_issue_verdict
ON public.line_violation_reports
FOR UPDATE TO authenticated
USING (
  public.is_system_admin()
  OR (
    status = 'ارجاع به کمیته انضباطی'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.role = 'expert'
        AND p.is_active
        AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  )
)
WITH CHECK (
  status = 'رأی صادر شد - در انتظار تأیید مدیر'
  AND committee_decision IS NOT NULL
  AND length(trim(committee_decision)) >= 3
  AND committee_decided_by = auth.uid()
  AND committee_decided_at IS NOT NULL
  AND length(trim(coalesce(committee_manager_member_name,''))) >= 2
  AND length(trim(coalesce(committee_manager_opinion,''))) >= 5
  AND committee_manager_vote IN ('موافق','مخالف','ممتنع')
  AND length(trim(coalesce(committee_council_member_name,''))) >= 2
  AND length(trim(coalesce(committee_council_opinion,''))) >= 5
  AND committee_council_vote IN ('موافق','مخالف','ممتنع')
  AND length(trim(coalesce(committee_taxi_member_name,''))) >= 2
  AND length(trim(coalesce(committee_taxi_opinion,''))) >= 5
  AND committee_taxi_vote IN ('موافق','مخالف','ممتنع')
);

DROP POLICY IF EXISTS system_admin_full_violation_document_access ON public.line_violation_report_documents;
CREATE POLICY system_admin_full_violation_document_access
ON public.line_violation_report_documents
FOR ALL TO authenticated
USING (public.is_system_admin())
WITH CHECK (public.is_system_admin());

DROP POLICY IF EXISTS system_admin_read_violation_events ON public.line_violation_report_events;
CREATE POLICY system_admin_read_violation_events
ON public.line_violation_report_events
FOR SELECT TO authenticated
USING (public.is_system_admin());

DROP POLICY IF EXISTS system_admin_full_disciplinary_storage_access ON storage.objects;
CREATE POLICY system_admin_full_disciplinary_storage_access
ON storage.objects
FOR ALL TO authenticated
USING (
  bucket_id = 'disciplinary-case-documents'
  AND public.is_system_admin()
)
WITH CHECK (
  bucket_id = 'disciplinary-case-documents'
  AND public.is_system_admin()
  AND EXISTS (
    SELECT 1 FROM public.line_violation_reports r
    WHERE r.id::text = (storage.foldername(name))[1]
  )
);

CREATE OR REPLACE FUNCTION public.require_three_committee_votes_before_verdict()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF OLD.status = 'ارجاع به کمیته انضباطی'
     AND NEW.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND (
       length(trim(coalesce(NEW.committee_manager_member_name,''))) < 2
       OR length(trim(coalesce(NEW.committee_manager_opinion,''))) < 5
       OR NEW.committee_manager_vote NOT IN ('موافق','مخالف','ممتنع')
       OR length(trim(coalesce(NEW.committee_council_member_name,''))) < 2
       OR length(trim(coalesce(NEW.committee_council_opinion,''))) < 5
       OR NEW.committee_council_vote NOT IN ('موافق','مخالف','ممتنع')
       OR length(trim(coalesce(NEW.committee_taxi_member_name,''))) < 2
       OR length(trim(coalesce(NEW.committee_taxi_opinion,''))) < 5
       OR NEW.committee_taxi_vote NOT IN ('موافق','مخالف','ممتنع')
     ) THEN
    RAISE EXCEPTION 'A recorded opinion and vote from all three committee members are required before issuing a verdict';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS zz_require_three_committee_votes_before_verdict ON public.line_violation_reports;
CREATE TRIGGER zz_require_three_committee_votes_before_verdict
BEFORE UPDATE OF status ON public.line_violation_reports
FOR EACH ROW
EXECUTE FUNCTION public.require_three_committee_votes_before_verdict();
