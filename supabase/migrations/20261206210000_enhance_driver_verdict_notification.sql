CREATE OR REPLACE FUNCTION public.notify_driver_of_final_verdict(p_report_id uuid, p_driver_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_case public.line_violation_reports%ROWTYPE;
  v_driver_name text;
  v_message text;
  v_notified_at timestamptz := now();
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() NOT IN ('manager','admin') THEN
    RAISE EXCEPTION 'Only an organization manager or system administrator may issue the driver notice';
  END IF;

  SELECT *
  INTO v_case
  FROM public.line_violation_reports
  WHERE id = p_report_id
    AND status = 'تأیید نهایی رأی'
    AND driver_notified_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The verdict is not ready for notification or was already notified';
  END IF;

  SELECT d.name
  INTO v_driver_name
  FROM public.drivers d
  WHERE d.id = p_driver_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The selected driver does not exist';
  END IF;

  v_message :=
    'ابلاغیه رأی کمیته انضباطی سازمان حمل‌ونقل و تاکسیرانی تالش' || E'\n'
    || 'مخاطب: ' || v_driver_name || E'\n'
    || 'موضوع تخلف: ' || v_case.violation_type || E'\n'
    || 'شماره تاکسی / پلاک: ' || v_case.taxi_identifier || E'\n'
    || 'محل وقوع: ' || v_case.location || E'\n'
    || 'نتیجه رأی: ' || coalesce(v_case.committee_decision, 'ثبت نشده') || E'\n'
    || 'نظر مدیر سازمان: ' || coalesce(v_case.committee_manager_vote, 'ثبت نشده') || ' - ' || coalesce(v_case.committee_manager_opinion, '') || E'\n'
    || 'نظر نماینده شورا: ' || coalesce(v_case.committee_council_vote, 'ثبت نشده') || ' - ' || coalesce(v_case.committee_council_opinion, '') || E'\n'
    || 'نظر نماینده تاکسیرانان: ' || coalesce(v_case.committee_taxi_vote, 'ثبت نشده') || ' - ' || coalesce(v_case.committee_taxi_opinion, '') || E'\n'
    || 'متن رأی: ' || left(coalesce(v_case.committee_verdict_draft, v_case.committee_note, ''), 4000) || E'\n'
    || 'دستور مدیر سازمان: ' || coalesce(v_case.verdict_order_note, 'ثبت نشده') || E'\n'
    || 'تاریخ ابلاغ: ' || to_char(v_notified_at AT TIME ZONE 'Asia/Tehran', 'YYYY/MM/DD HH24:MI') || E'\n'
    || 'برای دریافت نسخه رسمی و پیگیری، به سازمان تاکسیرانی مراجعه کنید.';

  INSERT INTO public.driver_messages(sender_id, recipient_driver_id, body)
  VALUES (auth.uid(), p_driver_id, v_message);

  UPDATE public.line_violation_reports
  SET accused_driver_id = p_driver_id,
      driver_notified_at = v_notified_at,
      driver_notified_by = auth.uid()
  WHERE id = p_report_id;
END;
$function$;
