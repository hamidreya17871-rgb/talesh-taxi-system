ALTER TABLE public.line_violation_reports
  ADD COLUMN IF NOT EXISTS committee_manager_member_name text,
  ADD COLUMN IF NOT EXISTS committee_manager_opinion text,
  ADD COLUMN IF NOT EXISTS committee_manager_vote text,
  ADD COLUMN IF NOT EXISTS committee_manager_user_id uuid,
  ADD COLUMN IF NOT EXISTS committee_manager_at timestamptz,
  ADD COLUMN IF NOT EXISTS committee_council_member_name text,
  ADD COLUMN IF NOT EXISTS committee_council_opinion text,
  ADD COLUMN IF NOT EXISTS committee_council_vote text,
  ADD COLUMN IF NOT EXISTS committee_council_user_id uuid,
  ADD COLUMN IF NOT EXISTS committee_council_at timestamptz,
  ADD COLUMN IF NOT EXISTS committee_taxi_member_name text,
  ADD COLUMN IF NOT EXISTS committee_taxi_opinion text,
  ADD COLUMN IF NOT EXISTS committee_taxi_vote text,
  ADD COLUMN IF NOT EXISTS committee_taxi_user_id uuid,
  ADD COLUMN IF NOT EXISTS committee_taxi_at timestamptz;

ALTER TABLE public.line_violation_reports
  ADD CONSTRAINT line_violation_committee_manager_vote_check
    CHECK (committee_manager_vote IS NULL OR committee_manager_vote IN ('موافق','مخالف','ممتنع')),
  ADD CONSTRAINT line_violation_committee_council_vote_check
    CHECK (committee_council_vote IS NULL OR committee_council_vote IN ('موافق','مخالف','ممتنع')),
  ADD CONSTRAINT line_violation_committee_taxi_vote_check
    CHECK (committee_taxi_vote IS NULL OR committee_taxi_vote IN ('موافق','مخالف','ممتنع'));

CREATE OR REPLACE FUNCTION public.save_committee_manager_opinion(
  p_report_id uuid,
  p_member_name text,
  p_opinion text,
  p_vote text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'Only the organization manager may record the manager committee opinion';
  END IF;
  IF length(trim(coalesce(p_member_name,''))) < 2
     OR length(trim(coalesce(p_opinion,''))) < 5
     OR p_vote NOT IN ('موافق','مخالف','ممتنع') THEN
    RAISE EXCEPTION 'A member name, opinion and valid vote are required';
  END IF;

  UPDATE public.line_violation_reports
  SET committee_manager_member_name = trim(p_member_name),
      committee_manager_opinion = trim(p_opinion),
      committee_manager_vote = p_vote,
      committee_manager_user_id = auth.uid(),
      committee_manager_at = now()
  WHERE id = p_report_id
    AND status = 'ارجاع به کمیته انضباطی';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The case is not currently open for committee opinions';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_committee_manager_opinion(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_committee_manager_opinion(uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_driver_of_final_verdict(p_report_id uuid, p_driver_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_case public.line_violation_reports%ROWTYPE;
  v_message text;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'Only an organization manager or system administrator may issue the driver notice';
  END IF;

  SELECT * INTO v_case
  FROM public.line_violation_reports
  WHERE id = p_report_id
    AND status = 'تأیید نهایی رأی'
    AND driver_notified_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The verdict is not ready for notification or was already notified';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.drivers WHERE id = p_driver_id) THEN
    RAISE EXCEPTION 'The selected driver does not exist';
  END IF;

  v_message :=
    'ابلاغ رأی کمیته انضباطی' || E'\\n'
    || 'موضوع: ' || v_case.violation_type || E'\\n'
    || 'شماره تاکسی: ' || v_case.taxi_identifier || E'\\n'
    || 'نتیجه رأی: ' || coalesce(v_case.committee_decision, 'ثبت نشده') || E'\\n'
    || 'نظر مدیر سازمان: ' || coalesce(v_case.committee_manager_vote, 'ثبت نشده') || ' - ' || coalesce(v_case.committee_manager_opinion, '') || E'\\n'
    || 'نظر نماینده شورا: ' || coalesce(v_case.committee_council_vote, 'ثبت نشده') || ' - ' || coalesce(v_case.committee_council_opinion, '') || E'\\n'
    || 'نظر نماینده تاکسیرانان: ' || coalesce(v_case.committee_taxi_vote, 'ثبت نشده') || ' - ' || coalesce(v_case.committee_taxi_opinion, '') || E'\\n'
    || 'متن رأی: ' || left(coalesce(v_case.committee_verdict_draft, v_case.committee_note, ''), 1400)
    || E'\\n' || 'برای دریافت نسخه رسمی و پیگیری، به سازمان تاکسیرانی مراجعه کنید.';

  INSERT INTO public.driver_messages(sender_id, recipient_driver_id, body)
  VALUES (auth.uid(), p_driver_id, v_message);

  UPDATE public.line_violation_reports
  SET accused_driver_id = p_driver_id,
      driver_notified_at = now(),
      driver_notified_by = auth.uid()
  WHERE id = p_report_id;
END;
$function$;
