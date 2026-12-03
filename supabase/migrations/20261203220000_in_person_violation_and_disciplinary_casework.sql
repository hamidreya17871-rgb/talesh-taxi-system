/*
  In-person violation intake and complete disciplinary case file.
  Manual reports enter the same inspection workflow; committee drafts and evidence
  remain editable until the committee submits its verdict for manager approval.
*/
ALTER TABLE public.line_violation_reports
  ALTER COLUMN reporter_driver_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS report_source text NOT NULL DEFAULT 'بازرس خط',
  ADD COLUMN IF NOT EXISTS committee_minutes_draft text,
  ADD COLUMN IF NOT EXISTS committee_verdict_draft text,
  ADD COLUMN IF NOT EXISTS accused_driver_id uuid REFERENCES public.drivers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS driver_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS driver_notified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.line_violation_reports
  DROP CONSTRAINT IF EXISTS line_violation_reports_report_source_check;
ALTER TABLE public.line_violation_reports
  ADD CONSTRAINT line_violation_reports_report_source_check
  CHECK (report_source IN ('بازرس خط','گزارش حضوری','ورود کمیته'));

GRANT INSERT ON public.line_violation_reports TO authenticated;
GRANT UPDATE (
  committee_minutes_draft, committee_verdict_draft, committee_note,
  accused_driver_id, driver_notified_at, driver_notified_by
) ON public.line_violation_reports TO authenticated;
REVOKE DELETE ON public.line_violation_reports FROM authenticated;
DROP POLICY IF EXISTS staff_delete_unreferred_in_person_report ON public.line_violation_reports;

DROP POLICY IF EXISTS staff_create_in_person_violation_report ON public.line_violation_reports;
CREATE POLICY staff_create_in_person_violation_report
  ON public.line_violation_reports FOR INSERT TO authenticated
  WITH CHECK (
    report_source = 'گزارش حضوری'
    AND reporter_user_id = auth.uid()
    AND reporter_driver_id IS NULL
    AND status = 'در حال بررسی'
    AND reviewed_by = auth.uid()
    AND reviewed_at IS NOT NULL
    AND (
      public.current_app_role() IN ('manager','admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_organization_inspector
          AND NOT p.is_disciplinary_committee
      )
    )
  );

DROP POLICY IF EXISTS staff_delete_unreferred_in_person_report ON public.line_violation_reports;
CREATE POLICY staff_delete_unreferred_in_person_report
  ON public.line_violation_reports FOR DELETE TO authenticated
  USING (
    report_source = 'گزارش حضوری'
    AND status = 'در حال بررسی'
    AND (
      public.current_app_role() IN ('manager','admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_organization_inspector
          AND NOT p.is_disciplinary_committee
      )
    )
  );

DROP POLICY IF EXISTS committee_edit_case_drafts ON public.line_violation_reports;
CREATE POLICY committee_edit_case_drafts
  ON public.line_violation_reports FOR UPDATE TO authenticated
  USING (
    status = 'ارجاع به کمیته انضباطی'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  )
  WITH CHECK (
    status = 'ارجاع به کمیته انضباطی'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  );

DROP POLICY IF EXISTS manager_mark_driver_verdict_notified ON public.line_violation_reports;
CREATE POLICY manager_mark_driver_verdict_notified
  ON public.line_violation_reports FOR UPDATE TO authenticated
  USING (
    status = 'تأیید نهایی رأی'
    AND driver_notified_at IS NULL
    AND public.current_app_role() IN ('manager','admin')
  )
  WITH CHECK (
    status = 'تأیید نهایی رأی'
    AND driver_notified_at IS NOT NULL
    AND driver_notified_by = auth.uid()
    AND accused_driver_id IS NOT NULL
    AND public.current_app_role() IN ('manager','admin')
  );

CREATE TABLE IF NOT EXISTS public.line_violation_report_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.line_violation_reports(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('مدرک پرونده','صورتجلسه','پیش‌نویس رأی','رأی نهایی','گزارش حضوری')),
  file_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN (
    'application/pdf','image/jpeg','image/png','image/webp',
    'video/mp4','video/webm','video/quicktime',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  )),
  file_size bigint NOT NULL CHECK (file_size > 0 AND file_size <= 41943040),
  uploaded_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS line_violation_report_documents_report_idx
  ON public.line_violation_report_documents(report_id, created_at);

ALTER TABLE public.line_violation_report_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.line_violation_report_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE (document_type), DELETE ON public.line_violation_report_documents TO authenticated;

