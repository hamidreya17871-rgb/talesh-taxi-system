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
GRANT DELETE ON public.line_violation_reports TO authenticated;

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
GRANT SELECT, INSERT, DELETE ON public.line_violation_report_documents TO authenticated;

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
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_case public.line_violation_reports%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() NOT IN ('manager','admin') THEN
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
    'ابلاغ رأی کمیته انضباطی' || E'\\n'
      || 'موضوع: ' || v_case.violation_type || E'\\n'
      || 'شماره تاکسی: ' || v_case.taxi_identifier || E'\\n'
      || 'نتیجه رأی: ' || coalesce(v_case.committee_decision, 'ثبت نشده') || E'\\n'
      || coalesce(v_case.committee_verdict_draft, v_case.committee_note, '')
      || E'\\n' || 'برای دریافت نسخه رسمی و پیگیری، به سازمان تاکسیرانی مراجعه کنید.'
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
