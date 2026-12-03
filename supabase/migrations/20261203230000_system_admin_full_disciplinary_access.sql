-- Give the system administrator complete access to every disciplinary workflow stage.
-- Physical deletion of report rows remains disabled; removals continue through the audited workflow.

GRANT SELECT, INSERT ON public.line_violation_reports TO authenticated;
GRANT UPDATE (
  status, reviewed_by, reviewed_at, review_note,
  settlement_note, settlement_attempted_at,
  settlement_approved_by, settlement_approved_at, settlement_order_note,
  referral_order_by, referral_order_at, referral_order_note,
  committee_minutes_draft, committee_verdict_draft, committee_note,
  committee_decision, committee_decided_by, committee_decided_at,
  verdict_approved_by, verdict_approved_at, verdict_order_note,
  accused_driver_id, driver_notified_at, driver_notified_by
) ON public.line_violation_reports TO authenticated;
DROP POLICY IF EXISTS system_admin_full_violation_access ON public.line_violation_reports;
CREATE POLICY system_admin_full_violation_access
  ON public.line_violation_reports
  FOR ALL TO authenticated
  USING (public.current_app_role() = 'admin')
  WITH CHECK (public.current_app_role() = 'admin');

-- Admin can inspect the immutable activity history for every case.
DROP POLICY IF EXISTS system_admin_read_violation_events ON public.line_violation_report_events;
CREATE POLICY system_admin_read_violation_events
  ON public.line_violation_report_events
  FOR SELECT TO authenticated
  USING (public.current_app_role() = 'admin');

-- Admin can manage all case documents and evidence, including files in the committee docket.
GRANT SELECT, INSERT, DELETE ON public.line_violation_report_documents TO authenticated;
GRANT UPDATE (document_type) ON public.line_violation_report_documents TO authenticated;
DROP POLICY IF EXISTS system_admin_full_violation_document_access ON public.line_violation_report_documents;
CREATE POLICY system_admin_full_violation_document_access
  ON public.line_violation_report_documents
  FOR ALL TO authenticated
  USING (public.current_app_role() = 'admin')
  WITH CHECK (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS system_admin_full_disciplinary_storage_access ON storage.objects;
CREATE POLICY system_admin_full_disciplinary_storage_access
  ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'disciplinary-case-documents'
    AND public.current_app_role() = 'admin'
  )
  WITH CHECK (
    bucket_id = 'disciplinary-case-documents'
    AND public.current_app_role() = 'admin'
    AND EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id::text = (storage.foldername(name))[1]
    )
  );

-- Allow admin-created committee intake cases.
DROP POLICY IF EXISTS committee_register_incoming_case ON public.line_violation_reports;
CREATE POLICY committee_register_incoming_case
  ON public.line_violation_reports FOR INSERT TO authenticated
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
      public.current_app_role() = 'admin'
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_disciplinary_committee
      )
    )
  );