DROP POLICY IF EXISTS disciplinary_documents_read_case ON public.line_violation_report_documents;
CREATE POLICY disciplinary_documents_read_case
  ON public.line_violation_report_documents FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id = report_id
        AND (
          public.current_app_role() IN ('manager','admin')
          OR (
            public.current_app_role() = 'expert'
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = auth.uid() AND p.is_active
                AND p.approval_status = 'approved'
                AND (
                  (p.is_disciplinary_committee AND r.status IN ('ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی'))
                  OR (p.is_organization_inspector AND NOT p.is_disciplinary_committee)
                )
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS disciplinary_documents_upload_case ON public.line_violation_report_documents;
CREATE POLICY disciplinary_documents_upload_case
  ON public.line_violation_report_documents FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id = report_id
        AND (
          (r.status = 'ارجاع به کمیته انضباطی' AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = auth.uid() AND p.role = 'expert'
              AND p.is_active AND p.approval_status = 'approved'
              AND p.is_disciplinary_committee
          ))
          OR (r.report_source = 'گزارش حضوری' AND r.status = 'در حال بررسی' AND (
            public.current_app_role() IN ('manager','admin')
            OR EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = auth.uid() AND p.role = 'expert'
                AND p.is_active AND p.approval_status = 'approved'
                AND p.is_organization_inspector AND NOT p.is_disciplinary_committee
            )
          ))
        )
    )
  );


DROP POLICY IF EXISTS disciplinary_documents_edit_draft ON public.line_violation_report_documents;
CREATE POLICY disciplinary_documents_edit_draft
  ON public.line_violation_report_documents FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id = report_id
        AND r.status = 'ارجاع به کمیته انضباطی'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = auth.uid() AND p.role = 'expert'
            AND p.is_active AND p.approval_status = 'approved'
            AND p.is_disciplinary_committee
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id = report_id
        AND r.status = 'ارجاع به کمیته انضباطی'
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id = auth.uid() AND p.role = 'expert'
            AND p.is_active AND p.approval_status = 'approved'
            AND p.is_disciplinary_committee
        )
    )
  );

DROP POLICY IF EXISTS disciplinary_documents_delete_draft ON public.line_violation_report_documents;
CREATE POLICY disciplinary_documents_delete_draft
  ON public.line_violation_report_documents FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id = report_id
        AND (
          (r.status = 'ارجاع به کمیته انضباطی' AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = auth.uid() AND p.role = 'expert'
              AND p.is_active AND p.approval_status = 'approved'
              AND p.is_disciplinary_committee
          ))
          OR (r.report_source = 'گزارش حضوری' AND r.status = 'در حال بررسی' AND (
            public.current_app_role() IN ('manager','admin')
            OR EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = auth.uid() AND p.role = 'expert'
                AND p.is_active AND p.approval_status = 'approved'
                AND p.is_organization_inspector AND NOT p.is_disciplinary_committee
            )
          ))
        )
    )
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'disciplinary-case-documents',
  'disciplinary-case-documents',
  false,
  41943040,
  ARRAY[
    'application/pdf','image/jpeg','image/png','image/webp',
    'video/mp4','video/webm','video/quicktime',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'
  ]
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 41943040,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS disciplinary_case_files_read ON storage.objects;
CREATE POLICY disciplinary_case_files_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'disciplinary-case-documents'
    AND EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id::text = (storage.foldername(name))[1]
        AND (
          public.current_app_role() IN ('manager','admin')
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = auth.uid() AND p.role = 'expert'
              AND p.is_active AND p.approval_status = 'approved'
              AND (
                (p.is_disciplinary_committee AND r.status IN ('ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی'))
                OR (p.is_organization_inspector AND NOT p.is_disciplinary_committee AND r.report_source = 'گزارش حضوری')
              )
          )
        )
    )
  );

DROP POLICY IF EXISTS disciplinary_case_files_upload ON storage.objects;
CREATE POLICY disciplinary_case_files_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'disciplinary-case-documents'
    AND EXISTS (
      SELECT 1 FROM public.line_violation_reports r
      WHERE r.id::text = (storage.foldername(name))[1]
        AND (
          (r.status = 'ارجاع به کمیته انضباطی' AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = auth.uid() AND p.role = 'expert'
              AND p.is_active AND p.approval_status = 'approved'
              AND p.is_disciplinary_committee
          ))
          OR (r.report_source = 'گزارش حضوری' AND r.status = 'در حال بررسی' AND (
            public.current_app_role() IN ('manager','admin')
            OR EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = auth.uid() AND p.role = 'expert'
                AND p.is_active AND p.approval_status = 'approved'
                AND p.is_organization_inspector AND NOT p.is_disciplinary_committee
            )
          ))
        )
    )
  );

