ALTER POLICY disciplinary_committee_issue_verdict
ON public.line_violation_reports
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

CREATE OR REPLACE FUNCTION public.protect_committee_manager_opinion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF public.current_app_role() = 'expert'
     AND EXISTS (
       SELECT 1 FROM public.profiles p
       WHERE p.user_id = auth.uid()
         AND p.is_active
         AND p.approval_status = 'approved'
         AND p.is_disciplinary_committee
     )
     AND (
       NEW.committee_manager_member_name IS DISTINCT FROM OLD.committee_manager_member_name
       OR NEW.committee_manager_opinion IS DISTINCT FROM OLD.committee_manager_opinion
       OR NEW.committee_manager_vote IS DISTINCT FROM OLD.committee_manager_vote
       OR NEW.committee_manager_user_id IS DISTINCT FROM OLD.committee_manager_user_id
       OR NEW.committee_manager_at IS DISTINCT FROM OLD.committee_manager_at
     ) THEN
    RAISE EXCEPTION 'Only the organization manager may record the manager committee opinion';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS protect_committee_manager_opinion ON public.line_violation_reports;
CREATE TRIGGER protect_committee_manager_opinion
BEFORE UPDATE ON public.line_violation_reports
FOR EACH ROW EXECUTE FUNCTION public.protect_committee_manager_opinion();