-- Let the system administrator use the same manager decision and notice actions.
CREATE OR REPLACE FUNCTION public.notify_driver_of_final_verdict(
  p_report_id uuid,
  p_driver_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_case public.line_violation_reports%ROWTYPE;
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

  INSERT INTO public.driver_messages(sender_id, recipient_driver_id, body)
  VALUES (
    auth.uid(),
    p_driver_id,
    'ابلاغ رأی کمیته انضباطی' || E'\n'
      || 'موضوع: ' || v_case.violation_type || E'\n'
      || 'شماره تاکسی: ' || v_case.taxi_identifier || E'\n'
      || 'نتیجه رأی: ' || coalesce(v_case.committee_decision, 'ثبت نشده') || E'\n'
      || left(coalesce(v_case.committee_verdict_draft, v_case.committee_note, ''), 1400)
      || E'\n' || 'برای دریافت نسخه رسمی و پیگیری، به سازمان تاکسیرانی مراجعه کنید.'
  );

  UPDATE public.line_violation_reports
  SET accused_driver_id = p_driver_id,
      driver_notified_at = now(),
      driver_notified_by = auth.uid()
  WHERE id = p_report_id;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_driver_of_final_verdict(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_driver_of_final_verdict(uuid, uuid) TO authenticated;

-- Admin may load the driver selector and deliver the final message through the same inbox.
DROP POLICY IF EXISTS system_admin_read_drivers_for_verdict ON public.drivers;
CREATE POLICY system_admin_read_drivers_for_verdict
  ON public.drivers FOR SELECT TO authenticated
  USING (public.current_app_role() = 'admin');

DROP POLICY IF EXISTS system_admin_send_driver_verdict_notice ON public.driver_messages;
CREATE POLICY system_admin_send_driver_verdict_notice
  ON public.driver_messages FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() = 'admin'
    AND sender_id = auth.uid()
  );

-- Keep all existing transition validations, while allowing admin to act at each authorized step.
CREATE OR REPLACE FUNCTION public.enforce_line_violation_report_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_is_committee boolean;
  v_is_inspector boolean;
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_role := public.current_app_role();
  SELECT coalesce(p.is_disciplinary_committee, false),
         coalesce(p.is_organization_inspector, false)
    INTO v_is_committee, v_is_inspector
  FROM public.profiles p
  WHERE p.user_id = auth.uid();

  IF OLD.report_source = 'گزارش حضوری'
     AND NEW.status = 'حذف‌شده'
     AND (
       public.is_system_admin()
       OR (OLD.status = 'در حال بررسی' AND (
         v_role = 'manager'
         OR (v_role = 'expert' AND v_is_inspector AND NOT v_is_committee)
       ))
     ) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Removal of an in-person report must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'ارسال‌شده'
     AND NEW.status = 'دریافت توسط بازرس سازمان'
     AND ((v_role IN ('manager','expert') AND NOT v_is_committee) OR public.is_system_admin()) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspector receipt must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'دریافت توسط بازرس سازمان'
     AND NEW.status = 'در حال بررسی'
     AND ((v_role IN ('manager','expert') AND NOT v_is_committee) OR public.is_system_admin()) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspection start must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'در حال بررسی'
     AND NEW.status IN ('در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع')
     AND ((v_role IN ('manager','expert') AND NOT v_is_committee) OR public.is_system_admin()) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid()
       OR NEW.reviewed_at IS NULL
       OR NEW.settlement_attempted_at IS NULL
       OR length(trim(coalesce(NEW.settlement_note,''))) < 5 THEN
      RAISE EXCEPTION 'A documented settlement attempt by the reviewer is required';
    END IF;
  ELSIF OLD.status = 'در انتظار تأیید سازش توسط مدیر'
     AND NEW.status = 'مختومه'
     AND v_role IN ('manager','admin') THEN
    IF NEW.settlement_approved_by IS DISTINCT FROM auth.uid()
       OR NEW.settlement_approved_at IS NULL
       OR length(trim(coalesce(NEW.settlement_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager settlement approval and order are required';
    END IF;
  ELSIF OLD.status = 'در انتظار دستور مدیر برای ارجاع'
     AND NEW.status = 'ارجاع به کمیته انضباطی'
     AND v_role IN ('manager','admin') THEN
    IF NEW.referral_order_by IS DISTINCT FROM auth.uid()
       OR NEW.referral_order_at IS NULL
       OR length(trim(coalesce(NEW.referral_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager referral order is required';
    END IF;
  ELSIF OLD.status = 'ارجاع به کمیته انضباطی'
     AND NEW.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND (public.is_system_admin() OR (v_role = 'expert' AND v_is_committee)) THEN
    IF NEW.committee_decided_by IS DISTINCT FROM auth.uid()
       OR NEW.committee_decided_at IS NULL
       OR NEW.committee_decision IS NULL THEN
      RAISE EXCEPTION 'A committee member or system administrator must issue and sign the verdict';
    END IF;
  ELSIF OLD.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND NEW.status = 'تأیید نهایی رأی'
     AND v_role IN ('manager','admin') THEN
    IF NEW.verdict_approved_by IS DISTINCT FROM auth.uid()
       OR NEW.verdict_approved_at IS NULL
       OR length(trim(coalesce(NEW.verdict_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager verdict approval and execution order are required';
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid or unauthorized report status transition: % -> %', OLD.status, NEW.status;
  END IF;

  RETURN NEW;
END;
$$;


-- The system administrator may soft-remove an in-person report from any workflow stage.
-- The event ledger remains intact; physical deletion is intentionally not granted.
DROP POLICY IF EXISTS system_admin_remove_in_person_report_any_stage ON public.line_violation_reports;
CREATE POLICY system_admin_remove_in_person_report_any_stage
  ON public.line_violation_reports FOR UPDATE TO authenticated
  USING (
    public.is_system_admin()
    AND report_source = 'گزارش حضوری'
    AND status <> 'حذف‌شده'
  )
  WITH CHECK (
    public.is_system_admin()
    AND report_source = 'گزارش حضوری'
    AND status = 'حذف‌شده'
    AND reviewed_by = auth.uid()
    AND reviewed_at IS NOT NULL
  );