DROP POLICY IF EXISTS disciplinary_case_files_delete ON storage.objects;
CREATE POLICY disciplinary_case_files_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'disciplinary-case-documents'
    AND EXISTS (
      SELECT 1 FROM public.line_violation_report_documents d
      JOIN public.line_violation_reports r ON r.id = d.report_id
      WHERE d.file_path = name
        AND (
          (r.status = 'ارجاع به کمیته انضباطی' AND EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.user_id = auth.uid() AND p.role = 'expert'
              AND p.is_active AND p.approval_status = 'approved'
              AND p.is_disciplinary_committee
          ))
          OR (r.report_source = 'گزارش حضوری' AND r.status = 'در حال بررسی' AND (
            public.current_app_role() IN ('manager','admin')
            OR EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.user_id = auth.uid() AND p.role = 'expert'
                AND p.is_active AND p.approval_status = 'approved'
                AND p.is_organization_inspector AND NOT p.is_disciplinary_committee
            )
          ))
        )
    )
  );


-- Committee may register an incoming external file, but it remains in the manager's
-- referral-approval queue before it can enter the committee hearing docket.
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
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid() AND p.role = 'expert'
        AND p.is_active AND p.approval_status = 'approved'
        AND p.is_disciplinary_committee
    )
  );


-- Send the final verdict to the selected driver and mark it notified atomically.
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
  IF auth.uid() IS NULL OR public.current_app_role() <> 'manager' THEN
    RAISE EXCEPTION 'Only an organization manager may issue the driver notice';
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


-- Preserve the immutable activity ledger: a user-facing delete is a soft removal.
ALTER TABLE public.line_violation_reports
  DROP CONSTRAINT IF EXISTS line_violation_reports_status_check;
ALTER TABLE public.line_violation_reports
  ADD CONSTRAINT line_violation_reports_status_check CHECK (status IN (
    'ارسال‌شده','دریافت توسط بازرس سازمان','در حال بررسی','ارجاع به مدیریت',
    'سازش انجام شد','در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع',
    'ارجاع به کمیته انضباطی','رأی صادر شد - در انتظار تأیید مدیر','تأیید نهایی رأی',
    'مختومه','حذف‌شده'
  ));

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
     AND OLD.status = 'در حال بررسی'
     AND NEW.status = 'حذف‌شده'
     AND (
       v_role IN ('manager','admin')
       OR (v_role = 'expert' AND v_is_inspector AND NOT v_is_committee)
     ) THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Removal of an in-person report must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'ارسال‌شده'
     AND NEW.status = 'دریافت توسط بازرس سازمان'
     AND v_role IN ('manager','expert') AND NOT v_is_committee THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspector receipt must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'دریافت توسط بازرس سازمان'
     AND NEW.status = 'در حال بررسی'
     AND v_role IN ('manager','expert') AND NOT v_is_committee THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.reviewed_at IS NULL THEN
      RAISE EXCEPTION 'Inspection start must be attributed to the signed-in reviewer';
    END IF;
  ELSIF OLD.status = 'در حال بررسی'
     AND NEW.status IN ('در انتظار تأیید سازش توسط مدیر','در انتظار دستور مدیر برای ارجاع')
     AND v_role IN ('manager','expert') AND NOT v_is_committee THEN
    IF NEW.reviewed_by IS DISTINCT FROM auth.uid()
       OR NEW.reviewed_at IS NULL
       OR NEW.settlement_attempted_at IS NULL
       OR length(trim(coalesce(NEW.settlement_note,''))) < 5 THEN
      RAISE EXCEPTION 'A documented settlement attempt by the reviewer is required';
    END IF;
  ELSIF OLD.status = 'در انتظار تأیید سازش توسط مدیر'
     AND NEW.status = 'مختومه'
     AND v_role = 'manager' THEN
    IF NEW.settlement_approved_by IS DISTINCT FROM auth.uid()
       OR NEW.settlement_approved_at IS NULL
       OR length(trim(coalesce(NEW.settlement_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager settlement approval and order are required';
    END IF;
  ELSIF OLD.status = 'در انتظار دستور مدیر برای ارجاع'
     AND NEW.status = 'ارجاع به کمیته انضباطی'
     AND v_role = 'manager' THEN
    IF NEW.referral_order_by IS DISTINCT FROM auth.uid()
       OR NEW.referral_order_at IS NULL
       OR length(trim(coalesce(NEW.referral_order_note,''))) < 5 THEN
      RAISE EXCEPTION 'Manager referral order is required';
    END IF;
  ELSIF OLD.status = 'ارجاع به کمیته انضباطی'
     AND NEW.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND v_role = 'expert' AND v_is_committee THEN
    IF NEW.committee_decided_by IS DISTINCT FROM auth.uid()
       OR NEW.committee_decided_at IS NULL
       OR NEW.committee_decision IS NULL THEN
      RAISE EXCEPTION 'A committee member must issue and sign the verdict';
    END IF;
  ELSIF OLD.status = 'رأی صادر شد - در انتظار تأیید مدیر'
     AND NEW.status = 'تأیید نهایی رأی'
     AND v_role = 'manager' THEN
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

DROP POLICY IF EXISTS staff_soft_remove_unreferred_in_person_report ON public.line_violation_reports;
CREATE POLICY staff_soft_remove_unreferred_in_person_report
  ON public.line_violation_reports FOR UPDATE TO authenticated
  USING (
    report_source = 'گزارش حضوری'
    AND status = 'در حال بررسی'
    AND (
      public.current_app_role() IN ('manager','admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_organization_inspector AND NOT p.is_disciplinary_committee
      )
    )
  )
  WITH CHECK (
    report_source = 'گزارش حضوری'
    AND status = 'حذف‌شده'
    AND reviewed_by = auth.uid()
    AND reviewed_at IS NOT NULL
    AND (
      public.current_app_role() IN ('manager','admin')
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid() AND p.role = 'expert'
          AND p.is_active AND p.approval_status = 'approved'
          AND p.is_organization_inspector AND NOT p.is_disciplinary_committee
      )
    )
  );
 

-- Include committee draft edits and driver notification metadata in the immutable audit log.
CREATE OR REPLACE FUNCTION public.log_line_violation_report_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_changes jsonb := '{}'::jsonb;
  v_old jsonb;
  v_new jsonb;
  v_field text;
  v_fields text[] := ARRAY[
    'status','reviewed_by','reviewed_at','review_note',
    'settlement_note','settlement_attempted_at','committee_referred_at',
    'committee_decision','committee_note','committee_decided_by','committee_decided_at',
    'settlement_approved_by','settlement_approved_at','settlement_order_note',
    'referral_order_by','referral_order_at','referral_order_note',
    'verdict_approved_by','verdict_approved_at','verdict_order_note',
    'report_source','committee_minutes_draft','committee_verdict_draft',
    'accused_driver_id','driver_notified_at','driver_notified_by'
  ];
  v_event_type text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.line_violation_report_events(
      report_id, actor_id, old_status, new_status, event_type, changed_fields
    )
    VALUES (
      NEW.id, auth.uid(), NULL, NEW.status, 'created',
      jsonb_build_object('status', jsonb_build_object('old', NULL, 'new', NEW.status))
    );
    RETURN NEW;
  END IF;

  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);
  FOREACH v_field IN ARRAY v_fields LOOP
    IF v_old -> v_field IS DISTINCT FROM v_new -> v_field THEN
      v_changes := v_changes || jsonb_build_object(
        v_field,
        jsonb_build_object('old', v_old -> v_field, 'new', v_new -> v_field)
      );
    END IF;
  END LOOP;

  IF v_changes <> '{}'::jsonb THEN
    v_event_type := CASE
      WHEN OLD.status IS DISTINCT FROM NEW.status THEN 'status_changed'
      ELSE 'workflow_details_changed'
    END;
    INSERT INTO public.line_violation_report_events(
      report_id, actor_id, old_status, new_status, event_type, changed_fields
    )
    VALUES (NEW.id, auth.uid(), OLD.status, NEW.status, v_event_type, v_changes);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_line_violation_report_status() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS line_violation_report_status_audit ON public.line_violation_reports;
CREATE TRIGGER line_violation_report_status_audit
  AFTER INSERT OR UPDATE OF
    status, reviewed_by, reviewed_at, review_note,
    settlement_note, settlement_attempted_at, committee_referred_at,
    committee_decision, committee_note, committee_decided_by, committee_decided_at,
    settlement_approved_by, settlement_approved_at, settlement_order_note,
    referral_order_by, referral_order_at, referral_order_note,
    verdict_approved_by, verdict_approved_at, verdict_order_note,
    report_source, committee_minutes_draft, committee_verdict_draft,
    accused_driver_id, driver_notified_at, driver_notified_by
  ON public.line_violation_reports
  FOR EACH ROW EXECUTE FUNCTION public.log_line_violation_report_status();
